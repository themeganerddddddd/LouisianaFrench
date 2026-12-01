import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  getLanguageDailyReviewLog,
  getLessonProgress,
  getPendingMistakes,
  getProfile,
  getReviewState,
  getWordProgress,
  markLanguageDailyReviewDone,
  markLessonComplete,
  recordStudyAndXp,
  saveReviewState,
  updateWordProgress,
  upsertPendingMistake
} from '../../../utils/storage';

const LESSON = 'u01-l01';
const CARD = 'fixture:cajun:greeting:choice';
const WORD_ROW = 'fixture:cajun:greeting';
const REVIEW_DAY = '2026-01-15';
const REVIEW_RECORD = Object.freeze({ box: 2, due: '2026-01-20' });

export const SEEDED_PROGRESS = Object.freeze({
  xp: 42,
  kreoleXp: 7,
  lessonCompleted: true,
  mistakes: [CARD],
  word: { seen: 1, correct: 1, wrong: 0 },
  review: { [CARD]: REVIEW_RECORD },
  reviewedDays: [REVIEW_DAY]
});

// Clears all device storage first, then writes through the storage module, so
// the progress lands under the keys the app reads and nothing carries over between tests.
export async function resetDeviceAndSeedLearnerProgress() {
  await AsyncStorage.clear();
  await recordStudyAndXp('cajun', SEEDED_PROGRESS.xp);
  await recordStudyAndXp('kreole', SEEDED_PROGRESS.kreoleXp);
  await markLessonComplete('cajun', LESSON);
  await upsertPendingMistake('cajun', CARD, { answer: 'bonsoir', source: 'lesson', sourceId: LESSON });
  await updateWordProgress('cajun', WORD_ROW, true);
  await saveReviewState({ [CARD]: REVIEW_RECORD });
  await markLanguageDailyReviewDone('cajun', REVIEW_DAY);
}

export async function readLearnerProgress() {
  const word = (await getWordProgress())[`cajun:${WORD_ROW}`];
  return {
    xp: (await getProfile('cajun')).xp,
    kreoleXp: (await getProfile('kreole')).xp,
    lessonCompleted: Boolean((await getLessonProgress())[`cajun:${LESSON}`]?.completed),
    mistakes: (await getPendingMistakes('cajun')).map((mistake) => mistake.cardId),
    word: word && { seen: word.seen, correct: word.correct, wrong: word.wrong },
    review: await getReviewState(),
    reviewedDays: Object.keys(await getLanguageDailyReviewLog('cajun'))
  };
}
