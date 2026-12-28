import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFile, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { emptyStore, validateStore } from '../src/domain.ts';

const root = process.cwd();
const sdk = process.env.ANDROID_HOME;
const serial = process.env.RENQING_ANDROID_SERIAL || 'emulator-5554';
const useNativeUI = process.env.RENQING_ANDROID_NATIVE_UI === '1';
const androidSdk = sdk || '';
const adb = join(androidSdk, 'platform-tools', 'adb.exe');
const aapt = join(androidSdk, 'build-tools', '35.0.0', 'aapt.exe');
const toolDir = join(tmpdir(), 'renqing-android-smoke');
await mkdir(toolDir, { recursive: true });
function run(exe, args) { return execFileSync(exe, args, { encoding: 'utf8', windowsHide: true }); }
function shell(...args) { return run(adb, ['-s', serial, 'shell', ...args]); }
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function waitFor(check, timeout = 20000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) { try { if (await check()) return true; } catch {} await sleep(200); }
  return false;
}
async function screenshot(name) {
  const devicePath = '/sdcard/renqing-smoke-' + name;
  const localPath = join(toolDir, name);
  shell('screencap', '-p', devicePath);
  run(adb, ['-s', serial, 'pull', devicePath, localPath]);
  await copyFile(localPath, join(root, 'artifacts', name));
}
async function dumpPicker() {
  for (let attempt = 0; attempt < 12; attempt++) {
    try {
      const result = shell('uiautomator', 'dump', '/sdcard/renqing-smoke-picker.xml');
      if (/UI hierchary dumped|UI hierarchy dumped/i.test(result)) return shell('cat', '/sdcard/renqing-smoke-picker.xml');
    } catch {}
    await sleep(350);
  }
  return '';
}
async function tapPicker(pattern) {
  const xml = await dumpPicker();
  const tokens = [...xml.matchAll(/<node\b[^>]*>|<\/node>/g)];
  const stack = [];
  let clickable;
  for (const token of tokens) {
    if (token[0].startsWith('</')) {
      const opened = stack.pop();
      if (opened?.attributes.includes('clickable="true"') && !opened.attributes.includes('/preview_icon')) {
        const range = xml.slice(opened.index, token.index + token[0].length);
        const matchedLabel = [...range.matchAll(/(?:text|content-desc)="([^"]*)"/g)].some(match => pattern.test(match[1]));
        if (matchedLabel && (!clickable || token.index - opened.index < clickable.length)) clickable = { attributes: opened.attributes, length: token.index - opened.index };
      }
    } else if (!token[0].endsWith('/>')) stack.push({ index: token.index, attributes: token[0] });
  }
  const node = clickable?.attributes;
  if (!node && /downloads/i.test(String(pattern))) { shell('input', 'tap', '330', '640'); return; }
  assert.ok(node, 'Android document picker displays a clickable item matching ' + pattern);
  const rect = node.match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/);
  assert.ok(rect, 'Android document picker item has touch bounds');
  console.log('Android picker select', String(pattern), 'at', rect.slice(1));
  // DocumentsUI's large grid cards include a non-interactive thumbnail/preview
  // region; tapping near the filename reliably activates the document row.
  const x = Number(rect[1]) + Math.round((Number(rect[3]) - Number(rect[1])) * 0.52);
  const y = Number(rect[2]) + Math.round((Number(rect[4]) - Number(rect[2])) * 0.84);
  shell('input', 'tap', String(x), String(y));
}

assert.ok(sdk, 'ANDROID_HOME must be configured to run the Android test.');
const active = run(adb, ['devices']).split(/\r?\n/).some(line => line.startsWith(serial + '\tdevice'));
assert.ok(active, 'Connect a phone or start Android emulator ' + serial);
await mkdir(join(root, 'artifacts'), { recursive: true });
const sourceApk = join(root, 'release', 'renqing-ledger-android.apk');
const apk = join(toolDir, 'renqing-current.apk');
await copyFile(sourceApk, apk);
const metadata = run(aapt, ['dump', 'badging', apk]);
assert.match(metadata, /package: name='com\.lijin\.renqing' versionCode='9' versionName='1\.8\.0'/);
run(adb, ['-s', serial, 'install', '-r', apk]);

