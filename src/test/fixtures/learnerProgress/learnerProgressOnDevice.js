import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  getLanguageDailyReviewLog,
  getLastWorkedUnit,
  getLeaderboard,
  getLessonProgress,
  getPendingMistakes,
  getProfile,
  getReviewState,
  getWordProgress,
  markLanguageDailyReviewDone,
  markLessonComplete,
  recordStudyAndXp,
  saveReviewState,
  setLastWorkedUnit,
  updateWordProgress,
  upsertPendingMistake
} from '../../../utils/storage';
import { __test as clock } from '../../../utils/clock';

const LESSON = 'u01-l01';
const CARD = 'fixture:cajun:greeting:choice';
const WORD_ROW = 'fixture:cajun:greeting';
const REVIEW_DAY = '2026-01-15';
const UNIT = 'u01';
const STUDIED_AT = '2026-01-15T12:00:00.000Z';
const REVIEW_RECORD = { box: 2, due: '2026-01-20' };

function deepFreeze(value) {
  Object.values(value).forEach((child) => child && typeof child === 'object' && deepFreeze(child));
  return Object.freeze(value);
}

export const SEEDED_PROGRESS = deepFreeze({
  xp: 42,
  streak: 1,
  lastStudyDate: STUDIED_AT,
  kreoleXp: 7,
  leaderboard: [{ name: 'Player', xp: 42 }],
  lastWorkedUnit: UNIT,
  lessonCompleted: true,
  mistakes: [CARD],
  word: { seen: 1, correct: 1, wrong: 0 },
  review: { [CARD]: REVIEW_RECORD },
  reviewedDays: [REVIEW_DAY]
});

// Clears all device storage first, then writes through the storage module, so
// the progress lands under the keys the app reads. Tests that do not seed clear
// storage in their own beforeEach.
export async function resetDeviceAndSeedLearnerProgress() {
  await AsyncStorage.clear();
  clock.setClockSource(() => new Date(STUDIED_AT));
  try {
    await recordStudyAndXp('kreole', SEEDED_PROGRESS.kreoleXp);
    await recordStudyAndXp('cajun', SEEDED_PROGRESS.xp);
  } finally {
    clock.reset();
  }
  await setLastWorkedUnit('cajun', UNIT);
  await markLessonComplete('cajun', LESSON);
  await upsertPendingMistake('cajun', CARD, { answer: 'bonsoir', source: 'lesson', sourceId: LESSON });
  await updateWordProgress('cajun', WORD_ROW, true);
  await saveReviewState({ [CARD]: REVIEW_RECORD });
  await markLanguageDailyReviewDone('cajun', REVIEW_DAY);
}

export async function readLearnerProgress() {
  const word = (await getWordProgress())[`cajun:${WORD_ROW}`];
  const cajun = await getProfile('cajun');
  return {
    xp: cajun.xp,
    streak: cajun.streak,
    lastStudyDate: cajun.lastStudyDate,
    leaderboard: await getLeaderboard(),
    lastWorkedUnit: await getLastWorkedUnit('cajun'),
    kreoleXp: (await getProfile('kreole')).xp,
    lessonCompleted: Boolean((await getLessonProgress())[`cajun:${LESSON}`]?.completed),
    mistakes: (await getPendingMistakes('cajun')).map((mistake) => mistake.cardId),
    word: word && { seen: word.seen, correct: word.correct, wrong: word.wrong },
    review: await getReviewState(),
    reviewedDays: Object.keys(await getLanguageDailyReviewLog('cajun'))
  };
}
