/**
 * balanceEngine.js — Moteur "Curve-Driven" + Calibration Hybride D'Abilités (v9.14)
 * =================================================================================
 *
 * PRINCIPE D'INTÉGRATION DES CAPACITÉS (v9.14)
 * --------------------------------------------
 *  Les balles possèdent des `abilities` qui modifient l'espérance mathématique des
 *  dégâts de façon colossale (Void = +350% DPS, Fire = stacks DoT log-space).
 *  Dans la v9.13, alpha corrigeait la base de croissance, mais ignorait les capacités.
 *  Ici: la simulation tourne sur `ballCfg`.
 */

import ballsData from '../../data/balls.json';
import { BigMath as BM } from './engineUtils.js';

// ─── Boss tiers (log₁₀ HP) pré-calculés ─────────────────────────────────────
const CALIBRATION_TIERS = [6, 9, 12, 15, 18, 25, 50, 75, 100, 125, 150, 175, 200, 225, 250, 275, 300, 325, 350, 375, 400, 425, 450, 475, 500];

// ─── Registre des corrections ────────────────────────────────────────────────
/** @type {Record<string, number>} Correction par `ballId-tier` */
let _alphaCorrections = {};
export let isAlphaTableReady = false;

// ─── Exposants de base & Cibles de vitesse de frappe par type ────────────────
export const TYPE_CONFIG = {
    'linear':            { mult: 0.8, hz: 2 },
    'exponential':       { mult: 3.5, hz: 2 },
    'power':             { mult: 2.0, hz: 2 },
    'factorial':         { mult: 4.5, hz: 1.5 },
    'double_exponential':{ mult: 6.0, hz: 1.2 },
    'cliffhanger':       { mult: 8.0, hz: 1 },
    'lucky':             { mult: 2.0, hz: 2 },
    'sine':              { mult: 2.0, hz: 2 },
    // V18 Anomalies
    'entropy':           { mult: 1.2, hz: 2.5 },
    'singularity':       { mult: 8.0, hz: 1.5 },
    'sine_oscillate':    { mult: 2.0, hz: 2.0 },
    'debt':              { mult: 3.5, hz: 2.0 }
};

function sigmoid(x) {
    return 1 / (1 + Math.exp(-x));
}

export function normalizedSigmoid(s, k) {
    const min = sigmoid(-0.5 * k);
    const max = sigmoid(0.5 * k);
    const val = sigmoid(k * (s - 0.5));
    return (val - min) / (max - min);
}

/**
 * V18.1: Cumulative Distribution Function ∫ shapeRate(s) ds
 * Returns the fraction of boss HP removed at normalized time s [0..1].
 */
export function cumulativeShape(type, s, k) {
    s = Math.max(0, Math.min(1, s));
    switch (type) {
        case 'linear': return Math.pow(s, 1.3); // V50: Slightly backloaded for a natural feel
        case 'power':  return Math.pow(s, 2.2); // V50: Balanced power curve
        case 'exponential': 
            return (Math.exp(3.0 * s) - 1) / (Math.exp(3.0) - 1); // V50: Smoother exp
        case 'factorial':
            return Math.pow(s, 3.2); // V50: Aggressive but not "last 3s explosion"
        
        case 'entropy':
            return (1 - Math.exp(-2.5 * s)) / (1 - Math.exp(-2.5));
        
        case 'singularity':
            return Math.pow(s, 4.0); // V50: Strong backload, but predictable
            
        case 'sine_oscillate':
            return s + (Math.sin(2 * Math.PI * s * 3)) / (Math.PI * 15);

        case 'debt':
            if (s < 0.5) return 0.05 * s; 
            return 0.025 + 0.975 * Math.pow((s - 0.5) / 0.5, 2.5);

        default:
            return normalizedSigmoid(s, k);
    }
}

/**
 * Retourne le K (steepness sigmoid) de la courbe.
 */
export function getK(growthType) {
    const cfg = TYPE_CONFIG[growthType] || { mult: 1.0 };
    return Math.max(2.0, Math.min(cfg.mult * 6.0, 15.0)); 
}

/**
 * Calcule le log₁₀ du dégât d'un segment via Échelle Logarithmique (V50).
 * biasLog: Décalage logarithmique (multiplicateur) pour la calibration/tension.
 */
