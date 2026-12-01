import { getAudioSource } from '../audioManifest';
import {
  getAllActivities,
  getAllWords,
  getLessonById,
  getLessonsByLanguage,
  getUnits
} from '../lessonLoader';

const baseActivityTypes = [
  'intro_card',
  'listening_target_choice',
  'match_pairs',
  'multiple_choice',
  'sentence_build',
  'typing'
];

const languages = [
  {
    language: 'cajun',
    activityTypes: [
      ...baseActivityTypes,
      'select_multiple'
    ].sort(),
    anchorLesson: {
      id: 'cajun_u01_l01',
      unit: 'u01'
    },
audioWord: {
  rowId: 'u01_w0002',
  audioKey: 'u01_w0002_lf'
}
  },
  {
    language: 'kreole',
    activityTypes: baseActivityTypes,
    anchorLesson: {
      id: 'kreole_u01_l01',
      unit: 'u01'
    },
    audioWord: {
      rowId: 'u01_w0004',
      audioKey: 'u01_w0004_kreole'
    }
  }
];

// The renderer looks up optionAudioMap[option label], so every option needs a key spelled exactly like it.
const OPTION_AUDIO_TYPES = ['listening_target_choice', 'multiple_choice', 'select_multiple'];

// Alternative responses are excluded: they may legitimately have no Audio, and the
// renderer only shows a play button when resolveAlternativeAudioKey finds one.
const AUDIO_KEY_REQUIRED_TYPES = ['intro_card', 'listening_target_choice', 'typing'];

function audioKeysUsedBy(language) {
  const used = [];
  const add = (audioKey, usedBy) => used.push({ audioKey, usedBy });

  for (const lesson of getLessonsByLanguage(language)) {
    for (const word of lesson.words || []) {
      add(word.audioKey, `${lesson.id} Word ${word.rowId}`);
    }
  }

  for (const activity of getAllActivities(language)) {
    const usedBy = activity.cardId;
    if (AUDIO_KEY_REQUIRED_TYPES.includes(activity.type) || activity.audioKey) {
      add(activity.audioKey, usedBy);
    }
    if (OPTION_AUDIO_TYPES.includes(activity.type)) {
      (activity.options || []).forEach((option) =>
        add(activity.optionAudioMap?.[option], `${usedBy} option "${option}"`)
      );
    }
    // The renderer treats a missing pair Audio key as optional; a present key must resolve.
    (activity.pairs || [])
      .filter((pair) => pair.audioKey)
      .forEach((pair) => add(pair.audioKey, usedBy));
  }

  return used;
}

