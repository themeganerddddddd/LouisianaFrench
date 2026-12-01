import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, screen, within } from '@testing-library/react-native';

import { getAllActivities } from '../data/lessonLoader';
import release104 from '../test/fixtures/savedProgress/release-1.0.4.json';
import { renderApp } from '../test/renderApp';
import { setupAppTests, setupUser } from '../test/setupAppTest';
import {
  getLanguageDailyReviewLog,
  getLessonProgress,
  getPendingMistakes,
  getProfile,
  getReviewState
} from '../utils/storage';

// Each snapshot is built by scripts/build-saved-progress-snapshot.mjs from that release's own code.
// Add one here whenever a release changes the saved shape.
const RELEASE_SNAPSHOTS = [release104];

const LANGUAGE_NAMES = { cajun: 'Louisiana French', kreole: 'Kouri-Vini' };

setupAppTests();

function savedJson(snapshot, key) {
  return JSON.parse(snapshot.storage[key]);
}

const byJson = (a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b));

async function bootFromLoading() {
  renderApp();
  await act(() => jest.advanceTimersByTimeAsync(3500));
}

async function expectHomeShows(language, shown) {
  expect(await screen.findByText(LANGUAGE_NAMES[language])).toBeOnTheScreen();
  expect(await screen.findByTestId('home-stats')).toHaveTextContent(
    new RegExp(`^⚡ ${shown.xp} · 🔥 ${shown.streak} · `)
  );
  expect(within(screen.getByTestId('home-current-unit')).getByText(
    new RegExp(`· ${shown.completedLessons} / \\d+ lessons$`)
  )).toBeOnTheScreen();
  expect(screen.getByTestId('mistakes-count')).toHaveTextContent(String(shown.pendingMistakes));
  expect(screen.getByTestId('review-count')).toHaveTextContent(String(shown.reviewCount));
}

async function expectStorageKeeps(snapshot, language) {
  const cardIds = new Set(getAllActivities(language).map((activity) => activity.cardId));

  expect(await getProfile(language)).toEqual(savedJson(snapshot, `lf_profile_${language}`));
  expect(await getLanguageDailyReviewLog(language))
    .toEqual(savedJson(snapshot, `lf_daily_review_log_v2_${language}`));

  const savedMistakes = Object.values(savedJson(snapshot, 'lf_pending_mistakes')[language]);
  const mistakes = await getPendingMistakes(language);
  expect(mistakes.map(({ cardId, ...rest }) => rest).sort(byJson))
    .toEqual(savedMistakes.map(({ cardId, ...rest }) => rest).sort(byJson));
  mistakes.forEach(({ cardId }) => expect(cardIds).toContain(cardId));

  const prefix = `${language}:`;
  const savedReview = Object.entries(savedJson(snapshot, 'lf_review_state'))
    .filter(([cardId]) => cardId.startsWith(prefix));
  const review = Object.entries(await getReviewState())
    .filter(([cardId]) => cardId.startsWith(prefix));
  expect(review.map(([, record]) => record).sort(byJson))
    .toEqual(savedReview.map(([, record]) => record).sort(byJson));
  review.forEach(([cardId]) => expect(cardIds).toContain(cardId));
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
      await expectStorageKeeps(snapshot, 'cajun');
      await expectStorageKeeps(snapshot, 'kreole');
    });
  }
);
