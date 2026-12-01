import AsyncStorage from '@react-native-async-storage/async-storage';
import { clock } from '../../test/fixtures/clock';
import {
  completedLessons,
  dailyReviewLogs,
  dailyReviewMigration,
  leaderboardEntries,
  leaderboards,
  lastWorkedUnits,
  pendingMistakes,
  practiceLogs,
  profiles,
  wordMastery
} from '../../test/fixtures/learnerProgress/learnerProgressFixtures';
import {
  seedAsyncStorage,
  seedRawAsyncStorage
} from '../../test/fixtures/learnerProgress/seedAsyncStorage';
import {
  getDefaultLanguage,
  setDefaultLanguage,
  hasSelectedLanguage,
  markLanguageSelected,
  getProfile,
  saveProfile,
  getLessonProgress,
  getLastWorkedUnit,
  markLessonComplete,
  setLastWorkedUnit,
  getWordProgress,
  updateWordProgress,
  getReviewState,
  getDailyReviewLog,
  getLanguageDailyReviewLog,
  markDailyReviewDone,
  markLanguageDailyReviewDone,
  getTodayKey,
  getPendingMistakes,
  upsertPendingMistake,
  removePendingMistake,
  recordPracticeCompletion,
  getTodayPractice,
  getLeaderboard,
  upsertLeaderboard,
  recordStudyAndXp,
  isPrefaceRead,
  markPrefaceRead
} from '../storage';
import { __test as clockSource } from '../clock';

// Characterizes the current Learner Progress storage interface
// (`src/utils/storage.js`) against the real AsyncStorage jest mock.
//
// Screens (DailyReviewScreen, MistakeReviewScreen) are explicitly out of
// scope. The resolved Daily Review defect and Issue #30 are not exercised here.

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.useFakeTimers();
});

afterEach(() => {
  jest.useRealTimers();
});

describe('Language selection', () => {
  it('defaults to no selected Language', async () => {
    expect(await getDefaultLanguage()).toBeNull();
    expect(await hasSelectedLanguage()).toBe(false);
  });

  it('persists the selected Language and selection flag', async () => {
    await setDefaultLanguage('kreole');
    await markLanguageSelected();

    expect(await getDefaultLanguage()).toBe('kreole');
    expect(await hasSelectedLanguage()).toBe(true);
  });
});

describe('Profile', () => {
  it('defaults to a fresh Profile for each Language when unset', async () => {
    expect(await getProfile('cajun')).toEqual(profiles.fresh);
    expect(await getProfile('kreole')).toEqual(profiles.fresh);
  });

  it('persists a saved Profile only for its Language', async () => {
    await saveProfile('kreole', profiles.established);

    expect(await getProfile('kreole')).toEqual(profiles.established);
    expect(await getProfile('cajun')).toEqual(profiles.fresh);
  });

  it('rejects an unknown Language', async () => {
    await expect(getProfile('english')).rejects.toThrow('Unknown Language: english');
  });

  it('uses a fresh Profile when the saved record is not readable JSON', async () => {
    await seedRawAsyncStorage({ profileCajun: 'not-json', profileMigrated: 'true' });

    expect(await getProfile('cajun')).toEqual(profiles.fresh);
    expect(await AsyncStorage.getItem('lf_profile_cajun')).toBe('not-json');
  });
});

