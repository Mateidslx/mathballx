/**
 * MathBallBattle.jsx — calibration continue dans le temps
 * =========================================================
 *
 * CHANGEMENT FONDAMENTAL vs version précédente :
 *
 * ❌ Avant : hitDamage = f(bounceCount)
 *    → supposait N hits fixes → dépendant de la physique → non mathématique
 *
 * ✅ Maintenant : hitDamage = R(t) × Δt
 *    → R(t) = C × S(t) = débit de dégâts calibré pour que ∫₀⁶⁰ R(t)dt = bossHP
 *    → Δt = temps depuis le dernier hit
 *    → 50 hits ou 150 hits en 60s → même total à t=60s
 *
 * Les abilities s'appliquent comme multiplicateurs log-space sur le hit de base,
 * sans perturber la calibration (centrés autour de 0 en moyenne).
 */

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Target } from 'lucide-react';

import { motion, AnimatePresence } from 'framer-motion';
import { SeededRNG, BigMath as BM } from './MathBallBattle/engineUtils';
import { PhysicsEngine } from './MathBallBattle/physicsEngine';
import { EffectsEngine } from './MathBallBattle/effectsEngine';
import { Renderer } from './MathBallBattle/renderer';
import { narrator } from './MathBallBattle/ttsEngine';
import {
    calibrateLogC,
    computeHitLog,
    formatRemainingHP,
    logAdd,
    _logSub,
    shapeRate,
    getK,
    normalizedSigmoid,
    buildAlphaTable,
    isAlphaTableReady,
    getCalibrationGamma,
    estimateAbilityTTK,
    computeHPRatio,
    TYPE_CONFIG
} from './MathBallBattle/balanceEngine';
import { resolveMathballPreset } from './MathBallBattle/presets';

import BOSS_TYPES from '../data/bosses.json';
import ballsData from '../data/balls.json';

// ─── Config balles ────────────────────────────────────────────────────────────

const BALL_CONFIG = {};
ballsData.forEach(b => {
    BALL_CONFIG[b.id] = {
        emoji: b.emoji,
        name: b.name || (b.id.charAt(0).toUpperCase() + b.id.slice(1).replace(/_/g, ' ')),
        color: b.color,
        growthType: b.growthType || 'linear',
        growthFactor: b.growthFactor,
        abilities: b.abilities || [],
    };
});

// ─── Génération de scénario ───────────────────────────────────────────────────

function generateScenario(id, forceBall = null, forceBoss = null, presetName = 'cinematic') {
    const rng = new SeededRNG(id);
    const preset = resolveMathballPreset(presetName);
    const types = Object.keys(BALL_CONFIG);

    // Recherche insensible à la casse pour la balle forceBall
    const ballType = (forceBall && types.find(t => t.toLowerCase() === forceBall.toLowerCase()))
        ? types.find(t => t.toLowerCase() === forceBall.toLowerCase())
        : types[rng.nextInt(types.length)];
    
    const cfg = BALL_CONFIG[ballType];
    const growthType = cfg.growthType || 'linear';
    const growthFactor = cfg.growthFactor || 1.0;
    const luckBias = (rng.next() - 0.5) * (preset.luckRange || 0.10);

    // Recherche insensible à la casse pour le boss forceBoss
    let boss = forceBoss 
        ? BOSS_TYPES.find(b => b.label.toUpperCase() === forceBoss.toUpperCase()) 
        : null;
    let selectedTTK = null;

    if (!boss) {
        const probeBallCfg = {
            id: ballType,
            growthType,
            growthFactor,
            abilities: cfg.abilities || []
        };
        const candidates = BOSS_TYPES.map(b => {
                const bE = b.hp.e + Math.log10(Math.max(b.hp.m || 1, 1e-300));
                const gamma = getCalibrationGamma(ballType, bE);

                if (ballType === 'half' || ballType === 'oneplusone') {
                    if (!(bE >= 28 && bE <= 45)) return null;
                }
                if (ballType === 'zero') {
                    if (!(bE >= 100 && bE <= 180)) return null;
                }
                if (isAlphaTableReady && !(gamma > 0.03 && gamma < 80.0)) return null;

                const ttk = estimateAbilityTTK(probeBallCfg, bE, luckBias, 70);
                return { boss: b, ttk };
            })
            .filter(Boolean);

        // Primary target: natural fights inside [45s, 70s], centered around ~60s.
        const tight = candidates
            .filter(c => c.ttk >= 45 && c.ttk <= 70)
            .sort((a, b) => Math.abs(a.ttk - 60) - Math.abs(b.ttk - 60));

        if (tight.length > 0) {
            const pickPool = tight.slice(0, Math.min(6, tight.length));
            const picked = pickPool[rng.nextInt(pickPool.length)];
            boss = picked.boss;
            selectedTTK = picked.ttk;
        } else if (candidates.length > 0) {
            const fallback = candidates.sort((a, b) => Math.abs(a.ttk - 60) - Math.abs(b.ttk - 60));
            boss = fallback[0].boss;
            selectedTTK = fallback[0].ttk;
        } else {
            boss = BOSS_TYPES[rng.nextInt(BOSS_TYPES.length)];
        }
    }

    // log₁₀(bossMaxHP)
    const bossTotalE = boss.hp.e + Math.log10(Math.max(boss.hp.m || 1, 1e-300));

    // Calibration analytique directe — pas de recherche binaire, pas d'hypothèse sur N hits
    // Calibration analytique directe — avec handicap dynamique pour les capacités
    const targetE = bossTotalE + luckBias;
    const logC = calibrateLogC(targetE, growthType, growthFactor); 
    
    console.log(`[Balance] V18.1 Scenario: Ball=${ballType}, BossE=${bossTotalE.toFixed(2)}, LuckBias=${luckBias.toFixed(2)}`);

    return {
        id,
        ballType,
        ballName: cfg.name || (ballType.charAt(0).toUpperCase() + ballType.slice(1).replace(/_/g, ' ')),
        ballEmoji: cfg.emoji,
        ballBaseColor: cfg.color,
        ballColor: `hsl(${rng.nextInt(360)}, 70%, 60%)`,
        bossHP: { ...boss.hp },
        bossLabel: boss.label,
        bossEmoji: boss.emoji,
        bossEffect: boss.effect || null,
        ballVx: rng.range(5.5, 8.5),
        ballVy: rng.range(4.5, 7.5),
        duration: 60,
        overtimeCapSec: 10,
        satelliteGrowthCap: preset.satelliteGrowthCap || 88,
        luckBias,
        estimatedTTK: Number.isFinite(selectedTTK) ? selectedTTK : 60,
        // ── Paramètres de calibration ──
        logC,        // constante de calibration
        growthType,  // type de courbe
        growthFactor, // facteur de forme
        bossTotalE,  // référence constante pour les HP
    };
}

// ─── Composant ────────────────────────────────────────────────────────────────

