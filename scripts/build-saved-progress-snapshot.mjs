#!/usr/bin/env node
// Builds a saved-progress snapshot for src/__tests__/savedProgressUpgrade.test.js.
// It replays one learner through a released commit's own storage, review and Catalog
// modules, in the order that release's screens call them, so the fixture is never hand-built.
//
// Usage: node scripts/build-saved-progress-snapshot.mjs <release commit> <version>
// Writes src/test/fixtures/savedProgress/release-<version>.json.
import { transformSync } from '@babel/core';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import Module, { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

// Same zone as jest.globalSetup.js, so local day keys match the test.
process.env.TZ = 'America/Chicago';

const [commit, version] = process.argv.slice(2);
if (!commit || !version) {
  console.error('Usage: node scripts/build-saved-progress-snapshot.mjs <release commit> <version>');
  process.exit(2);
}

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const sha = execFileSync('git', ['rev-parse', `${commit}^{commit}`], { cwd: root, encoding: 'utf8' }).trim();
const releaseDir = mkdtempSync(join(tmpdir(), 'saved-progress-'));
process.on('exit', () => rmSync(releaseDir, { recursive: true, force: true }));

function loadRelease() {
  const archive = execFileSync('git', ['archive', sha, 'src/utils', 'src/data', 'src/constants'], {
    cwd: root,
    maxBuffer: 1 << 28
  });
  execFileSync('tar', ['-x', '-C', releaseDir], { input: archive });

  const store = new Map();
  const shimDir = join(releaseDir, 'node_modules/@react-native-async-storage/async-storage');
  mkdirSync(shimDir, { recursive: true });
  writeFileSync(join(shimDir, 'index.js'), 'module.exports = globalThis.__releaseAsyncStorage;\n');
  globalThis.__releaseAsyncStorage = {
    getItem: async (key) => (store.has(key) ? store.get(key) : null),
    setItem: async (key, value) => { store.set(key, String(value)); },
    removeItem: async (key) => { store.delete(key); }
  };

  const loadJs = Module._extensions['.js'];
  const releaseSrc = join(releaseDir, 'src') + sep;
  const currentSrc = join(root, 'src') + sep;
  Module._extensions['.js'] = (module, filename) => {
    if (filename.startsWith(currentSrc)) {
      throw new Error(`Release module resolved to the current checkout: ${filename}`);
    }
    if (!filename.startsWith(releaseSrc)) return loadJs(module, filename);
    const { code } = transformSync(
      readFileSync(filename, 'utf8'),
      { filename, babelrc: false, configFile: false, plugins: ['@babel/plugin-transform-modules-commonjs'] }
    );
    module._compile(code, filename);
  };

  const require = createRequire(join(releaseDir, 'src/index.js'));
  let modules;
  try {
    modules = {
    store,
    storage: require('./utils/storage.js'),
    clock: require('./utils/clock.js'),
    review: require('./utils/spacedRepetition.js'),
    reviewQueue: require('./utils/reviewQueue.js'),
    outcomes: require('./utils/activityOutcome.js'),
    catalog: require('./data/lessonLoader.js')
    };
  } finally {
    Module._extensions['.js'] = loadJs;
  }
  return modules;
}

const release = loadRelease();
const { storage, review, reviewQueue, outcomes, catalog } = release;
let now = null;
release.clock.__test.setClockSource(() => new Date(now));
const setTime = (day, hour) => { now = new Date(2026, 10, day, hour, 0, 0); };

async function chooseLanguage(language) {
  await storage.setDefaultLanguage(language);
  await storage.markLanguageSelected();
}

// The first Lesson each Card was answered in, so the test knows which copy of a shared Card id
// the learner's record belongs to.
const firstPlayedIn = {};

// LessonRunner: answers every Activity in order. A wrong answer sends the learner to
// Mistake Review, which they leave before fixing, so the Mistake stays pending.
async function playLesson(language, lessonId, wrongCardIds = []) {
  const lesson = catalog.getLessonById(language, lessonId);
  await storage.setLastWorkedUnit(language, lesson.unit);
  const due = new Set((await review.getDueReviewItems(lesson.activities)).map((a) => a.cardId));
  const activities = lesson.activities.map((a) => ({ ...a, isReview: due.has(a.cardId) }));
  let xp = 0;
  let mistakeCount = 0;

  for (const [index, activity] of activities.entries()) {
    firstPlayedIn[activity.cardId] ??= lessonId;
    const wasCorrect = !wrongCardIds.includes(activity.cardId);
    if (!wasCorrect) mistakeCount += 1;
    const outcome = await outcomes.recordActivityOutcome({
      sessionKind: 'lesson',
      language,
      activity,
      wasCorrect,
      userAnswer: wasCorrect ? null : 'a wrong answer',
      lessonId,
      lessonType: lesson.type,
      isLastActivity: index === activities.length - 1,
      mistakeCount
    });
    xp += outcome.xpDelta;
    if (outcome.nextStep === 'mistakeReview') return;
  }

  await storage.recordStudyAndXp(language, xp);
  await storage.markLessonComplete(language, lessonId);
}

// DailyReviewScreen: answers the whole queue, then marks the day and awards XP.
async function playDailyReview(language, wrongCardIds = []) {
  const queue = await reviewQueue.getDailyReviewQueue(language);
  let xp = 0;
  for (const [index, activity] of queue.entries()) {
    const wasCorrect = !wrongCardIds.includes(activity.cardId);
    const outcome = await outcomes.recordActivityOutcome({
      sessionKind: 'dailyReview',
      language,
      activity,
      wasCorrect,
      userAnswer: wasCorrect ? null : 'a wrong answer',
      isLastActivity: index === queue.length - 1
    });
    xp += outcome.xpDelta;
  }
  await storage.markLanguageDailyReviewDone(language, storage.getTodayKey());
  await storage.recordStudyAndXp(language, xp);
}

// What the released Home showed for one Language at the moment of the update.
async function releaseShows(language) {
  const profile = await storage.getProfile(language);
  const lessons = await storage.getLessonProgress();
  const wordProgress = await storage.getWordProgress();
  const rowIds = (words) => [...new Set(words.map((word) => word.rowId || word.id).filter(Boolean))];
  const masteredOf = (ids) => ids.filter((id) => wordProgress[`${language}:${id}`]?.status === 'mastered').length;
  const catalogWords = rowIds(catalog.getAllWords(language));
  const currentUnit = catalog.getUnits(language).find((unit) =>
    unit.lessons.some((lesson) => !lessons[`${language}:${lesson.id}`]?.completed));
  const unitWords = rowIds((currentUnit?.lessons ?? []).flatMap((lesson) => lesson.words || []));
  return {
    xp: profile.xp,
    streak: profile.streak,
    completedLessons: Object.keys(lessons).filter((key) => key.startsWith(`${language}:`) && lessons[key].completed).length,
    pendingMistakes: (await storage.getPendingMistakes(language)).length,
    reviewCount: (await reviewQueue.getDailyReviewQueue(language)).length,
    masteryPercent: Math.round((masteredOf(catalogWords) / catalogWords.length) * 100),
    currentUnitMasteredWords: masteredOf(unitWords),
    currentUnitTotalWords: unitWords.length
  };
}

const cardsOfType = (language, lessonId, type) =>
  catalog.getLessonById(language, lessonId).activities.filter((a) => a.type === type).map((a) => a.cardId);
// A Card id that 1.0.4 shared between two Lessons (src/data/legacyCardIds.json).
const SHARED_CAJUN_CARD = 'cajun:match:u01_w0001:step15';
// Different misses per Language, so a bug that swaps the two Languages changes what Home shows.
const KREOLE_REVIEW_MISSES = cardsOfType('kreole', 'kreole_u01_l01', 'multiple_choice').slice(0, 2);
const CAJUN_LESSON_MISSES = cardsOfType('cajun', 'cajun_u01_l03', 'multiple_choice').slice(0, 2);

// Both Languages study on different days, so each has its own streak and Daily Review log.
setTime(19, 10);
await chooseLanguage('kreole');
await playLesson('kreole', 'kreole_u01_l01');

setTime(20, 10);
await chooseLanguage('cajun');
await playLesson('cajun', 'cajun_u01_l01');

setTime(20, 18);
await chooseLanguage('kreole');
await playDailyReview('kreole', KREOLE_REVIEW_MISSES);

setTime(21, 12);
await playLesson('kreole', 'kreole_u01_l02');

setTime(21, 18);
await chooseLanguage('cajun');
await playDailyReview('cajun', [SHARED_CAJUN_CARD]);

setTime(22, 9);
await playLesson('cajun', 'cajun_u01_l02');

setTime(22, 12);
await playLesson('cajun', 'cajun_u01_l03', CAJUN_LESSON_MISSES);

// The learner installs the update this evening.
setTime(22, 20);
// Home's figures are read first, so the saved storage below is the same moment they describe.
const releaseShowsNow = { cajun: await releaseShows('cajun'), kreole: await releaseShows('kreole') };
const saved = Object.fromEntries([...release.store.entries()].sort(([a], [b]) => a.localeCompare(b)));
const snapshot = {
  release: version,
  commit: sha,
  builtBy: 'scripts/build-saved-progress-snapshot.mjs',
  updatedAt: new Date(now).toISOString(),
  releaseShows: releaseShowsNow,
  legacyCardLessons: { [SHARED_CAJUN_CARD]: firstPlayedIn[SHARED_CAJUN_CARD] },
  storage: saved
};

const outPath = join(root, `src/test/fixtures/savedProgress/release-${version}.json`);
mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, `${JSON.stringify(snapshot, null, 2)}\n`);
console.log(`Wrote ${outPath}`);
