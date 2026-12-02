#!/usr/bin/env node
// Drive Louisiana Languages on an isolated Android emulator, through Expo Go or a release APK.
// Usage: lfv.mjs <up|doctor|open|dump|tap|wait|type|key|swipe|shot|rec-start|rec-stop|logs|logcat|build|down> [args]
// Run `lfv.mjs help` for details. State lives in $TMPDIR/lfv-<port>/; evidence in tmp/verify/<stamp>/.

import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { tmpdir, homedir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
const PORT = Number(process.env.LFV_PORT || 8097);
const EMU_PORT = Number(process.env.LFV_EMU_PORT || 5580);
const AVD = process.env.LFV_AVD || 'lf-api35';
const SERIAL = `emulator-${EMU_PORT}`;
const RUN_DIR = join(tmpdir(), `lfv-${PORT}`);
const STATE = join(RUN_DIR, 'state.json');
const METRO_SESSION = `lfv-metro-${PORT}`;
const EXPO_GO = 'host.exp.exponent';
const APP_URL = `exp://127.0.0.1:${PORT}`;
// LFV_APK drives an installed release build instead of Expo Go and Metro. LFV_ATTACH=1 uses an
// emulator that something else started (the CI emulator action) and leaves it running on `down`.
const APK = process.env.LFV_APK ? resolve(process.env.LFV_APK) : null;
const ATTACH = process.env.LFV_ATTACH === '1';
const APP_ID = JSON.parse(readFileSync(join(ROOT, 'app.json'), 'utf8')).expo.android.package;
const RELEASE_APK = join(ROOT, 'android', 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk');
const { supabaseHosts } = createRequire(import.meta.url)('../../../../scripts/release/config.js');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const die = (msg) => {
  console.error(`lfv: ${msg}`);
  process.exit(1);
};

function sh(cmd, args, opts = {}) {
  return execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], ...opts }).trim();
}
function trySh(cmd, args, opts) {
  try {
    return sh(cmd, args, opts);
  } catch {
    return null;
  }
}
const adb = (...args) => sh('adb', ['-s', SERIAL, ...args]);
const tryAdb = (...args) => trySh('adb', ['-s', SERIAL, ...args]);

function loadState() {
  return existsSync(STATE) ? JSON.parse(readFileSync(STATE, 'utf8')) : {};
}
function saveState(patch) {
  mkdirSync(RUN_DIR, { recursive: true });
  writeFileSync(STATE, JSON.stringify({ ...loadState(), ...patch }, null, 2));
}
function evidenceDir() {
  const s = loadState();
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  // An explicit LFV_EVIDENCE wins over a dir saved by an earlier run that never reached `down`.
  const dir = process.env.LFV_EVIDENCE || s.evidenceDir || join(ROOT, 'tmp', 'verify', stamp);
  mkdirSync(dir, { recursive: true });
  if (dir !== s.evidenceDir) saveState({ evidenceDir: dir });
  return dir;
}

// adb keeps an `offline` line for an emulator that has stopped; only `device` is a usable emulator.
const deviceLines = () => (trySh('adb', ['devices']) || '').split('\n').filter((l) => l.startsWith(`${SERIAL}\t`));
const deviceAttached = () => deviceLines().some((l) => l.endsWith('\tdevice'));
// Any state counts: an emulator that is still booting shows as `offline` and still holds the port.
const deviceListed = () => deviceLines().length > 0;
const bootCompleted = () => tryAdb('shell', 'getprop', 'sys.boot_completed') === '1';
const metroStatus = () => trySh('curl', ['-s', '--max-time', '2', `http://localhost:${PORT}/status`]);
const metroRunning = () => trySh('tmux', ['has-session', '-t', METRO_SESSION]) !== null;
const pidAlive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
// A saved PID is ours only while it still runs the command `up` launched: the OS reuses PIDs.
const ownEmulator = (pid) => Boolean(pid) && (trySh('ps', ['-o', 'args=', '-p', String(pid)]) || '').includes(`-avd ${AVD} -port ${EMU_PORT} -read-only`);

