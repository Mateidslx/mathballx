import React, { useState } from 'react';
import MathBallBattle    from './components/MathBallBattle';
import MathBallVideo      from './components/MathBallVideo';
import ballsData         from './data/balls.json';
import bossesData        from './data/bosses.json';

const BALLS_DATA = ballsData;
const BOSSES_DATA = bossesData;

/**
 * App — entry point routing.
 *
 * URL params:
 *  ?admin=true   → Renders the standard MathBallBattle but layered with a mini control panel to pick Balls/Bosses.
 *  ?mode=video   → MathBallVideo  (fully automatic video creation, no intervention)
 *  (none)        → MathBallBattle  (production UI)
 */
const App = () => {
  const p       = new URLSearchParams(window.location.search);
   const isAdmin = p.get('admin') === 'true';
  const isVideo = p.get('mode') === 'video';

  // State pour le mini admin UI superposé
  const initialBall = p.get('ball')?.toLowerCase() || "";
  const initialBoss = p.get('boss')?.toUpperCase() || "";

  const [ball, setBall] = useState(BALLS_DATA.find(b => b.id.toLowerCase() === initialBall)?.id || BALLS_DATA[0].id);
  const [boss, setBoss] = useState(BOSSES_DATA.find(b => b.label.toUpperCase() === initialBoss)?.label || BOSSES_DATA[0].label);

  const applyAdmin = () => {
      window.location.href = `/?admin=true&ball=${ball}&boss=${boss}`;
  };

  return (
    <div className="min-h-screen bg-[#E5D9C5] text-slate-900 font-inter flex flex-col items-center justify-center overflow-hidden selection:bg-slate-900/10">
      
      {isAdmin && (
        <div className="fixed top-4 left-4 z-50 bg-white/90 backdrop-blur p-4 rounded-xl shadow-xl border border-slate-200 flex flex-col gap-2">
            <div className="text-xs font-black uppercase tracking-widest text-slate-500 mb-1">⚙️ Admin Control</div>
            <select value={ball} onChange={e => setBall(e.target.value)} className="p-1.5 border border-slate-300 text-sm rounded bg-white font-semibold">
                {BALLS_DATA.map(b => <option key={b.id} value={b.id}>{b.emoji} {b.id}</option>)}
            </select>
            <select value={boss} onChange={e => setBoss(e.target.value)} className="p-1.5 border border-slate-300 text-sm rounded bg-white font-semibold">
                {BOSSES_DATA.map(b => <option key={b.label} value={b.label}>{b.emoji} {b.label}</option>)}
            </select>
            <button onClick={applyAdmin} className="mt-2 bg-slate-900 active:bg-slate-700 text-white font-black text-xs py-2 shadow-md rounded tracking-widest transition-all">
                START BATTLE ►
            </button>
            <button onClick={() => window.location.href='/'} className="mt-1 bg-transparent text-slate-400 font-bold text-[10px] py-1 uppercase tracking-widest hover:text-slate-600 transition-all">
                Exit Admin
            </button>
        </div>
      )}

      <main className="w-full h-full flex items-center justify-center">
        {isVideo ? <MathBallVideo /> : <MathBallBattle />}
      </main>
      <div className="fixed inset-0 pointer-events-none -z-10 bg-[radial-gradient(circle_at_center,rgba(15,23,42,0.03)_0%,transparent_100%)]" />
      <div className="fixed inset-0 pointer-events-none -z-10 bg-[linear-gradient(rgba(0,0,0,0.02)_1px,transparent_1px),linear-gradient(90deg,rgba(0,0,0,0.02)_1px,transparent_1px)] bg-[size:60px_60px]" />
    </div>
  );
};

export default App;