const MathBallBattle = () => {
    const canvasRef = useRef(null);
    const animRef = useRef(null);
    const gameStateRef = useRef('idle');
    const isRunningRef = useRef(false);
    const W = 1080, H = 1920;

    // Refs partagées avec la boucle rAF
    const shakeRef = useRef(0);
    const totalDmgERef = useRef(-Infinity); // accumulateur log-space
    const displayLogRef = useRef(-Infinity); // V13.5: Visual Display Log
    const startTimeRef = useRef(0);

    const lastHitTimeRef = useRef(0);         // pour calculer Δt
    const hpRatioRef = useRef(1);
    const hitFlashRef = useRef(0);
    
    // V13.3.1 Cinematic Refs
    const timeScaleRef = useRef(1.0);
    const targetTimeScaleRef = useRef(1.0);
    const zoomRef = useRef(1.0);
    const targetZoomRef = useRef(1.0);
    const breatheTimerRef = useRef(0);
    const lastMilestoneRef = useRef(0);
    const finalStrikeDoneRef = useRef(false);
    const whiteFlashRef = useRef(0); 
    const intensityKRef = useRef(10.0);

    const hudLabelRef = useRef('∞');
    const hudDamageRef = useRef('');
    const hudRemainingRef = useRef(60);
    const timerFrozenRef = useRef(null);
    const isOvertimeRef = useRef(false);
    const overtimeStartRef = useRef(null);
    const destructionRef = useRef(false);
    const overtimeTriggeredRef = useRef(false);   // V15.1: narration trigger
    const victoryTriggeredRef = useRef(false);    // V15.1: narration trigger
    const bounceCountRef = useRef(0);
    const completionTimeRef = useRef(null);
    const hasHitRef = useRef(false);

    const narratorState = useRef({
        hook: false, intro: false, mid1: false, retention: false, mid2: false, win: false, timeout: false,
    });
    const elapsedRef = useRef(0);

    // Web Audio
    const audioCtxRef = useRef(null);
    const playSound = useCallback((type) => {
        try {
            if (!audioCtxRef.current)
                audioCtxRef.current = new (window.AudioContext || window.webkitAudioContext)();
            const ctx = audioCtxRef.current;
            if (ctx.state === 'suspended') ctx.resume();
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.connect(gain); gain.connect(ctx.destination);
            const now = ctx.currentTime;
            if (type === 'tick') {
                osc.type = 'sine';
                osc.frequency.setValueAtTime(800 + Math.random() * 400, now);
                osc.frequency.exponentialRampToValueAtTime(0.01, now + 0.1);
                gain.gain.setValueAtTime(0.05, now);
                gain.gain.exponentialRampToValueAtTime(0.01, now + 0.1);
                osc.start(now); osc.stop(now + 0.1);
            } else if (type === 'boom') {
                osc.type = 'square';
                osc.frequency.setValueAtTime(100, now);
                osc.frequency.exponentialRampToValueAtTime(0.01, now + 0.6);
                gain.gain.setValueAtTime(0.3, now);
                gain.gain.exponentialRampToValueAtTime(0.01, now + 0.6);
                osc.start(now); osc.stop(now + 0.6);
            }
        } catch (e) { /* silent */ }
    }, []);

    const [gameState, setGameState] = useState('idle');
    const [scenario, setScenario] = useState(null);
    const [hudTotalDmg, setHudTotalDmg] = useState('0');
    const [hudSpikeDmg, setHudSpikeDmg] = useState('—');
    const [hudTimeLeft, setHudTimeLeft] = useState(60);
    const [ballSpeed, setBallSpeed] = useState(1.0);
    const [threadCount, setThreadCount] = useState(0); 
    const [echoGhostCount, setEchoGhostCount] = useState(0); 
    const [realTTK, setRealTTK] = useState(null);

    const { renderMode, autoStart, muteTTS } = React.useMemo(() => {
        const p = new URLSearchParams(window.location.search);
        return {
            renderMode: p.get('render') === 'true',
            autoStart: p.get('autoStart') === 'true',
            muteTTS: p.get('muteTTS') === 'true',
        };
    }, []);
    const battlePreset = React.useMemo(() => {
        const p = new URLSearchParams(window.location.search);
        return p.get('preset') || 'cinematic';
    }, []);
    const debugMetrics = React.useMemo(() => {
        const p = new URLSearchParams(window.location.search);
        return p.get('debugMetrics') === 'true';
    }, []);

    // ── Calibration offline (async, non-bloquante) ─────────────────────
    // Lance une seule fois au montage ; pendant ce temps le jeu utilise
    // le fallback heuristique (isAlphaTableReady = false).
    useEffect(() => {
        buildAlphaTable();
        // Keep voice narration, but never render it as on-screen subtitles.
        narrator.onSpeak = null;
        return () => { narrator.onSpeak = null; };
    }, []);

    // ── Bootstrap ────────────────────────────────────────────────────────────
    useEffect(() => {
        const params = new URLSearchParams(window.location.search);
        const sid = params.get('scenario');
        const ballParam = params.get('ball');   // Coordonné avec App.jsx
        const bossParam = params.get('boss');   // Coordonné avec App.jsx
        const sidNum = sid ? parseInt(sid) : -1;
        const sc = (sidNum >= 0 && sidNum <= 999999)
            ? generateScenario(sidNum, ballParam, bossParam, battlePreset)
            : generateScenario(Math.floor(Math.random() * 1_000_000), ballParam, bossParam, battlePreset);
        setScenario(sc);
        hudLabelRef.current = sc.bossLabel;
            if (autoStart) setTimeout(startGame, 800);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [autoStart, battlePreset]);

    // ── Start ─────────────────────────────────────────────────────────────────
    const startGame = useCallback(() => {
        if (!scenario) return;
        shakeRef.current = 0;
        totalDmgERef.current = -Infinity;
        displayLogRef.current = -Infinity;
        hpRatioRef.current = 1;

        hitFlashRef.current = 0;
        hudLabelRef.current = formatRemainingHP(0, scenario.bossTotalE);
        hudDamageRef.current = '';
        hudRemainingRef.current = 60;
        timerFrozenRef.current = null;
        isOvertimeRef.current = false;
        overtimeStartRef.current = null;
        setBallSpeed(1.0);
        destructionRef.current = false;
        bounceCountRef.current = 0;
        
        // Reset V13.3.1 state
        timeScaleRef.current = 1.0;
        targetTimeScaleRef.current = 1.0;
        zoomRef.current = 1.0;
        targetZoomRef.current = 1.0;
        breatheTimerRef.current = 0;
        whiteFlashRef.current = 0;
        lastMilestoneRef.current = 0;
        finalStrikeDoneRef.current = false;
        intensityKRef.current = getK(scenario.growthType || 'linear');

        // V15.1: Reset per-match narrator and game-state triggers
        victoryTriggeredRef.current = false;
        overtimeTriggeredRef.current = false;
        isOvertimeRef.current = false;
        overtimeStartRef.current = null;
        timerFrozenRef.current = null;
        totalDmgERef.current = -Infinity;
        hpRatioRef.current = 1;
        hudLabelRef.current = '∞';
        hudRemainingRef.current = 60;
        destructionRef.current = false;
        bounceCountRef.current = 0;
        hasHitRef.current = false;
        completionTimeRef.current = null;
        setRealTTK(null);

        narratorState.current = {
            hook: false, intro: false, mid1: false, retention: false, mid2: false, win: false, timeout: false,
            milestone75: false, milestone25: false, milestone10: false
        };
        narrator.resetMatchNarration();
        narrator.cancel();
        const now = performance.now();
        startTimeRef.current = now;
        lastHitTimeRef.current = now; // premier Δt depuis t=0
        gameStateRef.current = 'playing';
        setGameState('playing');
        setHudSpikeDmg('—');
        window._lastSpikeHudStr = '';
    }, [scenario, muteTTS]);

    // ── Boucle de jeu ─────────────────────────────────────────────────────────
    useEffect(() => {
        if (gameState !== 'playing' || !scenario) return;
        isRunningRef.current = true;

        const canvas = canvasRef.current;
        if (!canvas) return;
        canvas.width = W; canvas.height = H;

        const ARENA_SIZE = 880;
        const ARENA_X = (W - ARENA_SIZE) / 2;
        const ARENA_Y = 500;

        const rng = new SeededRNG(scenario.id);
        const physics = new PhysicsEngine(W, H, ARENA_SIZE, ARENA_X, ARENA_Y);
        const effects = new EffectsEngine();
        const renderer = new Renderer(canvas);
        const ballCfg = BALL_CONFIG[scenario.ballType] ?? BALL_CONFIG.fire;
        
        // V13.3.1 Intensity init
        intensityKRef.current = getK(scenario.growthType);


        // ── Entités ───────────────────────────────────────────────────────────
        const balls = [{
            x: ARENA_X + rng.range(80, ARENA_SIZE - 80), 
            y: ARENA_Y + rng.range(80, ARENA_SIZE - 80),
            // V27: Speed doubled — matches feel fast and impactful
            vx: (rng.chance(0.5) ? 1 : -1) * (scenario.ballVx ?? 12) * 60,
            vy: (rng.chance(0.5) ? 1 : -1) * (scenario.ballVy ?? 10) * 60,
            r: 60, mass: 1,
            color: ballCfg.color,
            outlineColor: '#fff',
            emoji: scenario.ballEmoji,
        }];
        const trails = [[]];

        const boss = {
            x: ARENA_X + rng.range(220, ARENA_SIZE - 220),
            y: ARENA_Y + rng.range(220, ARENA_SIZE - 220),
            vx: (rng.chance(0.5) ? 1 : -1) * rng.range(45, 90),
            vy: (rng.chance(0.5) ? 1 : -1) * rng.range(35, 70),
            r: 180, mass: 10,
        };
        const BOSS_BASE_R = boss.r;

        // Constantes de calibration (depuis le scénario)
        const { logC, growthType, growthFactor, bossTotalE, bossEffect } = scenario;
        const damageBiasLog = (logC ?? bossTotalE) - bossTotalE;

        // Statuts
        const status = {
            ignite: 0, corrosion: 0, freeze: 0, slowTimer: 0,
            instability: 0, bombBurn: 0, attraction: 0,
            rageTimer: 0, dotAcc: 0,
            teslaCharge: 0, glitchTimer: 0, glitchMode: null,
            lastHitTime: 0,
            antimatterMaxE: bossTotalE,
            lotteryTime: 10 + rng.range(0, 40),
            lotteryDone: false,
            orbits: ballCfg.abilities?.includes('orbit') ? 3 : 0, 
            prismCharge: 0, 
            virusStacks: 0, 
            virusDrainTimer: 0, 
            syncBeat: 0, 
            echoTimer: 0,
            spiderProcTimer: 0,
            webCount: 0,
            satelliteHitCooldowns: {}
        };
        
        // 🧠 Architecture des entités du monde (CRITIQUE pour perfs)
        const world = {
            spikes: [],
            echoes: [],
            fragments: [],
            magmaPools: [],
            satellites: [],
            parasiteStacks: 0,
            parasiteTimer: 0,
            threads: [], // V20 Spider
            lasers: [], // V21 Prism
            echoGhosts: [] // V21 Echo
        };
        const MAX_TOTAL_ENTITIES = 25;

        const bossState = { damageBuffer: [], glitchTimer: 0 };

        let currentCombo = 0;
        let comboTimer = 0;
        let lastTime = performance.now();
        let destructionTimer = 0;

        // ── dealDamage : applique hitLog avec effets boss ──────────────────
        // V32: The user requested that all continuous environment/spike damage text 
        // anchors onto the BALL itself to form a visual trailer behind the ball.
        const dealDamage = (hitLog, floatLabel, floatColor, forceTarget = null, damageType = 'hit') => {
            if (!isFinite(hitLog)) return;
            const elapsedNow = elapsedRef.current;

            // Colors
            const HIT_COLOR = '#ffffff'; // Sharp white for physical impact
            const ABILITY_COLOR = '#ffd700'; // Gold for abilities
            
            // Overtime catch-up: ensures the match finishes gracefully but without a sudden jump.
            if (isOvertimeRef.current) {
                const overtimeElapsed = Math.max(0, elapsedNow - 60);
                // V50: Smoother blend. Instead of a hard minimum of 3x, we start at 1x and ramp up based on remaining HP.
                const overtimeCap = Math.max(1, scenario.overtimeCapSec || 10);
                const overtimeProgress = Math.max(0, Math.min(1, overtimeElapsed / overtimeCap));
                const hpRemaining = Math.max(0.0001, hpRatioRef.current || 1);
                
                // Urgency factor: ramps up as HP is higher or time is running out
                const urgency = 1 + (hpRemaining * 15) + (overtimeProgress * 5);
                const overtimeMult = Math.max(1.1, Math.min(40, urgency));
                hitLog += Math.log10(overtimeMult);
            }
            
            // Effets spéciaux du boss
            switch (bossEffect) {
                case 'min_damage_threshold':
                    if (hitLog < bossTotalE - 2.3) {
                        effects.addParticle({ x: boss.x, y: boss.y, text: '🛡️', life: 0.8, color: '#94a3b8' });
                        return;
                    }
                    break;
                case 'heal_on_small_hits':
                    if (hitLog < bossTotalE - 2.0) {
                        if (isFinite(totalDmgERef.current) && totalDmgERef.current > hitLog) {
                            const diff = hitLog - totalDmgERef.current;
                            if (diff > -15) totalDmgERef.current += Math.log10(1 - Math.pow(10, diff));
                        }
                        effects.addParticle({ x: boss.x, y: boss.y, text: '🧽', life: 0.8, color: '#4ade80' });
                        return;
                    }
                    break;
                case 'log_scale':
                    if (hitLog > bossTotalE * 0.4)
                        hitLog = bossTotalE * 0.4 + (hitLog - bossTotalE * 0.4) * 0.4;
                    break;
                case 'damage_delay':
                case 'slow_damage_rate':
                    bossState.damageBuffer.push({ hitLog, t: bossEffect === 'damage_delay' ? 2.5 : 0.8 });
                    return;
                default: break;
            }

            totalDmgERef.current = logAdd(totalDmgERef.current, hitLog);
            
            // V18 Debt/Roulette Healing Support (Negative Space)
            if (scenario.ballType === 'debt' && elapsedNow < 30) {
                 totalDmgERef.current = _logSub(totalDmgERef.current, hitLog);
                 if (totalDmgERef.current < 1.3) totalDmgERef.current = 1.3;
                 floatLabel = '💳 LOAN';
                 floatColor = '#ef4444';
            }

            // V19 Orbital Power Scaling
            if (ballCfg.abilities.includes('orbit')) {
                const orbitCount = Math.max(0, status.orbits);
                const orbFactor = 1 + (0.08 * orbitCount);
                hitLog += Math.log10(orbFactor);
                floatLabel = `💫 ORBIT x${orbitCount}`;
                floatColor = '#60a5fa';
            }

            // Determine source position
            let sourceX = boss.x;
            let sourceY = boss.y - boss.r;
            if (forceTarget === 'ball') {
                 const b = balls[0];
                 if (b) { sourceX = b.x; sourceY = b.y; }
            } else if (forceTarget && forceTarget.x !== undefined) {
                 sourceX = forceTarget.x;
                 sourceY = forceTarget.y;
            }

            // V20 Spider: Direct hits deal 0 damage
            if (scenario.ballType === 'spider') {
                hitLog = -Infinity; // No direct damage
                floatLabel = '🕸️ TRAPPED';
            }

            // V21 Prism: Charge logic
            if (scenario.ballType === 'prism') {
                status.prismCharge++;
                if (status.prismCharge >= 5) {
                    status.prismCharge = 0;
                    world.lasers.push({ timer: 2.0, angle: 0 });
                    floatLabel = '🌈 PRISM ACTIVATED';
                }
            }

            // V21/V28 Viral: Infection logic
            if (scenario.ballType === 'viral') {
                status.virusStacks++;
                if (status.virusStacks >= 18) {
                    status.virusStacks = 0;
                    status.virusDrainTimer = 3.0;
                    if (!muteTTS) narrator.speakDynamic('The virus phase is consuming the host. Watch the bar.', 0.75);
                }
            }

            // V21 Sync: Beat window logic
            if (scenario.ballType === 'sync') {
                const beatPhase = (elapsedNow % 0.5);
                if (beatPhase < 0.08) {
                    hitLog += 1.0; 
                    floatLabel = '🎹 CRITICAL BEAT';
                    whiteFlashRef.current = 0.3;
                }
            }

            // --- V13.3.1 CINEMATIC TRIGGERS ---
            const remaining = bossTotalE - totalDmgERef.current;
            const rawImpact = hitLog - remaining;
            const impactNorm = rawImpact / (1 + remaining * 0.1);
            
            let impactLevel = 'SMALL';
            if (impactNorm > 4.5) impactLevel = 'BIG';
            else if (impactNorm > 1.3) impactLevel = 'MEDIUM';

            if (impactLevel === 'BIG') {
                whiteFlashRef.current = 0.5;
                effects.addParticle({ 
                    x: sourceX, y: sourceY, 
                    vx: 0, vy: 0,
                    text: '💥',
                    life: 0.35, scale: 3.5, bold: false, color: floatColor ?? '#ef4444',
                    isRing: true
                });
            } else if (impactLevel === 'MEDIUM') {
                targetZoomRef.current = 1.04; 
            }

            // Differentiate damage color based on type
            let particleColor = floatColor;
            if (!particleColor) {
                particleColor = (damageType === 'ability') ? ABILITY_COLOR : (scenario.ballBaseColor || HIT_COLOR);
            }

            // V41-V44: Sync boss HP readout
            hasHitRef.current = true;

            const safeX = Math.max(100, Math.min(W - 100, sourceX));
            const safeY = Math.max(200, Math.min(H - 200, sourceY));

            // VISUAL: Label (concise emoji/short text)
            if (floatLabel && floatLabel !== 'BURN') { // Remove specific "BURN" text in favor of numbers/emojis
                 effects.addParticle({
                     x: safeX, 
                     y: safeY - 60, // Offset label higher
                     vx: 0, vy: -20,
                     text: floatLabel,
                     life: 1.0,
                     scale: 1.2,
                     color: particleColor,
                     bold: true,
                     isStatic: false,
                     noOutline: false
                 });
            }

            // VISUAL: Damage Number
            const hitExp = Math.floor(hitLog);
            const hitMan = Math.pow(10, hitLog - hitExp);
            const smallValue = Math.pow(10, hitLog);
            const dmgStr = hitLog < 0
                ? (smallValue >= 0.1 ? smallValue.toFixed(2) : '<0.10')
                : (hitExp < 12
                    ? Math.round(hitMan * Math.pow(10, hitExp)).toLocaleString()
                    : BM.format(BM.normalize({ m: hitMan, e: hitExp })));

            effects.addParticle({
                x: safeX + (Math.random() - 0.5) * 20, 
                y: safeY + (Math.random() - 0.5) * 20, 
                vx: (Math.random() - 0.5) * 100, // Explode numbers slightly
                vy: -rng.range(50, 150), 
                text: dmgStr, 
                life: 1.5, 
                scale: 1.2 + Math.min(Math.max(hitExp, 0) * 0.05, 1.2), // More prominent scaling
                color: particleColor,
                bold: true,
                isStatic: false,
                fontAngle: (Math.random() - 0.5) * 0.2,
                noOutline: false,
                bloom: damageType === 'ability' ? 20 : 0 // Glow for abilities
            });
        };

        // ── Render loop ───────────────────────────────────────────────────────
        // Helper pour Spider collision (V20)
        function distToSegmentSq(p, v, w) {
            const l2 = (v.x - w.x)**2 + (v.y - w.y)**2;
            if (l2 === 0) return (p.x - v.x)**2 + (p.y - v.y)**2;
            let t = ((p.x - v.x) * (w.x - v.x) + (p.y - v.y) * (w.y - v.y)) / l2;
            t = Math.max(0, Math.min(1, t));
            return (p.x - (v.x + t * (w.x - v.x)))**2 + (p.y - (v.y + t * (w.y - v.y)))**2;
        }

        const renderLoop = (now) => {
            try {
                if (!isRunningRef.current || gameStateRef.current !== 'playing') return;

            const rawDt = Math.min((now - lastTime) / 1000, 0.05);
            lastTime = now;

            // --- V13.5 Cinematic Smoothing (Victory Focus) ---
            const tsSpeed = 6.5; 
            const zmSpeed = 4.0;
            
            // V47: Dramatic Camera Zoom Logic
            // Standard: Zoom from 1.0 to 1.15 as boss takes damage
            // Climax: Final 5s of timer OR Overtime zooms further into the action
            let zoomTarget = 1.0 + (1 - hpRatioRef.current) * 0.15;
            if (hudRemainingRef.current < 5) zoomTarget += (5 - hudRemainingRef.current) * 0.1;
            if (isOvertimeRef.current) zoomTarget = 1.2; // Keep subtle even if triggered
            
            // Victory Slow-mo Toggle
            if (destructionRef.current) {
                targetTimeScaleRef.current = 0.08;
                zoomTarget = 1.15; // Subtle focus zoom
            } else {
                targetTimeScaleRef.current = 1.0;
            }
            
            targetZoomRef.current = zoomTarget;
            
            timeScaleRef.current += (targetTimeScaleRef.current - timeScaleRef.current) * (1 - Math.exp(-tsSpeed * rawDt));
            zoomRef.current += (targetZoomRef.current - zoomRef.current) * (1 - Math.exp(-zmSpeed * rawDt));
            
            const dt = rawDt * timeScaleRef.current;
            const elapsed = (now - startTimeRef.current) / 1000;
            elapsedRef.current = elapsed;
            const effectiveElapsed = destructionRef.current ? (completionTimeRef.current ?? elapsed) : elapsed;

            // True 60s timer: no hidden overtime drift.
            hudRemainingRef.current = Math.max(0, 60 - elapsed);

            if (whiteFlashRef.current > 0) whiteFlashRef.current -= rawDt * 2;

            // ── Narrator Triggers (V15.1 English Only) ────────────────────────
            const nState = narratorState.current;

            if (!nState.hook) {
                nState.hook = true;
                if (!muteTTS) narrator.speakDynamic(narrator.getLine('hook', scenario.ballName, scenario.bossLabel));
            }
            if (!nState.intro && elapsed > 2.0) {
                nState.intro = true;
                if (!muteTTS) narrator.speakDynamic(narrator.getNextMechanicLine(scenario.ballType, scenario.ballName), 0.58, false);
            }
            if (!nState.mid1 && elapsed > 15) {
                nState.mid1 = true;
                if (!muteTTS) narrator.speakDynamic(narrator.getNextMechanicLine(scenario.ballType, scenario.ballName), 0.62, false);
            }
            if (!nState.retention && elapsed > 30) {
                nState.retention = true;
                if (!muteTTS) narrator.speakDynamic(narrator.getNextMechanicLine(scenario.ballType, scenario.ballName), 0.68, false);
            }
            if (!nState.mid2 && elapsed > 45) {
                nState.mid2 = true;
                if (!muteTTS) narrator.speakDynamic(narrator.getNextMechanicLine(scenario.ballType, scenario.ballName), 0.72, false);
            }

            // V28/V29: Viral Drain Phase (Organic consumption 'Spore Fountain')
            if (status.virusDrainTimer > 0) {
                status.virusDrainTimer -= dt;
                // Periodic high-frequency DoT
                const drainRate = 0.05 * (bossTotalE / 60); 
                const tickDmg = Math.log10(drainRate * dt * 15); 
                dealDamage(tickDmg, null, '#4ade80', { x: boss.x + rng.range(-30, 30), y: boss.y + rng.range(-30, 30) }, 'ability');
                
                // V29 Spore Fountain: 3 particles per frame for 'drippy' look
                for (let i = 0; i < 3; i++) {
                   if (rng.chance(0.6)) {
                      effects.addParticle({
                         x: boss.x + rng.range(-boss.r * 0.7, boss.r * 0.7),
                         y: boss.y + rng.range(-boss.r * 0.7, boss.r * 0.7),
                         vx: rng.range(-120, 120), // Wide spurt
                         vy: rng.range(-200, -50),  // Spurt UP first
                         text: rng.chance(0.4) ? '🧬' : (rng.chance(0.5) ? '🦠' : '🟢'),
                         life: rng.range(0.6, 1.2), scale: rng.range(1.0, 2.0),
                         color: '#4ade80',
                         gravity: 800, // Pull down fast
                         bloom: 15
                      });
                   }
                }
            }

            const finalGrowthType = status.glitchTimer > 0 ? (status.glitchMode || growthType) : growthType;
            // V41-V44: Calibration Log is always running for visual scaling
            const frameBaseLog = computeHitLog(damageBiasLog, ballCfg.id, finalGrowthType, elapsed, dt, growthFactor, bossTotalE);

            // ── DoT ticks (1×/s) ──────────────────────────────────────────────
            status.dotAcc += dt;
            if (status.dotAcc >= 0.1) {
                // V44: Passive Damage Guard - DoTs only active after first hit
                if (!hasHitRef.current) {
                    status.dotAcc = 0;
                } else {
                    const tickDt = status.dotAcc;
                    status.dotAcc = 0;
                // V18: shapeRate now supports Anomaly curves (Entropy, singularity, etc.)
                const baseTickLog = computeHitLog(damageBiasLog, ballCfg.id, finalGrowthType, elapsed, tickDt, growthFactor, bossTotalE);

                if (status.ignite > 0) {
                    dealDamage(baseTickLog + Math.log10(0.05 * status.ignite), null, '#f97316', null, 'ability');
                    effects.addParticle({ x: boss.x, y: boss.y - boss.r, vx: rng.range(-15, 15), vy: -40, text: '🔥', life: 0.6 });
                }
                if (status.corrosion > 0) {
                    dealDamage(baseTickLog + Math.log10(0.04 * status.corrosion), null, '#22d3ee', null, 'ability');
                    effects.addParticle({ x: boss.x + rng.range(-15, 15), y: boss.y - boss.r - 18, vx: rng.range(-15, 15), vy: -30, text: '🌊', life: 0.6, scale: 1.1, color: '#22d3ee' });
                }
                if (status.bombBurn > 0) {
                    dealDamage(baseTickLog + Math.log10(0.8), null, '#fb923c', null, 'ability');
                    effects.addParticle({ x: boss.x + rng.range(-20, 20), y: boss.y - boss.r - 18, vx: rng.range(-20, 20), vy: -40, text: '💥', life: 0.65, scale: 1.3, color: '#fb923c' });
                    status.bombBurn--;
                }
                if (status.attraction > 0) {
                    dealDamage(baseTickLog + Math.log10(0.5), null, '#c084fc', null, 'ability');
                    effects.addParticle({ x: boss.x + rng.range(-15, 15), y: boss.y - boss.r - 18, vx: rng.range(-15, 15), vy: -30, text: '🧠', life: 0.6, scale: 1.0, color: '#c084fc' });
                }

                // V49 Spider: progressive tether procs (close to reference behavior)
                if (scenario.ballType === 'spider' && balls[0]) {
                    const webProcInterval = 0.6;
                    const maxWebCount = 100;
                    status.spiderProcTimer += tickDt;
                    while (status.spiderProcTimer >= webProcInterval) {
                        status.spiderProcTimer -= webProcInterval;
                        status.webCount = Math.min(maxWebCount, status.webCount + 1);

                        const source = balls[0];
                        world.threads.push({ x1: source.x, y1: source.y, x2: boss.x, y2: boss.y, life: 1.1 });
                        if (world.threads.length > 260) world.threads.shift();

                        const webBaseLog = computeHitLog(
                            damageBiasLog,
                            ballCfg.id,
                            finalGrowthType,
                            elapsed,
                            webProcInterval,
                            growthFactor,
                            bossTotalE
                        );
                        const webScale = Math.max(1, status.webCount * 0.7);
                        const webDamage = webBaseLog + Math.log10(webScale);
                        dealDamage(webDamage, `🕷️`, '#c4b5fd', { x: boss.x, y: boss.y - boss.r * 0.3 }, 'ability');

                        if (rng.chance(0.4)) {
                            effects.addParticle({
                                x: boss.x + rng.range(-22, 22),
                                y: boss.y + rng.range(-22, 22),
                                vx: rng.range(-10, 10),
                                vy: -10,
                                text: '🕸️',
                                life: 0.45,
                                scale: 0.9,
                                color: '#c4b5fd'
                            });
                        }
                    }
                }
            }
        }

            // ── Boss effets passifs ────────────────────────────────────────────
            if (bossEffect === 'gain_hp_over_time' && isFinite(totalDmgERef.current) && hasHitRef.current) {
                // Regen calibré : annule ~0.3% du débit courant par seconde
                const healLog = logC + Math.log10(Math.max(shapeRate(growthType, elapsed), 1e-300)) + Math.log10(0.003 * dt);
                const diff = healLog - totalDmgERef.current;
                if (diff < 0 && diff > -15) totalDmgERef.current = logAdd(totalDmgERef.current, healLog);
            }
            
            // ── V18 Anomaly Time-Based Updates ────────────────────────────────
            
            // 1. Entropy Shrinking (V18)
            if (scenario.ballType === 'entropy') {
                const s = elapsed / 60;
                const decay = Math.exp(-4 * s); 
                balls.forEach(b => {
                    b.r = 30 * Math.max(0.3, decay);
                    b.mass = 1.0 * Math.max(0.3, decay);
                });
            }

            // 2. Antimatter Boss Shrinking (V18)
            if (scenario.ballType === 'antimatter') {
                const rMult = Math.pow(10, (status.antimatterMaxE - bossTotalE) / 5.0); 
                boss.r = BOSS_BASE_R * Math.max(0.4, rMult);
            }

            // 3. Lottery Trigger (V18)
            if (scenario.ballType === 'lottery' && !status.lotteryDone && elapsed >= status.lotteryTime) {
                status.lotteryDone = true;
                const roll = Math.random();
                const lLog = bossTotalE + Math.log10(roll > 0.5 ? 0.95 : 0.05); 
                dealDamage(lLog, '🎟️', '#f59e0b', { x: boss.x, y: boss.y }, 'ability');
                whiteFlashRef.current = 1.0;
                shakeRef.current += 50;
                if (roll > 0.5) playSound('boom');
            }

            // 4. Parasite V2 / Lurker DoT (V18)
            if (world.parasiteStacks > 0 && hasHitRef.current) {
                world.parasiteTimer += dt;
                if (world.parasiteTimer >= 0.2) {
                    world.parasiteTimer = 0;
                    // Dégât passif : 1.5% des HP max par stack par seconde
                    const pLog = bossTotalE + Math.log10(0.015 * world.parasiteStacks);
                    dealDamage(pLog, null, '#65a30d', { x: boss.x, y: boss.y - boss.r }, 'ability');
                }
            }

            // 6. Prism Lasers (V21)
            world.lasers = world.lasers.filter(l => {
                l.timer -= dt;
                l.angle += dt * 1.5; // Sweeping rotation
                if (l.timer > 0) {
                    if (hasHitRef.current) {
                        const laserLog = frameBaseLog + Math.log10(12);
                        dealDamage(laserLog, null, '#fdf4ff', { x: boss.x, y: boss.y }, 'ability');
                    }
                    return true;
                }
                return false;
            });

            // 7. Void Singularity (V21)
            if (scenario.ballType === 'void') {
                balls.forEach(b => {
                    const dx = b.x - boss.x, dy = b.y - boss.y;
                    const dSq = dx * dx + dy * dy;
                    const d = Math.sqrt(dSq) || 1;
                    const pull = 1500;
                    physics.applyForce(boss, (dx / d) * pull, (dy / d) * pull, dt);
                    if (hasHitRef.current) {
                        const proxLog = frameBaseLog + Math.log10(1 + 250 / d);
                        dealDamage(proxLog, null, '#020617', { x: boss.x, y: boss.y }, 'ability');
                    }
                });
            }

            // 8. Echo Chronos (V21)
            if (scenario.ballType === 'echo') {
                status.echoTimer += dt;
                balls.forEach(b => {
                    b._history = b._history || [];
                    b._history.unshift({ x: b.x, y: b.y, r: b.r, emoji: b.emoji, color: b.color });
                    if (b._history.length > 300) b._history.pop();
                });
                
                if (status.echoTimer >= 5.0) {
                    status.echoTimer = 0;
                    balls.forEach(b => {
                         if (b._history) {
                             world.echoGhosts.push({ history: [...b._history], index: 0, life: 5.0 });
                         }
                    });
                }
                
                world.echoGhosts = world.echoGhosts.filter(g => {
                    g.life -= dt;
                    g.index++;
                    if (g.life > 0 && g.index < g.history.length) {
                         const h = g.history[g.index];
                         const d2 = (h.x - boss.x)**2 + (h.y - boss.y)**2;
                         if (d2 < (boss.r + h.r)**2) {
                            dealDamage(frameBaseLog + Math.log10(1.5), null, '#a5b4fc', { x: h.x, y: h.y }, 'ability');
                         }
                         return true;
                    }
                    return false;
                });
            }
            
            if (bossEffect === 'glitch') {
                bossState.glitchTimer += dt;
                if (bossState.glitchTimer > 1.2) {
                    bossState.glitchTimer = 0;
                    if (Math.random() < 0.25 && isFinite(totalDmgERef.current)) {
                        totalDmgERef.current += (Math.random() - 0.5) * 1.5;
                        effects.addParticle({ x: boss.x, y: boss.y, text: '📺', life: 0.5, color: '#a855f7' });
                    }
                }
            }
            bossState.damageBuffer = bossState.damageBuffer.filter(item => {
                item.t -= dt;
                if (item.t <= 0) { totalDmgERef.current = logAdd(totalDmgERef.current, item.hitLog); return false; }
                return true;
            });

            // ── Timers statuts ─────────────────────────────────────────────────
            if (comboTimer > 0) { comboTimer -= dt; if (comboTimer <= 0) currentCombo = 0; }
            if (status.rageTimer > 0) status.rageTimer -= dt;
            if (status.freeze > 0) status.freeze -= dt;
            if (status.slowTimer > 0) status.slowTimer -= dt;
            if (status.instability > 0) status.instability -= dt;
            if (status.attraction > 0) {
                status.attraction -= dt;
                balls.forEach(ball => {
                    boss.vx += (ball.x - boss.x) * 0.0008 * 60;
                    boss.vy += (ball.y - boss.y) * 0.0008 * 60;
                });
            }
            if (world.threads.length > 0) {
                world.threads = world.threads.filter((thread) => {
                    if (thread.life === undefined) return true;
                    thread.life -= dt;
                    return thread.life > 0;
                });
            }

            // ── Physique du boss ───────────────────────────────────────────────
            let speedMult = 1.0;
            if (status.freeze > 0) speedMult = 0.35;
            else if (status.slowTimer > 0) speedMult = 0.55;
            if (status.instability > 0) physics.jitter(boss, 4);

            // Homing retiré : pur rebond mathématique sans attraction par défaut

            if (ballCfg.abilities?.includes('gravity') && balls[0]) {
                const dx = balls[0].x - boss.x, dy = balls[0].y - boss.y;
                const d = Math.sqrt(dx * dx + dy * dy) || 1;
                physics.applyForce(boss, (dx / d) * 900, (dy / d) * 900, dt);
            } else if (ballCfg.abilities?.includes('tornado') && balls[0]) {
                // Tornade : spirale le boss autour de la balle
                const dx = balls[0].x - boss.x, dy = balls[0].y - boss.y;
                const d = Math.sqrt(dx * dx + dy * dy) || 1;
                physics.applyForce(boss, (dx / d) * 400 - (dy / d) * 1200, (dy / d) * 400 + (dx / d) * 1200, dt);
            } else if (ballCfg.abilities?.includes('blackhole') && balls[0]) {
                // Trou noir : le boss est extrêmement lourd et ASPIRE les balles vers lui
                speedMult *= 0.1; 
                balls.forEach(ball => {
                    const dx = boss.x - ball.x, dy = boss.y - ball.y;
                    const d = Math.sqrt(dx * dx + dy * dy) || 1;
                    physics.applyForce(ball, (dx / d) * 2000, (dy / d) * 2000, dt);
                });
            }

            if (ballCfg.abilities?.includes('meteor')) {
                // Météore : subit une gravité extrêmement forte vers le bas
                balls.forEach(ball => {
                    physics.applyForce(ball, 0, 1500, dt);
                });
            }

            physics.updateEntity(boss, dt * speedMult);
            // On garde le rayon fixe (V12) mais on permet une très légère pulsation responsive
            boss.r = Math.max(BOSS_BASE_R * (0.95 + hpRatioRef.current * 0.05), 38);

            // ── Balle + collisions ─────────────────────────────────────────────
            const ballSpeedMult = (status.rageTimer > 0 ? 1.7 : 1.0) * ballSpeed;
            balls.forEach((ball, idx) => {
                // ── Vitesse Balle ─────────────────────────────────────────────
                // La balle ne gagne plus de vitesse aux rebonds (restitution=1.0).
                // La Speed Ball augmente linéairement sa vitesse dans le temps.
                if (scenario.ballType === 'speed' || scenario.ballType === 'exponential') {
                    const baseV = 375;
                    const growth = (scenario.ballType === 'speed' ? 12 : 6) * elapsed; 
                    const curV = Math.sqrt(ball.vx**2 + ball.vy**2) || 1;
                    const targetV = baseV + growth;
                    ball.vx = (ball.vx / curV) * targetV;
                    ball.vy = (ball.vy / curV) * targetV;
                }

                // ── QUANTUM BALL (Volatility Buffer) ─────────────────────────
                if (scenario.ballType === 'quantum') {
                    const currentTime = now;
                    const deltaT = (currentTime - lastHitTimeRef.current) / 1000;
                    lastHitTimeRef.current = currentTime;

                    // Accumulation mathématique continue de la courbe normale
                    const baseLog = computeHitLog(damageBiasLog, ballCfg.id, growthType, elapsed, deltaT, growthFactor, bossTotalE);
                    ball._storedDamage = ball._storedDamage ? logAdd(ball._storedDamage, baseLog) : baseLog;

                    // Limite le stockage à 15% des HP totaux du boss pour éviter tout surplus abusif
                    const maxStorageE = bossTotalE + Math.log10(0.15);
                    if (ball._storedDamage > maxStorageE) ball._storedDamage = maxStorageE;

                    ball.vx = 0; ball.vy = 0; // Frozen physically

                    ball._quantumTimer = (ball._quantumTimer || 0) + dt;
                    if (ball._quantumTimer > 0.4) {
                        ball._quantumTimer = 0;
                        effects.addParticle({ x: ball.x, y: ball.y, text: '☁️', life: 0.6, scale: 1.5 });

                        // Probabilité d'effondrement quantique (collapse) évolue avec le temps
                        const collapseChance = 0.10 + 0.20 * (elapsed / 60);

                        if (rng.chance(collapseChance)) {
                            // COLLAPSE sur le boss !
                            ball.x = boss.x;
                            ball.y = boss.y;
                            effects.addParticle({ x: boss.x, y: boss.y - boss.r, vx: 0, vy: -50, text: 'ψ', life: 1.5, scale: 2.5, bold: true, color: '#818cf8' });
                            
                            // On vérifie nativement la collision pour valider le coup
                            const col = physics.checkCollision(ball, boss);
                            if (col.hit && isFinite(ball._storedDamage)) {
                                bounceCountRef.current++;
                                currentCombo++;
                                comboTimer = 1.5;
                                playSound('tick');
                                shakeRef.current += 15;
                                
                                // Relâche l'entièreté du buffer d'un coup
                                dealDamage(ball._storedDamage, null, '#818cf8', { x: ball.x, y: ball.y }, 'ability');
                                ball._storedDamage = -Infinity; // Reset
                            }
                        } else {
                            // Téléportation aléatoire dans l'arène
                            ball.x = rng.range(30, W - 30);
                            ball.y = rng.range(130, H - 180);
                        }
                    }

                    return; // Saute le reste (pas de mouvement fluide ni de calcul de dégât classique)
                }

                const oldVx = ball.vx;
                const oldVy = ball.vy;
                physics.updateEntity(ball, dt * ballSpeedMult);
                
                // Spider web generation is handled by timed procs below.

                // V45.1 Spike: Add spike on wall bounce (REFACTORED for reliability)
                if (ballCfg.abilities?.includes('spike') && (ball.vx !== oldVx || ball.vy !== oldVy)) {
                    let sx = ball.x, sy = ball.y, sAngle = 0, hitWall = false;
                    const r = ball.r;
                    // Snap to wall for perfect visual anchor
                    if (ball.x <= ARENA_X + r + 5) { hitWall = true; sx = ARENA_X; sAngle = 0; }
                    else if (ball.x >= ARENA_X + ARENA_SIZE - r - 5) { hitWall = true; sx = ARENA_X + ARENA_SIZE; sAngle = Math.PI; }
                    else if (ball.y <= ARENA_Y + r + 5) { hitWall = true; sy = ARENA_Y; sAngle = Math.PI/2; }
                    else if (ball.y >= ARENA_Y + ARENA_SIZE - r - 5) { hitWall = true; sy = ARENA_Y + ARENA_SIZE; sAngle = -Math.PI/2; }
                    
                    if (hitWall) {
                        if (!ball._spikeCd) ball._spikeCd = 0;
                        if (ball._spikeCd <= 0) {
                            ball._spikeCd = 0.4; // Cooldown 0.4s
                            let upgraded = false;
                            for (let sp of world.spikes) {
                                if ((sp.x - sx)**2 + (sp.y - sy)**2 < 2500) {
                                    if (sp.level < 3) sp.level++;
                                    upgraded = true; break;
                                }
                            }
                            if (!upgraded && (world.echoes.length + world.spikes.length + world.fragments.length < MAX_TOTAL_ENTITIES)) {
                                world.spikes.push({ x: sx, y: sy, angle: sAngle, level: 1 });
                            }
                        }
                    }
                }
                if (ball._spikeCd > 0) ball._spikeCd -= dt;
                trails[idx].unshift({ x: ball.x, y: ball.y });
                if (trails[idx].length > (scenario.ballType === 'fire' ? 30 : 20)) trails[idx].pop();

                const col = physics.checkCollision(ball, boss);
                if (!col.hit) return;

                bounceCountRef.current++;
                currentCombo++;
                comboTimer = 1.5;
                playSound('tick');

                // ── CALCUL DU DÉGÂT — cœur continu ────────────────────────────
                //
                // hitLog = log₁₀(10^E(s₂) - 10^E(s₁))
                //
                // On utilise la différence des exposants sigmoïdes (V11.1).
                // Δt = temps depuis le dernier hit. 
                // La somme sur toute la durée reste constante = bossHP.
                //
                const currentTime = now;
                const deltaT = (currentTime - lastHitTimeRef.current) / 1000;
                lastHitTimeRef.current = currentTime;

                // computeHitLog(ignoredLogC, ballId, growthType, t, deltaT, factor, bossTotalE)
                let hitLog = computeHitLog(damageBiasLog, ballCfg.id, growthType, elapsed, deltaT, growthFactor, bossTotalE);

                // Modificateurs centrés (n'affectent pas l'espérance mathématique)
                const speedNorm = Math.sqrt(ball.vx * ball.vx + ball.vy * ball.vy) / 375;
                const variance = (Math.random() - 0.5) * 0.20; // ±0.1 log units
                const comboBonus = Math.min(currentCombo * 0.005, 0.05); // max +0.05

                hitLog += variance + comboBonus;
                if (status.rageTimer > 0) hitLog += Math.log10(5);

                // ── Abilities (multiplicateurs log-space) ──────────────────────
                for (const ability of (ballCfg.abilities || [])) {
                    switch (ability) {
                        case 'fire':
                            status.ignite = Math.min(status.ignite + 2, 20);
                            effects.addParticle({ x: boss.x, y: boss.y - boss.r - 10, vx: rng.range(-40, 40), vy: -50, text: '🔥', life: 0.9, scale: 1.5, color: '#ff4400' });
                            break;
                        case 'water':
                        case 'tidal':
                            status.corrosion = Math.min(status.corrosion + 1, 15);
                            status.slowTimer = 1.5;
                            effects.addParticle({ x: boss.x, y: boss.y - boss.r - 10, vx: rng.range(-20, 20), vy: -35, text: '🌊', life: 0.6, scale: 1.1, color: '#3b82f6' });
                            break;
                        case 'electric':
                            if (rng.chance(0.25)) {
                                // Arc : +log₁₀(2.5) soit ×2.5 en dégât supplémentaire
                                dealDamage(hitLog + Math.log10(2.5), null, null, null, 'ability');
                                effects.addShockwave({ x: boss.x, y: boss.y, r: 80, life: 0.35 });
                                effects.addParticle({ x: boss.x, y: boss.y - boss.r - 10, vx: 0, vy: -30, text: '⚡', life: 0.8, scale: 1.5, bold: true, color: '#facc15' });
                            }
                            break;
                        case 'ice':
                            status.freeze = 0.5;
                            effects.addParticle({ x: boss.x, y: boss.y - boss.r - 10, vx: rng.range(-15, 15), vy: -30, text: '❄️', life: 0.7, scale: 1.1, color: '#7dd3fc' });
                            break;
                        case 'wind':
                            physics.applyForce(boss, ball.vx * 4.5, ball.vy * 4.5, 0.1); // Buffed push
                            status.instability = 3;
                            hitLog += Math.log10(1.3); // Wind has a 1.3x "cutting" multiplier
                            effects.addParticle({ x: boss.x, y: boss.y - boss.r - 10, vx: rng.range(-30, 30), vy: -40, text: '🌪️', life: 0.8, scale: 1.6, color: '#a8a29e' });
                            break;
                        case 'gravity':
                            effects.addParticle({ x: col.impactX, y: col.impactY, vx: 0, vy: -25, text: '🪐', life: 0.9, scale: 2.0, bold: true, color: '#818cf8' });
                            effects.addShockwave({ x: boss.x, y: boss.y, r: boss.r * 1.5, life: 0.4 });
                            break;
                        case 'plasma':
                            status.bombBurn = 4;
                            shakeRef.current += 20;
                            effects.addShockwave({ x: col.impactX, y: col.impactY, r: 90, life: 0.5 });
                            effects.addParticle({ x: col.impactX, y: col.impactY, vx: 0, vy: -50, text: '💥', life: 0.9, scale: 3, bold: true, color: '#f97316' });
                            break;
                        case 'control':
                        case 'mind':
                            status.attraction = Math.min((status.attraction || 0) + 1.5, 5);
                            effects.addParticle({ x: boss.x, y: boss.y - boss.r - 10, vx: rng.range(-20, 20), vy: -30, text: '🧠', life: 0.7, scale: 1.2, color: '#c084fc' });
                            break;
                        case 'chain':
                            ball.vx *= 1.03; ball.vy *= 1.03;
                            effects.addParticle({ x: col.impactX, y: col.impactY, vx: 0, vy: -20, text: '🔗', life: 0.55, color: '#94a3b8' });
                            break;
                        case 'void':
                            if (rng.chance(0.35)) {
                                hitLog += Math.log10(10);
                                effects.addShockwave({ x: col.impactX, y: col.impactY, r: 180, life: 0.6 });
                                effects.addParticle({ x: boss.x, y: boss.y, vx: 0, vy: -30, text: '🌑', life: 1.2, scale: 2, bold: true, color: '#4338ca' });
                            }
                            break;
                        case 'half':
                        case 'oneplusone': {
                            const hpRatio = hpRatioRef.current;
                            if (hpRatio > 0.005) {
                                // Real OP Math: Log(Remaining) - Log(2)
                                hitLog = (bossTotalE + Math.log10(hpRatio)) - 0.30103;
                                effects.addParticle({ x: col.impactX, y: col.impactY, vx: 0, vy: -40, text: '÷2', life: 0.9, scale: 2.5, bold: true, color: '#facc15' });
                            } else {
                                hitLog = (bossTotalE + Math.log10(Math.max(hpRatio, 1e-10))) + 0.5; // Final blow
                                effects.addParticle({ x: col.impactX, y: col.impactY, vx: 0, vy: -40, text: '💀', life: 1.5, scale: 3, bold: true, color: '#ef4444' });
                            }
                            break;
                        }
                        case 'zero': {
                            const hpRatio = hpRatioRef.current;
                            if (hpRatio > 0.005) {
                                // Real OP Math: Log(Remaining) - 1.0 (Remove a zero)
                                hitLog = (bossTotalE + Math.log10(hpRatio)) - 1.0;
                                effects.addParticle({ x: col.impactX, y: col.impactY, vx: 0, vy: -40, text: '-1 ZERO', life: 0.9, scale: 2.5, bold: true, color: '#475569' });
                            } else {
                                hitLog = (bossTotalE + Math.log10(Math.max(hpRatio, 1e-10))) + 1.2; // Final blow
                                effects.addParticle({ x: col.impactX, y: col.impactY, vx: 0, vy: -40, text: '🗑️', life: 1.5, scale: 3, bold: true, color: '#ef4444' });
                            }
                            break;
                        }
                        case 'fibonacci': {
                            if (!ball._fibA) { ball._fibA = 1; ball._fibB = 1; }
                            const fib = ball._fibA;
                            [ball._fibA, ball._fibB] = [ball._fibB, ball._fibA + ball._fibB];
                            if (ball._fibB > 200) { ball._fibA = 1; ball._fibB = 1; }
                            if (fib > 1) {
                                hitLog += Math.log10(fib);
                                effects.addParticle({ x: col.impactX, y: col.impactY, vx: 0, vy: -25, text: `🌀 ×${fib}`, life: 0.7, scale: 1.2, color: '#34d399' });
                            }
                            break;
                        }

                        // ─── 🧲 MAGNET BALL ───
                        case 'magnet': {
                            const force = 400;
                            const dx = ball.x - boss.x, dy = ball.y - boss.y;
                            const dist = Math.sqrt(dx * dx + dy * dy) || 1;
                            boss.vx += (dx / dist) * force;
                            boss.vy += (dy / dist) * force;
                            // Clamp velocity to prevent infinite accumulation
                            const maxV = 800;
                            boss.vx = Math.max(-maxV, Math.min(boss.vx, maxV));
                            boss.vy = Math.max(-maxV, Math.min(boss.vy, maxV));
                            effects.addParticle({ x: boss.x, y: boss.y - boss.r, vx: 0, vy: -20, text: '🧲', life: 0.6, scale: 1.1, color: '#ef4444' });
                            break;
                        }

                        // ─── 🦠 PARASITE BALL ───
                        case 'parasite': {
                            world.parasiteStacks = Math.min(world.parasiteStacks + 1, 50);
                            effects.addParticle({ x: boss.x + rng.range(-30, 30), y: boss.y + rng.range(-30, 30), vx: 0, vy: -10, text: '🐞', life: 1.0, scale: 1.2, color: '#84cc16' });
                            break;
                        }

                        // ─── 👻 ECHO BALL ───
                        case 'echo': {
                            if (world.echoes.length + world.spikes.length + world.fragments.length < MAX_TOTAL_ENTITIES) {
                                world.echoes.push({
                                    x: col.impactX,
                                    y: col.impactY,
                                    timer: 1.5,
                                    damageLog: hitLog // Déterministe : stocke le hit exact
                                });
                                effects.addParticle({ x: col.impactX, y: col.impactY, text: '👻', life: 1.5, scale: 0.8, color: '#c084fc', vx: 0, vy: 0 });
                            }
                            break;
                        }

                        // ─── 🧊 FRACTURE BALL ───
                        case 'fracture': {
                            const spawnCount = 3;
                            if (world.fragments.length < 8 && (world.echoes.length + world.spikes.length + world.fragments.length < MAX_TOTAL_ENTITIES)) {
                                for(let i=0; i<spawnCount; i++) {
                                    world.fragments.push({
                                        x: col.impactX, y: col.impactY,
                                        vx: rng.range(-300, 300), vy: rng.range(-300, 300),
                                        life: 2.0,
                                        damageLog: hitLog - Math.log10(4) // 25% dmg per shard
                                    });
                                }
                            }
                            break;
                        }

                        // ─── 📌 SPIKE BALL ───
                        case 'spike': {
                            // Hit direct sur le boss : buff the spike multiplier
                            if (!ball._spikeMult) ball._spikeMult = 1.0;
                            ball._spikeMult += 0.1;
                            hitLog -= Math.log10(5); // Very low direct damage (20%), instead of -Infinity
                            break;
                        }
                        case 'dragonbreath': {
                            ball._dragonCharge = (ball._dragonCharge || 0) + 1;
                            if (ball._dragonCharge >= 5) {
                                ball._dragonCharge = 0;
                                hitLog += Math.log10(5);
                                status.ignite += 5;
                                effects.addParticle({ x: boss.x, y: boss.y - boss.r, vx: 0, vy: -50, text: '🐉', life: 1.2, scale: 2.5, bold: true, color: '#dc2626' });
                                // shakeRef.current += 35;
                                physics.applyForce(boss, ball.vx * 15, ball.vy * 15, 0.1); // Pousse très fort le boss
                            } else {
                                effects.addParticle({ x: col.impactX, y: col.impactY, vx: rng.range(-20,20), vy: -30, text: '🔥', life: 0.6, scale: 1.2, color: '#f97316' });
                            }
                            break;
                        }
                        case 'blackhole':
                            shakeRef.current += 10;
                            hitLog += Math.log10(1.5);
                            effects.addParticle({ x: col.impactX, y: col.impactY, vx: 0, vy: -20, text: '🕳️', life: 0.6, scale: 1.3, color: '#a855f7' });
                            break;
                        case 'meteor': {
                            const speed = Math.sqrt(ball.vx * ball.vx + ball.vy * ball.vy);
                            const bonus = Math.max(1, speed / 300);
                            hitLog += Math.log10(bonus * 2);
                            shakeRef.current += 20 * bonus;
                            effects.addShockwave({ x: col.impactX, y: col.impactY, r: 50 * bonus, life: 0.5 });
                            effects.addParticle({ x: col.impactX, y: col.impactY, vx: rng.range(-50,50), vy: -100, text: '☄️', life: 1.0, scale: 1.2 * bonus, color: '#f97316', bold: true });
                            break;
                        }
                        case 'quantum': {
                            ball._quantumHits = (ball._quantumHits || 0) + 1;
                            if (ball._quantumHits >= 10) {
                                ball._quantumHits = 0;
                                hitLog += Math.log10(15);
                                effects.addParticle({ x: boss.x, y: boss.y, text: 'ψ COLLAPSE', life: 1.2, scale: 3.5, bold: true, color: '#818cf8' });
                                whiteFlashRef.current = 1.0;
                                breatheTimerRef.current = 0.15;
                                shakeRef.current += 50;
                            } else {
                                effects.addParticle({ x: col.impactX, y: col.impactY, text: `🔬 ${ball._quantumHits}/10`, life: 0.5, scale: 1.0, color: '#818cf8' });
                            }
                            break;
                        }


                        case 'split':
                            if (balls.length < 5 && Math.random() < 0.25) {
                                balls.push({
                                    x: ball.x, y: ball.y,
                                    vx: ball.vx + (Math.random() - 0.5) * 150,
                                    vy: ball.vy + (Math.random() - 0.5) * 150,
                                    r: Math.max(12, ball.r * 0.75), mass: 1,
                                    color: ballCfg.color, outlineColor: '#fff', emoji: scenario.ballEmoji
                                });
                                trails.push([]);
                                effects.addParticle({ x: ball.x, y: ball.y, vx: 0, vy: -20, text: '🧬 SPLIT!', life: 0.6, scale: 1.2, color: '#f59e0b', bold: true });
                            }
                            break;
                        case 'laser':
                            hitLog += Math.log10(2.2);
                            effects.addShockwave({ x: col.impactX, y: col.impactY, r: 120, life: 0.45 });
                            effects.addParticle({ x: col.impactX, y: col.impactY, vx: 0, vy: -60, text: '🔦 LASER', life: 0.8, scale: 2.0, bold: true, color: '#fb7185' });
                            break;
                        case 'holy':
                            hitLog += Math.log10(1.5);
                            whiteFlashRef.current = 0.5;
                            effects.addParticle({ x: boss.x, y: boss.y, text: '✨', life: 1.0, scale: 2.5, bold: true, color: '#fef9c3' });
                            break;
                        case 'gold':
                            hitLog += Math.log10(1.8);
                            effects.addParticle({ x: col.impactX, y: col.impactY, vx: rng.range(-50, 50), vy: -80, text: '💰', life: 0.8, scale: 1.5 });
                            effects.addParticle({ x: col.impactX, y: col.impactY, vx: rng.range(-50, 50), vy: -60, text: '🪙', life: 0.7, scale: 1.2 });
                            break;
                        case 'chaos':
                            ball.vx = rng.range(-600, 600);
                            ball.vy = rng.range(-600, 600);
                            hitLog += (Math.random() - 0.2) * 0.5; // Random buff/debuff
                            effects.addParticle({ x: col.impactX, y: col.impactY, text: '🎲 CHAOS', life: 0.6, scale: 1.5, color: '#f472b6' });
                            break;
                        case 'math':
                        case 'pi':
                            hitLog += Math.log10(1 + 0.5 * Math.abs(Math.sin(elapsed * Math.PI)));
                            effects.addParticle({ x: col.impactX, y: col.impactY, vx: 0, vy: -30, text: 'π', life: 0.8, scale: 1.8, color: '#ef4444' });
                            break;
                        case 'sniper':
                            hitLog += Math.log10(3.0);
                            effects.addParticle({ x: col.impactX, y: col.impactY, vx: 0, vy: -100, text: '🎯 TRUESHOT', life: 1.2, scale: 2.0, bold: true, color: '#06b6d4' });
                            shakeRef.current += 15;
                            break;
                        case 'speedboost':
                            ball.vx *= 1.04; ball.vy *= 1.04; // accélération progressive
                            break;
                            
                        // V17: New Abilities
                        case 'slime':
                            ball.r = Math.min(60, ball.r + 1.2); 
                            ball.mass += 0.05;
                            effects.addParticle({ x: col.impactX, y: col.impactY, text: '🤢', life: 0.5, scale: 2.0 });
                            break;
                        case 'magma':
                            if (world.magmaPools.length < 15) {
                                world.magmaPools.push({ x: col.impactX, y: col.impactY, r: 40, life: 3.5 });
                            }
                            break;
                        case 'tesla':
                            status.teslaCharge++;
                            ball._charge = status.teslaCharge; // Sync for Renderer
                            if (status.teslaCharge >= 5) {
                                status.teslaCharge = 0;
                                ball._charge = 0;
                                shakeRef.current += 30;
                                whiteFlashRef.current = 0.5;
                                dealDamage(hitLog + Math.log10(5.0), '🏮', '#fbbf24', { x: boss.x, y: boss.y }, 'ability');
                                effects.addShockwave({ x: boss.x, y: boss.y, r: 300, color: '#fbbf24', life: 0.6 });
                                playSound('boom');
                            }
                            break;
                        case 'glitch':
                            status.glitchTimer = 2.5; 
                            status.glitchMode = rng.chance(0.5) ? 'factorial' : (rng.chance(0.5) ? 'exponential' : 'power');
                            effects.addParticle({ x: col.impactX, y: col.impactY, text: '👾', life: 1.0, scale: 2.0, color: '#d946ef' });
                            break;
                            
                        // V50: New Progressive Gimmicks

                        // V18 Anomaly Abilities
                        case 'mirror_reflect':
                            // hitLog = bossCurrentHP * 0.08
                            hitLog = (bossTotalE + Math.log10(Math.max(hpRatioRef.current, 1e-10))) - 1.0969; 
                            dealDamage(hitLog, '🪞', '#e2e8f0', { x: col.impactX, y: col.impactY }, 'ability');
                            effects.addParticle({ x: col.impactX, y: col.impactY, text: '🪞', life: 0.8, color: '#e2e8f0' });
                            break;

                        case 'resonance_timing': {
                            const delta = elapsed - (status.lastHitTime || 0);
                            status.lastHitTime = elapsed;
                            // Perfect rhythm: 0.25s interval (4Hz)
                            if (delta >= 0.20 && delta <= 0.30) {
                                hitLog += Math.log10(5.0);
                                dealDamage(hitLog, '🔔', '#f0abfc', { x: col.impactX, y: col.impactY }, 'ability');
                                effects.addParticle({ x: col.impactX, y: col.impactY, text: '🔔', life: 1.2, scale: 2.5, bold: true, color: '#f0abfc' });
                                renderer.drawSoundWave(col.impactX, col.impactY, 150, '#f0abfc');
                            } else if (delta < 0.20) {
                                hitLog += Math.log10(0.5);
                            }
                            break;
                        }

                        case 'antimatter_annihilate':
                            dealDamage(hitLog, '⚛️', '#4f46e5', { x: col.impactX, y: col.impactY }, 'ability');
                            // Reduces the ceiling
                            status.antimatterMaxE -= (hitLog - status.antimatterMaxE) * 0.01; 
                            effects.addParticle({ x: col.impactX, y: col.impactY, text: '⚛️', life: 0.6, color: '#4f46e5' });
                            break;

                        case 'roulette_spin': {
                            const roll = Math.random();
                            let mult = 1.0;
                            let label = '🎰';
                            if (roll < 0.05) { mult = 50; }
                            else if (roll < 0.20) { mult = 5.0; }
                            else if (roll < 0.55) { mult = 1.0; }
                            else if (roll < 0.80) { mult = 0.2; }
                            else if (roll < 0.95) { mult = 0.01; }
                            else { mult = -2.0; } 
                            
                            if (mult < 0) {
                                totalDmgERef.current = _logSub(totalDmgERef.current, hitLog + Math.log10(Math.abs(mult)));
                            } else {
                                dealDamage(hitLog + Math.log10(mult), label, '#fcd34d', { x: col.impactX, y: col.impactY }, 'ability');
                            }
                            effects.addParticle({ x: col.impactX, y: col.impactY, text: label, life: 1.0, scale: mult > 1 ? 2.5 : 1.2, color: '#fcd34d' });
                            break;
                        }

                        case 'recursive_chain':
                            // V50: Recursive must start small and grow
                            const recLog = (ball._lastRecursiveLog || hitLog);
                            hitLog = recLog + 0.05; // Fast exponent growth
                            ball._lastRecursiveLog = hitLog;
                            dealDamage(hitLog, '🔁', '#06b6d4', { x: col.impactX, y: col.impactY }, 'ability');
                            effects.addParticle({ x: col.impactX, y: col.impactY, text: '🔁', life: 0.5, color: '#06b6d4' });
                            break;
                        
                        case 'parasite_attach':
                            world.parasiteStacks = Math.min(world.parasiteStacks + 1, 10);
                            effects.addParticle({ x: col.impactX, y: col.impactY, text: '🦠', life: 0.6, color: '#65a30d' });
                            break;
                            
                        case 'echo_delay':
                            world.echoes.push({ x: col.impactX, y: col.impactY, hitLog: hitLog - Math.log10(2), t: 2.0, gen: 3 });
                            effects.addParticle({ x: col.impactX, y: col.impactY, text: '👻', life: 0.4, color: '#a78bfa' });
                            break;

                        default: break;
                    }
                }

                // Final Damage Calculation (V15.1 - V18)
                const isDebtHeal = scenario.ballType === 'debt' && elapsed < 30;
                if (isDebtHeal) {
                    // Debt Phase: Damage is converted to Healing
                    hitLog -= Math.log10(1.0); // No change, just identifying
                }

                // Apply Glitch Shift
                let finalGrowthType = growthType;
                if (status.glitchTimer > 0) {
                    finalGrowthType = status.glitchMode || growthType;
                }

                // Dégât visuel
                // V27/V28/V29: Visual impact ring at exact contact point + floating numeric damage
                effects.addParticle({
                    x: col.impactX, y: col.impactY,
                    vx: 0, vy: 0,
                    text: '', life: 0.4, scale: 2.5,
                    color: ballCfg.color, isRing: true
                });
                // Numeric damage floats UP from the contact point
                dealDamage(hitLog, null, ballCfg.color, { x: col.impactX, y: col.impactY }, 'hit');
                // V28: No shake
                effects.addShockwave({ x: col.impactX, y: col.impactY, r: 30, life: 0.35 });
            });

            // ─── WORLD STATE UPDATES (Spikes, Echoes, Parasites, Fragments) ──────────

            // 1. Parasite DoT
            if (world.parasiteStacks > 0) {
                world.parasiteTimer += dt;
                if (world.parasiteTimer > 0.1) { // ticks 10 times a second
                    world.parasiteTimer = 0;
                    // Scaling segment-based pour Parasite (V45.1: Added ballCfg.id)
                    const tickLog = computeHitLog(damageBiasLog, ballCfg.id, growthType, elapsed, 0.1, growthFactor, bossTotalE);
                    const dotLog = tickLog + Math.log10(0.5 + Math.log10(1 + world.parasiteStacks)); 
                    dealDamage(dotLog, null, '#84cc16', null, 'ability'); 
                    effects.addParticle({ x: boss.x + rng.range(-boss.r, boss.r), y: boss.y + rng.range(-boss.r, boss.r), vx: 0, vy: -20, text: '🐞', life: 0.5, scale: 1.0, color: '#84cc16' });
                }
            }

            // 2. Echoes
            for (let i = world.echoes.length - 1; i >= 0; i--) {
                const echo = world.echoes[i];
                echo.timer -= dt;
                if (echo.timer <= 0) {
                    dealDamage(echo.damageLog, '👻', '#c084fc', { x: echo.x, y: echo.y }, 'ability');
                    effects.addShockwave({ x: echo.x, y: echo.y, r: 50, life: 0.3 });
                    world.echoes.splice(i, 1);
                }
            }

            // 3. Fragments (Fracture)
            for (let i = world.fragments.length - 1; i >= 0; i--) {
                const frag = world.fragments[i];
                frag.life -= dt;
                frag.x += frag.vx * dt;
                frag.y += frag.vy * dt;
                if (frag.x < ARENA_X || frag.x > ARENA_X + ARENA_SIZE) frag.vx *= -1;
                if (frag.y < ARENA_Y || frag.y > ARENA_Y + ARENA_SIZE) frag.vy *= -1;
                
                const dx = frag.x - boss.x, dy = frag.y - boss.y;
                if (dx*dx + dy*dy < boss.r * boss.r) {
                    dealDamage(frag.damageLog, null, '#38bdf8', { x: frag.x, y: frag.y }, 'ability');
                    effects.addParticle({ x: frag.x, y: frag.y, text: '💥', life: 0.4, scale: 0.8 });
                    world.fragments.splice(i, 1);
                    continue;
                }
                if (frag.life <= 0) world.fragments.splice(i, 1);
            }

            // 3b. Magma Pools (V17)
            for (let i = world.magmaPools.length - 1; i >= 0; i--) {
                const p = world.magmaPools[i];
                p.life -= dt;
                const dx = p.x - boss.x, dy = p.y - boss.y;
                if (dx*dx + dy*dy < (boss.r + p.r)*(boss.r + p.r)) {
                    // V45.1: Added ballCfg.id
                    const tickLog = computeHitLog(damageBiasLog, ballCfg.id, growthType, elapsed, 0.25, growthFactor, bossTotalE);
                    dealDamage(tickLog + Math.log10(0.4), null, '#ef4444', { x: p.x, y: p.y }, 'ability');
                    if (rng.chance(0.1)) effects.addParticle({ x: p.x + rng.range(-10,10), y: p.y, text: '🔥', life: 0.4 });
                }
                if (p.life <= 0) world.magmaPools.splice(i, 1);
            }

            // 3c. Glitch Timer (V17)
            if (status.glitchTimer > 0) status.glitchTimer -= dt;

            // 4. Spikes (Boss vs Spikes damage check)
            let spikeTickAggLog = -Infinity;
            if (ballCfg.abilities?.includes('spike')) {
                const bMult = balls[0]?._spikeMult || 1.0;
                for (let sp of world.spikes) {
                    const dx = sp.x - boss.x, dy = sp.y - boss.y;
                    const spikeHitRange = boss.r + 90 + 50 * sp.level;
                    if (dx*dx + dy*dy < spikeHitRange*spikeHitRange) {
                        const cx = ARENA_X + ARENA_SIZE/2, cy = ARENA_Y + ARENA_SIZE/2;
                        const distFromCenter = Math.sqrt((boss.x - cx)**2 + (boss.y - cy)**2);
                        const maxDist = ARENA_SIZE/2;
                        const falloff = Math.max(0.5, Math.min(1.0, 1 - distFromCenter/maxDist));
                        const tickLog = computeHitLog(damageBiasLog, ballCfg.id, growthType, elapsed, 0.3, growthFactor, bossTotalE);
                        const spikeDamageLog = tickLog + Math.log10(sp.level * bMult * falloff * 2.5);
                        spikeTickAggLog = logAdd(spikeTickAggLog, spikeDamageLog);
                        dealDamage(spikeDamageLog, `⚡`, '#94a3b8', { x: sp.x, y: sp.y }, 'ability');
                    }
                }
                if (isFinite(spikeTickAggLog) && spikeTickAggLog > -Infinity) {
                    const ae = Math.floor(spikeTickAggLog);
                    const am = Math.pow(10, spikeTickAggLog - ae);
                    const hudStr = (ae < 12)
                        ? Math.round(am * Math.pow(10, ae)).toLocaleString()
                        : BM.format(BM.normalize({ m: am, e: ae }));
                    if (window._lastSpikeHudStr !== hudStr) {
                        window._lastSpikeHudStr = hudStr;
                        setHudSpikeDmg(hudStr);
                    }
                }
            }
            
            // Magnet friction
            if (ballCfg.abilities?.includes('magnet')) {
                boss.vx *= (1 - 0.5 * dt); 
                boss.vy *= (1 - 0.5 * dt);
            }

            hitFlashRef.current = Math.max(0, hitFlashRef.current - dt * 4);

            // V41: Sync boss HP readout AFTER all damage this frame (collisions, DoT, spikes, etc.)
            const remainingSec = Math.max(0, 60 - elapsed);
            const targetVisualE = totalDmgERef.current;
            if (isFinite(targetVisualE)) {
                if (!isFinite(displayLogRef.current)) {
                    displayLogRef.current = targetVisualE;
                } else {
                    const diff = (targetVisualE - displayLogRef.current);
                    const catchupFactor = (1 - Math.exp(-7.0 * dt));
                    const easeFactor = remainingSec < 10 ? 0.2 : 0.12;
                    displayLogRef.current += diff * Math.max(catchupFactor, easeFactor);
                }
            }
            hpRatioRef.current = computeHPRatio(displayLogRef.current, bossTotalE);
            hudLabelRef.current = formatRemainingHP(displayLogRef.current, bossTotalE, elapsed);

            if (hpRatioRef.current < 0.05 && hpRatioRef.current > 0 && !finalStrikeDoneRef.current) {
                finalStrikeDoneRef.current = true;
                whiteFlashRef.current = 1.0;
                if (!muteTTS) narrator.speakDynamic(narrator.getNextMechanicLine(scenario.ballType, scenario.ballName), 0.78, false);
            }

            // Update HUD strings (Optimization: V13.5 uses displayLogRef for visual consistency)
            const vDmgVal = displayLogRef.current;
            if (vDmgVal > -Infinity) {
                const vDmgStr = BM.format({ m: Math.pow(10, vDmgVal % 1), e: Math.floor(vDmgVal) });
                if (window._lastDmgStr !== vDmgStr) {
                    window._lastDmgStr = vDmgStr;
                    setHudTotalDmg(vDmgStr);
                }
            }

            // ── V16: Phase Calculation ─────────────────────────────────────────
            let currentPhase = 1;
            if (elapsed > 45) currentPhase = 3;
            else if (elapsed > 20) currentPhase = 2;

            // ── Rendu (V47 Fixed Professional Camera) ─────────────────────────
            renderer.clear(now, currentPhase);
            
            // Apply Camera Transform (Static Center Focus)
            const centerX = ARENA_X + ARENA_SIZE / 2;
            const centerY = ARENA_Y + ARENA_SIZE / 2;
            renderer.applyCamera(centerX, centerY, 1.0);

            // V37: Screen Shake REMOVED per user request
            shakeRef.current = 0;
            const shaking = false;
            
            // Phase 3 Climax (V16)
            if ((currentPhase === 3 || currentPhase === 2) && !destructionRef.current) {
                // Phase 2 Tension
                const vn = 0.15 + Math.sin(now * 0.05) * 0.05;
                renderer.drawVignette(vn, '120, 113, 108'); // Warm stone
            }
            
            // Quantum Wind-up (V13.3.1 Organic Tension)
            const qBall = balls.find(b => scenario.ballType === 'quantum');
            if (qBall && qBall._quantumHits >= 9) {
                // Jitter removed per user request
            }


            renderer.drawArena(ARENA_X, ARENA_Y, ARENA_SIZE);
            renderer.drawMagma(world.magmaPools);
            // V20 Spider Threads
            if (world.threads.length > 0) renderer.drawThreads(world.threads);
            // V21 Viral Aura
            if (scenario.ballType === 'viral') renderer.drawViralAura(boss, status.virusStacks);
            // V21 Prism Lasers
            if (world.lasers.length > 0) renderer.drawPrismLasers(boss, world.lasers);
            
            // Render Fragments et Spikes
            world.fragments.forEach(frag => {
                renderer.drawOutlinedText('💎', frag.x, frag.y, 20, '#38bdf8');
            });

            world.spikes.forEach(sp => {
                renderer.ctx.save();
                renderer.ctx.translate(sp.x, sp.y);
                renderer.ctx.rotate(sp.angle);
                renderer.ctx.beginPath();
                const h = 40 + 60 * sp.level;
                const baseWidth = 20; 
                renderer.ctx.moveTo(0, baseWidth);
                renderer.ctx.lineTo(h, 0);
                renderer.ctx.lineTo(0, -baseWidth);
                renderer.ctx.closePath();
                renderer.ctx.fillStyle = '#64748b'; 
                renderer.ctx.fill();
                renderer.ctx.strokeStyle = '#fff';
                renderer.ctx.lineWidth = 3;
                renderer.ctx.stroke();
                renderer.ctx.restore();
            });

            if (world.echoes && world.echoes.length > 0) {
                for (let e of world.echoes) {
                    renderer.drawOutlinedText('👻', e.x, e.y, 30, 'rgba(192, 132, 252, 0.5)');
                }
            }

            renderer.drawHPBar(ARENA_X, ARENA_Y + ARENA_SIZE + 24, ARENA_SIZE, hpRatioRef.current);

            // --- V15.1: ── RENDERING ──────────────────────────────────────────────
            // V21 Echo Ghosts
            if (world.echoGhosts.length > 0) renderer.drawEchoGhosts(world.echoGhosts);

            balls.forEach((ball, idx) => {
                // V19 Orbital Rings & Satellites
                if (ballCfg.abilities.includes('orbit')) {
                    // V36/V38/V49: true satellite math
                    // - Starts at exactly 3 satellites (120deg spacing)
                    // - Each real satellite interaction adds +1 satellite
                    // - Damage/hits are throttled per satellite so overlap cannot fake extra hits
                    const orbitR = ball.r * 1.9;
                    const orbitTime = elapsed * 1.9;
                    let satHitsThisFrame = 0;
                    const totalSatellites = Math.max(0, Math.floor(status.orbits));
                    const hitRange = boss.r + 15;
                    const maxSatellites = scenario.satelliteGrowthCap || 88;

                    // Cooldown decay for all tracked satellites
                    Object.keys(status.satelliteHitCooldowns).forEach((k) => {
                        status.satelliteHitCooldowns[k] -= dt;
                        if (status.satelliteHitCooldowns[k] <= 0) delete status.satelliteHitCooldowns[k];
                    });

                    for (let i = 0; i < totalSatellites; i++) {
                        const a = orbitTime + (i / Math.max(1, totalSatellites)) * Math.PI * 2;
                        const sx = ball.x + Math.cos(a) * orbitR;
                        const sy = ball.y + Math.sin(a) * orbitR;
                        
                        const dToBoss = Math.sqrt((sx - boss.x)**2 + (sy - boss.y)**2);
                        if (dToBoss < hitRange && !status.satelliteHitCooldowns[i]) {
                            satHitsThisFrame += 1;
                            const baseLinkLog = computeHitLog(damageBiasLog, ballCfg.id, scenario.growthType, elapsed, 0.45, scenario.growthFactor, bossTotalE);
                            dealDamage(baseLinkLog + Math.log10(0.45), '📡', '#60a5fa', null, 'ability');
                            effects.addParticle({ x: sx, y: sy, text: '✨', life: 0.3, scale: 1.5, color: '#60a5fa' });
                            status.satelliteHitCooldowns[i] = 0.18;
                        }
                    }
                    if (satHitsThisFrame > 0) {
                        status.orbits = Math.min(maxSatellites, status.orbits + satHitsThisFrame);
                    }
                    renderer.drawSatelliteSwarm(ball, status.orbits, orbitR);
                }
                // V21 Void Distortion
                if (scenario.ballType === 'void') renderer.drawVoidDistortion(ball);

                renderer.drawBall(ball, trails[idx], scenario.ballType, status.orbits);
                
                // Light, readable ability signatures (impressive but clear)
                if (ballCfg.abilities?.includes('fire')) {
                    renderer.ctx.save();
                    renderer.ctx.beginPath();
                    renderer.ctx.arc(ball.x, ball.y, ball.r + 10 + Math.sin(now * 0.01) * 4, 0, Math.PI * 2);
                    renderer.ctx.strokeStyle = 'rgba(249, 115, 22, 0.45)';
                    renderer.ctx.lineWidth = 2.5;
                    renderer.ctx.stroke();
                    renderer.ctx.restore();
                }
                if (ballCfg.abilities?.includes('water') || ballCfg.abilities?.includes('tidal')) {
                    renderer.ctx.save();
                    renderer.ctx.beginPath();
                    renderer.ctx.arc(ball.x, ball.y, ball.r + 12, 0, Math.PI * 2);
                    renderer.ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
                    renderer.ctx.setLineDash([8, 10]);
                    renderer.ctx.lineDashOffset = -now * 0.06;
                    renderer.ctx.lineWidth = 2;
                    renderer.ctx.stroke();
                    renderer.ctx.restore();
                }
                if (ballCfg.abilities?.includes('electric')) {
                    renderer.ctx.save();
                    renderer.ctx.beginPath();
                    renderer.ctx.moveTo(ball.x - ball.r * 1.2, ball.y);
                    renderer.ctx.lineTo(ball.x - ball.r * 0.2, ball.y - ball.r * 0.8);
                    renderer.ctx.lineTo(ball.x + ball.r * 0.25, ball.y - ball.r * 0.1);
                    renderer.ctx.lineTo(ball.x + ball.r * 1.0, ball.y - ball.r * 0.7);
                    renderer.ctx.strokeStyle = 'rgba(250, 204, 21, 0.55)';
                    renderer.ctx.lineWidth = 2;
                    renderer.ctx.stroke();
                    renderer.ctx.restore();
                }
                if (ballCfg.abilities?.includes('spike')) {
                    renderer.ctx.save();
                    renderer.ctx.translate(ball.x, ball.y);
                    renderer.ctx.rotate(now * 0.002);
                    renderer.ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
                    renderer.ctx.lineWidth = 2;
                    for (let i = 0; i < 4; i++) {
                        renderer.ctx.rotate(Math.PI / 2);
                        renderer.ctx.beginPath();
                        renderer.ctx.moveTo(ball.r * 0.9, 0);
                        renderer.ctx.lineTo(ball.r * 1.35, 0);
                        renderer.ctx.stroke();
                    }
                    renderer.ctx.restore();
                }
                if (scenario.ballType === 'spider' && status.webCount > 0) {
                    renderer.ctx.save();
                    renderer.ctx.strokeStyle = 'rgba(196, 181, 253, 0.45)';
                    renderer.ctx.lineWidth = 1.5;
                    const spokes = Math.min(12, 4 + Math.floor(status.webCount / 10));
                    for (let i = 0; i < spokes; i++) {
                        const a = (i / spokes) * Math.PI * 2 + now * 0.0015;
                        renderer.ctx.beginPath();
                        renderer.ctx.moveTo(ball.x, ball.y);
                        renderer.ctx.lineTo(ball.x + Math.cos(a) * (ball.r + 14), ball.y + Math.sin(a) * (ball.r + 14));
                        renderer.ctx.stroke();
                    }
                    renderer.ctx.restore();
                }
                if (ballCfg.abilities?.includes('prism')) {
                    renderer.ctx.save();
                    renderer.ctx.translate(ball.x, ball.y);
                    renderer.ctx.rotate(now * 0.0018);
                    const triR = ball.r + 9;
                    renderer.ctx.beginPath();
                    for (let i = 0; i < 3; i++) {
                        const a = -Math.PI / 2 + (i * Math.PI * 2) / 3;
                        const x = Math.cos(a) * triR;
                        const y = Math.sin(a) * triR;
                        if (i === 0) renderer.ctx.moveTo(x, y);
                        else renderer.ctx.lineTo(x, y);
                    }
                    renderer.ctx.closePath();
                    renderer.ctx.strokeStyle = 'rgba(244, 114, 182, 0.5)';
                    renderer.ctx.lineWidth = 2.2;
                    renderer.ctx.stroke();
                    renderer.ctx.restore();
                }
                if (scenario.ballType === 'viral' && status.virusStacks > 0) {
                    const aura = Math.min(0.55, status.virusStacks / 24);
                    renderer.ctx.save();
                    renderer.ctx.beginPath();
                    renderer.ctx.arc(ball.x, ball.y, ball.r + 16, 0, Math.PI * 2);
                    renderer.ctx.fillStyle = `rgba(34, 197, 94, ${aura})`;
                    renderer.ctx.fill();
                    renderer.ctx.restore();
                }

                // Effe spéciaux par type (Laser, Meteor, etc)
                if (scenario.ballType === 'laser') {
                    ball.spinMultiplier = 0.5; // V15.1: Slower spin
                    ball._laserAngle = (ball._laserAngle || 0) + dt * 3.5 * ball.spinMultiplier;
                    const dx = Math.cos(ball._laserAngle), dy = Math.sin(ball._laserAngle);
                    
                    // Ray-Cercle logic (Internal for damage)
                    const t = dx * (boss.x - ball.x) + dy * (boss.y - ball.y);
                    const px = ball.x + t * dx, py = ball.y + t * dy;
                    const distSq = (px - boss.x) ** 2 + (py - boss.y) ** 2;
                    
                    if (t > 0 && distSq < boss.r * boss.r) {
                        ball._laserHits = (ball._laserHits || 0) + dt;
                        if (Math.random() < 0.25) {
                            effects.addParticle({ x: px + rng.range(-15,15), y: py + rng.range(-15,15), text: '⚡', life: 0.35, scale: 0.9, color: '#06b6d4' });
                            const tickLog = computeHitLog(damageBiasLog, ballCfg.id, growthType, elapsed, 0.1, growthFactor, bossTotalE);
                            // V15.1/V32: x5.0 Damage for Laser
                            dealDamage(tickLog + Math.log10(5.0 + ball._laserHits * 4.0), null, '#06b6d4', null);
                        }
                    } else {
                        ball._laserHits = Math.max(0, (ball._laserHits || 0) - dt * 0.8);
                    }

                    // Draw the Beam (Visual only)
                    const laserW = 4 + Math.log10((ball._laserHits || 0) + 1) * 8;
                    renderer.ctx.save();
                    renderer.ctx.shadowBlur = laserW * 2;
                    renderer.ctx.shadowColor = 'rgba(6, 182, 212, 0.8)';
                    renderer.ctx.beginPath();
                    renderer.ctx.moveTo(ball.x, ball.y);
                    renderer.ctx.lineTo(ball.x + dx * 1200, ball.y + dy * 1200);
                    renderer.ctx.strokeStyle = `rgba(6, 182, 212, ${0.5 + Math.sin(now * 0.04) * 0.3})`;
                    renderer.ctx.lineWidth = laserW;
                    renderer.ctx.stroke();
                    renderer.ctx.restore();
                }

                if (ballCfg.abilities?.includes('meteor')) {
                    renderer.ctx.save();
                    renderer.ctx.beginPath();
                    renderer.ctx.arc(ball.x, ball.y, ball.r + 5 + Math.random() * 8, 0, Math.PI * 2);
                    renderer.ctx.shadowBlur = 20;
                    renderer.ctx.shadowColor = '#f97316';
                    renderer.ctx.fillStyle = 'rgba(249, 115, 22, 0.4)';
                    renderer.ctx.fill();
                    renderer.ctx.restore();
                }
            });

            // Status Boss Permanent Effects
            if (ballCfg.abilities?.includes('blackhole')) {
                renderer.ctx.save();
                renderer.ctx.beginPath();
                renderer.ctx.arc(boss.x, boss.y, boss.r + 30 + Math.sin(now * 0.01) * 15, 0, Math.PI * 2);
                renderer.ctx.strokeStyle = 'rgba(168, 85, 247, 0.7)';
                renderer.ctx.lineWidth = 8;
                renderer.ctx.setLineDash([15, 10]);
                renderer.ctx.lineDashOffset = -now * 0.05;
                renderer.ctx.stroke();
                renderer.ctx.restore();
            }

            effects.update(dt);
            effects.draw(renderer.ctx);
            
            renderer.restoreCamera(); // End world-space transform
            
            if (shaking) renderer.ctx.restore(); // Final shake restore

            // --- Screen-Space Overlays ---
            if (whiteFlashRef.current > 0.01) {
                renderer.ctx.fillStyle = `rgba(255, 255, 255, ${whiteFlashRef.current})`;
                renderer.ctx.fillRect(0, 0, W, H);
            }
            const curE = totalDmgERef.current;
            const hpRatio = hpRatioRef.current;
            const hudRemSec = hudRemainingRef.current;
            const isEmergency = hudRemSec <= 15;

            // Overtime announcement at 60s when boss is still alive.
            if (elapsed >= 60 && hpRatio > 0 && !isOvertimeRef.current) {
                isOvertimeRef.current = true;
                overtimeStartRef.current = elapsed;
                if (!muteTTS) narrator.speakDynamic(narrator.getLine('finish', scenario.ballName, scenario.bossEmoji), 0.95);
            }

            if (hpRatio <= 0 && !victoryTriggeredRef.current) {
                victoryTriggeredRef.current = true;
                if (hudRemSec > 0) {
                    if (!muteTTS) narrator.speakDynamic(narrator.getLine('win_early', scenario.ballName, scenario.bossEmoji), 1.0);
                } else {
                    if (!muteTTS) narrator.speakDynamic(narrator.getLine('win', scenario.ballName, scenario.bossEmoji), 1.0);
                }
            }

            // V48: Tactical Social Media Milestones
            if (!renderMode && isRunningRef.current && hpRatio > 0) {
                if (hpRatio < 0.75 && !narratorState.current.milestone75) {
                    narratorState.current.milestone75 = true;
                    if (!muteTTS) narrator.speakDynamic(narrator.getNextMechanicLine(scenario.ballType, scenario.ballName), 0.64, false);
                } else if (hpRatio < 0.25 && !narratorState.current.milestone25) {
                    narratorState.current.milestone25 = true;
                    if (!muteTTS) narrator.speakDynamic(narrator.getNextMechanicLine(scenario.ballType, scenario.ballName), 0.74, false);
                } else if (hpRatio < 0.10 && !narratorState.current.milestone10) {
                    narratorState.current.milestone10 = true;
                    if (!muteTTS) narrator.speakDynamic(narrator.getNextMechanicLine(scenario.ballType, scenario.ballName), 0.76, false);
                }
            }

            const timerText = `${Math.floor(hudRemSec)}.${Math.floor((hudRemSec % 1) * 100).toString().padStart(2, '0')}s`;
            if (!renderMode) {
                // V45.2: Sync React HUD at high-fidelity
                if (Math.abs(hudTimeLeft - hudRemainingRef.current) > 0.01) {
                    setHudTimeLeft(hudRemainingRef.current);
                }

                const contextStats = {};
                const abilities = ballCfg.abilities || [];
                if (world.spikes && world.spikes.length > 0) contextStats['Spikes'] = world.spikes.length;
                if (ballCfg.abilities?.includes('orbit') && status.orbits > 0) {
                    contextStats['Satellites'] = status.orbits;
                }
                if (world.threads && world.threads.length > 0) contextStats['Threads'] = world.threads.length;
                if (scenario.ballType === 'spider') {
                    contextStats['WEB'] = status.webCount;
                    if (status.webCount > 0) {
                        const webSampleLog = computeHitLog(
                            damageBiasLog,
                            ballCfg.id,
                            finalGrowthType,
                            elapsed,
                            0.6,
                            growthFactor,
                            bossTotalE
                        ) + Math.log10(Math.max(1, status.webCount * 0.7));
                        const se = Math.floor(webSampleLog);
                        const sm = Math.pow(10, webSampleLog - se);
                        contextStats['WEB DMG'] = BM.format(BM.normalize({ m: sm, e: se }));
                    }
                }
                if (abilities.includes('fire') && status.ignite > 0) {
                    contextStats['Burn'] = status.ignite.toFixed(1);
                }
                if ((abilities.includes('water') || abilities.includes('tidal')) && status.corrosion > 0) {
                    contextStats['Corrode'] = status.corrosion.toFixed(1);
                }
                if (abilities.includes('prism')) {
                    contextStats['Prism'] = `${status.prismCharge}/5`;
                }
                if (scenario.ballType === 'viral') {
                    contextStats['Virus'] = `${status.virusStacks}/18`;
                    if (status.virusDrainTimer > 0) {
                        contextStats['Drain'] = `${status.virusDrainTimer.toFixed(1)}s`;
                    }
                }
                if (abilities.includes('spike')) {
                    contextStats['Spike x'] = (balls[0]?._spikeMult || 1).toFixed(2);
                }
                if (scenario.ballType === 'quantum') {
                    contextStats['Quantum'] = `${balls[0]?._quantumHits || 0}/10`;
                }
                if (abilities.includes('dragonbreath')) {
                    contextStats['Dragon'] = `${balls[0]?._dragonCharge || 0}/5`;
                }
                if (scenario.ballType === 'echo') {
                    contextStats['Echoes'] = world.echoes.length;
                }
                if (world.parasiteStacks > 0) {
                    contextStats['Parasites'] = world.parasiteStacks;
                }
                if (abilities.includes('meteor') && balls[0]) {
                    const meteorSpeed = Math.sqrt((balls[0].vx || 0) ** 2 + (balls[0].vy || 0) ** 2);
                    contextStats['Meteor v'] = meteorSpeed.toFixed(0);
                }
                if (abilities.includes('laser') && balls[0]) {
                    contextStats['Laser'] = ((balls[0]._laserHits || 0) * 10).toFixed(0);
                }
                
                renderer.drawBottomStats(contextStats, "");
            } else {
                renderer.drawHUD(timerText, isEmergency);
            }
            
            // ── BOSS RENDERING ──
            const opMult = destructionRef.current ? Math.max(0, 1 - (destructionTimer / 1.5)) : 1;
            const displayRadius = destructionRef.current ? (boss.r * opMult) : boss.r;
            const opacity = opMult;

            let statusTint = null;
            if (status.freeze > 0) statusTint = `rgba(125, 211, 252, ${Math.min(0.6, status.freeze * 2)})`;
            else if (world.parasiteStacks > 0) statusTint = `rgba(74, 222, 128, ${Math.min(0.7, (world.parasiteStacks / 50))})`;

            if (opacity > 0) {
                const scrollingHP = formatRemainingHP(displayLogRef.current, bossTotalE);
                renderer.drawInfinityDisc(boss.x, boss.y, displayRadius, opacity, hitFlashRef.current, scrollingHP, scenario.bossLabel, hpRatio, statusTint);
            }

            // --- V15.1 Narrator & HUD Logic (English Only) ---

            // ── Victory / Defeat Sequence ─────────────────────────────────────
            if (hpRatio <= 0 && !destructionRef.current) {
                destructionRef.current = true;
                destructionTimer = 0;
                completionTimeRef.current = elapsed;
                if (timerFrozenRef.current === null) timerFrozenRef.current = elapsed;
                
                for (let i = 0; i < 40; i++) {
                    const ang = Math.random() * Math.PI * 2;
                    const spd = Math.random() * 250 + 50;
                    effects.addParticle({
                        x: boss.x + Math.cos(ang) * boss.r * 0.5,
                        y: boss.y + Math.sin(ang) * boss.r * 0.5,
                        vx: Math.cos(ang) * spd,
                        vy: Math.sin(ang) * spd,
                        text: rng.chance(0.5) ? '✨' : '💥',
                        life: rng.range(0.8, 1.8),
                        scale: rng.range(1.5, 3.5),
                    });
                }
            }
            if (elapsed >= (60 + (scenario.overtimeCapSec || 10)) && hpRatio > 0 && !destructionRef.current) {
                // No pre-defined winner: keep a strict hard cap and end as defeat if boss survives.
                if (!muteTTS) narrator.speakDynamic(narrator.getLine('lose', scenario.ballName, scenario.bossEmoji), 0.9);
                destructionRef.current = true;
                destructionTimer = 2.01;
            }

            // UI Updates
            hudRemainingRef.current = Math.max(0, 60 - elapsed);
            
            // Speed UI update (normalized to 1.0 = 375px/s)
            if (balls.length > 0) {
                const mainBall = balls[0];
                const spd = Math.sqrt(mainBall.vx**2 + mainBall.vy**2);
                const normSpd = spd / 375;
                setBallSpeed(normSpd);
            }
            // V26/V27: Sync HUD state refs that can't be read from JSX
            if (ballCfg?.abilities?.includes('arachnid_lattice') && world.threads) {
                setThreadCount(world.threads.length);
            }
            if (scenario.ballType === 'echo' && world.echoGhosts) {
                setEchoGhostCount(world.echoGhosts.length);
            }
            if (destructionRef.current) {
                destructionTimer += dt;
                // shakeRef.current += 1.5; 
                if (destructionTimer > 2.0) {
                    const result = hpRatioRef.current <= 0 ? 'victory' : 'defeat';
                    const solvedAt = completionTimeRef.current ?? elapsed;
                    setRealTTK(Number(solvedAt.toFixed(2)));
                    gameStateRef.current = result;
                    setGameState(result);
                }
            }

                if (gameStateRef.current === 'playing')
                    animRef.current = requestAnimationFrame(renderLoop);
            } catch (err) {
                console.error("[GameLoop] CRITICAL ERROR:", err);
                isRunningRef.current = false;
                setGameState('idle');
            }
        };

        animRef.current = requestAnimationFrame(renderLoop);
        return () => {
            isRunningRef.current = false;
            if (animRef.current) cancelAnimationFrame(animRef.current);
            narrator.cancel();
        };
    }, [gameState, scenario]);

    if (!scenario) return null;

    return (
        <div className="flex items-center justify-center min-h-screen bg-transparent w-full">
            <div
                className="relative shadow-2xl bg-[#E5D9C5] overflow-hidden"
                style={{ width: 'min(100vw, calc(100vh * 9 / 16))', height: 'min(100vh, calc(100vw * 16 / 9))', aspectRatio: '9/16' }}
            >
                {/* ── STYLISH FLOATING TITLE ── */}
                <div className="absolute top-[3%] left-0 w-full flex justify-center z-50 pointer-events-none">
                    <div className="bg-slate-900/90 backdrop-blur-md px-8 py-3 rounded-2xl border border-white/20 shadow-[0_20px_50px_rgba(0,0,0,0.3)] flex flex-col items-center gap-0.5">
                        <div className="flex items-center gap-3">
                            <span className="text-xl">{scenario.ballEmoji}</span>
                            <span className="text-sm font-black text-white/50 uppercase tracking-[0.4em] leading-none">VERSUS</span>
                            <span className="text-xl">{scenario.bossEmoji}</span>
                        </div>
                        <h1 className="text-2xl font-black text-white italic uppercase tracking-tighter leading-none">
                            {scenario.ballName} <span className="text-white/30 skew-x-[-15deg] mx-1">×</span> {scenario.bossLabel}
                        </h1>
                    </div>
                </div>

                <canvas ref={canvasRef} className="block w-full h-full" width={W} height={H} />

                {/* ── CLEAN HUD REMOVAL NOTATION ── */}
                {/* Ability-specific HUDs removed for aesthetic clarity as requested by user */}

                {/* ── TOTAL DESTRUCTION HUD — constrained, never overflows ── */}
                <div className="absolute top-[13%] right-[4%] flex flex-col items-end gap-0 z-50 pointer-events-none max-w-[42%]">
                    <p className="text-[9px] font-black text-slate-900/35 uppercase tracking-[0.35em] leading-none mb-0.5">TOTAL DESTRUCTION</p>
                    <p className="text-xl font-black text-slate-900 italic tracking-tight leading-none w-full text-right truncate drop-shadow-sm">
                        {hudTotalDmg}
                    </p>
                    {scenario && BALL_CONFIG[scenario.ballType]?.abilities?.includes('spike') && (
                        <>
                            <p className="text-[9px] font-black text-slate-900/35 uppercase tracking-[0.35em] leading-none mt-2 mb-0.5">SPIKE TICK (SUM)</p>
                            <p className="text-sm font-black text-slate-800 tabular-nums tracking-tight leading-none w-full text-right truncate drop-shadow-sm">
                                {hudSpikeDmg}
                            </p>
                        </>
                    )}
                </div>

                {/* V48: Timer Repositioned to Top */}
                <div className="absolute top-[12%] left-0 w-full flex justify-center z-50 pointer-events-none">
                    <div className={`
                        px-8 py-2.5 rounded-full backdrop-blur-2xl border-2 shadow-2xl transition-all duration-300
                        bg-white/25 border-white/35
                    `}>
                        <span className={`
                            text-4xl font-black italic tracking-tighter transition-colors
                            ${hudTimeLeft <= 15 ? 'text-red-500' : 'text-slate-900'}
                        `}>
                            {hudTimeLeft.toFixed(2)}s
                        </span>
                    </div>
                </div>

                {/* Narrator text subtitles removed intentionally (voice only). */}

                {/* CTA during match only — no end-screen popup (clean for Shorts export) */}
                <AnimatePresence>
                    {gameState === 'playing' && (
                        <motion.div 
                            key="cta-active"
                            initial={{ opacity: 0, y: 20 }}
                            animate={{ opacity: 0.9, y: 0 }}
                            exit={{ opacity: 0, y: 20 }}
                            className="absolute bottom-[11%] left-0 w-full flex justify-center pointer-events-none z-30"
                        >
                            <div className="bg-white/40 backdrop-blur-md px-6 py-3 rounded-full border border-white/30 shadow-lg">
                                <span className="font-black text-slate-800 uppercase tracking-widest text-[11px] antialiased drop-shadow-sm flex items-center gap-2">
                                    <span className="text-lg animate-bounce">💬</span> COMMENT WHO SHOULD FIGHT NEXT!
                                </span>
                            </div>
                        </motion.div>
                    )}
                </AnimatePresence>

                <AnimatePresence mode="wait">
                    {gameState === 'idle' && (
                        <motion.div key="idle" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                            className="absolute inset-0 bg-[#E5D9C5]/98 z-50 flex flex-col items-center justify-center p-8 text-center ring-inset ring-8 ring-white/10">
                            <div className="mb-6 relative">
                                <motion.div 
                                    animate={{ scale: [1, 1.15, 1], rotate: [0, 5, -5, 0] }} 
                                    transition={{ duration: 4, repeat: Infinity, ease: "easeInOut" }}
                                    className="text-8xl drop-shadow-2xl"
                                >
                                    {scenario.bossEmoji}
                                </motion.div>
                                <div className="absolute -bottom-2 -right-2 text-3xl">⚔️</div>
                            </div>
                            <h3 className="text-4xl font-black text-slate-900 mb-2 tracking-tighter italic uppercase leading-none drop-shadow-sm">
                                {scenario.bossLabel}<br />
                                <span className="text-2xl opacity-60">CHALLENGE</span>
                            </h3>
                            <div className="flex flex-col gap-1 mb-10">
                                <p className="text-slate-600 font-black tracking-[0.2em] text-[10px] uppercase italic">
                                    {scenario.ballEmoji} {scenario.ballName} <span className="text-slate-400">vs</span> {scenario.bossEmoji} {scenario.bossLabel}
                                </p>
                                <div className="h-px w-12 bg-slate-900/10 mx-auto my-2" />
                                <p className="text-slate-500 font-bold tracking-widest text-[9px] uppercase">
                                    60 SECONDS · TOTAL DESTRUCTION
                                </p>
                            </div>
                            <button onClick={startGame}
                                className="group relative w-full max-w-[260px] py-6 bg-slate-900 text-white font-black text-2xl rounded-2xl shadow-2xl overflow-hidden active:scale-95 transition-all">
                                <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/10 to-transparent -translate-x-full group-hover:translate-x-full transition-transform duration-700 ease-in-out" />
                                <span className="relative z-10 italic tracking-widest uppercase">INITIATE</span>
                            </button>
                        </motion.div>
                    )}
                </AnimatePresence>

                <div className="absolute bottom-[3%] left-0 right-0 flex flex-col items-center gap-1 opacity-40 pointer-events-none">
                    <div className="flex items-center gap-2">
                        <Target className="w-2.5 h-2.5 text-slate-500" />
                        <span className="text-[6px] font-black text-slate-500 uppercase tracking-[0.4em]">∫R(t)dt = bossHP · 9:16</span>
                    </div>
                    {gameState === 'playing' && (
                        <div className="bg-slate-900/10 px-3 py-1 rounded-full backdrop-blur-sm border border-slate-900/5">
                            <span className="text-[10px] font-black text-slate-900/60 uppercase tracking-widest">
                                VELOCITY: <span className="text-slate-900">{ballSpeed.toFixed(2)}</span>
                            </span>
                        </div>
                    )}
                    {debugMetrics && (
                        <div className="bg-slate-900/10 px-3 py-1 rounded-full backdrop-blur-sm border border-slate-900/5">
                            <span className="text-[10px] font-black text-slate-900/60 uppercase tracking-widest">
                                TTK EST/REAL: <span className="text-slate-900">{(scenario.estimatedTTK ?? 0).toFixed(2)}s / {(realTTK ?? 0).toFixed(2)}s</span>
                            </span>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
};

export default MathBallBattle;