async function until(check, timeoutMs, label) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    if (await check()) return;
    await sleep(1000);
  }
  die(`timed out after ${timeoutMs / 1000}s waiting for ${label}`);
}

function expoGoApk() {
  const cache = join(homedir(), '.expo', 'android-apk-cache');
  const sdk = JSON.parse(readFileSync(join(ROOT, 'node_modules', 'expo', 'package.json'), 'utf8')).version.split('.')[0];
  const apk = existsSync(cache) && readdirSync(cache).filter((f) => f.startsWith(`Expo-Go-${sdk}.`)).sort().pop();
  if (!apk) die(`no Expo Go ${sdk}.x APK in ${cache}; run \`npx expo start --android\` once against any device to download it`);
  return join(cache, apk);
}

// ---- UI tree -------------------------------------------------------------

function tryDumpNodes() {
  // uiautomator refuses to dump while an animation is running; retry briefly.
  for (let i = 0; i < 5; i++) {
    // A dump can hang indefinitely while the app is starting; time it out and retry.
    const out = trySh('adb', ['-s', SERIAL, 'exec-out', 'uiautomator', 'dump', '/dev/tty'], { timeout: 15000 });
    if (out && out.includes('<hierarchy')) return parseNodes(out.slice(out.indexOf('<?xml'), out.lastIndexOf('</hierarchy>') + 12));
    spawnSync('sleep', ['0.5']);
  }
  return null;
}
const dumpNodes = () => tryDumpNodes() ?? die('uiautomator dump failed (is the screen on and the app in front?)');