describe('Shared Profile migration', () => {
  it.each(['cajun', 'kreole'])(
    'moves the shared XP and streak into saved default %s only',
    async (language) => {
      const other = language === 'cajun' ? 'kreole' : 'cajun';
      await seedAsyncStorage({ profile: profiles.established });
      await setDefaultLanguage(language);

      expect(await getProfile(other)).toEqual(profiles.fresh);
      expect(await getProfile(language)).toEqual(profiles.established);
    }
  );

  it('migrates only once, even after the default Language changes', async () => {
    await seedAsyncStorage({ profile: profiles.established });
    await setDefaultLanguage('cajun');
    await getProfile('cajun');

    await setDefaultLanguage('kreole');

    expect(await getProfile('kreole')).toEqual(profiles.fresh);
    expect(await getProfile('cajun')).toEqual(profiles.established);
  });

  it('finishes at the first read without a saved default Language, using Louisiana French', async () => {
    await seedAsyncStorage({ profile: profiles.established });

    expect(await getProfile('kreole')).toEqual(profiles.fresh);
    await setDefaultLanguage('kreole');
    await recordStudyAndXp('cajun', 5);

    expect(await getProfile('kreole')).toEqual(profiles.fresh);
    expect((await getProfile('cajun')).xp).toBe(45);
  });

  it('keeps an existing Language Profile instead of overwriting it', async () => {
    await seedAsyncStorage({ profile: profiles.established, profileCajun: profiles.kouriVini });
    await setDefaultLanguage('cajun');

    expect(await getProfile('cajun')).toEqual(profiles.kouriVini);
  });
});

describe('Lesson completion', () => {
  it('defaults to no Lesson progress', async () => {
    expect(await getLessonProgress()).toEqual({});
  });

  it('marks a Lesson complete with a timestamp keyed by Language and Lesson id', async () => {
    jest.setSystemTime(clock.lessonCompletion());

    await markLessonComplete('cajun', 'cajun_u01_l01');

    const progress = await getLessonProgress();
    expect(progress['cajun:cajun_u01_l01']).toEqual(completedLessons.cajunFirst);
  });

  it('keeps completion records for different Languages and Lessons separate', async () => {
    await markLessonComplete('cajun', 'cajun_u01_l01');
    await markLessonComplete('kreole', 'kreole_u01_l01');

    const progress = await getLessonProgress();
    expect(Object.keys(progress).sort()).toEqual(['cajun:cajun_u01_l01', 'kreole:kreole_u01_l01']);
  });
});

describe('Last worked Unit', () => {
  it('defaults to no last worked Unit', async () => {
    expect(await getLastWorkedUnit('cajun')).toBeNull();
  });

  it('persists the last worked Unit separately for each Language', async () => {
    await setLastWorkedUnit('cajun', lastWorkedUnits.cajunUnitOne.cajun);
    await setLastWorkedUnit('kreole', lastWorkedUnits.kreoleUnitTwo.kreole);

    expect(await getLastWorkedUnit('cajun')).toBe('u01');
    expect(await getLastWorkedUnit('kreole')).toBe('u02');
  });
});