export function computeHitLog(biasLog, ballId, growthType, t, deltaT, factor = 1.0, bossTotalE = 10) {
    const s2 = Math.max(0, Math.min(1, (t + deltaT) / 60));
    
    const k = getK(growthType);
    
    // V50: Log-Exponent Mapping
    // The "Exponent" of the damage grows from L_min (starts at ~20) to bossTotalE (ends at boss max).
    // This allows the user to see 20, 35, 75 etc at the start while the HP bar drops based on exponent progress.
    const L_min = 1.30103; // Exact log10(20) for requested start
    const fraction = cumulativeShape(growthType, s2, k);
    
    let targetE = L_min + (bossTotalE - L_min) * fraction;

    // Application de la correction de calibration par ballId (Multiplicateur gamma)
    let gammaLog = 0;
    if (isAlphaTableReady) {
        const tier = CALIBRATION_TIERS.reduce((prev, cur) =>
            Math.abs(cur - bossTotalE) < Math.abs(prev - bossTotalE) ? cur : prev
        );
        const gamma = _alphaCorrections[`${ballId}-${tier}`] ?? 1.0;
        gammaLog = Math.log10(gamma);
    }
    
    // V18.2: Subtle natural noise (±1.5%)
    const noise = (Math.sin(t * 1.5) * 0.015) + (Math.random() - 0.5) * 0.01;
    
    return targetE + gammaLog + biasLog + noise;
}

// ─── Simulation headless "Ability-Aware" ──────────────────────────────────────

function _logAdd(a, b) {
    if (!isFinite(b)) return a;
    if (!isFinite(a)) return b;
    const hi = Math.max(a, b), lo = Math.min(a, b);
    return hi + Math.log10(1 + Math.pow(10, lo - hi));
}

function _logMult(logVal, multiplier) {
    if (!isFinite(logVal) || multiplier <= 0) return -Infinity;
    return logVal + Math.log10(multiplier);
}

function _clampHitMultiplier(multiplier, abilities = []) {
    let cap = 22.0;
    if (abilities.includes('orbit')) cap = Math.max(cap, 28.0);
    if (abilities.includes('quantum')) cap = Math.max(cap, 30.0);
    if (abilities.includes('laser')) cap = Math.max(cap, 26.0);
    return Math.max(0.02, Math.min(cap, multiplier));
}

/**
 * Simule un combat headless jusqu'à tStop en incluant l'espérance des capacités.
 * v14: Authentic Balancing for all 40+ balls.
 *
 * @param {Object} ballCfg
 * @param {number} bossTotalE
 * @param {number} [tStop=60]
 * @returns {number} log₁₀(totalDamage) à tStop
 */
