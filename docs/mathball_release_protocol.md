# MathBall Release Protocol

## Goal
Ship large volumes of fights with stable pacing for social media:
- target fight length: 40-70s,
- center near 60s,
- short overtime only (5-10s),
- readable visual output on YouTube Shorts.

## Pre-release checklist
1. Run batch validation:
   - `npm run validate:mathball`
2. Verify quality gates in `reports/mathball_validation_report.json`:
   - `outOfWindowRate <= 0.18`
   - `longRate <= 0.03`
   - `shortRate <= 0.12`
3. Build output:
   - `npm run build`
4. Review top outlier balls in report and retune if needed.
5. Generate tuning hints:
   - `npm run autotune:mathball`
   - read `reports/mathball_autotune_suggestions.json`

## Presets
- `safe`: strongest stability, shortest overtime window.
- `viral`: more variance, stronger growth effects.
- `cinematic`: balanced default for YouTube Shorts.

Usage example:
- `/?mode=video&preset=cinematic`

## Retuning loop
1. Run validator (>= 3000 samples).
2. Check top outliers by ball.
3. Tune one axis at a time:
   - growth factors in `balls.json`,
   - multiplier caps in `balanceEngine.js`,
   - preset ranges in `presets.js`.
4. Re-run validator and compare metrics.

## Runtime diagnostics
- Add `debugMetrics=true` in URL to show estimated vs real TTK in HUD footer.
- Example: `/?mode=video&preset=cinematic&debugMetrics=true`