describe('Word mastery status', () => {
  it('defaults to no Word progress', async () => {
    expect(await getWordProgress()).toEqual({});
  });

  it('progresses a Word from new through learning, strong, to mastered on repeated correct answers', async () => {
    const key = 'cajun:u01_w0001';

    await updateWordProgress('cajun', 'u01_w0001', true);
    expect((await getWordProgress())[key].status).toBe('learning');

    await updateWordProgress('cajun', 'u01_w0001', true);
    expect((await getWordProgress())[key].status).toBe('strong');

    await updateWordProgress('cajun', 'u01_w0001', true);
    expect((await getWordProgress())[key].status).toBe('strong');

    await updateWordProgress('cajun', 'u01_w0001', true);
    const final = (await getWordProgress())[key];
    expect(final).toEqual(wordMastery.mastered);
  });

  it('marks a Word "learning" after a single wrong answer with no prior correct answers', async () => {
    // Current interface: the seen>=1 branch is reached before the new/wrong
    // distinction, so an all-wrong Word is not distinguished from a
    // partially-learned one. Characterized as current behavior.
    await updateWordProgress('cajun', 'u01_w0002', false);
    const record = (await getWordProgress())['cajun:u01_w0002'];
    expect(record).toEqual(wordMastery.learningAfterWrong);
  });

  it('demotes a Word to learning when wrong answers equal correct answers', async () => {
    const rowId = 'u01_w0003';
    for (let i = 0; i < 4; i += 1) await updateWordProgress('cajun', rowId, true);
    for (let i = 0; i < 4; i += 1) await updateWordProgress('cajun', rowId, false);

    const record = (await getWordProgress())['cajun:u01_w0003'];
    expect(record).toEqual(wordMastery.learningWithEqualAnswers);
  });

  it.each([
    ['2 correct and 1 wrong', [true, false, true], wordMastery.strongAfterOneWrong],
    ['3 correct and 2 wrong', [true, false, true, false, true], wordMastery.strongWithOneMoreCorrect]
  ])('marks a Word strong with %s answers', async (_label, answers, expected) => {
    for (const wasCorrect of answers) await updateWordProgress('cajun', 'u01_w0004', wasCorrect);

    expect((await getWordProgress())['cajun:u01_w0004']).toEqual(expected);
  });

  it('reads a saved strong Word with equal correct and wrong answers as learning', async () => {
    await seedAsyncStorage({
      wordProgress: { 'cajun:u01_w0005': wordMastery.savedStrongWithEqualAnswers }
    });

    expect((await getWordProgress())['cajun:u01_w0005']).toEqual(wordMastery.learningWithEqualAnswers);
  });

  it('keeps a null saved Word entry without failing to read the others', async () => {
    await seedAsyncStorage({
      wordProgress: { 'cajun:u01_w0006': null, 'cajun:u01_w0001': wordMastery.strong }
    });

    expect(await getWordProgress()).toEqual({
      'cajun:u01_w0006': null,
      'cajun:u01_w0001': wordMastery.strong
    });
  });

  it('keeps a non-object saved Word entry without failing to read the others', async () => {
    await seedAsyncStorage({
      wordProgress: { 'cajun:bad': 'nope', 'cajun:u01_w0001': wordMastery.strong }
    });

    expect(await getWordProgress()).toEqual({
      'cajun:bad': 'nope',
      'cajun:u01_w0001': wordMastery.strong
    });
  });
});

describe('Review state persistence', () => {
  it('defaults to no Card review state', async () => {
    expect(await getReviewState()).toEqual({});
  });
});