describe('bundled Catalog', () => {
  it.each(languages)(
    'ships non-empty $language Lessons with a stable anchor',
    ({ language, anchorLesson }) => {
      expect(
        getLessonsByLanguage(language).length
      ).toBeGreaterThan(0);

      expect(
        getLessonById(language, anchorLesson.id)
      ).toEqual(
        expect.objectContaining(anchorLesson)
      );

      expect(
        getUnits(language)[0].lessons[0]
      ).toEqual(
        expect.objectContaining({
          ...anchorLesson,
          wordCount: 5
        })
      );

      expect(
        getLessonById(language, 'does-not-exist')
      ).toBeUndefined();
    }
  );

  it(
    'retains the characterized fallback for an unrecognized Language identity',
    () => {
      expect(
        getLessonsByLanguage('not-a-real-language')
      ).toBe(
        getLessonsByLanguage('cajun')
      );
    }
  );

  it.each(languages)(
    'preserves $language Lesson identities and ordering invariants',
    ({ language }) => {
      const lessons = getLessonsByLanguage(language);
      const lessonIds = lessons.map((lesson) => lesson.id);
      const units = getUnits(language);

      expect(
        new Set(lessonIds).size
      ).toBe(lessonIds.length);

      expect(
        lessons.every(
          (lesson) =>
            typeof lesson.id === 'string' &&
            lesson.id.startsWith(`${language}_`) &&
            /^u\d{2}$/.test(lesson.unit) &&
            Number.isInteger(lesson.lessonNumberInUnit) &&
            ['core', 'review'].includes(lesson.type)
        )
      ).toBe(true);

      for (
        let index = 1;
        index < units.length;
        index += 1
      ) {
        expect(
          units[index - 1].unit.localeCompare(
            units[index].unit
          )
        ).toBeLessThan(0);
      }

      for (const unit of units) {
        expect(
          unit.unitTitle
        ).toEqual(
          expect.any(String)
        );

        for (
          let index = 1;
          index < unit.lessons.length;
          index += 1
        ) {
          expect(
            unit.lessons[index - 1].lessonNumberInUnit
          ).toBeLessThan(
            unit.lessons[index].lessonNumberInUnit
          );
        }
      }
    }
  );

  it.each(languages)(
    'ships match quizzes with unique English and target glosses for $language',
    ({ language }) => {
      const matchActivities =
        getAllActivities(language).filter(
          (activity) =>
            activity.type === 'match_pairs'
        );

      expect(
        matchActivities.length
      ).toBeGreaterThan(0);

      for (const activity of matchActivities) {
        const pairs = activity.pairs || [];
        const lefts = pairs.map(
          (pair) =>
            String(pair.left || '')
              .trim()
              .toLowerCase()
        );
        const rights = pairs.map(
          (pair) =>
            String(pair.right || '')
              .trim()
              .toLowerCase()
        );

        expect(pairs).toHaveLength(4);
        expect(new Set(lefts).size).toBe(lefts.length);
        expect(new Set(rights).size).toBe(rights.length);
      }
    }
  );

  it.each(languages)(
    'ships sentence_build chips as words, not punctuation, for $language',
    ({ language }) => {
      const sentenceBuilds =
        getAllActivities(language).filter(
          (activity) =>
            activity.type === 'sentence_build'
        );

      expect(
        sentenceBuilds.length
      ).toBeGreaterThan(0);

      const punctuationOnly = /^[.,!?…]+$/;

      for (const activity of sentenceBuilds) {
        const chips = [
          ...(activity.words || []),
          ...(activity.answerTokens || [])
        ];

        expect(chips.length).toBeGreaterThan(0);

        expect(
          chips.every(
            (chip) =>
              typeof chip === 'string' &&
              chip.length > 0 &&
              !punctuationOnly.test(chip)
          )
        ).toBe(true);
      }
    }
  );

  it.each(languages)(
    'resolves every $language Audio key to a bundled asset',
    ({ language }) => {
      const broken = audioKeysUsedBy(language)
        .filter(({ audioKey }) => !audioKey || !getAudioSource(language, audioKey))
        .map(({ audioKey, usedBy }) => `${audioKey || '(missing)'} (${usedBy})`);

      expect([...new Set(broken)]).toEqual([]);
    }
  );

  it.each(languages)(
    'ships every supported Activity type for $language',
    ({ language, activityTypes: supportedActivityTypes }) => {
      const activities = getAllActivities(language);

      const activityTypes = [
        ...new Set(
          activities.map(
            (activity) => activity.type
          )
        )
      ].sort();

      expect(
        activityTypes
      ).toEqual(
        supportedActivityTypes
      );

      expect(
        activities.every(
          (activity) =>
            typeof activity.cardId === 'string' &&
            activity.cardId.length > 0 &&
            typeof activity.lessonId === 'string' &&
            typeof activity.unit === 'string'
        )
      ).toBe(true);
    }
  );

  it.each(languages)(
    'keeps Card IDs unique within each $language Lesson',
    ({ language }) => {
      const lessonsWithRepeatedCards = getLessonsByLanguage(language)
        .filter((lesson) => {
          const cardIds = (lesson.activities || []).map(
            (activity) => activity.cardId
          );

          return new Set(cardIds).size !== cardIds.length;
        })
        .map((lesson) => lesson.id);

      expect(lessonsWithRepeatedCards).toEqual([]);
    }
  );

  it.each(languages)(
    'preserves $language Word, Unicode, and Audio identities',
    ({ language, audioWord }) => {
      const words = getAllWords(language);
      const rowIds = words.map((word) => word.rowId);

      expect(
        words.length
      ).toBeGreaterThan(0);

      expect(
        new Set(rowIds).size
      ).toBe(rowIds.length);

      expect(
        words.some(
          (word) =>
            /[^\u0000-\u007f]/.test(word.target)
        )
      ).toBe(true);

      expect(
        words
      ).toEqual(
        expect.arrayContaining([
          expect.objectContaining(audioWord)
        ])
      );
    }
  );

  it(
    'ships Unit 03 Louisiana French activities with valid bundled data',
    () => {
      const activities =
        getAllActivities('cajun');

      const unit03Activities =
        activities.filter(
          (activity) =>
            activity.unit === 'u03'
        );

      expect(
        unit03Activities.length
      ).toBeGreaterThan(0);

      /*
       * Some generated activities, especially match_pairs,
       * do not have a rowId of their own.
       *
       * Only validate rowId for activities that actually have one.
       */
      const activitiesWithRowIds =
        unit03Activities.filter(
          (activity) =>
            typeof activity.rowId === 'string'
        );

      expect(
        activitiesWithRowIds.length
      ).toBeGreaterThan(0);

      expect(
        activitiesWithRowIds.every(
          (activity) =>
            activity.rowId.startsWith('u03_')
        )
      ).toBe(true);

      /*
       * Make sure Unit 03 contains playable Cajun/LF audio.
       */
      expect(
        unit03Activities.some(
          (activity) =>
            getAudioSource('cajun', activity.audioKey)
        )
      ).toBe(true);

      /*
       * Keep accidental test/prototype metadata
       * out of extraDetails.
       */
      expect(
        unit03Activities.every(
          (activity) =>
            !/test|prototype/i.test(
              activity.extraDetails || ''
            )
        )
      ).toBe(true);
    }
  );

  it(
    'does not ship test or prototype text in Extra details',
    () => {
      for (const language of [
        'cajun',
        'kreole'
      ]) {
        const activities =
          getAllActivities(language);

        expect(
          activities.every(
            (activity) =>
              !/test|prototype/i.test(
                activity.extraDetails || ''
              )
          )
        ).toBe(true);
      }
    }
  );
});