function simulateAbilityCombat(ballCfg, bossTotalE, tStop = 60, opts = {}) {
    const { biasLog = 0, returnKillTime = false } = opts;
    const abilities = ballCfg.abilities || [];
    const cfg = TYPE_CONFIG[ballCfg.growthType] || { hz: 2 };
    let baseHz = cfg.hz;
    const growthType = ballCfg.growthType;

    // Ball-specific frequency adjustments (Real identities)
    if (abilities.includes('speed') || abilities.includes('speedboost')) baseHz *= 1.4;
    if (abilities.includes('sniper')) baseHz *= 0.8; 

    const dt = 1 / baseHz;
    let totalDmgE = -Infinity;

    // Simulation states
    let state = {
        ignite: 0,
        corrosion: 0,
        parasiteStacks: 0,
        combo: 0,
        hitSpeedMult: 1.0,
        fibA: 1, fibB: 1,
        orbits: 3, // V19 Orbital
        threads: 0, // V20 Spider
        charge: 0, // V21 Prism
        infection: 0, // V21 Viral
        echoes: 1 // V21 Echo
    };

    for (let t = 0; t < tStop; t += dt) {
        // --- 1. FREQUENCY DYNAMICS ---
        let effectiveHz = baseHz * state.hitSpeedMult;
        if (abilities.includes('chain')) state.hitSpeedMult *= 1.006; 
        if (abilities.includes('blackhole')) effectiveHz *= 1.25; 
        if (abilities.includes('magnet')) effectiveHz *= 0.85; 
        
        const tickDt = 1 / effectiveHz;

        // --- 2. THE CURVE (V11.1 Continuous Segment) ---
        let hitLog = computeHitLog(biasLog, ballCfg.id, ballCfg.growthType, t, tickDt, ballCfg.growthFactor, bossTotalE);
        if (!isFinite(hitLog)) continue;

        // --- 3. ABILITY MULTIPLIERS ---
        let hitMultiplier = 1.0;
        let isGimmick = false;

        // AUTHENTIC GIMMICKS (Fixed Mathematical Operations)
        if (abilities.includes('half')) {
            // Literal "Half Remaining HP" (User request: "on le laisse comme ca")
            // HP_linear = 10^(bossTotalE - totalDmgE)
            // HP_new = HP_linear / 2 => E_total_new = bossTotalE + log10(HP_ratio / 2)
            const hpRatio = computeHPRatio(totalDmgE, bossTotalE);
            if (hpRatio > 0.0001) {
                // This hit adds exactly enough damage to halve the remaining linear HP.
                // In log-space, this hit log is approximately (bossTotalE + log10(hpRatio)) - 0.301
                hitLog = (bossTotalE + Math.log10(hpRatio)) - 0.30103;
                isGimmick = true;
            }
        } else if (abilities.includes('zero')) {
            // Literal "Remove a Zero" (Divide remaining HP by 10)
            const hpRatio = computeHPRatio(totalDmgE, bossTotalE);
            if (hpRatio > 0.0001) {
                hitLog = (bossTotalE + Math.log10(hpRatio)) - 1.0;
                isGimmick = true;
            }
        } else if (abilities.includes('mirror_reflect')) {
            // Reflect: deal 8% of remaining linear HP
            const hpRatio = computeHPRatio(totalDmgE, bossTotalE);
            if (hpRatio > 0.0001) {
                hitLog = (bossTotalE + Math.log10(hpRatio)) - 1.0969; // log10(0.08)
                isGimmick = true;
            }
        } else if (abilities.includes('recursive_chain')) {
            // V50: Recursive must start small (at current hitLog) and grow
            if (!state.lastRecLog) state.lastRecLog = hitLog;
            state.lastRecLog += 0.05; // Rapid exponent growth
            hitLog = state.lastRecLog;
            isGimmick = true;
        } else if (abilities.includes('oneplusone')) {
            hitLog = Math.log10(2.0);
            isGimmick = true;
        }

        if (!isGimmick) {
            // V18 Anomaly Multipliers
            if (abilities.includes('resonance_timing')) hitMultiplier *= 1.8; // Estimated rhythm bonus
            if (abilities.includes('roulette_spin')) hitMultiplier *= 3.5;    // Expected value
            if (abilities.includes('antimatter_annihilate')) hitMultiplier *= 1.4;
            
            // Authentic mathematical/physical multipliers
            if (abilities.includes('electric')) hitMultiplier += (0.25 * 2.5); 
            if (abilities.includes('wind')) hitMultiplier *= 1.35;
            if (abilities.includes('void')) hitMultiplier += (0.15 * 8.0); 
            if (abilities.includes('holy')) hitMultiplier *= 1.5; 
            if (abilities.includes('control')) hitMultiplier *= 1.1; 
            if (abilities.includes('mirror')) hitMultiplier *= 2.0; 
            if (abilities.includes('gold')) hitMultiplier *= 1.8;
            
            // V19 Orbital scaling
            if (abilities.includes('orbit')) {
                state.orbits += 1;
                hitMultiplier *= (1 + 0.15 * state.orbits);
            }

            // V20 Spider scaling
            if (abilities.includes('arachnid_lattice')) {
                hitMultiplier = 0;
                state.threads += 0.5; 
                const threadDoT = _logMult(computeHitLog(biasLog, ballCfg.id, growthType, t, tickDt, ballCfg.growthFactor, bossTotalE), Math.log10(1 + state.threads * 0.05 + 0.01));
                totalDmgE = _logAdd(totalDmgE, threadDoT);
            }

            // V21 Hyper-Dynamics scaling
            if (abilities.includes('prism_refraction')) {
                state.charge++;
                if (state.charge >= 5) {
                    // 2s Laser sweep burst
                    const laserBurst = _logMult(computeHitLog(biasLog, ballCfg.id, growthType, t, 2.0, ballCfg.growthFactor, bossTotalE), 0.25);
                    totalDmgE = _logAdd(totalDmgE, laserBurst);
                    state.charge = 0;
                }
            }
            if (abilities.includes('viral_contagion')) {
                state.infection++;
                if (state.infection >= 20) {
                    // Viral burst: A small progress boost (e.g., +0.5% of total exponent)
                    const viralBurst = bossTotalE * 0.005; 
                    totalDmgE = _logAdd(totalDmgE, viralBurst);
                    state.infection = 0;
                }
            }
            if (abilities.includes('echo_chronos')) {
                // Every 5s, add a permanent clone
                if (Math.floor(t % 5) === 0 && t > 0) state.echoes += 0.2; // Linearized clone growth
                hitMultiplier *= state.echoes;
            }
            if (abilities.includes('void_singularity')) {
                // Proximity damage (constant high multiplier as boss is trapped)
                hitMultiplier *= 1.8;
            }
            if (abilities.includes('sync_beat')) {
                // 1/10th chance for x10 damage window (average x2 multiplier)
                hitMultiplier *= 2.0;
            }

            // Math-themed scaling
            if (abilities.includes('fibonacci')) {
                const fib = state.fibA;
                [state.fibA, state.fibB] = [state.fibB, (state.fibA + state.fibB) % 500];
                if (fib > 1) hitMultiplier *= (1 + Math.log10(fib)); 
            }
            if (abilities.includes('math') || abilities.includes('pi')) {
                hitMultiplier *= (1 + 0.5 * Math.abs(Math.sin(t * Math.PI)));
            }

            // Heavy visual feedback = Higher average impact
            if (abilities.includes('meteor')) hitMultiplier *= 1.8; 
            if (abilities.includes('laser'))  hitMultiplier *= 5.0; // V15.1 Buff
            if (abilities.includes('plasma')) hitMultiplier *= 1.6; 
            
            // Entity multipliers
            if (abilities.includes('echo')) hitMultiplier += 0.45;
            if (abilities.includes('fracture')) hitMultiplier += 0.90;
            if (abilities.includes('split')) hitMultiplier += 1.0; 

            // QUANTUM logic (deferred probability)
            if (abilities.includes('quantum')) {
                state.quantumBuffer = _logAdd(state.quantumBuffer, hitLog);
                if (t % 4 < tickDt) { 
                     const collapseChance = 0.4 + 0.5 * (t / 60);
                     if (Math.random() < collapseChance) {
                         totalDmgE = _logAdd(totalDmgE, state.quantumBuffer);
                         state.quantumBuffer = -Infinity;
                     }
                }
                continue; 
            }

            hitMultiplier = _clampHitMultiplier(hitMultiplier, abilities);
            hitLog = _logMult(hitLog, hitMultiplier);
        }

        // --- 4. DOTS AND TICKING ---
        if (abilities.includes('fire')) state.ignite = Math.min(state.ignite + 2, 20);
        if (abilities.includes('water')) state.corrosion = Math.min(state.corrosion + 1, 15);
        if (abilities.includes('parasite')) state.parasiteStacks = Math.min(state.parasiteStacks + 0.8, 60);

        if (state.ignite > 0) totalDmgE = _logAdd(totalDmgE, _logMult(hitLog, 0.02 * state.ignite));
        if (state.corrosion > 0) totalDmgE = _logAdd(totalDmgE, _logMult(hitLog, 0.05 * state.corrosion));
        if (state.parasiteStacks > 0) {
            const rot = hitLog + Math.log10(0.01 * Math.pow(state.parasiteStacks, 2));
            totalDmgE = _logAdd(totalDmgE, rot);
        }

        if (abilities.includes('spike')) {
            hitLog = _logMult(hitLog, 1.0 + (t / 8.0)); 
        }

        totalDmgE = _logAdd(totalDmgE, hitLog);
        if (returnKillTime && totalDmgE >= bossTotalE) return t;
    }
    return returnKillTime ? Infinity : totalDmgE;
}



