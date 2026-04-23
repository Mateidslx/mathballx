import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Eye, RefreshCcw, ShieldCheck, Timer, Trophy, Star, Target, Zap, Waves } from 'lucide-react';

/* ── HELPERS ────────────────────────────────────────────────────────── */
// Generate a sorted pool of 1000 puzzles for perfect difficulty scaling
const generatePuzzlePool = () => {
    const pool = [];
    for (let i = 0; i < 1000; i++) {
        const size = 3 + Math.floor(Math.random() * 7); // 3x3 to 9x9
        const total = size * size;
        const h = Math.floor(Math.random() * 360);
        const s = 60 + Math.floor(Math.random() * 20);
        const l = 40 + Math.floor(Math.random() * 20);
        const diff = 2.5 + Math.random() * 16; // Color offset

        // Score based on information theory: more cells + less difference = harder
        const difficultyScore = (total * 0.8) + ((20 - diff) * 2.5);

        pool.push({ size, h, s, l, diff, difficultyScore });
    }
    return pool.sort((a, b) => a.difficultyScore - b.difficultyScore);
};

const PUZZLE_POOL = generatePuzzlePool();

const ColorGrid = () => {
    /* ── STATE ────────────────────────────────────────────────────────── */
    const [level, setLevel] = useState(1);
    const [checkpoint, setCheckpoint] = useState(1);
    const [grid, setGrid] = useState([]);
    const [outlierIdx, setOutlierIdx] = useState(null);
    const [gameState, setGameState] = useState('idle'); // idle, playing, lost, boss
    const [score, setScore] = useState(0);
    const [streak, setStreak] = useState(0);
    const [timeLeft, setTimeLeft] = useState(5.0);
    const [combo, setCombo] = useState(0);
    const [showHint, setShowHint] = useState(false);
    const [feedback, setFeedback] = useState(null); // { text, type }
    const [successFlash, setSuccessFlash] = useState(false);

    const timerRef = useRef(null);

    const speak = useCallback((text) => {
        if ('speechSynthesis' in window) {
            window.speechSynthesis.cancel();
            const utterance = new SpeechSynthesisUtterance(text);
            utterance.rate = 1.2;
            utterance.pitch = 1.0;
            utterance.lang = 'en-US';
            window.speechSynthesis.speak(utterance);
        }
    }, []);

    const { renderMode, autoStart } = useMemo(() => {
        const params = new URLSearchParams(window.location.search);
        return {
            renderMode: params.get('render') === 'true',
            autoStart: params.get('autoStart') === 'true'
        };
    }, []);

    /* ── CORE LOGIC ───────────────────────────────────────────────────── */
    const generateLevel = useCallback((lvl) => {
        let size, h, s, l, diff;
        const totalPuzzles = PUZZLE_POOL.length;

        // BOSS LEVEL (Every 10 levels)
        if (lvl > 0 && lvl % 10 === 0) {
            setGameState('boss');
            size = 12; // Massive grid
            h = Math.floor(Math.random() * 360);
            s = 70; l = 50;
            diff = 3.5; // Very subtle
            speak("BOSS VISION TEST. INITIATE.");
        } else {
            // Target the pool based on progression (1-20 levels)
            // Spike chance for high tension
            const spike = Math.random() > 0.7;
            const progress = (lvl / 20);
            let poolIdx = Math.floor(progress * totalPuzzles);
            if (spike) poolIdx = Math.min(totalPuzzles - 1, poolIdx + 150);

            ({ size, h, s, l, diff } = PUZZLE_POOL[poolIdx]);
            if (gameState === 'boss') setGameState('playing');
        }

        const totalCells = size * size;
        const outlierIdx = Math.floor(Math.random() * totalCells);

        // Rule shifts based on level
        const rule = lvl > 20 ? 'border' : (lvl > 10 ? 'shadow' : 'hue');

        const newGrid = Array(totalCells).fill(null).map((_, idx) => {
            const isTarget = idx === outlierIdx;
            if (rule === 'hue') {
                const finalL = isTarget ? (l > 50 ? l - diff : l + diff) : l;
                return { color: `hsl(${h}, ${s}%, ${finalL}%)`, shadow: 'none', border: 'transparent' };
            } else if (rule === 'shadow') {
                return {
                    color: `hsl(${h}, ${s}%, ${l}%)`,
                    shadow: isTarget ? `inset 0 0 ${diff * 2.5}px rgba(0,0,0,0.35)` : 'none',
                    border: 'transparent'
                };
            } else {
                return {
                    color: `hsl(${h}, ${s}%, ${l}%)`,
                    border: isTarget ? `rgba(255,255,255,${0.1 + diff / 15})` : 'transparent'
                };
            }
        });

        setGrid(newGrid);
        setOutlierIdx(outlierIdx);
        setShowHint(false);

        // Adaptive Timer: Slower growth after lvl 10
        const baseTime = (lvl % 10 === 0) ? 10.0 : (4 + Math.floor(lvl / 4));
        setTimeLeft(baseTime);
    }, [gameState]);

    // Precise Game Loop
    useEffect(() => {
        if (gameState !== 'playing' && gameState !== 'boss') return;

        const startTime = Date.now();
        const duration = timeLeft * 1000;

        timerRef.current = setInterval(() => {
            const elapsed = Date.now() - startTime;
            const remaining = Math.max(0, (duration - elapsed) / 1000);
            setTimeLeft(remaining);

            // Subtle hint after 3.8s
            if (remaining < (duration / 1000) - 3.8) setShowHint(true);

            if (remaining <= 0) {
                clearInterval(timerRef.current);
                setGameState('lost');
                speak("Vision timeout.");
            }
        }, 50);

        return () => clearInterval(timerRef.current);
    }, [gameState, level]);

    const handleCellClick = (idx) => {
        if (gameState !== 'playing' && gameState !== 'boss') return;

        const size = Math.floor(Math.sqrt(grid.length));
        const row = Math.floor(idx / size), col = idx % size;
        const tRow = Math.floor(outlierIdx / size), tCol = outlierIdx % size;
        const dist = Math.abs(row - tRow) + Math.abs(col - tCol);

        if (idx === outlierIdx) {
            // SUCCESS
            setStreak(prev => prev + 1);
            setCombo(prev => prev + 1);
            const comboBonus = 1 + (combo * 0.25);
            const streakBonus = streak * 150;
            setScore(prev => prev + Math.floor(250 * level * comboBonus + streakBonus));

            setSuccessFlash(true);
            setTimeout(() => setSuccessFlash(false), 500);

            if (level % 5 === 0) {
                setCheckpoint(level + 1);
                setFeedback({ text: "CHECKPOINT!", type: "info" });
            } else {
                setFeedback({ text: "PERFECT!", type: "success" });
            }

            const nextLvl = level + 1;
            setLevel(nextLvl);
            generateLevel(nextLvl);
        } else if (dist === 1) {
            // NEAR MISS
            setScore(prev => prev + 50);
            setFeedback({ text: "ALMOST!", type: "near" });
            speak("So close.");
            setTimeLeft(prev => Math.max(0.5, prev - 0.8));
        } else {
            // FAILURE
            setGameState('lost');
            setCombo(0);
            setStreak(0);
            speak("Vision failure.");
        }

        setTimeout(() => setFeedback(null), 850);
    };

    const startNewGame = (fromCheckpoint = false) => {
        const targetLvl = fromCheckpoint ? checkpoint : 1;
        setLevel(targetLvl);
        if (!fromCheckpoint) { setScore(0); setCheckpoint(1); setStreak(0); }
        setCombo(0);
        setGameState('playing');
        generateLevel(targetLvl);
    };

    const gridSize = Math.floor(Math.sqrt(grid.length)) || 2;

    return (
        <div className="flex flex-col items-center justify-center p-4 min-h-screen bg-slate-900/5 backdrop-blur-3xl">
            <div className="relative w-[360px] h-[640px] border-[16px] border-slate-950 rounded-[5rem] overflow-hidden shadow-2xl bg-[#F2EDE4] flex flex-col pt-12">

                {/* Viral Hook */}
                {!renderMode && (
                    <div className="absolute top-14 left-0 right-0 z-30 flex flex-col items-center pointer-events-none">
                        <motion.div
                            initial={{ y: -60 }} animate={{ y: 0 }}
                            className="bg-slate-900 text-white px-8 py-2 rounded-full shadow-sm text-[10px] font-black uppercase tracking-[0.3em] border-2 border-white italic"
                        >
                            99% FAIL THIS TEST
                        </motion.div>
                    </div>
                )}

                {/* HUD */}
                <div className="pt-10 pb-4 px-8 z-10">
                    <div className="flex justify-between items-end mb-4">
                        <div className="text-left">
                            <span className="text-[9px] font-black text-slate-400 uppercase tracking-widest block mb-1">OPTIC.MK</span>
                            <div className="flex items-center gap-2">
                                <span className="text-3xl font-black text-slate-900 italic">MK.{level}</span>
                                <div className="h-4 w-20 bg-slate-200 rounded-full overflow-hidden border border-slate-300">
                                    <motion.div className="h-full bg-slate-900" animate={{ width: `${Math.min(100, (level / 20) * 100)}%` }} />
                                </div>
                            </div>
                        </div>
                        <div className="text-right">
                            <span className="text-[9px] font-black text-slate-400 uppercase tracking-widest block mb-1">STREAK</span>
                            <div className="flex items-center justify-end gap-1">
                                <Star className={`w-4 h-4 ${streak > 0 ? 'text-amber-500 fill-amber-500' : 'text-slate-300'}`} />
                                <span className="text-2xl font-black text-slate-900 tracking-tight">{streak}</span>
                            </div>
                        </div>
                    </div>

                    <div className="flex gap-2">
                        <div className="flex-1 bg-white p-3 rounded-2xl border border-slate-200 shadow-sm flex items-center justify-between">
                            <Timer className={`w-5 h-5 ${timeLeft < 2 ? 'text-red-500 animate-pulse' : 'text-slate-400'}`} />
                            <span className={`font-black text-xl italic ${timeLeft < 2 ? 'text-red-500' : 'text-slate-900'}`}>
                                {timeLeft.toFixed(1)}s
                            </span>
                        </div>
                        {score > 0 && (
                            <div className="bg-slate-900 text-white px-4 flex flex-col justify-center rounded-2xl">
                                <span className="text-[8px] font-black opacity-50 uppercase leading-none">SCORE</span>
                                <span className="text-sm font-black text-white/90 tracking-tight">{score.toLocaleString()}</span>
                            </div>
                        )}
                    </div>
                </div>

                {/* Main Grid Area */}
                <div className="flex-1 flex items-center justify-center p-2 relative bg-slate-100/50">
                    <AnimatePresence mode="wait">
                        <motion.div
                            key={level}
                            initial={{ scale: 0.8, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            exit={{ scale: 1.1, opacity: 0 }}
                            className={`grid w-full aspect-square bg-slate-900/5 p-2 rounded-2xl border border-slate-950/5 shadow-sm relative`}
                            style={{
                                gridTemplateColumns: `repeat(${gridSize}, 1fr)`,
                                gap: gridSize > 8 ? '2px' : '4px'
                            }}
                        >
                            {grid.map((cell, idx) => (
                                <motion.button
                                    key={`${level}-${idx}`}
                                    whileTap={{ scale: 0.9 }}
                                    onClick={() => handleCellClick(idx)}
                                    className="rounded-md w-full h-full border transition-all duration-300"
                                    style={{
                                        backgroundColor: cell.color,
                                        boxShadow: cell.shadow,
                                        borderColor: cell.border === 'transparent' ? 'rgba(255,255,255,0.05)' : cell.border
                                    }}
                                    animate={{
                                        scale: (idx === outlierIdx && showHint) ? [1, 1.1, 1] : 1,
                                    }}
                                    transition={{ repeat: (idx === outlierIdx && showHint) ? Infinity : 0, duration: 1.0 }}
                                />
                            ))}
                        </motion.div>
                    </AnimatePresence>

                    {/* Feedback Text */}
                    <AnimatePresence>
                        {feedback && (
                            <motion.div
                                initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: -120 }} exit={{ opacity: 0 }}
                                className={`absolute z-40 font-black text-4xl italic tracking-tighter ${feedback.type === 'success' ? 'text-green-500' : feedback.type === 'near' ? 'text-amber-500' : 'text-blue-500'
                                    }`}
                                style={{ textShadow: '0 8px 15px rgba(0,0,0,0.2)' }}
                            >
                                {feedback.text}
                            </motion.div>
                        )}
                    </AnimatePresence>
                </div>

                {/* Success Flash Effect */}
                <div className="absolute inset-0 pointer-events-none z-20 flex items-center justify-center">
                    <AnimatePresence>
                        {successFlash && (
                            <motion.div
                                initial={{ scale: 0, opacity: 0.6 }}
                                animate={{ scale: 6, opacity: 0 }}
                                exit={{ opacity: 0 }}
                                transition={{ duration: 0.5 }}
                                className="w-20 h-20 bg-white rounded-full shadow-[0_0_50px_white]"
                            />
                        )}
                    </AnimatePresence>
                </div>

                {/* Overlays */}
                <AnimatePresence>
                    {gameState === 'idle' && (
                        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                            className="absolute inset-0 bg-[#F2EDE4]/98 z-50 flex flex-col items-center justify-center p-12 text-center backdrop-blur-xl">
                            <div className="mb-8 p-10 bg-slate-900/5 rounded-full border border-slate-900/10 shadow-sm">
                                <Target className="w-16 h-16 text-slate-900 animate-pulse" />
                            </div>
                            <h3 className="text-4xl font-black text-slate-900 mb-2 tracking-tighter italic uppercase leading-tight">ONLY GENIUS<br /><span className="text-slate-400">REACH LEVEL 20</span></h3>
                            <button onClick={() => startNewGame()} className="w-full mt-8 py-6 bg-slate-900 text-white font-black text-2xl rounded-full shadow-2xl uppercase italic border-b-8 border-black active:border-b-0 active:translate-y-2">
                                INITIATE SCAN
                            </button>
                        </motion.div>
                    )}
                    {gameState === 'boss' && (
                        <motion.div initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }}
                            className="absolute inset-0 pointer-events-none z-50 flex flex-col items-center justify-center p-12 text-center bg-amber-500/10 backdrop-blur-sm">
                            <h2 className="text-6xl font-black text-amber-500 italic uppercase tracking-tighter animate-bounce stroke-black">BOSS LEVEL</h2>
                        </motion.div>
                    )}
                    {gameState === 'lost' && (
                        <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
                            className="absolute inset-0 z-50 flex flex-col items-center justify-center p-10 text-center backdrop-blur-3xl bg-[#F2EDE4]/90 text-slate-900">
                            <h2 className="text-8xl font-black italic tracking-tighter mb-2 uppercase leading-none">FAIL</h2>
                            <p className="text-slate-400 font-bold tracking-[0.4em] text-[10px] mb-12 uppercase italic px-4 py-1 bg-slate-900/5 rounded-full">LEVEL {level} • RANK: ROOKIE</p>

                            <div className="flex flex-col gap-4 w-full">
                                {checkpoint > 1 && (
                                    <button onClick={() => startNewGame(true)} className="w-full py-6 bg-slate-900 text-white font-black text-xl rounded-full shadow-2xl uppercase italic border-b-8 border-black">
                                        RESTART LEVEL {checkpoint}
                                    </button>
                                )}
                                <button onClick={() => startNewGame(false)} className="w-full py-4 bg-transparent text-slate-400 font-black text-sm rounded-full uppercase italic hover:text-slate-900 transition-colors">
                                    <RefreshCcw className="inline-block w-4 h-4 mr-2" />
                                    START FROM SCRATCH
                                </button>
                            </div>
                        </motion.div>
                    )}
                </AnimatePresence>
            </div>

            {/* Sub-Footer */}
            <div className="mt-8 flex items-center gap-4 opacity-40">
                <ShieldCheck className="w-4 h-4 text-blue-500" />
                <span className="text-[10px] font-black text-slate-500 uppercase tracking-widest leading-none">Optic-v9.5 Production Suite</span>
            </div>
        </div>
    );
};

export default ColorGrid;
