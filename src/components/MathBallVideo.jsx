import React, { useState, useEffect, useRef } from 'react';
import { Target } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { SeededRNG, BigMath as BM } from './MathBallBattle/engineUtils';
import { PhysicsEngine } from './MathBallBattle/physicsEngine';
import { EffectsEngine } from './MathBallBattle/effectsEngine';
import { Renderer } from './MathBallBattle/renderer';

/** ──────── BALL CONFIG WITH EMOJIS ──────── */
const BALL_CONFIG = {
    fire: { emoji: '🔥', name: 'FIRE BALL', color: '#ef4444' },
    water: { emoji: '🌊', name: 'WATER BALL', color: '#3b82f6' },
    electric: { emoji: '⚡', name: 'ELECTRIC BALL', color: '#facc15' },
    ice: { emoji: '❄️', name: 'ICE BALL', color: '#7dd3fc' },
    wind: { emoji: '🌪️', name: 'WIND BALL', color: '#a8a29e' },
    gravity: { emoji: '🪐', name: 'GRAVITY BALL', color: '#818cf8' },
    bomb: { emoji: '💣', name: 'BOMB BALL', color: '#f97316' },
    mind: { emoji: '🧠', name: 'MIND BALL', color: '#c084fc' },
    chain: { emoji: '🔗', name: 'CHAIN BALL', color: '#94a3b8' },
    lucky: { emoji: '🍀', name: 'LUCKY BALL', color: '#4ade80' },
    speed: { emoji: '💨', name: 'SPEED BALL', color: '#e2e8f0' },
    factorial: { emoji: '❗', name: 'FACTORIAL BALL', color: '#fb923c' },
    fibonacci: { emoji: '🌀', name: 'FIBONACCI BALL', color: '#34d399' },
    exponential: { emoji: '📈', name: 'EXPONENTIAL BALL', color: '#60a5fa' },
};

/** ──────── BOSS CONFIG WITH SYMBOLS ──────── */
const BOSS_TYPES = [
    { label: 'GOOGOL', symbol: '💯', emoji: '💯', hp: { m: 1, e: 100 } },
    { label: '10^500', symbol: '🌌', emoji: '🌌', hp: { m: 1, e: 500 } },
    { label: '10^1000', symbol: '🪐', emoji: '🪐', hp: { m: 1, e: 1000 } },
    { label: '10^5000', symbol: '💠', emoji: '💠', hp: { m: 1, e: 5000 } },
    { label: '10^10000', symbol: '🕳️', emoji: '🕳️', hp: { m: 1, e: 10000 } },
    { label: 'GOOGOLPLEX', symbol: '♾️', emoji: '♾️', hp: { m: 1, e: 100000 } },
    { label: 'OMEGA', symbol: 'Ω', emoji: 'Ω', hp: { m: 9.9, e: 999999 } },
    { label: 'ABSOLUTE', symbol: '🌟', emoji: '🌟', hp: { m: 5, e: 50000 } },
];

function generateScenario(id, forceBall = null, forceBoss = null) {
    const rng = new SeededRNG(id);
    const types = Object.keys(BALL_CONFIG);
    let ballType = (forceBall && BALL_CONFIG[forceBall]) ? forceBall : types[rng.nextInt(types.length)];

    const cfg = BALL_CONFIG[ballType];
    let boss = forceBoss ? BOSS_TYPES.find(b => b.label === forceBoss) : null;
    if (!boss) boss = BOSS_TYPES[rng.nextInt(BOSS_TYPES.length)];

    return {
        id, ballType, ballName: cfg.name, ballEmoji: cfg.emoji, ballBaseColor: cfg.color,
        ballColor: `hsl(${rng.nextInt(360)}, 70%, 60%)`,
        bossHP: { ...boss.hp }, bossLabel: boss.label, bossEmoji: boss.emoji, bossSymbol: boss.symbol,
        ballVx: rng.range(6.5, 9.5), ballVy: rng.range(5.5, 8.5),
        duration: 60,
    };
}

