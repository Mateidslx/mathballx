import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Network, Map, Target, Sparkles, Volume2, Search, RefreshCcw, Eye, Key, ShieldAlert, Zap, Timer } from 'lucide-react';

/* ── HELPERS ────────────────────────────────────────────────────────── */
const lerp = (a, b, t) => a + (b - a) * t;

const Labyrinth = () => {
    /* ── STATE ────────────────────────────────────────────────────────── */
    const [level, setLevel] = useState(1);
    const [gameState, setGameState] = useState('idle'); // idle, playing, won, lost, boss
    const [maze, setMaze] = useState([]);
    const [userPath, setUserPath] = useState([[0, 0]]);
    const [isTracing, setIsTracing] = useState(false);
    const [hasKey, setHasKey] = useState(false);
    const [keyPos, setKeyPos] = useState([5, 5]);
    const [timer, setTimer] = useState(20.0);
    const [showSolution, setShowSolution] = useState(false);
    const [solution, setSolution] = useState([]);

    // Dynamic Dimensions
    const rows = useMemo(() => 10 + level * 4, [level]);
    const cols = useMemo(() => 8 + level * 2, [level]);

    // Global Parameters (Accessible in hooks and render)
    const { renderMode, autoStart } = useMemo(() => {
        const params = new URLSearchParams(window.location.search);
        return {
            renderMode: params.get('render') === 'true',
            autoStart: params.get('autoStart') === 'true'
        };
    }, []);

    const speak = useCallback((text) => {
        if ('speechSynthesis' in window) {
            window.speechSynthesis.cancel();
            const utterance = new SpeechSynthesisUtterance(text);
            utterance.rate = 1.2;
            utterance.pitch = 1.1;
            utterance.lang = 'en-US';
            window.speechSynthesis.speak(utterance);
        }
    }, []);

    /* ── ADVANCED MAZE GENERATION (Recursive Division + Braiding) ─────── */
    const generateMazeLayer = useCallback(() => {
        const grid = Array(rows).fill(0).map(() =>
            Array(cols).fill(0).map(() => ({
                top: false, right: false, bottom: false, left: false, visited: false
            }))
        );

        // Recursive Division Implementation
        const addWalls = (rStart, rEnd, cStart, cEnd) => {
            if (rEnd - rStart < 1 || cEnd - cStart < 1) return;

            const horizontal = (rEnd - rStart) > (cEnd - cStart);

            if (horizontal) {
                // Split Horizontally
                const splitR = Math.floor(lerp(rStart, rEnd, 0.5));
                const passC = Math.floor(lerp(cStart, cEnd, Math.random()));

                for (let c = cStart; c <= cEnd; c++) {
                    if (c !== passC) {
                        grid[splitR][c].bottom = true;
                        if (splitR + 1 < rows) grid[splitR + 1][c].top = true;
                    }
                }
                addWalls(rStart, splitR, cStart, cEnd);
                addWalls(splitR + 1, rEnd, cStart, cEnd);
            } else {
                // Split Vertically
                const splitC = Math.floor(lerp(cStart, cEnd, 0.5));
                const passR = Math.floor(lerp(rStart, rEnd, Math.random()));

                for (let r = rStart; r <= rEnd; r++) {
                    if (r !== passR) {
                        grid[r][splitC].right = true;
                        if (splitC + 1 < cols) grid[r][splitC + 1].left = true;
                    }
                }
                addWalls(rStart, rEnd, cStart, splitC);
                addWalls(rStart, rEnd, splitC + 1, cEnd);
            }
        };

        // Perimeter
        for (let r = 0; r < rows; r++) {
            grid[r][0].left = true;
            grid[r][cols - 1].right = true;
        }
        for (let c = 0; c < cols; c++) {
            grid[0][c].top = true;
            grid[rows - 1][c].bottom = true;
        }

        addWalls(0, rows - 1, 0, cols - 1);

        // BRAIDING: Remove 15% of walls to create loops/multiple paths (Fix: c++ instead of r++)
        for (let r = 1; r < rows - 1; r++) {
            for (let c = 1; c < cols - 1; c++) {
                if (Math.random() < 0.15) {
                    const wall = ['top', 'bottom', 'left', 'right'][Math.floor(Math.random() * 4)];
                    grid[r][c][wall] = false;
                    if (wall === 'top') grid[r - 1][c].bottom = false;
                    if (wall === 'bottom') grid[r + 1][c].top = false;
                    if (wall === 'left') grid[r][c - 1].right = false;
                    if (wall === 'right') grid[r][c + 1].left = false;
                }
            }
        }

        return grid;
    }, [rows, cols]);

    const findPath = (grid, start, end) => {
        const queue = [[start, [start]]];
        const visited = new Set([`${start[0]},${start[1]}`]);
        while (queue.length > 0) {
            const [[r, c], path] = queue.shift();
            if (r === end[0] && c === end[1]) return path;
            const cell = grid[r][c];
            const dirs = [[-1, 0, 'top'], [1, 0, 'bottom'], [0, -1, 'left'], [0, 1, 'right']];
            for (const [dr, dc, wall] of dirs) {
                const nr = r + dr, nc = c + dc;
                if (nr >= 0 && nr < rows && nc >= 0 && nc < cols && !cell[wall] && !visited.has(`${nr},${nc}`)) {
                    visited.add(`${nr},${nc}`);
                    queue.push([[nr, nc], [...path, [nr, nc]]]);
                }
            }
        }
        return [];
    };

    const startNewGame = (nextLvl = 1) => {
        setLevel(nextLvl);
        const newMaze = generateMazeLayer();
        setMaze(newMaze);
        setUserPath([[0, 0]]);
        setHasKey(false);
        setGameState('playing');

        // Randomize Key Position (guaranteed distance)
        let kPos = [Math.floor(rows / 2), Math.floor(cols / 2)];
        const distToStart = (r, c) => Math.sqrt(r * r + c * c);
        const distToEnd = (r, c) => Math.sqrt(Math.pow(rows - 1 - r, 2) + Math.pow(cols - 1 - c, 2));

        for (let i = 0; i < 50; i++) {
            const r = 2 + Math.floor(Math.random() * (rows - 4));
            const c = 2 + Math.floor(Math.random() * (cols - 4));
            if (distToStart(r, c) > rows / 2 && distToEnd(r, c) > rows / 2) {
                kPos = [r, c];
                break;
            }
        }
        setKeyPos(kPos);

        // Pre-calculate full solution
        const toKey = findPath(newMaze, [0, 0], kPos);
        const toExit = findPath(newMaze, kPos, [rows - 1, cols - 1]);
        setSolution([...toKey, ...toExit.slice(1)]);

        setTimer(25.0 - Math.min(nextLvl * 5.0, 10));

        if (nextLvl === 3) {
            setGameState('boss');
            speak("BOSS LABYRINTH DETECTED. RETRIEVE KEY TO ESCAPE.");
        } else {
            speak("Labyrinth online. Find the encrypted key.");
        }
    };

    useEffect(() => {
        if (autoStart) {
            setTimeout(() => startNewGame(1), 1000);
        } else {
            startNewGame(1);
        }
    }, [autoStart]);

    /* ── GAME LOOP ────────────────────────────────────────────────────── */
    useEffect(() => {
        if ((gameState === 'playing' || gameState === 'boss') && timer > 0) {
            const interval = setInterval(() => {
                setTimer(prev => {
                    if (prev <= 0.1) {
                        setGameState('lost');
                        setShowSolution(true);
                        speak("Circuit timeout. Solution exposed.");
                        return 0;
                    }
                    return prev - 0.1;
                });
            }, 100);
            return () => clearInterval(interval);
        }
    }, [gameState, timer]);

    const handlePointerMove = (r, c) => {
        if (!isTracing || (gameState !== 'playing' && gameState !== 'boss')) return;
        const last = userPath[userPath.length - 1];
        if (last[0] === r && last[1] === c) return;

        // Continuity check
        const dr = Math.abs(r - last[0]);
        const dc = Math.abs(c - last[1]);
        if (dr + dc !== 1) return;

        // Wall check
        const cell = maze[last[0]][last[1]];
        let blocked = false;
        if (r < last[0] && cell.top) blocked = true;
        if (r > last[0] && cell.bottom) blocked = true;
        if (c < last[1] && cell.left) blocked = true;
        if (c > last[1] && cell.right) blocked = true;

        if (!blocked) {
            const newPath = [...userPath, [r, c]];
            setUserPath(newPath);

            // Backtracking optimization: if user moves to second-to-last, pop last
            if (userPath.length > 1) {
                const prev = userPath[userPath.length - 2];
                if (prev[0] === r && prev[1] === c) {
                    setUserPath(prevPath => prevPath.slice(0, -1));
                }
            }

            // Key check
            if (r === keyPos[0] && c === keyPos[1] && !hasKey) {
                setHasKey(true);
                speak("Key retrieved. Target exit acquired.");
                if (window.navigator?.vibrate) window.navigator.vibrate(50);
            }

            // Win check
            if (r === rows - 1 && c === cols - 1 && hasKey) {
                if (level >= 3) {
                    setGameState('won');
                    speak("System bypassed. All levels cleared.");
                } else {
                    const next = level + 1;
                    startNewGame(next);
                }
            }
        }
    };

    /* ── RENDER HELPERS ───────────────────────────────────────────────── */
    const getCellColor = (r, c) => {
        // Fog of War Logic
        const last = userPath[userPath.length - 1];
        const dist = Math.abs(r - last[0]) + Math.abs(c - last[1]);
        const isVisible = dist <= 2 || gameState === 'won' || gameState === 'lost';

        if (!isVisible) return 'bg-slate-200/40';

        const isPath = userPath.some(([pr, pc]) => pr === r && pc === c);
        if (isPath) return 'bg-slate-900/10 shadow-sm';
        return 'bg-white/40';
    };

    // SVG Path Generation
    const svgPath = useMemo(() => {
        const cellSize = 100 / cols;
        const cellH = 100 / rows;
        return userPath.map(([r, c], i) =>
            `${i === 0 ? 'M' : 'L'} ${(c + 0.5) * cellSize}% ${(r + 0.5) * cellH}%`
        ).join(' ');
    }, [userPath, rows, cols]);

    return (
        <div className="flex flex-col items-center justify-center p-4 min-h-screen bg-slate-900/5 backdrop-blur-3xl">
            <div className="relative w-[360px] h-[640px] border-[16px] border-slate-950 rounded-[5rem] overflow-hidden shadow-2xl bg-[#F2EDE4] flex flex-col pt-12">

                {/* Viral HUD */}
                {!renderMode && (
                    <div className="absolute top-14 left-0 right-0 z-30 flex flex-col items-center pointer-events-none">
                        <motion.div initial={{ y: -20 }} animate={{ y: 0 }}
                            className="bg-slate-900 text-white px-8 py-1.5 rounded-full shadow-sm text-[10px] font-black uppercase tracking-[0.3em] italic border-2 border-white mb-2"
                        >
                            {level === 3 ? "BOSS MAZE: 0.1% ESCAPE" : `99% FAIL LEVEL ${level + 1}`}
                        </motion.div>
                    </div>
                )}

                {/* Cyber Blueprint Header */}
                <div className="pt-10 pb-4 px-8 z-10 text-center">
                    <div className="flex justify-between items-end mb-4">
                        <div className="text-left">
                            <span className="text-[9px] font-black text-slate-500 uppercase tracking-widest block mb-1">CIRCUIT.BLUEPRINT</span>
                            <div className="flex items-center gap-3">
                                <span className="text-3xl font-black text-emerald-500 italic tracking-tighter">LVL.{level}/3</span>
                                <div className="flex gap-1.5 pt-1">
                                    {[1, 2, 3].map(i => (
                                        <div key={i} className={`h-1.5 w-10 rounded-sm ${i <= level ? 'bg-emerald-500 shadow-[0_0_8px_#10b981]' : 'bg-slate-800'}`} />
                                    ))}
                                </div>
                            </div>
                        </div>
                        <div className="pb-1">
                            <AnimatePresence>
                                {hasKey ? (
                                    <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} className="flex flex-col items-center text-emerald-400">
                                        <Key className="w-5 h-5 mb-1" />
                                        <span className="text-[7px] font-bold uppercase tracking-tighter">SECURED</span>
                                    </motion.div>
                                ) : (
                                    <div className="flex flex-col items-center text-slate-600">
                                        <ShieldAlert className="w-5 h-5 mb-1" />
                                        <span className="text-[7px] font-bold uppercase tracking-tighter">LOCKED</span>
                                    </div>
                                )}
                            </AnimatePresence>
                        </div>
                    </div>

                    {/* Timer Bar */}
                    <div className="h-2 bg-slate-200 rounded-full overflow-hidden border border-slate-300 relative">
                        <motion.div
                            className={`h-full ${timer < 3 ? 'bg-red-500' : 'bg-slate-900'}`}
                            animate={{ width: `${(timer / (20 - level * 2)) * 100}%` }}
                        />
                    </div>
                    <div className="flex justify-between mt-1 px-1">
                        <span className="text-[8px] font-black text-slate-400 uppercase tracking-widest leading-none italic">Integrity Status</span>
                        <span className={`text-[10px] font-black italic leading-none ${timer < 3 ? 'text-red-500 animate-pulse' : 'text-slate-900'}`}>{timer.toFixed(1)}s</span>
                    </div>
                </div>

                {/* Interactive Grid Area */}
                <div className="flex-1 flex items-center justify-center p-4 relative overflow-hidden">
                    <div
                        className="relative w-full max-h-full aspect-square bg-slate-100 rounded-[2rem] border border-slate-200 shadow-sm flex items-center justify-center p-3 overflow-hidden"
                        style={{
                            backgroundImage: 'radial-gradient(circle at 2px 2px, rgba(0,0,0,0.03) 1px, transparent 0)',
                            backgroundSize: '20px 20px'
                        }}
                        onPointerLeave={() => setIsTracing(false)}
                    >
                        <div
                            className="grid w-full h-full relative"
                            style={{
                                gridTemplateRows: `repeat(${rows}, 1fr)`,
                                gridTemplateColumns: `repeat(${cols}, 1fr)`,
                                maxWidth: '100%',
                                maxHeight: '100%',
                                aspectRatio: `${cols}/${rows}`
                            }}
                        >
                            {maze.map((row, r) => row.map((cell, c) => (
                                <div
                                    key={`${r}-${c}`}
                                    className={`relative box-border transition-colors duration-500 ${getCellColor(r, c)}
                                        ${cell.top ? 'border-t-[1px] border-slate-900/10' : ''}
                                        ${cell.bottom ? 'border-b-[1px] border-slate-900/10' : ''}
                                        ${cell.left ? 'border-l-[1px] border-slate-900/10' : ''}
                                        ${cell.right ? 'border-r-[1px] border-slate-900/10' : ''}`}
                                    onPointerDown={() => {
                                        const last = userPath[userPath.length - 1];
                                        if (last[0] === r && last[1] === c) {
                                            setIsTracing(!isTracing);
                                            if (!isTracing) speak("Trace active.");
                                            else speak("Trace paused.");
                                        }
                                    }}
                                    onPointerEnter={() => handlePointerMove(r, c)}
                                >
                                    {/* Active Pulse Marker */}
                                    {isTracing && r === userPath[userPath.length - 1][0] && c === userPath[userPath.length - 1][1] && (
                                        <motion.div animate={{ scale: [1, 1.5, 1], opacity: [0.5, 0, 0.5] }}
                                            transition={{ repeat: Infinity, duration: 1 }}
                                            className="absolute inset-0 bg-slate-900 rounded-full blur-sm z-0" />
                                    )}
                                    {/* Start/End Markers */}
                                    {r === 0 && c === 0 && <Target className="absolute inset-0 m-auto w-3 h-3 text-slate-900/40" />}
                                    {r === rows - 1 && c === cols - 1 && (
                                        <Sparkles className={`absolute inset-0 m-auto w-4 h-4 
                                            ${hasKey ? 'text-amber-600 animate-pulse' : 'text-slate-300'}`} />
                                    )}
                                    {/* Key Marker */}
                                    {r === keyPos[0] && c === keyPos[1] && !hasKey && (
                                        <Key className="absolute inset-0 m-auto w-4 h-4 text-amber-500 animate-bounce" />
                                    )}
                                </div>
                            )))}

                            {/* Solution Reveal Path */}
                            {showSolution && (
                                <svg className="absolute inset-0 w-full h-full pointer-events-none opacity-40">
                                    <motion.path
                                        d={solution.map(([r, c], i) =>
                                            `${i === 0 ? 'M' : 'L'} ${(c + 0.5) * (100 / cols)}% ${(r + 0.5) * (100 / rows)}%`
                                        ).join(' ')}
                                        stroke="#fbbf24" strokeWidth="3" fill="none" strokeDasharray="10 5"
                                        animate={{ strokeDashoffset: [0, -100] }}
                                        transition={{ duration: 5, repeat: Infinity, ease: "linear" }}
                                    />
                                </svg>
                            )}

                            {/* Smooth SVG User Path */}
                            <svg className="absolute inset-0 w-full h-full pointer-events-none">
                                <motion.path
                                    d={svgPath}
                                    stroke="#0f172a"
                                    strokeWidth="4"
                                    fill="none"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    initial={{ pathLength: 0 }}
                                    animate={{ pathLength: 1 }}
                                />
                            </svg>
                        </div>
                    </div>

                    {/* Boss Overlay */}
                    {gameState === 'boss' && (
                        <motion.div initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
                            className="absolute inset-0 z-20 pointer-events-none flex items-center justify-center">
                            <span className="text-5xl font-black text-emerald-500/20 italic tracking-tighter uppercase rotate-[-25deg]">BOSS PROTOCOL</span>
                        </motion.div>
                    )}
                </div>

                {/* Footer Controls */}
                {!renderMode && (
                    <div className="p-8 pt-0 z-10 flex flex-col gap-3">
                        <button onClick={() => startNewGame(1)} className="w-full py-4 bg-white text-black font-black text-xl rounded-full shadow-2xl uppercase italic border-b-4 border-slate-300 active:border-b-0 active:translate-y-1">
                            <RefreshCcw className="inline-block w-5 h-5 mr-3" /> REBOOT
                        </button>
                        <div className="flex justify-center items-center gap-2 opacity-40 italic font-black text-[9px] text-slate-500 uppercase tracking-widest">
                            <Zap className="w-3 h-3 text-emerald-500" />
                            AUTOSAVE ENABLED
                        </div>
                    </div>
                )}

                {/* Terminal Screens */}
                <AnimatePresence>
                    {gameState === 'idle' && (
                        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                            className="absolute inset-0 bg-[#F2EDE4]/95 z-50 flex flex-col items-center justify-center p-12 text-center backdrop-blur-md">
                            <div className="mb-8 p-10 bg-slate-900/5 rounded-full border border-slate-900/10 shadow-sm">
                                <Network className="w-16 h-16 text-slate-900 animate-pulse" />
                            </div>
                            <h3 className="text-4xl font-black text-slate-900 mb-2 tracking-tighter italic uppercase leading-none">SYSTEM <br />LABYRINTH</h3>
                            <button onClick={() => startNewGame(1)} className="w-full mt-10 py-6 bg-slate-900 text-white font-black text-2xl rounded-full shadow-2xl uppercase italic border-b-8 border-black active:border-b-0 active:translate-y-2 hover:bg-black transition-all">
                                INITIATE
                            </button>
                        </motion.div>
                    )}

                    {(gameState === 'won' || gameState === 'lost') && (
                        <motion.div initial={{ scale: 1.1, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
                            className="absolute inset-0 z-50 flex flex-col items-center justify-center p-12 text-center backdrop-blur-2xl bg-[#F2EDE4]/90">
                            <h2 className={`text-7xl font-black italic tracking-tighter mb-4 uppercase ${gameState === 'won' ? 'text-slate-900' : 'text-red-500'}`}>
                                {gameState === 'won' ? 'BYPASSED' : 'OUTDATED'}
                            </h2>
                            <p className="text-slate-400 font-black tracking-widest text-[9px] mb-12 uppercase italic">
                                {gameState === 'won' ? 'ENCRYPTION LOCK OVERRIDDEN' : 'SIMULATION TIMEOUT'}
                            </p>
                            <button onClick={() => startNewGame(1)} className="w-full py-6 bg-slate-900 text-white font-black text-2xl rounded-full shadow-3xl uppercase italic border-b-8 border-black active:border-b-0 active:translate-y-2 hover:bg-black transition-all">
                                <Timer className="inline-block w-8 h-8 mr-4" /> RETRY
                            </button>
                        </motion.div>
                    )}
                </AnimatePresence>
            </div>

            <div className="mt-8 flex items-center gap-4 opacity-40">
                <Map className="w-4 h-4 text-emerald-500" />
                <span className="text-[10px] font-black text-slate-500 uppercase tracking-widest leading-none italic">VIRAL-MAZE-MK5 SUITE</span>
            </div>
        </div>
    );
};

export default Labyrinth;