describe('Daily Review log', () => {
  it('defaults to no Daily Review completions', async () => {
    expect(await getDailyReviewLog()).toEqual({});
  });

  it('marks a date key as done', async () => {
    await markDailyReviewDone('2026-01-15');
    expect(await getDailyReviewLog()).toEqual(dailyReviewLogs.completed);
  });

  it('computes today\'s local date key from the system clock', () => {
    jest.setSystemTime(clock.localCalendarLateEvening());
    expect(getTodayKey()).toBe('2026-03-05');
  });

  it('starts with an empty scoped record for each Language', async () => {
    expect(await getLanguageDailyReviewLog('cajun')).toEqual(dailyReviewLogs.fresh);
    expect(await getLanguageDailyReviewLog('kreole')).toEqual(dailyReviewLogs.fresh);
  });

  it('writes the date to the active scoped record and the legacy record', async () => {
    await markLanguageDailyReviewDone('cajun', '2026-01-15');

    expect(await getLanguageDailyReviewLog('cajun')).toEqual(dailyReviewLogs.completed);
    expect(await getDailyReviewLog()).toEqual(dailyReviewLogs.completed);
  });

  it('keeps a completed Language invisible to the other Language', async () => {
    await markLanguageDailyReviewDone('cajun', '2026-01-15');

    expect(await getLanguageDailyReviewLog('kreole')).toEqual(dailyReviewLogs.fresh);
  });

  it.each([
    ['cajun', 'lf_daily_review_log_v2_cajun'],
    ['kreole', 'lf_daily_review_log_v2_kreole']
  ])('imports legacy history into saved default %s', async (language, scopedKey) => {
    await seedAsyncStorage({ dailyReviewLog: dailyReviewLogs.legacy });
    await setDefaultLanguage(language);

    expect(await getLanguageDailyReviewLog(language)).toEqual(dailyReviewLogs.legacy);
    expect(await AsyncStorage.getItem(scopedKey)).toBe(
      JSON.stringify(dailyReviewLogs.legacy)
    );
    expect(await AsyncStorage.getItem('lf_daily_review_migrated')).toBe(
      JSON.stringify(dailyReviewMigration.marker)
    );
  });

  it('finishes at the first read without a saved default Language, using Louisiana French', async () => {
    await seedAsyncStorage({ dailyReviewLog: dailyReviewLogs.legacy });

    expect(await getLanguageDailyReviewLog('kreole')).toEqual(dailyReviewLogs.fresh);
    expect(await AsyncStorage.getItem('lf_daily_review_migrated')).toBe('true');
    expect(await getLanguageDailyReviewLog('cajun')).toEqual(dailyReviewLogs.legacy);

    await setDefaultLanguage('kreole');
    await markLanguageDailyReviewDone('cajun', '2026-01-16');

    expect(await getLanguageDailyReviewLog('kreole')).toEqual(dailyReviewLogs.fresh);
    expect(await getLanguageDailyReviewLog('cajun')).toEqual({
      ...dailyReviewLogs.legacy,
      '2026-01-16': true
    });
  });

  it('does not copy a French review into Kouri-Vini when the default Language is saved later', async () => {
    await markLanguageDailyReviewDone('cajun', '2026-01-15');

    await setDefaultLanguage('kreole');

    expect(await getLanguageDailyReviewLog('kreole')).toEqual(dailyReviewLogs.fresh);
    expect(await getLanguageDailyReviewLog('cajun')).toEqual(dailyReviewLogs.completed);
    expect(await AsyncStorage.getItem('lf_daily_review_log_v2_kreole')).toBeNull();
  });

  it('does not change the legacy record while migrating it', async () => {
    await seedAsyncStorage({ dailyReviewLog: dailyReviewLogs.legacy });
    await setDefaultLanguage('cajun');
    const before = await AsyncStorage.getItem('lf_daily_review_log');

    await getLanguageDailyReviewLog('cajun');

    expect(await AsyncStorage.getItem('lf_daily_review_log')).toBe(before);
  });

  it('marks migration after an empty legacy decision', async () => {
    await seedAsyncStorage({ dailyReviewLog: dailyReviewLogs.fresh });
    await setDefaultLanguage('cajun');

    expect(await getLanguageDailyReviewLog('cajun')).toEqual(dailyReviewLogs.fresh);
    expect(await AsyncStorage.getItem('lf_daily_review_migrated')).toBe('true');
  });

  it('preserves a pre-existing scoped record and marks migration', async () => {
    await seedAsyncStorage({
      dailyReviewLog: dailyReviewLogs.legacy,
      dailyReviewLogV2Cajun: dailyReviewLogs.cajun
    });
    await setDefaultLanguage('cajun');

    expect(await getLanguageDailyReviewLog('cajun')).toEqual(dailyReviewLogs.cajun);
    expect(await AsyncStorage.getItem('lf_daily_review_migrated')).toBe('true');
  });

  it('does not import legacy history into a changed default Language', async () => {
    await seedAsyncStorage({ dailyReviewLog: dailyReviewLogs.legacy });
    await setDefaultLanguage('cajun');
    await getLanguageDailyReviewLog('cajun');

    await setDefaultLanguage('kreole');
    expect(await getLanguageDailyReviewLog('kreole')).toEqual(dailyReviewLogs.fresh);
    expect(await AsyncStorage.getItem('lf_daily_review_log_v2_kreole')).toBeNull();
  });

  it('uses an empty Daily Review log when the saved record is not readable JSON', async () => {
    await seedRawAsyncStorage({
      dailyReviewLogV2Cajun: 'not-json',
      dailyReviewMigrated: 'true'
    });

    expect(await getLanguageDailyReviewLog('cajun')).toEqual({});
    expect(await AsyncStorage.getItem('lf_daily_review_log_v2_cajun')).toBe('not-json');
  });
});

