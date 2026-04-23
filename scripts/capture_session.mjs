import fs from 'node:fs';
import { chromium } from 'playwright';

const outDir = 'c:/workspace/ia_video/viral_factory/reports/monitor_shots_session';
fs.mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
const errors = [];

page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(`console: ${m.text()}`);
});

await page.goto('http://localhost:5174/?autoStart=true', { waitUntil: 'networkidle' });
const startButton = page.getByRole('button', { name: /initiate/i });
if (await startButton.isVisible().catch(() => false)) {
  await startButton.click();
}
await page.waitForTimeout(1200);

for (let i = 1; i <= 5; i++) {
  await page.screenshot({ path: `${outDir}/session_${i}.png`, fullPage: false });
  await page.waitForTimeout(8000);
}

fs.writeFileSync(
  `${outDir}/session_log.txt`,
  errors.length ? errors.join('\n') : 'no runtime errors captured',
  'utf8'
);

await browser.close();