const MathBallVideo = () => {
    const canvasRef = useRef(null);
    const animRef = useRef(null);
    const [gameState, setGameState] = useState('playing');
    const gameStateRef = useRef('playing');

    const W = 1080, H = 1920;

    // REDDIT STYLE STACKED CONSTANTS
    const ARENA_SIZE = 1040;
    const ARENA_X = (W - ARENA_SIZE) / 2;
    const ARENA_Y = (H - ARENA_SIZE) / 2 - 40;

    const shakeRef = useRef(0);
    const totalDamageRef = useRef({ m: 0, e: 0 });
    const startTimeRef = useRef(0);
    const hpRatioRef = useRef(1);
    const hitFlashRef = useRef(0);
    const hudLabelRef = useRef('∞');
    const hudRemainingRef = useRef(60);
    const bossFloatTextRef = useRef('');
    const bossFloatColorRef = useRef('#ef4444');
    const destructionRef = useRef(false);
    const timeScaleRef = useRef(1.0);

    const [scenario, setScenario] = useState(null);

    useEffect(() => {
        const params = new URLSearchParams(window.location.search);
        const sid = params.get('scenario');
        const forceBall = params.get('forceBall');
        const forceBoss = params.get('forceBoss');
        const sidNum = sid ? parseInt(sid) : Math.floor(Math.random() * 1000000);
        const sc = generateScenario(sidNum, forceBall, forceBoss);
        setScenario(sc);
        hudLabelRef.current = sc.bossLabel;
        startTimeRef.current = performance.now();
    }, []);

    useEffect(() => {
        if (!scenario) return;
        const canvas = canvasRef.current;
        if (!canvas) return;
        canvas.width = W; canvas.height = H;

        const physics = new PhysicsEngine(W, H, ARENA_SIZE, ARENA_X, ARENA_Y);
        const effects = new EffectsEngine();
        const renderer = new Renderer(canvas);

        const ballCfg = BALL_CONFIG[scenario.ballType];
        const balls = [{
            x: ARENA_X + 200, y: ARENA_Y + 200,
            vx: scenario.ballVx * 130,
            vy: scenario.ballVy * 130,
            r: 65, mass: 1,
            color: ballCfg.color,
            outlineColor: '#fff',
            emoji: scenario.ballEmoji,
        }];
        const trails = [[]];

        const boss = {
            x: ARENA_X + ARENA_SIZE / 2, y: ARENA_Y + ARENA_SIZE / 2,
            vx: 150, vy: 110,
            r: 210, mass: 10,
        };
        const BOSS_BASE_R = boss.r;
        const maxHP = { ...scenario.bossHP };
        let currentHP = { ...maxHP };
        let lastTime = performance.now();
        let destructionTimer = 0;

        /** 
         * ──────── STABILIZED DAMAGE ENGINE ──────── 
         * Target: ~100 significant hits to win in 60s
         */
        const targetHits = 100;
        const baseDmg = BM.div(maxHP, { m: targetHits, e: 0 });

        const dealDamage = (dmg, floatLabel, floatColor) => {
            currentHP = BM.sub(currentHP, dmg);
            totalDamageRef.current = BM.add(totalDamageRef.current, dmg);
            if (floatLabel) {
                bossFloatTextRef.current = floatLabel;
                bossFloatColorRef.current = floatColor || '#ef4444';
            }
            hitFlashRef.current = 0.8;
        };

        const renderLoop = (now) => {
            const elapsed = (performance.now() - startTimeRef.current) / 1000;
            const remaining = Math.max(0, 60 - elapsed);
            hudRemainingRef.current = remaining;

            const timerText = `${Math.floor(remaining)}.${Math.floor((remaining % 1) * 100).toString().padStart(2, '0')}s`;

            if (gameStateRef.current === 'won' || gameStateRef.current === 'lost') {
                renderer.clear(elapsed);
                renderer.drawArena(ARENA_X, ARENA_Y, ARENA_SIZE);
                renderer.drawHPBar(ARENA_X, ARENA_Y + ARENA_SIZE + 20, ARENA_SIZE, hpRatioRef.current);

                const endTitle = `Can the ${scenario.ballEmoji} ${scenario.ballName} destroy ${scenario.bossSymbol}?`;
                renderer.drawHUD(endTitle, "0.00s", true);

                renderer.drawOutlinedText(`TOTAL DAMAGE: ${BM.format(totalDamageRef.current)}`, W / 2, H * 0.94, 55, '#1e293b', '#fff', 6);
                animRef.current = requestAnimationFrame(renderLoop);
                return;
            }

            let rawDt = Math.min((now - lastTime) / 1000, 0.05);
            lastTime = now;

            // Climax slow motion
            if (hpRatioRef.current < 0.06 || remaining < 2.5) {
                timeScaleRef.current = Math.max(0.1, timeScaleRef.current - rawDt * 1.5);
            }
            let dt = rawDt * timeScaleRef.current;

            // Dynamic scaling based on time and physical intensity
            const intensity = 0.2 + (elapsed / 60) * 1.8; // 0.2x start -> 2.0x end

            physics.updateEntity(boss, dt);
            balls.forEach((ball, idx) => {
                physics.updateEntity(ball, dt);
                trails[idx].unshift({ x: ball.x, y: ball.y });
                if (trails[idx].length > 25) trails[idx].pop();

                const col = physics.checkCollision(ball, boss);
                if (col.hit) {
                    const speed = Math.sqrt(ball.vx ** 2 + ball.vy ** 2);
                    const speedMult = 0.5 + speed / 800;
                    const rng = 0.5 + Math.random() * 1.0; // Wider range for more realistic variation

                    let dmg = BM.mult(baseDmg, intensity * speedMult * rng);
                    dealDamage(dmg, null, ballCfg.color); // Remove floating damage text
                    shakeRef.current += Math.min(dmg.e * 0.15 + 8, 30);
                    effects.addShockwave({ x: col.impactX, y: col.impactY, r: 120, life: 0.4 });
                }
            });

            const hpDiv = BM.div(currentHP, maxHP);
            let ratio = 0;
            if (hpDiv.e > -6) {
                // Standard linear ratio for display
                ratio = Math.max(0, Math.min(1, hpDiv.m * Math.pow(10, hpDiv.e)));
            } else if (hpDiv.m > 0) {
                // If HP is very small but not 0, show a sliver to prevent "0HP" confusion
                ratio = 0.0005;
            }

            hpRatioRef.current = ratio;
            hudLabelRef.current = BM.hpLabel(currentHP);
            boss.r = Math.max(BOSS_BASE_R * (0.6 + ratio * 0.4), 160);

            // Rendering
            renderer.clear(elapsed);
            const shaking = shakeRef.current > 0.5;
            if (shaking) {
                renderer.ctx.save();
                renderer.ctx.translate((Math.random() - 0.5) * shakeRef.current, (Math.random() - 0.5) * shakeRef.current);
                shakeRef.current *= 0.88;
            }

            if (remaining < 15) {
                // Only timer becomes red, no vignette or shaking
            }

            renderer.drawArena(ARENA_X, ARENA_Y, ARENA_SIZE);
            renderer.drawHPBar(ARENA_X, ARENA_Y + ARENA_SIZE + 20, ARENA_SIZE, hpRatioRef.current);

            balls.forEach((ball, idx) => renderer.drawBall(ball, trails[idx], scenario.ballType));
            effects.update(dt);
            effects.draw(renderer.ctx);

            if (shaking) renderer.ctx.restore();

            // HUD with Emoji Hook: "Can the 🌊 Water Ball destroy Ω Omega?"
            const headerTitle = `Can the ${scenario.ballEmoji} ${scenario.ballName} destroy ${scenario.bossSymbol}?`;
            renderer.drawHUD(headerTitle, timerText, remaining < 15);

            const opacity = destructionRef.current ? Math.max(0, 1 - destructionTimer * 3) : 1;
            const displayRadius = destructionRef.current ? boss.r * Math.max(0, 1 - destructionTimer * 2) : boss.r;
            if (opacity > 0) {
                renderer.drawInfinityDisc(boss.x, boss.y, displayRadius, opacity, hitFlashRef.current, hudLabelRef.current, scenario.bossEmoji, hpRatioRef.current);
            }

            if (bossFloatTextRef.current && hitFlashRef.current > 0.05) {
                renderer.drawOutlinedText(bossFloatTextRef.current, boss.x, boss.y - boss.r - 40, 60, bossFloatColorRef.current, '#fff', 6);
            }

            renderer.drawOutlinedText(`TOTAL DAMAGE: ${BM.format(totalDamageRef.current)}`, W / 2, H * 0.94, 55, '#1e293b', '#fff', 6);

            hitFlashRef.current = Math.max(0, hitFlashRef.current - dt * 4);

            if (ratio <= 0) {
                if (!destructionRef.current) { destructionRef.current = true; shakeRef.current = 100; effects.addShockwave({ x: boss.x, y: boss.y, r: 1000, life: 2.5 }); }
                destructionTimer += dt;
                if (destructionTimer > 1.8) { gameStateRef.current = 'won'; setGameState('won'); }
            } else if (remaining <= 0) {
                gameStateRef.current = 'lost'; setGameState('lost');
            }

            animRef.current = requestAnimationFrame(renderLoop);
        };

        animRef.current = requestAnimationFrame(renderLoop);
        return () => cancelAnimationFrame(animRef.current);
    }, [scenario]);

    if (!scenario) return null;

    return (
        <div className="fixed inset-0 bg-[#F2EDE4] overflow-hidden select-none">
            <canvas ref={canvasRef} className="w-full h-full object-cover" width={W} height={H} />

            <AnimatePresence>
                {gameState === 'won' && (
                    <motion.div
                        initial={{ opacity: 0, scale: 2 }}
                        animate={{ opacity: 1, scale: 1 }}
                        className="absolute inset-0 flex flex-col items-center justify-center bg-black/50 backdrop-blur-[12px] z-50 text-center px-10"
                    >
                        <motion.h2
                            initial={{ y: 200, scale: 0.5 }}
                            animate={{ y: 0, scale: 1, rotate: [-2, 2, -1, 1, 0] }}
                            className="text-[25rem] font-black italic tracking-tighter text-white drop-shadow-[0_50px_150px_rgba(0,0,0,1)] uppercase leading-none"
                        >
                            Victory
                        </motion.h2>
                        <motion.div animate={{ scale: [1, 1.5, 1], y: [0, -40, 0] }} transition={{ repeat: Infinity, duration: 2 }} className="text-[20rem] mt-20">👑</motion.div>
                    </motion.div>
                )}
                {gameState === 'lost' && (
                    <motion.div
                        initial={{ opacity: 0, scale: 0.5 }}
                        animate={{ opacity: 1, scale: 1 }}
                        className="absolute inset-0 flex flex-col items-center justify-center bg-black/70 backdrop-blur-[12px] z-50 text-center px-10"
                    >
                        <motion.h2
                            animate={{ scale: [1, 1.05, 1] }}
                            transition={{ repeat: Infinity, duration: 4 }}
                            className="text-[25rem] font-black italic tracking-tighter text-white drop-shadow-[0_50px_150px_rgba(0,0,0,1)] uppercase leading-none"
                        >
                            Defeat
                        </motion.h2>
                        <div className="text-[20rem] mt-20">💀</div>
                    </motion.div>
                )}
            </AnimatePresence>

            <div className="absolute top-8 left-0 right-0 flex justify-center items-center gap-4 opacity-0 pointer-events-none">
                <Target className="w-5 h-5 text-slate-400" />
                <span className="text-lg font-bold text-slate-400 uppercase tracking-[0.8em]">PRODUCTION · 60FPS</span>
            </div>
        </div>
    );
};

export default MathBallVideo;
