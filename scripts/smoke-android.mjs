// Drives the debug build on a running emulator: first steps, a reminder a few minutes away, then checks
// that Android shows it after the app has been closed. Needs: npm i --no-save playwright-core
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { _android } from 'playwright-core';

const ID = 'app.netlify.pinboardai';
const adb = (...a) => execFileSync('adb', a, { maxBuffer: 1 << 26 });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync('shots', { recursive: true });
const began = Date.now(), say = (t) => console.log(`${((Date.now() - began) / 1000).toFixed(1)}s ${t}`);
const shot = (name) => { writeFileSync(`shots/android-${name}.png`, adb('exec-out', 'screencap', '-p')); say(name); };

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
  await page.getByRole('button', { name: 'Use on this device' }).click();
  await sleep(2000);
  await page.evaluate(() => { location.hash = '#/board'; });
  await sleep(1500); shot('board');
  await page.getByRole('button', { name: 'Add anything' }).last().click();
  // Long enough for everything below, so it really rings with the app closed.
  await page.keyboard.type('Stretch in 4 minutes');
  await sleep(600); shot('capture');
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Pin it' }).click();
  await sleep(2500);
  await page.evaluate(() => { location.hash = '#/reminders'; });
  await page.getByText('Stretch').first().waitFor();
  await sleep(800); shot('reminders');

  // Shared from another app: text first, then a photo. Both have to be seen and saved.
  adb('shell', `am start -W -a android.intent.action.SEND -t text/plain -n ${ID}/.MainActivity --es android.intent.extra.TEXT 'Karahi recipe: tomatoes, garlic, ginger, chicken'`);
  await page.getByRole('heading', { name: 'Pin this?' }).waitFor();
  await page.getByText('About a recipe', { exact: false }).waitFor();
  await sleep(800); shot('share-text');
  await page.getByRole('button', { name: 'Pin it', exact: true }).click();
  await page.getByText('Saved in Recipes').waitFor();
  adb('push', 'shots/android-board.png', '/sdcard/Pictures/bill.png');
  adb('shell', 'content', 'call', '--method', 'scan_volume', '--uri', 'content://media', '--arg', 'external_primary');
  await sleep(1500);
  const id = /_id=(\d+)/.exec(adb('shell', 'content', 'query', '--uri', 'content://media/external/images/media', '--projection', '_id').toString())?.[1];
  if (!id) throw new Error('The test photo did not reach the gallery.');
  console.log(adb('shell', `am start -W -a android.intent.action.SEND -t image/png -n ${ID}/.MainActivity --eu android.intent.extra.STREAM content://media/external/images/media/${id} 2>&1`).toString());
  await page.locator('.incoming img').waitFor();
  await sleep(1200); shot('share-photo');
  // The file is called bill.png, so Money is chosen already.
  await page.getByText('About money').waitFor();
  await page.getByRole('button', { name: 'Pin it', exact: true }).click();
  await page.getByText('Saved in Money').waitFor();
  // The Board behind this page has the photo too, but hidden.
  await page.locator('.over-pager img.thumb').waitFor();
  await sleep(800); shot('money');
  if (!/app\.netlify\.pinboardai\/(app\.netlify\.pinboardai)?\.PinboardWidget/.test(adb('shell', 'dumpsys', 'appwidget').toString())) throw new Error('The widget is not offered.');
  const next = adb('shell', 'run-as', ID, 'cat', 'shared_prefs/widget.xml').toString();
  if (!/Stretch/.test(next)) throw new Error(`The widget does not know what is next: ${next}`);
  adb('shell', `am start -W -a open.add -n ${ID}/.MainActivity --es app.netlify.pinboardai.OPEN add`);
  await page.getByRole('heading', { name: "What's on your mind?" }).waitFor();
} catch (e) {
  // What went wrong first is what matters, also when the emulator itself is gone.
  console.log(e);
  try { shot('failed'); console.log(await page.evaluate(() => document.body.innerText)); } catch (x) { say(`and no picture: ${String(x.message).split('\n')[1] ?? x.message}`); }
  process.exit(1);
}

const alarms = adb('shell', 'dumpsys', 'alarm').toString();
if (!alarms.includes(ID)) throw new Error('No alarm was planned.');
// Leave the app the way a person does: home, then swiped away by the system.
adb('shell', 'input', 'keyevent', 'HOME');
await sleep(1500);
adb('shell', 'am', 'kill', ID);
for (let i = 0; i < 60; i++) {
  await sleep(5000);
  if (/Stretch/.test(adb('shell', 'dumpsys', 'notification', '--noredact').toString())) {
    adb('shell', 'cmd', 'statusbar', 'expand-notifications'); await sleep(1500); shot('alert');
    console.log('ok: the reminder rang with the app closed'); process.exit(0);
  }
}
shot('no-alert');
throw new Error('The reminder did not ring.');