export async function buildAlphaTable() {
    isAlphaTableReady = false;
    const t0 = performance.now();
    const corrections = {};

    for (const ball of ballsData) {
        for (const tier of CALIBRATION_TIERS) {
            const key = `${ball.id}-${tier}`;
            _alphaCorrections[key] = 1.0;

            const dmg60 = simulateAbilityCombat(ball, tier, 60);

            // Cible : Atteindre l'exposant cible à 60s
            const error = tier - dmg60;
            let gamma = Math.pow(10, error); 
            gamma = Math.max(0.01, Math.min(100.0, gamma));

            corrections[key] = gamma;
        }
        await new Promise(r => setTimeout(r, 0));
    }

    _alphaCorrections = corrections;
    isAlphaTableReady = true;
    console.log(`[Balance] V15.1 True-Math Table Ready: ${(performance.now() - t0).toFixed(1)}ms`);
}

export function estimateAbilityTTK(ballCfg, bossTotalE, biasLog = 0, maxTime = 70) {
    return simulateAbilityCombat(ballCfg, bossTotalE, maxTime, { biasLog, returnKillTime: true });
}

export function getCalibrationGamma(ballId, bossTotalE) {
    if (!isAlphaTableReady) return 1.0;
    const tier = CALIBRATION_TIERS.reduce((prev, cur) =>
        Math.abs(cur - bossTotalE) < Math.abs(prev - bossTotalE) ? cur : prev
    );
    return _alphaCorrections[`${ballId}-${tier}`] ?? 1.0;
}