function parseNodes(xml) {
  const unescape = (s) => s.replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#10;/g, '\n').replace(/&amp;/g, '&');
  const nodes = [];
  for (const m of xml.matchAll(/<node ([^>]*?)\/?>/g)) {
    const attrs = Object.fromEntries([...m[1].matchAll(/([\w-]+)="([^"]*)"/g)].map(([, k, v]) => [k, unescape(v)]));
    const b = attrs.bounds?.match(/\[(\d+),(\d+)\]\[(\d+),(\d+)\]/);
    if (!b) continue;
    const [x1, y1, x2, y2] = b.slice(1).map(Number);
    nodes.push({ id: attrs['resource-id'] || '', text: attrs.text || '', desc: attrs['content-desc'] || '', clickable: attrs.clickable === 'true', x1, y1, x2, y2 });
  }
  return nodes;
}

// Selector forms: id:<testID>, text:<exact>, has:<substring of text or desc>, desc:<exact>.
// A bare value is treated as id:.
function matcher(selector) {
  const i = selector.indexOf(':');
  const kind = i > 0 ? selector.slice(0, i) : 'id';
  const value = i > 0 ? selector.slice(i + 1) : selector;
  const fns = {
    id: (n) => n.id === value,
    text: (n) => n.text === value,
    desc: (n) => n.desc === value,
    has: (n) => n.text.includes(value) || n.desc.includes(value)
  };
  if (!fns[kind]) die(`unknown selector kind "${kind}" (use id:, text:, desc:, has:)`);
  return fns[kind];
}

const visible = (n) => n.x2 > n.x1 && n.y2 > n.y1;

// `<outer> > <inner>` matches an inner node within the outer node's bounds, such as one card's label.
function findNode(selector) {
  const parts = selector.split(' > ');
  if (parts.length > 2) die(`selector "${selector}" has ${parts.length} parts; use "<outer> > <inner>" with exactly two`);
  const nodes = dumpNodes().filter(visible);
  const [outer, inner] = parts;
  if (!inner) return nodes.find(matcher(outer));
  const box = nodes.find(matcher(outer));
  const isInner = matcher(inner);
  return box && nodes.find((n) => n !== box && isInner(n) && n.x1 >= box.x1 && n.y1 >= box.y1 && n.x2 <= box.x2 && n.y2 <= box.y2);
}

async function waitFor(selector, timeoutMs = 20000) {
  let node;
  await until(() => (node = findNode(selector)), timeoutMs, selector);
  return node;
}

// ---- commands ------------------------------------------------------------

// Metro and `build` never read .env files (.env.local may name production). By default the app
// boots on the fake account client and the Supabase values point at a host that cannot resolve,
// so no Supabase or Google call can leave the emulator. LFV_SUPABASE=dev forwards the Dev values
// exported in this shell instead, and only when they name the Dev (preview) project.
function appEnv() {
  const mode = accountMode();
  const env = { EXPO_NO_DOTENV: '1' };
  if (mode === 'fake') {
    Object.assign(env, { EXPO_PUBLIC_E2E: '1', EXPO_PUBLIC_SUPABASE_URL: 'https://supabase.e2e.invalid', EXPO_PUBLIC_SUPABASE_ANON_KEY: 'e2e-fake' });
  } else {
    for (const key of ['EXPO_PUBLIC_SUPABASE_URL', 'EXPO_PUBLIC_SUPABASE_ANON_KEY']) {
      env[key] = process.env[key] || die(`LFV_SUPABASE=dev needs ${key} for the Dev project exported in this shell`);
    }
    const url = env.EXPO_PUBLIC_SUPABASE_URL;
    if (!URL.canParse(url) || new URL(url).host !== supabaseHosts.preview) {
      die('LFV_SUPABASE=dev refuses an EXPO_PUBLIC_SUPABASE_URL that is not the Dev project in scripts/release/config.js');
    }
    env.EXPO_PUBLIC_E2E = '0';
  }
  console.error(`lfv: account client = ${mode}`);
  return env;
}

function accountMode() {
  const mode = process.env.LFV_SUPABASE || 'fake';
  if (mode !== 'fake' && mode !== 'dev') die(`LFV_SUPABASE must be fake or dev, not "${mode}"`);
  return mode;
}

// Gradle does not count env vars as task inputs, so it can reuse a JS bundle built for the other
// account mode. Read the bundle inside the APK and refuse it unless it matches `mode`: the fake
// client and no supabase.co host, or the Dev host alone and no fake client.
// check-export.js resolves the marker file against the working directory.
function readMarkerIn(root) {
  const cwd = process.cwd();
  process.chdir(root);
  try {
    return createRequire(import.meta.url)('../../../../scripts/release/check-export.js').readMarker();
  } finally {
    process.chdir(cwd);
  }
}

function checkApk(apk, mode) {
  const bundle = execFileSync('unzip', ['-p', apk, 'assets/index.android.bundle'], { maxBuffer: 256 << 20 });
  const marker = readMarkerIn(ROOT);
  const fake = bundle.includes(marker);
  const hosts = new Set([...bundle.toString('latin1').matchAll(/\/\/([a-z0-9-]+\.supabase\.co)/g)].map((m) => m[1]));
  const devOnly = hosts.size === 1 && hosts.has(supabaseHosts.preview);
  const ok = mode === 'fake' ? fake && hosts.size === 0 : !fake && devOnly;
  const found = `fake account client ${fake ? 'present' : 'absent'}, ${hosts.size} supabase.co host(s)${devOnly ? ' (the Dev host)' : ''}`;
  if (!ok) die(`${apk} does not match LFV_SUPABASE=${mode}: ${found}`);
  console.error(`lfv: APK bundle matches LFV_SUPABASE=${mode}: ${found}`);
}

async function up() {
  const env = APK ? null : appEnv();
  if (APK && !existsSync(APK)) die(`LFV_APK names ${APK}, which does not exist; run \`lfv build\``);
  if (APK) checkApk(APK, accountMode());
  if (ATTACH) {
    if (!deviceAttached()) die(`LFV_ATTACH=1 but ${SERIAL} is not attached`);
    // A PID saved by an earlier run is not this emulator; drop it so `down` has nothing to signal.
    saveState({ emuPid: null });
  } else if (deviceListed() && !ownEmulator(loadState().emuPid)) {
    die(`${SERIAL} already exists and was not started by lfv; pick another LFV_EMU_PORT`);
  }
  // An emulator lfv started and that is still booting is waited for below, never started twice.
  if (!deviceListed()) {
    // -read-only lets this AVD run next to a copy the user already has open, and discards
    // every install and app-data change on exit, so each `up` starts from an empty data dir.
    // -no-window selects qemu-system-*-headless, which segfaults on this Fedora host; the
    // windowed binary with a hidden window boots fine.
    const emu = spawn('emulator', ['-avd', AVD, '-port', String(EMU_PORT), '-read-only', '-qt-hide-window', '-no-audio', '-no-boot-anim', '-no-snapshot'], {
      detached: true,
      stdio: ['ignore', 'ignore', 'ignore']
    });
    emu.unref();
    saveState({ emuPid: emu.pid, serial: SERIAL });
    console.error(`lfv: booting ${AVD} as ${SERIAL} (pid ${emu.pid})`);
  }
  await until(() => deviceAttached() && bootCompleted(), 240000, `${SERIAL} boot`);
  adb('shell', 'settings', 'put', 'global', 'window_animation_scale', '0');
  adb('shell', 'settings', 'put', 'global', 'transition_animation_scale', '0');
  adb('shell', 'settings', 'put', 'global', 'animator_duration_scale', '0');
  if (APK) {
    // Uninstall first so every `up` is a fresh install, also on an attached emulator.
    tryAdb('uninstall', APP_ID);
    console.error(`lfv: installing ${APK}`);
    adb('install', APK);
  } else {
    await startExpoGo(env);
  }
  await open();
  console.log(`ready: ${SERIAL} running ${APK ? APP_ID : APP_URL}; evidence -> ${evidenceDir()}`);
}

async function startExpoGo(env) {
  if (!tryAdb('shell', 'pm', 'path', EXPO_GO)) {
    console.error('lfv: installing Expo Go');
    adb('install', '-r', expoGoApk());
  }
  if (!metroRunning()) {
    mkdirSync(RUN_DIR, { recursive: true });
    const log = join(RUN_DIR, 'metro.log');
    // `tmux -e` sets the env even when a tmux server with another environment is already running.
    const tmuxEnv = Object.entries(env).flatMap(([key, value]) => ['-e', `${key}=${value}`]);
    sh('tmux', ['new-session', '-d', '-s', METRO_SESSION, '-c', ROOT, ...tmuxEnv, `CI=1 npx expo start --localhost --port ${PORT} 2>&1 | tee ${log}`]);
    saveState({ metroSession: METRO_SESSION, metroLog: log });
    console.error(`lfv: Metro starting on ${PORT} (tmux ${METRO_SESSION})`);
  }
  await until(() => metroStatus() === 'packager-status:running', 120000, `Metro on ${PORT}`);
  adb('reverse', `tcp:${PORT}`, `tcp:${PORT}`);
}

const appRendered = (nodes) => nodes.some((n) => ['language-select-scroll', 'home-scroll'].includes(n.id));

// A release build has no Metro and no Expo Go screens. A JS error on start kills its process, so a
// missing process fails at once instead of waiting out the render timeout.
async function openApk() {
  tryAdb('shell', 'am', 'force-stop', APP_ID);
  adb('shell', 'am', 'start', '-W', '-n', `${APP_ID}/.MainActivity`);
  await until(() => {
    const nodes = tryDumpNodes();
    // Checked after the dump, which fails when the app dies while it runs. A failed dump of a live
    // app is retried until the timeout. A failed adb call (null) is no verdict; `none` is pidof
    // itself finding no process.
    if (tryAdb('shell', 'pidof', APP_ID, '||', 'echo', 'none') === 'none') die(`${APP_ID} is not running: it crashed or closed on start (run \`lfv logcat\`)`);
    return Boolean(nodes) && appRendered(nodes);
  }, 120000, 'the app to render (language-select-scroll or home-scroll)');
  console.error('lfv: app is on screen');
}

async function open() {
  if (APK) return openApk();
  tryAdb('shell', 'am', 'force-stop', EXPO_GO);
  // Starting Expo Go right after force-stop often closes it at once, back to the launcher.
  await sleep(1500);
  const launch = () => adb('shell', 'am', 'start', '-a', 'android.intent.action.VIEW', '-d', APP_URL, EXPO_GO);
  launch();
  // First bundle on a cold Metro takes ~1-2 min. Ready = a screen of this app, not Expo Go chrome.
  // A fresh Expo Go opens its developer-menu card over the app on first launch; dismiss it.
  await until(() => {
    const nodes = dumpNodes();
    if (nodes.some((n) => n.id.startsWith('com.google.android.apps.nexuslauncher:'))) {
      launch();
      return false;
    }
    if (nodes.some((n) => n.text.startsWith('This is the developer menu'))) {
      const next = nodes.find((n) => n.text === 'Continue');
      if (next) tapNode(next);
      return false;
    }
    if (nodes.some((n) => n.text.startsWith('SDK version'))) {
      const close = nodes.find((n) => n.desc === 'Close');
      if (close) tapNode(close);
      return false;
    }
    return appRendered(nodes);
  }, 240000, 'the app to render (language-select-scroll or home-scroll)');
  // Expo Go's floating "Tools" gear sits on top of id:home-language-flag and swallows its taps.
  if (findNode('desc:Tools')) {
    await tap('desc:Tools');
    await waitFor('has:SDK version');
    swipe('up');
    await tap('text:Tools button');
    adb('shell', 'input', 'keyevent', 'KEYCODE_BACK');
    await until(() => !findNode('desc:Tools') && !findNode('has:SDK version'), 10000, 'the Tools gear to hide');
  }
  console.error('lfv: app is on screen');
}

function swipe(direction) {
  const [a, b] = direction === 'down' ? [700, 1800] : [1800, 700];
  adb('shell', 'input', 'swipe', '540', String(a), '540', String(b), '300');
}

function doctor() {
  const s = loadState();
  const app = APK ? APP_ID : EXPO_GO;
  const checks = [
    ...(ATTACH ? [] : [['emulator started by lfv', ownEmulator(s.emuPid)]]),
    [`${SERIAL} attached and booted`, deviceAttached() && bootCompleted()],
    [`${app} installed`, Boolean(deviceAttached() && tryAdb('shell', 'pm', 'path', app))],
    ...(APK
      ? []
      : [
          [`Metro on ${PORT} serves ${ROOT}`, metroStatus() === 'packager-status:running' && metroRunning()],
          [`adb reverse tcp:${PORT}`, (tryAdb('reverse', '--list') || '').includes(`tcp:${PORT}`)]
        ]),
    [`${app} in front`, (tryAdb('shell', 'dumpsys', 'activity', 'activities') || '').split('\n').some((l) => l.includes('topResumedActivity=') && l.includes(`${app}/`))]
  ];
  for (const [name, ok] of checks) console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`);
  if (s.evidenceDir) console.log(`evidence: ${s.evidenceDir}`);
  process.exit(checks.every(([, ok]) => ok) ? 0 : 1);
}

function dump(raw) {
  for (const n of dumpNodes().filter(visible)) {
    if (!raw && !n.id && !n.text && !n.desc) continue;
    const label = [n.id && `id:${n.id}`, n.text && `text:${JSON.stringify(n.text)}`, n.desc && `desc:${JSON.stringify(n.desc)}`].filter(Boolean).join(' ');
    console.log(`${label}${n.clickable ? ' [tap]' : ''} @${(n.x1 + n.x2) >> 1},${(n.y1 + n.y2) >> 1}`);
  }
}

const tapNode = (n) => adb('shell', 'input', 'tap', String((n.x1 + n.x2) >> 1), String((n.y1 + n.y2) >> 1));

async function tap(selector) {
  tapNode(await waitFor(selector, 10000));
  console.error(`lfv: tapped ${selector}`);
}

function type(text) {
  // `input text` needs spaces as %s and shell metacharacters escaped.
  const escaped = text.replace(/([\\'"`$&|;<>()*?#~!])/g, '\\$1').replace(/ /g, '%s');
  adb('shell', 'input', 'text', escaped);
}

function shot(name) {
  const file = join(evidenceDir(), name.endsWith('.png') ? name : `${name}.png`);
  writeFileSync(file, execFileSync('adb', ['-s', SERIAL, 'exec-out', 'screencap', '-p'], { maxBuffer: 64 << 20, timeout: 30000 }));
  console.log(file);
}

function recStart(name) {
  const remote = '/sdcard/lfv-rec.mp4';
  const rec = spawn('adb', ['-s', SERIAL, 'shell', 'screenrecord', '--bit-rate', '4000000', remote], { detached: true, stdio: 'ignore' });
  rec.unref();
  saveState({ rec: { pid: rec.pid, remote, name: name.endsWith('.mp4') ? name : `${name}.mp4` } });
  console.error('lfv: recording (max 180s); stop with rec-stop');
}

async function recStop() {
  const { rec } = loadState();
  if (!rec) die('no recording in progress');
  tryAdb('shell', 'pkill', '-INT', 'screenrecord');
  await sleep(1500);
  const file = join(evidenceDir(), rec.name);
  adb('pull', rec.remote, file);
  saveState({ rec: null });
  console.log(file);
}

// A release APK with the JS bundle inside, built with the same env as `up` (the fake account client
// by default). x86_64 only: it runs on the emulator and builds in a fraction of the four-ABI time.
function build() {
  const mode = accountMode();
  const env = { ...process.env, ...appEnv() };
  const pkgPath = join(ROOT, 'package.json');
  const pkg = readFileSync(pkgPath, 'utf8');
  // Child output goes to stderr so stdout carries only the APK path.
  const opts = { cwd: ROOT, env, stdio: ['ignore', 2, 2] };
  try {
    // --clean regenerates android/ from app.json as CI does, and drops every earlier Gradle output,
    // the JS bundle included.
    execFileSync('npx', ['expo', 'prebuild', '--clean', '--platform', 'android', '--no-install'], opts);
  } finally {
    // prebuild rewrites the android and ios scripts in package.json; keep the committed ones.
    writeFileSync(pkgPath, pkg);
  }
  execFileSync('./gradlew', ['assembleRelease', '-PreactNativeArchitectures=x86_64'], { ...opts, cwd: join(ROOT, 'android') });
  checkApk(RELEASE_APK, mode);
  console.log(RELEASE_APK);
}

function logcat() {
  const file = join(evidenceDir(), 'logcat.txt');
  // adb waits forever for a missing device; a smoke whose emulator died must still finish.
  const { status, stdout, stderr, error } = spawnSync('adb', ['-s', SERIAL, 'logcat', '-d'], { maxBuffer: 256 << 20, timeout: 30000 });
  if (stdout?.length) writeFileSync(file, stdout);
  if (status !== 0) {
    const why = error?.code === 'ETIMEDOUT' ? 'no answer in 30 s: is it attached?' : error?.message || String(stderr).trim() || `exit ${status}`;
    die(`could not read the device log of ${SERIAL} (${why})${stdout?.length ? `; saved the part read to ${file}` : ''}`);
  }
  console.log(file);
}

function down() {
  const s = loadState();
  if (s.rec) tryAdb('shell', 'pkill', '-INT', 'screenrecord');
  if (metroRunning()) trySh('tmux', ['kill-session', '-t', METRO_SESSION]);
  // Stop only the emulator this run's `up` started: never an attached one, never a reused PID.
  if (!ATTACH && ownEmulator(s.emuPid)) {
    tryAdb('emu', 'kill');
    // Wait until the emulator has left adb, or an `up` straight after this one finds it still attached.
    const end = Date.now() + 30000;
    while ((pidAlive(s.emuPid) || deviceAttached()) && Date.now() < end) spawnSync('sleep', ['1']);
    if (ownEmulator(s.emuPid)) process.kill(s.emuPid, 'SIGTERM');
  }
  // Keep the evidence dir; drop only run state.
  if (existsSync(STATE)) writeFileSync(STATE, JSON.stringify({ lastEvidenceDir: s.evidenceDir }, null, 2));
  console.log(`down. evidence kept at ${s.evidenceDir || '(none captured)'}`);
}

const HELP = `lfv — drive Louisiana Languages on an isolated emulator (${SERIAL}, Metro ${PORT})
  up                    boot ${AVD} read-only, install Expo Go, start Metro, open the app
  doctor                read-only health check; exit 1 if anything is off
  open                  force-stop Expo Go and reopen the app (keeps app data)
  dump [--raw]          list on-screen nodes: id:/text:/desc: handles, [tap], centre
  tap <sel>             wait up to 10s for <sel>, tap its centre
  wait <sel> [secs]     wait for <sel> (default 20s); exit 1 on timeout
  type <text>           type into the focused field
  key <KEYCODE>         e.g. BACK, ENTER, TAB
  swipe up|down         scroll the screen
  shot <name>           screenshot -> evidence dir (prints path)
  rec-start <name>      start screen recording; rec-stop pulls the .mp4 to the evidence dir
  logs                  last 60 lines of Metro output (JS errors land here)
  logcat                device log -> evidence dir (prints path)
  build                 clean release APK build (x86_64, same account env as up), bundle checked; prints its path
  down                  stop Metro and the emulator lfv started; evidence is kept
Selectors: id:<testID> (default), text:<exact>, desc:<exact>, has:<substring>;
  '<outer> > <inner>' matches <inner> inside <outer>'s bounds.
Env: LFV_PORT, LFV_EMU_PORT, LFV_AVD, LFV_EVIDENCE, LFV_SUPABASE (fake by default, or dev),
  LFV_APK (drive this release APK, fresh install, no Metro), LFV_ATTACH=1 (use a running emulator).`;

const [cmd, ...args] = process.argv.slice(2);
const commands = {
  up,
  doctor,
  open,
  dump: () => dump(args.includes('--raw')),
  tap: () => tap(args[0] || die('tap needs a selector')),
  wait: async () => {
    await waitFor(args[0] || die('wait needs a selector'), Number(args[1] || 20) * 1000);
  },
  type: () => type(args.join(' ')),
  key: () => adb('shell', 'input', 'keyevent', `KEYCODE_${(args[0] || die('key needs a name')).toUpperCase()}`),
  swipe: () => swipe(args[0]),
  shot: () => shot(args[0] || die('shot needs a name')),
  'rec-start': () => recStart(args[0] || die('rec-start needs a name')),
  'rec-stop': recStop,
  logs: () => console.log((existsSync(join(RUN_DIR, 'metro.log')) ? readFileSync(join(RUN_DIR, 'metro.log'), 'utf8') : '').split('\n').slice(-60).join('\n')),
  logcat,
  build,
  down,
  help: () => console.log(HELP)
};
if (!commands[cmd]) {
  console.log(HELP);
  process.exit(cmd ? 1 : 0);
}
await commands[cmd]();
