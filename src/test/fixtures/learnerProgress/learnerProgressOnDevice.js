import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  getLessonProgress,
  getPendingMistakes,
  getProfile,
  markLessonComplete,
  recordStudyAndXp,
  upsertPendingMistake
} from '../../../utils/storage';

const LESSON = 'u01-l01';
const CARD = 'fixture:cajun:greeting:choice';

export const SEEDED_PROGRESS = Object.freeze({ xp: 42, lessonCompleted: true, mistakes: [CARD] });

// Starts from an empty device and writes through the storage module, so the
// progress lands under the keys the app reads and XP does not carry over between tests.
export async function seedLearnerProgress() {
  await AsyncStorage.clear();
  await recordStudyAndXp('cajun', SEEDED_PROGRESS.xp);
  await markLessonComplete('cajun', LESSON);
  await upsertPendingMistake('cajun', CARD, { answer: 'bonsoir', source: 'lesson', sourceId: LESSON });
}

export async function readLearnerProgress() {
  return {
    xp: (await getProfile('cajun')).xp,
    lessonCompleted: Boolean((await getLessonProgress())[`cajun:${LESSON}`]?.completed),
    mistakes: (await getPendingMistakes('cajun')).map((mistake) => mistake.cardId)
  };
}