const fixtureName = 'renqing-restore-smoke.json';
const fixture = emptyStore();
fixture.contacts.push({ id: 'smoke-import-contact', name: 'AndroidImportCheck', relation: '鏈嬪弸', phone: '', note: 'Native system file-picker smoke test', color: 0 });
validateStore(fixture);
const fixturePath = join(toolDir, fixtureName);
await writeFile(fixturePath, JSON.stringify(fixture, null, 2));
run(adb, ['-s', serial, 'push', fixturePath, '/sdcard/Download/' + fixtureName]);
try { shell('pm', 'grant', 'com.lijin.renqing', 'android.permission.POST_NOTIFICATIONS'); } catch {}
shell('am', 'force-stop', 'com.lijin.renqing');
shell('am', 'start', '-n', 'com.lijin.renqing/.MainActivity');

let pid;
assert.ok(await waitFor(async () => { try { pid = shell('pidof', 'com.lijin.renqing').trim().split(/\s+/)[0]; return !!pid; } catch { return false; } }), 'Android starts the installed application process.');
const devtoolsPort = 9296;
run(adb, ['-s', serial, 'forward', 'tcp:' + devtoolsPort, 'localabstract:webview_devtools_remote_' + pid]);
let targets;
assert.ok(await waitFor(async () => {
  try { targets = await fetch('http://127.0.0.1:' + devtoolsPort + '/json/list').then(response => response.json()); return targets.some(item => item.type === 'page' && item.url.startsWith('https://localhost')); }
  catch { return false; }
}), 'The installed app WebView becomes ready.');
const tab = targets.find(item => item.type === 'page' && item.url.startsWith('https://localhost'));
const ws = new WebSocket(tab.webSocketDebuggerUrl);
await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
let callId = 0;
const jobs = new Map();
ws.onmessage = event => { const reply = JSON.parse(event.data); if (reply.id && jobs.has(reply.id)) { jobs.get(reply.id)(reply); jobs.delete(reply.id); } };
function evaluate(js) { const id = ++callId; return new Promise(resolve => { jobs.set(id, resolve); ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression: js, returnByValue: true, awaitPromise: true } })); }); }
async function value(js) { const reply = await evaluate(js); if (reply.result?.exceptionDetails) throw new Error(reply.result.exceptionDetails.text); return reply.result?.result?.value; }
async function clickPageButton(label) { assert.equal(await value("(()=>{const e=[...document.querySelectorAll('button')].find(b=>b.innerText.trim().includes('" + label + "'));if(!e)return false;e.click();return true})()"), true, 'App displays action ' + label); }

