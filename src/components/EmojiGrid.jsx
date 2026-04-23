import React, { useState, useEffect, useCallback, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Search, Zap, RefreshCcw, Volume2, Target, Timer, Star, Play } from 'lucide-react';

/* ── HELPERS ────────────────────────────────────────────────────────── */
const TRICKY_PAIRS = [
    ["🙂", "🙃"], ["😀", "😃"], ["😄", "😁"], ["😆", "😅"], ["😺", "😸"], ["😹", "😺"], ["🐶", "🐕"], ["🐕", "🐩"], ["🐱", "🐈"], ["🐈", "🐈⬛"], ["🐻", "🐻‍❄️"], ["🐼", "🐻"], ["🐯", "🐅"], ["🐔", "🐓"], ["🐤", "🐥"], ["🦆", "🦢"], ["🦉", "🦅"], ["🐟", "🐠"], ["🐬", "🐳"], ["🐳", "🐋"],
    ["🍎", "🍏"], ["🍑", "🍑"], ["🍒", "🍓"], ["🍋", "🍋‍🟩"], ["🍉", "🍈"], ["🍇", "🫐"], ["🥭", "🍑"], ["🥝", "🍏"], ["🍞", "🥖"], ["🥐", "🥖"],
    ["🌕", "🌖"], ["🌗", "🌘"], ["🌑", "🌚"], ["⭐", "🌟"], ["🌤", "⛅"], ["☀️", "🌤"], ["🌧", "🌦"], ["⚡", "🌩"], ["🔥", "❤️‍🔥"], ["❄️", "☃️"],
    ["❤️", "💖"], ["💙", "🩵"], ["💚", "💙"], ["💛", "🧡"], ["💜", "💙"], ["🤍", "🩶"], ["🖤", "🤍"], ["💔", "❤️"], ["❤️‍🔥", "❤️"], ["❤️‍🩹", "❤️"],
    ["⚫", "🔵"], ["🔵", "🟣"], ["🟢", "🟩"], ["🟨", "🟡"], ["🔺", "🔻"], ["🔶", "🔸"], ["🔷", "🔹"], ["⬛", "◼️"], ["⬜", "◻️"], ["🔳", "⬜"],
    ["🧢", "🎩"], ["🎓", "🧢"], ["👟", "🥾"], ["🥾", "👞"], ["👞", "👟"], ["🧤", "🧣"], ["🧥", "👕"], ["👕", "👔"], ["👗", "👚"], ["👒", "🎩"],
    ["🚗", "🚙"], ["🚙", "🚘"], ["🚕", "🚖"], ["🚓", "🚔"], ["🚚", "🚛"], ["🚲", "🚴"], ["🚀", "🛸"], ["✈️", "🛫"], ["🚁", "🚁"], ["⛵", "🚤"],
    ["📱", "📲"], ["💻", "🖥"], ["🖥", "📺"], ["⌚", "⏱"], ["⏱", "⏰"], ["📷", "📸"], ["🎧", "🎤"], ["🎤", "🎙"], ["📀", "💿"], ["🔋", "🔌"]
];

