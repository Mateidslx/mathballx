import fs from 'node:fs';
import path from 'node:path';
import ballsData from '../src/data/balls.json' with { type: 'json' };
import bossesData from '../src/data/bosses.json' with { type: 'json' };

const GROWTH_WEIGHTS = {
  linear: 1.0,
  power: 1.08,
  exponential: 1.15,
  factorial: 1.20,
  lucky: 1.04,
  entropy: 0.94,
  singularity: 1.12,
  sine_oscillate: 1.02,
  debt: 0.92,
};

function abilityScore(abilities = []) {
  const map = {
    orbit: 0.24,
    prism: 0.20,
    prism_refraction: 0.20,
    laser: 0.18,
    void: 0.16,
    void_singularity: 0.16,
    spider: 0.14,
    arachnid_lattice: 0.14,
    viral: 0.12,
    viral_contagion: 0.12,
    quantum: 0.10,
    fire: 0.09,
    electric: 0.08,
    split: 0.08,
    spike: 0.07,
    echo: 0.07,
    holy: 0.06,
    chaos: 0.05,
  };
  return abilities.reduce((s, a) => s + (map[a] || 0.02), 0);
}

function estimateTTKFast(ball, bossE, luckBias) {
  const growth = GROWTH_WEIGHTS[ball.growthType || 'linear'] || 1.0;
  const factor = Math.max(0.2, Math.min(3.0, Number(ball.growthFactor || 1.0)));
  const score = growth + abilityScore(ball.abilities || []) + Math.log10(1 + factor);
  const pace = Math.max(0.35, Math.min(2.2, score));
  const center = 60 - (pace - 1.15) * 7.5;
  const bossShift = (bossE - 120) * 0.004;
  const ttk = center + bossShift - (luckBias * 18);
  return Math.max(25, Math.min(75, ttk));
}

function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

function percentile(sorted, p) {
  if (!sorted.length) return 0;
  const i = Math.min(sorted.length - 1, Math.max(0, Math.floor((sorted.length - 1) * p)));
  return sorted[i];
}

function mean(arr) {
  if (!arr.length) return 0;
  return arr.reduce((a, b) => a + b, 0) / arr.length;
}

function std(arr) {
  if (!arr.length) return 0;
  const m = mean(arr);
  const v = arr.reduce((a, b) => a + (b - m) ** 2, 0) / arr.length;
  return Math.sqrt(v);
}

function pickBossForBall(ball, rng, luckBias) {
  const candidates = bossesData
    .map((b) => {
      const bossE = b.hp.e + Math.log10(Math.max(b.hp.m || 1, 1e-300));
      const ttk = estimateTTKFast(ball, bossE, luckBias);
      return { boss: b, ttk };
    })
    .filter((x) => Number.isFinite(x.ttk));

  const tight = candidates
    .filter((x) => x.ttk >= 40 && x.ttk <= 70)
    .sort((a, b) => Math.abs(a.ttk - 60) - Math.abs(b.ttk - 60));

  if (tight.length > 0) {
    const pool = tight.slice(0, Math.min(6, tight.length));
    return pool[Math.floor(rng() * pool.length)];
  }
  return candidates.sort((a, b) => Math.abs(a.ttk - 60) - Math.abs(b.ttk - 60))[0] ?? null;
}

async function run() {
  const samples = Number(process.argv[2] || 3000);
  const outPath = process.argv[3] || path.resolve('reports', 'mathball_validation_report.json');
  const rng = seeded(20260408);
  const results = [];

  for (let i = 0; i < samples; i++) {
    const ball = ballsData[Math.floor(rng() * ballsData.length)];
    const luckBias = (rng() - 0.5) * 0.10;
    const pick = pickBossForBall(ball, rng, luckBias);
    if (!pick) continue;

    results.push({
      ballId: ball.id,
      bossLabel: pick.boss.label,
      ttk: pick.ttk,
      inWindow: pick.ttk >= 40 && pick.ttk <= 70,
      overtime: pick.ttk > 60 && pick.ttk <= 70,
      longOutlier: pick.ttk > 70,
      shortOutlier: pick.ttk < 40,
    });
  }

  const ttks = results.map((r) => r.ttk).sort((a, b) => a - b);
  const outOfWindow = results.filter((r) => !r.inWindow).length;
  const overtimeRate = results.filter((r) => r.overtime).length / Math.max(1, results.length);
  const shortRate = results.filter((r) => r.shortOutlier).length / Math.max(1, results.length);
  const longRate = results.filter((r) => r.longOutlier).length / Math.max(1, results.length);

  const byBall = {};
  const byBoss = {};
  for (const r of results) {
    byBall[r.ballId] ??= [];
    byBall[r.ballId].push(r.ttk);
    byBoss[r.bossLabel] ??= [];
    byBoss[r.bossLabel].push(r.ttk);
  }
  const ballOutliers = Object.entries(byBall)
    .map(([ballId, arr]) => {
      const sorted = [...arr].sort((a, b) => a - b);
      return {
        ballId,
        samples: arr.length,
        p50: percentile(sorted, 0.5),
        p90: percentile(sorted, 0.9),
        mean: mean(arr),
        std: std(arr),
        outRate: arr.filter((t) => t < 40 || t > 70).length / arr.length,
      };
    })
    .sort((a, b) => b.outRate - a.outRate)
    .slice(0, 20);

  const bossOutliers = Object.entries(byBoss)
    .map(([bossLabel, arr]) => {
      const sorted = [...arr].sort((a, b) => a - b);
      return {
        bossLabel,
        samples: arr.length,
        p50: percentile(sorted, 0.5),
        p90: percentile(sorted, 0.9),
        mean: mean(arr),
        std: std(arr),
        outRate: arr.filter((t) => t < 40 || t > 70).length / arr.length,
      };
    })
    .sort((a, b) => b.outRate - a.outRate)
    .slice(0, 20);

  const summary = {
    generatedAt: new Date().toISOString(),
    samples: results.length,
    metrics: {
      mean: mean(ttks),
      p50: percentile(ttks, 0.5),
      p90: percentile(ttks, 0.9),
      min: ttks[0] ?? 0,
      max: ttks[ttks.length - 1] ?? 0,
      outOfWindowRate: outOfWindow / Math.max(1, results.length),
      overtimeRate,
      shortRate,
      longRate,
    },
    qualityGates: {
      targetWindow: '40-70s',
      passOutOfWindowRate: outOfWindow / Math.max(1, results.length) <= 0.18,
      passLongRate: longRate <= 0.03,
      passShortRate: shortRate <= 0.12,
    },
    topBallOutliers: ballOutliers,
    topBossOutliers: bossOutliers,
    recommendations: {
      ballFast: ballOutliers.filter((x) => x.p50 < 52).slice(0, 6).map((x) => x.ballId),
      ballSlow: ballOutliers.filter((x) => x.p50 > 66).slice(0, 6).map((x) => x.ballId),
      bossTooEasy: bossOutliers.filter((x) => x.p50 < 54).slice(0, 6).map((x) => x.bossLabel),
      bossTooHard: bossOutliers.filter((x) => x.p50 > 64).slice(0, 6).map((x) => x.bossLabel),
    },
  };

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify({ summary, sample: results.slice(0, 200) }, null, 2), 'utf8');
  console.log(`Validation report written to ${outPath}`);
  console.log(JSON.stringify(summary.metrics, null, 2));
  if (!summary.qualityGates.passOutOfWindowRate || !summary.qualityGates.passLongRate || !summary.qualityGates.passShortRate) {
    process.exitCode = 2;
  }
}

run();
