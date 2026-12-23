// Drives the debug build on a running emulator: first steps, a reminder a minute away, then checks
// that Android shows it after the app has been closed. Needs: npm i --no-save playwright-core
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { _android } from 'playwright-core';

const ID = 'app.netlify.pinboardai';
const adb = (...a) => execFileSync('adb', a, { maxBuffer: 1 << 26 });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync('shots', { recursive: true });
const shot = (name) => writeFileSync(`shots/android-${name}.png`, adb('exec-out', 'screencap', '-p'));

adb('install', '-r', '-g', process.argv[2]);
adb('shell', 'am', 'start', '-W', '-n', `${ID}/.MainActivity`);
const [device] = await _android.devices();
device.setDefaultTimeout(60000);
let page = await (await device.webView({ pkg: ID })).page();
page.setDefaultTimeout(30000);
try {
  await page.getByRole('button', { name: 'Use without an account' }).waitFor();
  await sleep(1500); shot('welcome');
  await page.getByRole('button', { name: 'Use without an account' }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await sleep(2000);
  await page.evaluate(() => { location.hash = '#/board'; });
  await sleep(1500); shot('board');
  await page.getByRole('button', { name: 'Add anything' }).last().click();
  await page.keyboard.type('Stretch in 2 minutes');
  await sleep(600); shot('capture');
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: /^Save/ }).first().click();
  await sleep(2500);
  await page.evaluate(() => { location.hash = '#/reminders'; });
  await page.getByText('Stretch').first().waitFor();
  await sleep(800); shot('reminders');
} catch (e) { shot('failed'); console.log(await page.evaluate(() => document.body.innerText)); throw e; }

const alarms = adb('shell', 'dumpsys', 'alarm').toString();
if (!alarms.includes(ID)) throw new Error('No alarm was planned.');
// Leave the app the way a person does: home, then swiped away by the system.
adb('shell', 'input', 'keyevent', 'HOME');
await sleep(1500);
adb('shell', 'am', 'kill', ID);
for (let i = 0; i < 40; i++) {
  await sleep(5000);
  if (/Stretch/.test(adb('shell', 'dumpsys', 'notification', '--noredact').toString())) {
    adb('shell', 'cmd', 'statusbar', 'expand-notifications'); await sleep(1500); shot('alert');
    console.log('ok: the reminder rang with the app closed'); process.exit(0);
  }
}
shot('no-alert');
throw new Error('The reminder did not ring.');
