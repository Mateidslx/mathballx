import fs from 'node:fs';
import path from 'node:path';
import ballsData from '../src/data/balls.json' with { type: 'json' };

const reportPath = process.argv[2] || path.resolve('reports', 'mathball_validation_report.json');
const outPath = process.argv[3] || path.resolve('reports', 'mathball_autotune_suggestions.json');

if (!fs.existsSync(reportPath)) {
  console.error(`Report not found: ${reportPath}`);
  process.exit(1);
}

const report = JSON.parse(fs.readFileSync(reportPath, 'utf8'));
const outliers = report?.summary?.topBallOutliers || [];

const ballMap = new Map(ballsData.map((b) => [b.id, b]));

const suggestions = outliers
  .map((o) => {
    const ball = ballMap.get(o.ballId);
    if (!ball) return null;
    const gf = Number(ball.growthFactor || 1.0);
    let action = 'keep';
    let factorDelta = 0;
    if (o.p50 < 52) {
      action = 'nerf';
      factorDelta = -0.08;
    } else if (o.p50 > 66) {
      action = 'buff';
      factorDelta = 0.08;
    }
    const suggestedGrowthFactor = Number(Math.max(0.02, Math.min(4.0, gf * (1 + factorDelta))).toFixed(4));
    return {
      ballId: o.ballId,
      action,
      currentGrowthFactor: gf,
      suggestedGrowthFactor,
      reason: `p50=${o.p50.toFixed(2)} target≈60`,
    };
  })
  .filter(Boolean)
  .slice(0, 30);

const payload = {
  generatedAt: new Date().toISOString(),
  sourceReport: reportPath,
  note: 'Suggestions only; review before applying to balls.json.',
  suggestions,
};

fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, JSON.stringify(payload, null, 2), 'utf8');
console.log(`Autotune suggestions written to ${outPath}`);