// ─── Utilitaires exportés ────────────────────────────────────────────────────

/**
 * V15.1: Le Ratio HP représente le progrès logarithmique (Exposant).
 * C'est le seul moyen "Mathématique" de voir bouger une barre de 10^1 à 10^500
 * de façon progressive et constante.
 */
export function computeHPRatio(totalDmgE, bossTotalE) {
    if (!isFinite(totalDmgE) || totalDmgE <= 0) return 1.0;
    if (totalDmgE >= bossTotalE) return 0.0;
    
    // V50: Log-Exponent Ratio
    // If Boss has 10^500 and we dealt 10^250, we are at 50% progress of the exponent.
    return Math.max(0, Math.min(1, 1 - (totalDmgE / bossTotalE)));
}

export function _logSub(a, b) {
    if (!isFinite(b) || b <= -Infinity) return a;
    if (!isFinite(a) || b >= a) return -Infinity;
    return a + Math.log10(1 - Math.pow(10, b - a));
}

/**
 * V15.1: Calcule le nombre restant mathématiquement VRAI.
 * Utilise la soustraction logarithmique pour la précision extrême.
 */
export function formatRemainingHP(totalDmgE, bossTotalE, time = 0) {
    if (totalDmgE >= bossTotalE || !isFinite(bossTotalE)) return '0';
    const remE = _logSub(bossTotalE, totalDmgE);
    // V15.1/V29/V41: Unified with BigMath.hpLabel for catastrophic numeric integrity
    const m = Math.pow(10, remE % 1);
    const e = Math.floor(remE);
    return BM.hpLabel({ m, e }, time);
}

export function logAdd(totalLog, hitLog) {
    return _logAdd(totalLog, hitLog);
}

/**
 * V9.13 / V11 / V18 : Calcule le poids relatif du dégât à l'instant t.
 * @param {string} type 
 * @param {number} t Temps [0, 60]
 * @returns {number} multiplicateur de débit
 */
export function shapeRate(type, t) {
    const s = t / 60; // normalized [0,1]
    switch (type) {
        case 'linear': return 1.0;
        case 'power':  return 1.3 * Math.pow(s, 2.0); // Concentre vers la fin
        case 'exponential': return 0.5 * Math.exp(s * 2.2); // Accélération forte
        case 'factorial': return 0.2 * Math.pow(s * 5, s * 2); // Explosion extrême
        case 'fibonacci': return 0.4 * Math.pow(1.618, s * 10) / 100;
        case 'sine': return 1.0 + Math.sin(t * 0.5) * 0.5;
        
        // V18 Anomalies
        case 'entropy': return Math.exp(-4 * s); // Décroît (Tension inverse)
        case 'singularity': return 1 / (61 - t); // Asymptote à t=60
        case 'sine_oscillate': return Math.abs(Math.sin(2 * Math.PI * t / 15)) + 0.1; // Marée (4 vagues)
        case 'debt': return t < 30 ? -0.5 : 3.0; // Prêt (Heal puis Payback)
        
        default: return 1.0;
    }
}

export function integrateShape() { return 1; }

export function calibrateLogC(targetE, growthType, factor) {
    // Basic analytical calibration for 60s duration
    // targetE is the total exponent to remove.
    // ∫₀⁶⁰ C * shapeRate(t) dt = 10^targetE. No, it's log-space.
    // We calibrate so that at t=60, totalDmgE matches targetE.
    return targetE; 
}