describe('Pending Mistake Review and Practice persistence', () => {
  it('starts with no pending Cards', async () => {
    expect(await getPendingMistakes('cajun')).toEqual([]);
  });

  it('stores only stable Card identity and learner-owned context', async () => {
    jest.setSystemTime(clock.localCalendarLateEvening());

    await upsertPendingMistake('cajun', pendingMistakes.cajun.greetingChoice.cardId, {
      answer: pendingMistakes.cajun.greetingChoice.answer,
      source: pendingMistakes.cajun.greetingChoice.source,
      sourceId: pendingMistakes.cajun.greetingChoice.sourceId
    });

    expect(await getPendingMistakes('cajun')).toEqual([pendingMistakes.cajun.greetingChoice]);
    expect(await AsyncStorage.getItem('lf_pending_mistakes')).toBe(
      JSON.stringify({ cajun: { [pendingMistakes.cajun.greetingChoice.cardId]: pendingMistakes.cajun.greetingChoice } })
    );
  });

  it('deduplicates a Card and refreshes its context and timestamp', async () => {
    await upsertPendingMistake('cajun', 'card-1', {
      answer: 'first',
      source: 'lesson',
      sourceId: 'lesson-1'
    });

    jest.setSystemTime(clock.localCalendarLateEvening());
    await upsertPendingMistake('cajun', 'card-1', {
      answer: 'second',
      source: 'dailyReview',
      sourceId: null
    });

    expect(await getPendingMistakes('cajun')).toEqual([{
      cardId: 'card-1',
      answer: 'second',
      source: 'dailyReview',
      sourceId: null,
      timestamp: clock.localCalendarLateEvening().toISOString()
    }]);
  });

  it('removes one Card, prunes empty Language data, and makes removal idempotent', async () => {
    await upsertPendingMistake('cajun', 'card-1', {
      answer: 'answer',
      source: 'lesson',
      sourceId: 'lesson-1'
    });

    await removePendingMistake('cajun', 'card-1');
    await removePendingMistake('cajun', 'card-1');

    expect(await getPendingMistakes('cajun')).toEqual([]);
    expect(await AsyncStorage.getItem('lf_pending_mistakes')).toBe('{}');
  });

  it('keeps pending Cards isolated by Language', async () => {
    await upsertPendingMistake('cajun', pendingMistakes.cajun.greetingChoice.cardId, {
      answer: 'cajun answer',
      source: 'lesson',
      sourceId: 'cajun-lesson'
    });
    await upsertPendingMistake('kreole', pendingMistakes.kreole.pronounsChoice.cardId, {
      answer: 'kouri answer',
      source: 'dailyReview',
      sourceId: null
    });

    expect(await getPendingMistakes('cajun')).toHaveLength(1);
    expect(await getPendingMistakes('kreole')).toHaveLength(1);

    await removePendingMistake('cajun', pendingMistakes.cajun.greetingChoice.cardId);
    expect(await getPendingMistakes('kreole')).toHaveLength(1);
  });

  it('records and reads today\'s Practice completion using the local date', async () => {
    jest.setSystemTime(clock.localCalendarLateEvening());

    await recordPracticeCompletion('cajun', 'mistakeReview');

    expect(await getTodayPractice('cajun')).toEqual(
      practiceLogs.todayMistakeReview['2026-03-05']
    );
    expect(await getTodayPractice('kreole')).toBeNull();
  });

  it('overwrites same-day Practice completion without duplicating it', async () => {
    jest.setSystemTime(clock.localCalendarLateEvening());

    await recordPracticeCompletion('cajun', 'mistakeReview');
    await recordPracticeCompletion('cajun', 'mistakeReview');

    expect(await AsyncStorage.getItem('lf_practice_log')).toBe(
      JSON.stringify({
        cajun: {
          '2026-03-05': practiceLogs.todayMistakeReview['2026-03-05']
        }
      })
    );
  });

  it('keeps a null or blank pending mistake without throwing', async () => {
    await seedRawAsyncStorage({
      pendingMistakes: JSON.stringify({
        cajun: {
          blank: '',
          spaced: '   ',
          gone: null,
          [pendingMistakes.cajun.greetingChoice.cardId]: pendingMistakes.cajun.greetingChoice
        }
      })
    });

    expect(await getPendingMistakes('cajun')).toEqual([
      '',
      '   ',
      null,
      pendingMistakes.cajun.greetingChoice
    ]);
  });

  it('uses empty pending mistakes and no Practice when the saved records are not readable JSON', async () => {
    await seedRawAsyncStorage({ pendingMistakes: 'not-json' });
    expect(await getPendingMistakes('cajun')).toEqual([]);
    expect(await AsyncStorage.getItem('lf_pending_mistakes')).toBe('not-json');

    await AsyncStorage.clear();
    await seedRawAsyncStorage({ practiceLog: 'not-json' });
    expect(await getTodayPractice('cajun')).toBeNull();
    expect(await AsyncStorage.getItem('lf_practice_log')).toBe('not-json');
  });
});

