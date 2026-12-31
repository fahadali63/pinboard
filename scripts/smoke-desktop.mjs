// Opens a packaged desktop app and walks through the first steps. Needs: npm i --no-save playwright-core
// node scripts/smoke-desktop.mjs <path to the app's executable>
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { _electron } from 'playwright-core';

const app = await _electron.launch({ executablePath: process.argv[2], args: ['--no-sandbox', `--user-data-dir=${mkdtempSync(join(tmpdir(), 'pinboard-'))}`] });
const page = await app.firstWindow();
page.setDefaultTimeout(20000);
await page.getByRole('button', { name: 'Use without an account' }).click();
await page.getByRole('button', { name: 'Use on this device' }).click();
await page.waitForURL(/#\/board/);
await page.keyboard.press(process.platform === 'darwin' ? 'Meta+j' : 'Control+j');
await page.keyboard.type('Water the plants tomorrow at 9am');
await page.keyboard.press('Enter');
await page.getByRole('button', { name: 'Pin it' }).click();
await page.goto('app://pinboard/#/reminders/schedule');
await page.getByText('Water the plants').first().waitFor();
if (process.argv[3]) await page.screenshot({ path: process.argv[3] });
console.log('ok', process.platform, await app.evaluate(({ app: a }) => a.getVersion()));
await app.evaluate(({ app: a }) => a.exit(0)).catch(() => undefined);
process.exit(0);
