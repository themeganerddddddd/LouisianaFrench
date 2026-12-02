#!/usr/bin/env node
// Android smoke: a fresh install of a release build, driven by lfv. CI and developers run this file.
// Usage: npm run smoke:android
// Without LFV_APK it runs `lfv build` first. Exit 1 on the first failed step, after saving a
// screenshot and the device log to the evidence dir.

import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const LFV = join(dirname(fileURLToPath(import.meta.url)), 'lfv.mjs');

// Each step is one lfv command. Every tap and wait has a timeout, so a missing screen fails the run.
const STEPS = [
  ['wait', 'id:language-select-scroll'],
  ['shot', '01-language-select'],
  ['tap', 'desc:French, Louisiana French'],
  ['wait', 'id:home-scroll', '30'],
  ['shot', '02-home-day1'],
  ['tap', 'id:home-plan-cta'],
  ['wait', 'text:1 / 15', '30'],
  ['tap', 'desc:Play audio: Bonjour!'],
  ['tap', 'desc:Continue'],
  ['wait', 'text:2 / 15'],
  ['tap', 'desc:Bonjour!'],
  ['tap', 'desc:Check answer'],
  ['wait', 'text:Correct!'],
  ['shot', '03-activity2-correct'],
  ['tap', 'desc:Next Question'],
  ['wait', 'text:3 / 15'],
  ['key', 'BACK'],
  ['wait', 'id:home-scroll'],
  // Close and reopen: Home opens directly, so the Language choice was saved.
  ['open'],
  ['wait', 'id:home-scroll'],
  ['shot', '04-home-after-reopen'],
  // Review is disabled on a fresh Day 1. It opens only because the learned Word was saved.
  ['tap', 'id:home-review-control'],
  ['wait', 'id:daily-review-empty'],
  ['shot', '05-review-enabled'],
  ['tap', 'id:daily-review-home'],
  ['wait', 'id:home-scroll'],
  // Every Word on a fresh install is New; only the practised Word's own card may read Strong.
  ['tap', 'id:home-dictionary-control'],
  ['wait', 'id:dictionary-screen'],
  ['tap', 'text:Search English, target word, or category'],
  ['type', 'Bonjour'],
  ['key', 'BACK'],
  ['wait', 'id:dictionary-word-u01_w0001 > text:Strong'],
  ['shot', '06-dictionary-strong']
];

const env = { ...process.env };
const lfv = (args, stdout = 'inherit') => spawnSync(process.execPath, [LFV, ...args], { env, stdio: ['ignore', stdout, 'inherit'], encoding: 'utf8' });
const seconds = (since) => ((Date.now() - since) / 1000).toFixed(1);

function run(args) {
  const start = Date.now();
  const { status } = lfv(args);
  console.log(`${status === 0 ? 'ok  ' : 'FAIL'} ${seconds(start).padStart(6)}s  lfv ${args.join(' ')}`);
  return status === 0;
}

const t0 = Date.now();
if (!env.LFV_APK) {
  const built = lfv(['build'], 'pipe');
  if (built.status !== 0) {
    console.log(`FAIL ${seconds(t0).padStart(6)}s  lfv build`);
    console.log(`smoke FAILED: build ${seconds(t0)}s`);
    process.exit(1);
  }
  env.LFV_APK = built.stdout.trim().split('\n').pop();
  console.log(`ok  ${seconds(t0).padStart(7)}s  lfv build -> ${env.LFV_APK}`);
}

const tUp = Date.now();
let ok = run(['up']);
const tSteps = Date.now();
for (const step of ok ? STEPS : []) {
  if (!run(step)) {
    ok = false;
    break;
  }
}
const stepsTime = seconds(tSteps);
if (!ok) {
  const shot = lfv(['shot', 'failure'], 'pipe');
  const dumped = lfv(['dump'], 'pipe');
  // `shot` prints the file it wrote; the dump goes beside it so the CI artifact holds both.
  const dir = shot.stdout?.trim() && dirname(shot.stdout.trim().split('\n').pop());
  if (dir && dumped.stdout) writeFileSync(join(dir, 'failure-dump.txt'), dumped.stdout);
}
lfv(['logcat']);
lfv(['down']);
console.log(`smoke ${ok ? 'passed' : 'FAILED'}: up ${((tSteps - tUp) / 1000).toFixed(1)}s, steps ${stepsTime}s, total ${seconds(t0)}s`);
process.exit(ok ? 0 : 1);