const EmojiGrid = () => {
    /* ── STATE ────────────────────────────────────────────────────────── */
    const [gameState, setGameState] = useState('idle'); // idle, playing, won, lost, boss
    const [round, setRound] = useState(1);
    const [grid, setGrid] = useState([]);
    const [outlierIdx, setOutlierIdx] = useState(null);
    const [timer, setTimer] = useState(10.0);
    const [showHint, setShowHint] = useState(false);
    const [feedback, setFeedback] = useState(null);
    const [autoMode, setAutoMode] = useState(false);
    const [revealed, setRevealed] = useState(false); // Reveal answer on loss

    const timerRef = useRef(null);

    const { renderMode, autoStart } = useMemo(() => {
        const params = new URLSearchParams(window.location.search);
        return {
            renderMode: params.get('render') === 'true',
            autoStart: params.get('autoStart') === 'true'
        };
    }, []);

    /* ── CORE LOGIC ───────────────────────────────────────────────────── */
    const generateLevel = useCallback((r) => {
        setRevealed(false);
        setShowHint(false);
        const isBoss = r === 5;
        const size = isBoss ? 10 : Math.min(4 + Math.floor(r / 2), 8);
        const total = size * size;

        // Visual tension
        if (isBoss) {
            setGameState('boss');
            speak("BOSS SCAN INITIATED.");
        } else if (gameState === 'boss') {
            setGameState('playing');
        }

        // Pick a tricky pair
        const pair = TRICKY_PAIRS[Math.floor(Math.random() * TRICKY_PAIRS.length)];
        const isLucky = Math.random() < 0.05; // 5% chance for a Star
        const base = isLucky ? "⭐" : pair[0];
        const odd = isLucky ? "🌟" : pair[1];

        const newGrid = Array(total).fill(base);
        const randomIdx = Math.floor(Math.random() * total);
        newGrid[randomIdx] = odd;

        setGrid(newGrid);
        setOutlierIdx(randomIdx);

        // Timer calibration
        const baseTime = isBoss ? 6.0 : (10.0 - Math.min(r * 1.0, 7.0));
        setTimer(baseTime);
    }, [gameState]);

    const handleCellClick = (idx) => {
        if (gameState !== 'playing' && gameState !== 'boss') return;

        const size = Math.floor(Math.sqrt(grid.length));
        const row = Math.floor(idx / size), col = idx % size;
        const tRow = Math.floor(outlierIdx / size), tCol = idx % size;
        const dist = Math.abs(row - tRow) + Math.abs(col - tCol);

        if (idx === outlierIdx) {
            setFeedback({ text: "NEUTRALIZED", type: "success" });
            if (round >= 5) {
                setGameState('won');
                speak("Grid secure. Mission complete.");
            } else {
                const nextR = round + 1;
                setRound(nextR);
                generateLevel(nextR);
                speak("Round clear.");
            }
        } else if (dist === 1) {
            setFeedback({ text: "SO CLOSE!", type: "near" });
            speak("Almost.");
            setTimer(prev => Math.max(0.5, prev - 1.0));
        } else {
            setGameState('lost');
            setRevealed(true);
            speak("Scan failed.");
        }

        setTimeout(() => setFeedback(null), 800);
    };

    // Shorts Automation Mode Logic
    useEffect(() => {
        if (!autoMode || gameState !== 'playing') return;

        const autoTimer = setTimeout(() => {
            if (gameState === 'playing' || gameState === 'boss') {
                // Reveal first
                setShowHint(true);
                setTimeout(() => {
                    handleCellClick(outlierIdx);
                }, 1500);
            }
        }, 3000);

        return () => clearTimeout(autoTimer);
    }, [autoMode, round, gameState]);

    // Precise Game Loop
    useEffect(() => {
        if ((gameState === 'playing' || gameState === 'boss') && timer > 0) {
            const startTime = Date.now();
            const duration = timer * 1000;

            timerRef.current = setInterval(() => {
                const elapsed = Date.now() - startTime;
                const remaining = Math.max(0, (duration - elapsed) / 1000);
                setTimer(remaining);

                if (remaining < (duration / 1000) - 3.5) setShowHint(true);

                if (remaining <= 0) {
                    clearInterval(timerRef.current);
                    setGameState('lost');
                    setRevealed(true);
                    speak("Time expired.");
                }
            }, 100);
            return () => clearInterval(timerRef.current);
        }
    }, [gameState, round]);

    const startNewGame = (auto = false) => {
        setAutoMode(auto);
        setGameState('playing');
        setRound(1);
        generateLevel(1);
        speak(auto ? "Automation sequence starting." : "Scan initiated.");
    };

    const gridSize = Math.floor(Math.sqrt(grid.length)) || 3;

    return (
        <div className="flex flex-col items-center justify-center p-4 min-h-screen bg-slate-900/5 backdrop-blur-3xl">
            <div className="relative w-[360px] h-[640px] border-[16px] border-slate-950 rounded-[5rem] overflow-hidden shadow-2xl bg-[#F2EDE4] flex flex-col pt-12">

                {/* Viral Hook */}
                {!renderMode && (
                    <div className="absolute top-14 left-0 right-0 z-30 flex flex-col items-center pointer-events-none">
                        <motion.div
                            initial={{ y: -50 }} animate={{ y: 0 }}
                            className="bg-slate-900 text-white px-8 py-1.5 rounded-full shadow-sm text-[10px] font-black uppercase tracking-[0.3em] italic border-2 border-white"
                        >
                            {round === 5 ? "ROUND 5: 1% SUCCEED" : "99% FAIL THIS SCAN"}
                        </motion.div>
                    </div>
                )}

                {/* Cyber HUD */}
                <div className="pt-10 pb-4 px-8 z-10">
                    <div className="flex justify-between items-end mb-4">
                        <div className="text-left">
                            <span className="text-[9px] font-black text-slate-400 uppercase tracking-widest block mb-1">SCAN.PROG</span>
                            <div className="flex items-center gap-3">
                                <span className="text-3xl font-black text-slate-900 italic tracking-tighter">MK.{round}/5</span>
                                <div className="flex gap-1.5 pt-1">
                                    {[1, 2, 3, 4, 5].map(i => (
                                        <div key={i} className={`h-1.5 w-6 rounded-sm ${i <= round ? 'bg-slate-900' : 'bg-slate-200'}`} />
                                    ))}
                                </div>
                            </div>
                        </div>
                        <div className="text-right">
                            {autoMode && <span className="px-2 py-0.5 bg-red-600 text-[8px] font-bold text-white rounded animate-pulse">AUTO MODE</span>}
                        </div>
                    </div>

                    <div className="h-2 bg-slate-200 rounded-full overflow-hidden border border-slate-300 shadow-inner">
                        <motion.div
                            className={`h-full ${timer < 3 ? 'bg-red-500' : 'bg-slate-900'}`}
                            animate={{ width: `${(timer / (round === 5 ? 6 : (11 - round))) * 100}%` }}
                        />
                    </div>
                </div>

                {/* Main Grid Area */}
                <div className="flex-1 flex items-center justify-center p-3 relative overflow-hidden">
                    <AnimatePresence mode="wait">
                        <motion.div
                            key={round}
                            initial={{ scale: 0.9, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            exit={{ scale: 1.1, opacity: 0 }}
                            className="grid w-full aspect-square bg-slate-100 p-2 rounded-[1.5rem] border border-slate-200 shadow-sm relative overflow-hidden"
                            style={{
                                gridTemplateColumns: `repeat(${gridSize}, 1fr)`,
                                gap: gridSize > 9 ? '1px' : gridSize > 6 ? '3px' : '8px',
                                borderRadius: gridSize > 8 ? '1rem' : '2rem'
                            }}
                        >
                            {grid.map((emoji, idx) => (
                                <motion.button
                                    key={`${round}-${idx}`}
                                    whileTap={{ scale: 0.8 }}
                                    onClick={() => handleCellClick(idx)}
                                    className={`flex items-center justify-center rounded-lg bg-white border border-slate-100 aspect-square transition-all duration-300 shadow-sm
                                        ${gridSize > 8 ? 'text-base' : gridSize > 6 ? 'text-lg' : 'text-4xl'}`}
                                    animate={{
                                        scale: (idx === outlierIdx && (showHint || revealed)) ? [1, 1.3, 1] : 1,
                                        borderColor: (idx === outlierIdx && revealed) ? "#f59e0b" : "#f1f5f9",
                                        backgroundColor: (idx === outlierIdx && revealed) ? "rgba(245,158,11,0.1)" : "#ffffff"
                                    }}
                                    transition={{ repeat: (idx === outlierIdx && (showHint || revealed)) ? Infinity : 0, duration: 0.4 }}
                                >
                                    {emoji}
                                </motion.button>
                            ))}
                            {/* Scanner Ray Effect */}
                            <motion.div
                                className="absolute left-0 right-0 h-[60px] bg-gradient-to-b from-transparent via-slate-900/5 to-transparent pointer-events-none z-10"
                                animate={{ top: ['-10%', '110%'] }}
                                transition={{ duration: 4, repeat: Infinity, ease: "linear" }}
                            />
                        </motion.div>
                    </AnimatePresence>

                    {/* Boss Watermark (Subtle Background) */}
                    {gameState === 'boss' && (
                        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 0.1 }}
                            className="absolute inset-0 z-0 pointer-events-none flex items-center justify-center overflow-hidden">
                            <span className="text-[12rem] font-black text-slate-900 italic rotate-[-25deg] uppercase leading-none select-none">BOSS <br /> SCAN</span>
                        </motion.div>
                    )}
                </div>

                {/* Footer Controls / Overlays */}
                <AnimatePresence>
                    {feedback && (
                        <motion.div initial={{ y: 20, opacity: 0 }} animate={{ y: -100, opacity: 1 }} exit={{ opacity: 0 }}
                            className={`absolute inset-0 z-40 flex items-center justify-center pointer-events-none font-black text-4xl italic tracking-tighter
                                ${feedback.type === 'success' ? 'text-green-500' : 'text-amber-500'}`}>
                            {feedback.text}
                        </motion.div>
                    )}

                    {gameState === 'idle' && (
                        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                            className="absolute inset-0 bg-[#F2EDE4]/98 z-50 flex flex-col items-center justify-center p-12 text-center backdrop-blur-2xl">
                            <div className="mb-8 p-10 bg-slate-900/5 rounded-full border border-slate-900/10 shadow-sm">
                                <Search className="w-16 h-16 text-slate-900 animate-pulse" />
                            </div>
                            <h3 className="text-4xl font-black text-slate-900 mb-2 tracking-tighter italic uppercase leading-none">ANOMALY <br /><span className="text-slate-400">ENGINE v2.0</span></h3>
                            <div className="flex flex-col gap-4 w-full mt-10">
                                <button onClick={() => startNewGame(false)} className="w-full py-6 bg-slate-900 text-white font-black text-2xl rounded-full shadow-2xl uppercase italic border-b-8 border-black active:border-b-0 active:translate-y-2">
                                    MANUAL START
                                </button>
                                <button onClick={() => startNewGame(true)} className="w-full py-4 bg-slate-400/10 text-slate-400 font-black text-xs rounded-full uppercase italic hover:bg-slate-900 hover:text-white transition-all flex items-center justify-center gap-2">
                                    <Play className="w-4 h-4" /> GENERATE SHORT (AUTO)
                                </button>
                            </div>
                        </motion.div>
                    )}

                    {(gameState === 'won' || gameState === 'lost') && (
                        <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
                            className={`absolute inset-0 z-50 flex flex-col items-center justify-center p-12 text-center backdrop-blur-3xl bg-[#F2EDE4]/90`}>
                            <h2 className={`text-8xl font-black italic tracking-tighter mb-4 uppercase ${gameState === 'won' ? 'text-slate-900' : 'text-red-600'}`}>
                                {gameState === 'won' ? 'SECURE' : 'FAIL'}
                            </h2>
                            <p className="text-slate-400 font-black tracking-widest text-[10px] mb-12 uppercase italic">{gameState === 'won' ? 'SYSTEM INTEGRITY RESTORED' : 'ANOMALY ESCAPED SCAN'}</p>
                            <button onClick={() => startNewGame(false)} className="w-full py-6 bg-slate-900 text-white font-black text-2xl rounded-full hover:bg-black transition-all shadow-3xl uppercase italic border-b-8 border-black active:border-b-0 active:translate-y-2">
                                <RefreshCcw className="inline-block w-8 h-8 mr-4" />
                                REBOOT
                            </button>
                        </motion.div>
                    )}
                </AnimatePresence>
            </div>

            <div className="mt-8 flex items-center gap-4 opacity-40">
                <Target className="w-4 h-4 text-amber-500" />
                <span className="text-[10px] font-black text-slate-500 uppercase tracking-widest leading-none italic">VIRAL-ENG-v9.8 SCAN-SUITE</span>
            </div>
        </div>
    );
};

export default EmojiGrid;
