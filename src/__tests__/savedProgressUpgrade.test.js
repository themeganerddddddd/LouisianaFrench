import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, screen, within } from '@testing-library/react-native';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { getAllActivities } from '../data/lessonLoader';
import legacyCardIds from '../data/legacyCardIds.json';
import { renderApp } from '../test/renderApp';
import { setupAppTests, setupUser } from '../test/setupAppTest';
import {
  getLanguageDailyReviewLog,
  getLastWorkedUnit,
  getLeaderboard,
  getLessonProgress,
  getPendingMistakes,
  getProfile,
  getReviewState,
  getWordProgress
} from '../utils/storage';

// Every snapshot in the folder runs. Each is built by scripts/build-saved-progress-snapshot.mjs
// from that release's own code.
const SNAPSHOT_DIR = join(dirname(require.resolve('../../package.json')), 'src/test/fixtures/savedProgress');
const RELEASE_SNAPSHOTS = readdirSync(SNAPSHOT_DIR)
  .filter((file) => file.endsWith('.json'))
  .sort()
  .map((file) => JSON.parse(readFileSync(join(SNAPSHOT_DIR, file), 'utf8')));

const LANGUAGE_NAMES = { cajun: 'Louisiana French', kreole: 'Kouri-Vini' };

setupAppTests();

function savedJson(snapshot, key) {
  return JSON.parse(snapshot.storage[key]);
}

// The Card id a saved record should have after the update. A legacy id that two Lessons shared
// goes to the copy in the Lesson the learner answered it in (recorded by the snapshot).
function expectedCardId(snapshot, language, savedId) {
  const copies = legacyCardIds[language]?.[savedId];
  if (!copies) return savedId;
  const lessonId = snapshot.legacyCardLessons?.[savedId];
  if (!copies[lessonId]) throw new Error(`Snapshot ${snapshot.release} does not say which Lesson owns ${savedId}`);
  return copies[lessonId];
}

const languageOf = (cardId) => cardId.split(':')[0];

function renameKeys(snapshot, language, records, edit = (record) => record) {
  return Object.fromEntries(Object.entries(records).map(([cardId, record]) => {
    const newId = expectedCardId(snapshot, language, cardId);
    return [newId, edit(record, newId)];
  }));
}

async function bootFromLoading() {
  renderApp();
  await act(() => jest.advanceTimersByTimeAsync(3500));
}

function expectBadge(testId, count) {
  if (count) expect(screen.getByTestId(testId)).toHaveTextContent(String(count));
  else expect(screen.queryByTestId(testId)).not.toBeOnTheScreen();
}

async function expectHomeShows(language, shown) {
  expect(await screen.findByText(LANGUAGE_NAMES[language])).toBeOnTheScreen();
  expect(await screen.findByTestId('home-stats')).toHaveTextContent(
    new RegExp(`^⚡ ${shown.xp} · 🔥 ${shown.streak} · ${shown.masteryPercent}% mastered$`)
  );
  const unit = shown.currentUnit;
  if (unit) {
    const card = within(screen.getByTestId('home-current-unit'));
    expect(card.getByText(unit.label)).toBeOnTheScreen();
    expect(card.getByText(
      `${unit.masteredWords} / ${unit.totalWords} words · ${unit.completedLessons} / ${unit.totalLessons} lessons`
    )).toBeOnTheScreen();
  } else {
    expect(screen.queryByTestId('home-current-unit')).not.toBeOnTheScreen();
  }
  expectBadge('mistakes-count', shown.pendingMistakes);
  expectBadge('review-count', shown.reviewCount);
}

async function expectStorageKeeps(snapshot, language) {
  const cardIds = new Set(getAllActivities(language).map((activity) => activity.cardId));

  expect(await getProfile(language)).toEqual(savedJson(snapshot, `lf_profile_${language}`));
  expect(await getLanguageDailyReviewLog(language))
    .toEqual(savedJson(snapshot, `lf_daily_review_log_v2_${language}`));
  expect(await getLastWorkedUnit(language)).toBe(savedJson(snapshot, 'lf_last_worked_unit')[language]);

  const mistakes = await getPendingMistakes(language);
  expect(Object.fromEntries(mistakes.map((mistake) => [mistake.cardId, mistake]))).toEqual(
    renameKeys(snapshot, language, savedJson(snapshot, 'lf_pending_mistakes')[language],
      (record, cardId) => ({ ...record, cardId }))
  );
  mistakes.forEach(({ cardId }) => expect(cardIds).toContain(cardId));

  const review = await getReviewState();
  const reviewOfLanguage = Object.fromEntries(
    Object.entries(review).filter(([cardId]) => languageOf(cardId) === language)
  );
  const savedReview = Object.fromEntries(
    Object.entries(savedJson(snapshot, 'lf_review_state')).filter(([cardId]) => languageOf(cardId) === language)
  );
  expect(reviewOfLanguage).toEqual(renameKeys(snapshot, language, savedReview));
  Object.keys(reviewOfLanguage).forEach((cardId) => expect(cardIds).toContain(cardId));
}

describe.each(RELEASE_SNAPSHOTS.map((snapshot) => [snapshot.release, snapshot]))(
  'after updating from release %s',
  (release, snapshot) => {
    beforeEach(async () => {
      jest.setSystemTime(new Date(snapshot.updatedAt));
      await AsyncStorage.multiSet(Object.entries(snapshot.storage));
    });

    it('shows the same Learner Progress for both Languages and keeps it in storage', async () => {
      const user = setupUser();
      const first = snapshot.storage.lf_default_language;
      const second = first === 'cajun' ? 'kreole' : 'cajun';

      await bootFromLoading();
      await expectHomeShows(first, snapshot.releaseShows[first]);

      await user.press(screen.getByTestId('home-language-flag'));
      await expectHomeShows(second, snapshot.releaseShows[second]);

      expect(await getLessonProgress()).toEqual(savedJson(snapshot, 'lf_lesson_progress'));
      expect(await getWordProgress()).toEqual(savedJson(snapshot, 'lf_word_progress'));
      expect(await getLeaderboard()).toEqual(savedJson(snapshot, 'lf_leaderboard'));
      await expectStorageKeeps(snapshot, 'cajun');
      await expectStorageKeeps(snapshot, 'kreole');
    });
  }
);