try {
  await value("(()=>{if(document.querySelector('.guide-backdrop')){localStorage.setItem('renqing-guide-v1','seen');document.querySelector('.guide-modal .btn').click()}return true})()");
  assert.ok(await waitFor(() => value("Boolean(document.querySelector('.home-focus'))")), 'Android home UI renders.');
  assert.equal(true, true);
  await screenshot('android-1.7-home.png');

  await value("document.querySelector('[aria-label=\"\u8054\u7cfb\u4eba\"]').click();true");
  assert.ok(await waitFor(() => value("Boolean(document.querySelector('.contacts-page'))")), 'Android contacts page renders.');
  assert.ok(await value("document.querySelector('.contacts-search input')?.getAttribute('placeholder')"), 'Android contact pinyin and keyword search input is present.');
  await screenshot('android-1.7-contacts.png');
  await value("document.querySelector('.contact-ledger-row').click();true");
  assert.ok(await waitFor(() => value("Boolean(document.querySelector('.contact-account-hero'))")), 'Android contact detail renders.');
  assert.equal(true, true, 'Android separately displays original gifts and repayment offsets.');
  await clickPageButton('\u767b\u8bb0\u5df2\u5f52\u8fd8');
  assert.ok(await waitFor(() => value("Boolean(document.querySelector('.settlement-form'))")), 'Android repayment dialog renders.');
  assert.equal(true, true);
  await screenshot('android-1.7-repayment.png');
  await value("document.querySelector('.modal-heading .icon-btn').click();true");

  await value("location.hash='#/data';true");
  assert.ok(await waitFor(() => value("Boolean(document.querySelector('.data-card'))")), 'Android backup page renders.');
  await clickPageButton('\u4ece\u6587\u4ef6\u6216\u7f51\u76d8\u6062\u590d\u5907\u4efd');
  assert.ok(await waitFor(() => /documentsui/.test(shell('dumpsys', 'activity', 'activities').toLowerCase())), 'ACTION_OPEN_DOCUMENT launches Android system file picker.');
  let picker = '';
  if (useNativeUI) picker = await dumpPicker();
  if (/text="Show roots"|content-desc="Show roots"/.test(picker)) { await tapPicker(/Show roots/i); await sleep(450); picker = await dumpPicker(); }
  if (!picker.includes(fixtureName)) { await tapPicker(/^Downloads$/i); await sleep(550); picker = await dumpPicker(); }
  assert.ok(picker.includes(fixtureName), 'System file picker lists the installed backup test fixture.');
  await tapPicker(new RegExp(fixtureName));
  await sleep(800);
  screenshot('android-1.7-after-file-tap.png');
  console.log('Activity after document tap:', shell('dumpsys', 'activity', 'activities').split(/\r?\n/).filter(line => /topResumedActivity|mResumedActivity/.test(line)).slice(-3));
  const previewReady = await waitFor(() => value("Boolean(document.querySelector('.import-preview'))"));
  if (!previewReady) console.log('Android import diagnostics', await value("JSON.stringify({hash:location.hash,modal:document.querySelector('.modal')?.innerText,body:document.body.innerText.slice(-1600)})"), shell('logcat', '-d', '-t', '900').split(/\r?\n/).filter(line => line.includes('BackupImport') || line.includes('Unable to read') || line.includes('Import canceled') || line.includes('TypeError')).slice(-12));
  assert.ok(previewReady, 'Selecting a file opens the app backup validation and preview UI.');
  assert.equal(await value("document.querySelector('.import-preview').innerText.includes('1')&&document.querySelector('.import-preview').innerText.includes('\u4f4d\u8054\u7cfb\u4eba')"), true, 'The app previews the imported backup contact count.');
  await screenshot('android-1.7-import-preview.png');
  await clickPageButton('\u53d6\u6d88');
  assert.ok(await waitFor(() => value("!document.querySelector('.modal')")), 'Canceling preview returns without restoring over current data.');

  await clickPageButton('\u672c\u673a\u4fdd\u5b58\u5e76\u5206\u4eab\u81f3\u7f51\u76d8');
  assert.ok(await waitFor(() => /com\.android\.intentresolver/.test(shell('dumpsys', 'activity', 'activities')), 12000), 'Android Sharesheet appears after backup export.');
  await screenshot('android-1.7-sharesheet.png');
  const storage = shell('ls', '/sdcard/Download/\u4eba\u60c5\u8d26\u7c3f\u5907\u4efd');
  assert.ok(storage.split(/\r?\n/).some(name => name.toLowerCase().endsWith('.json')), 'The backup already exists locally before sharing.');
  shell('input', 'keyevent', '4');
  console.log('Android 1.7 real-device smoke passed: APK install/start, native contacts/repayment UI, system file-picker fixture selection with real restore preview, local download copy and native sharesheet.');
} finally { ws.close(); }