describe('Leaderboard', () => {
  it('defaults to an empty Leaderboard', async () => {
    expect(await getLeaderboard()).toEqual([]);
  });

  it('inserts a new entry and keeps the Leaderboard sorted descending by xp', async () => {
    await upsertLeaderboard(leaderboardEntries.marie.name, leaderboardEntries.marie.xp);
    await upsertLeaderboard(leaderboardEntries.beau.name, leaderboardEntries.beau.xp);

    expect(await getLeaderboard()).toEqual(leaderboards.sorted);
  });

  it('updates an existing entry\'s xp in place rather than duplicating it', async () => {
    await upsertLeaderboard(leaderboardEntries.marie.name, leaderboardEntries.marie.xp);
    await upsertLeaderboard(leaderboardEntries.marie.name, 100);

    const board = await getLeaderboard();
    expect(board).toEqual([{ name: 'Marie', xp: 100 }]);
  });
});

describe('XP and streak recording', () => {
  it('starts a streak at 1 on the first recorded study session', async () => {
    jest.setSystemTime(clock.studyDay());

    const updated = await recordStudyAndXp('cajun', 15);

    expect(updated.xp).toBe(15);
    expect(updated.streak).toBe(1);
    expect(updated.lastStudyDate).toBe(clock.studyDay().toISOString());
  });

  it('increments the streak on a consecutive calendar day', async () => {
    jest.setSystemTime(clock.studyDay());
    await recordStudyAndXp('cajun', 10);

    jest.setSystemTime(clock.consecutiveStudyDay());
    const updated = await recordStudyAndXp('cajun', 10);

    expect(updated.streak).toBe(2);
    expect(updated.xp).toBe(20);
  });

  it('resets the streak to 1 after a gap of more than one calendar day', async () => {
    jest.setSystemTime(clock.studyDay());
    await recordStudyAndXp('cajun', 10);

    jest.setSystemTime(clock.gapStudyDay());
    const updated = await recordStudyAndXp('cajun', 10);

    expect(updated.streak).toBe(1);
  });

  it('does not change the streak for a second study session on the same calendar day', async () => {
    jest.setSystemTime(clock.studyDay());
    await recordStudyAndXp('cajun', 10);

    jest.setSystemTime(clock.sameStudyDay());
    const updated = await recordStudyAndXp('cajun', 5);

    expect(updated.streak).toBe(1);
    expect(updated.xp).toBe(15);
  });

  it('keeps XP earned in one Language out of the other Language', async () => {
    await recordStudyAndXp('kreole', 10);

    expect((await getProfile('kreole')).xp).toBe(10);
    expect((await getProfile('cajun')).xp).toBe(0);
  });

  it('keeps a separate streak for each Language', async () => {
    jest.setSystemTime(clock.studyDay());
    await recordStudyAndXp('cajun', 10);

    jest.setSystemTime(clock.consecutiveStudyDay());
    await recordStudyAndXp('cajun', 10);
    await recordStudyAndXp('kreole', 10);

    expect((await getProfile('cajun')).streak).toBe(2);
    expect((await getProfile('kreole')).streak).toBe(1);
  });

  it('starts the streak over when the saved last study date cannot be read', async () => {
    await seedAsyncStorage({ profileCajun: { ...profiles.established, streak: 7, lastStudyDate: 'not-a-date' } });
    jest.setSystemTime(clock.studyDay());

    const updated = await recordStudyAndXp('cajun', 10);

    expect(updated.streak).toBe(1);
  });

  it('saves the study date from the same clock reading as the streak', async () => {
    await seedAsyncStorage({ profileCajun: profiles.establishedStudiedYesterday });
    const lateEvening = new Date(2026, 0, 12, 23, 59, 59, 999);
    let reading = 0;
    clockSource.setClockSource(() => new Date(lateEvening.getTime() + reading++));

    try {
      const updated = await recordStudyAndXp('cajun', 10);

      expect(updated.streak).toBe(3);
      expect(updated.lastStudyDate).toBe(lateEvening.toISOString());
    } finally {
      clockSource.reset();
    }
  });

  it('gracefully handles a partial Profile record missing xp, streak, and lastStudyDate', async () => {
    await seedAsyncStorage({ profileCajun: profiles.legacyPartial });
    jest.setSystemTime(clock.studyDay());

    const updated = await recordStudyAndXp('cajun', 10);

    expect(updated.xp).toBe(10);
    expect(updated.streak).toBe(1);
  });

  it('also records the updated xp on the Leaderboard for the Profile username', async () => {
    await saveProfile('cajun', profiles.beau);
    await recordStudyAndXp('cajun', 25);

    expect(await getLeaderboard()).toEqual([{ name: 'Beau', xp: 25 }]);
  });

  it('adds both XP amounts when two recordStudyAndXp calls overlap', async () => {
    jest.setSystemTime(clock.studyDay());

    const profileKey = 'lf_profile_cajun';
    const priorGetItem = AsyncStorage.getItem.getMockImplementation();
    let releaseFirstProfileRead;
    const firstProfileReadGate = new Promise((resolve) => {
      releaseFirstProfileRead = resolve;
    });
    let profileReads = 0;

    AsyncStorage.getItem.mockImplementation(async (key) => {
      const value = await priorGetItem(key);
      if (key === profileKey) {
        profileReads += 1;
        if (profileReads === 1) {
          await firstProfileReadGate;
        }
      }
      return value;
    });

    try {
      const first = recordStudyAndXp('cajun', 40);
      await Promise.resolve();
      const second = recordStudyAndXp('cajun', 40);
      releaseFirstProfileRead();

      const [firstResult, secondResult] = await Promise.all([first, second]);

      expect(firstResult.xp).toBe(40);
      expect(secondResult.xp).toBe(80);
      expect((await getProfile('cajun')).xp).toBe(80);
      expect((await getProfile('cajun')).streak).toBe(1);
      expect((await getProfile('cajun')).lastStudyDate).toBe(
        clock.studyDay().toISOString()
      );
      expect(await getLeaderboard()).toEqual([{ name: 'Player', xp: 80 }]);
    } finally {
      AsyncStorage.getItem.mockImplementation(priorGetItem);
    }
  });
});

describe('Preface read tracking', () => {
  it('returns false for an unmarked id', async () => {
    expect(await isPrefaceRead('cajun:u03')).toBe(false);
  });

  it('returns true after markPrefaceRead', async () => {
    await markPrefaceRead('cajun:u03');
    expect(await isPrefaceRead('cajun:u03')).toBe(true);
  });

  it('treats different ids independently', async () => {
    await markPrefaceRead('cajun:u03');
    expect(await isPrefaceRead('cajun:u03')).toBe(true);
    expect(await isPrefaceRead('kreole:u01')).toBe(false);
  });

  it('persists the read state across calls', async () => {
    await markPrefaceRead('cajun:u03');
    await markPrefaceRead('kreole:u01');

    expect(await isPrefaceRead('cajun:u03')).toBe(true);
    expect(await isPrefaceRead('kreole:u01')).toBe(true);
    expect(await isPrefaceRead('kreole:u02')).toBe(false);
  });
});
