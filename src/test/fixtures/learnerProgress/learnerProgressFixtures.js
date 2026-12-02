import { clock } from '../clock';
import { buildCardReviewState } from './cardBuilder';

const frozen = (record) => Object.freeze(record);
const reviewState = (nextReviewAt, lapses = 0) => frozen(buildCardReviewState({
  nextReviewAt: nextReviewAt.toISOString(),
  lapses
}));

const established = {
  username: 'Marie',
  xp: 40,
  streak: 2,
  lastStudyDate: clock.studyDay().toISOString()
};
const kouriVini = {
  username: 'Player',
  xp: 12,
  streak: 5,
  lastStudyDate: clock.studyDay().toISOString()
};
const studiedYesterday = { lastStudyDate: clock.consecutiveStudyEvening().toISOString() };

export const profiles = frozen({
  fresh: frozen({
    username: 'Player',
    xp: 0,
    streak: 0,
    lastStudyDate: null
  }),
  established: frozen(established),
  kouriVini: frozen(kouriVini),
  // Home tests run at clock.dueNow(); these last studied the evening before, so the streak is alive.
  establishedStudiedYesterday: frozen({ ...established, ...studiedYesterday }),
  kouriViniStudiedYesterday: frozen({ ...kouriVini, ...studiedYesterday }),
  beau: frozen({
    username: 'Beau',
    xp: 0,
    streak: 0,
    lastStudyDate: null
  }),
  legacyPartial: frozen({ username: 'Marie' })
});

export const completedLessons = frozen({
  cajunFirst: frozen({
    completed: true,
    completedAt: clock.lessonCompletion().toISOString()
  }),
  kouriViniFirst: frozen({
    completed: true,
    completedAt: clock.lessonCompletion().toISOString()
  })
});

export const lastWorkedUnits = frozen({
  cajunUnitOne: frozen({ cajun: 'u01' }),
  kreoleUnitTwo: frozen({ kreole: 'u02' })
});

export const wordMastery = frozen({
  new: frozen({ seen: 0, correct: 0, wrong: 0, status: 'new' }),
  learningAfterWrong: frozen({ seen: 1, correct: 0, wrong: 1, status: 'learning' }),
  strong: frozen({ seen: 2, correct: 2, wrong: 0, status: 'strong' }),
  strongAfterOneWrong: frozen({ seen: 3, correct: 2, wrong: 1, status: 'strong' }),
  strongWithOneMoreCorrect: frozen({ seen: 5, correct: 3, wrong: 2, status: 'strong' }),
  savedStrongWithEqualAnswers: frozen({ seen: 8, correct: 4, wrong: 4, status: 'strong' }),
  learningWithEqualAnswers: frozen({ seen: 8, correct: 4, wrong: 4, status: 'learning' }),
  mastered: frozen({ seen: 4, correct: 4, wrong: 0, status: 'mastered' })
});

export const dailyReviewLogs = frozen({
  fresh: frozen({}),
  completed: frozen({ '2026-01-15': true }),
  legacy: frozen({ '2026-03-05': true, '2026-03-06': true }),
  today: frozen({ '2026-03-05': true }),
  cajun: frozen({ '2026-03-05': true }),
  kreole: frozen({ '2026-03-04': true })
});

export const dailyReviewMigration = frozen({
  marker: true
});

export const pendingMistakes = frozen({
  cajun: frozen({
    greetingChoice: frozen({
      cardId: 'fixture:cajun:greeting:choice',
      answer: 'Bonjour',
      source: 'lesson',
      sourceId: 'fixture_cajun_u01_l01',
      timestamp: clock.localCalendarLateEvening().toISOString()
    }),
    greetingListen: frozen({
      cardId: 'fixture:cajun:greeting:listen',
      answer: 'Bonjour',
      source: 'lesson',
      sourceId: 'fixture_cajun_u01_l01',
      timestamp: clock.localCalendarLateEvening().toISOString()
    })
  }),
  kreole: frozen({
    pronounsChoice: frozen({
      cardId: 'fixture:kreole:pronouns:choice',
      answer: 'vouzòt',
      source: 'dailyReview',
      sourceId: null,
      timestamp: clock.localCalendarLateEvening().toISOString()
    })
  }),
  obsoleteCard: frozen({
    cardId: 'fixture:cajun:obsolete:missing',
    answer: 'ancienne réponse',
    source: 'lesson',
    sourceId: 'fixture_cajun_u01_l01',
    timestamp: clock.localCalendarLateEvening().toISOString()
  })
});

export const reviewStates = frozen({
  dueAndWeak: frozen({
    'fixture:cajun:greeting:intro': reviewState(clock.pastDue()),
    'fixture:cajun:greeting:choice': reviewState(clock.pastDue()),
    'fixture:cajun:greeting:listen': reviewState(clock.futureDue(), 2),
    'fixture:cajun:greeting:typing': reviewState(clock.futureDue(), 1)
  }),
  overlap: frozen({
    'fixture:cajun:greeting:choice': reviewState(clock.pastDue(), 1),
    'fixture:cajun:greeting:listen': reviewState(clock.futureDue(), 3),
    'fixture:cajun:greeting:typing': reviewState(clock.futureDue(), 2)
  }),
  dueWithMissed: frozen({
    'fixture:cajun:greeting:choice': reviewState(clock.pastDue()),
    'fixture:cajun:greeting:listen': reviewState(clock.pastDue(), 1),
    'fixture:cajun:greeting:typing': reviewState(clock.pastDue(), 2),
    'fixture:cajun:ready:build': reviewState(clock.futureDue(), 3)
  }),
  allFuture: frozen({
    'fixture:cajun:greeting:intro': reviewState(clock.futureDue()),
    'fixture:cajun:greeting:listen': reviewState(clock.futureDue()),
    'fixture:cajun:greeting:choice': reviewState(clock.futureDue()),
    'fixture:cajun:greeting:typing': reviewState(clock.futureDue()),
    'fixture:cajun:ready:build': reviewState(clock.futureDue()),
    'fixture:cajun:greetings:match': reviewState(clock.futureDue()),
    'fixture:cajun:to-be:intro': reviewState(clock.futureDue())
  }),
  languageIsolation: frozen({
    cajun: frozen({
      'fixture:cajun:greeting:choice': reviewState(clock.pastDue())
    }),
    kreole: frozen({
      'fixture:kreole:pronouns:choice': reviewState(clock.pastDue())
    })
  }),
  dueListenOnly: frozen({
    'fixture:cajun:greeting:listen': reviewState(clock.pastDue())
  })
});

export const practiceLogs = frozen({
  todayMistakeReview: frozen({
    '2026-03-05': frozen({
      type: 'mistakeReview',
      completedAt: clock.localCalendarLateEvening().toISOString()
    })
  }),
  todaySpeech: frozen({
    '2026-03-05': frozen({
      type: 'speech',
      completedAt: clock.localCalendarLateEvening().toISOString()
    })
  })
});

export const homeProjectionProgress = frozen({
  lessonToday: frozen({
    'cajun:fixture_cajun_u01_l01': frozen({
      completed: true,
      completedAt: clock.localCalendarLateEvening().toISOString()
    })
  }),
  twoLessonsToday: frozen({
    'cajun:fixture_cajun_u01_l01': frozen({
      completed: true,
      completedAt: clock.localCalendarLateEvening().toISOString()
    }),
    'cajun:fixture_cajun_u01_review': frozen({
      completed: true,
      completedAt: clock.localCalendarLateEvening().toISOString()
    })
  }),
  kreoleLessonToday: frozen({
    'kreole:fixture_kreole_u01_l01': frozen({
      completed: true,
      completedAt: clock.localCalendarLateEvening().toISOString()
    })
  }),
  lessonYesterday: frozen({
    'cajun:fixture_cajun_u01_l01': frozen({
      completed: true,
      completedAt: new Date(2026, 2, 4, 23, 30, 0).toISOString()
    })
  }),
  bothLanguagesLessonYesterday: frozen({
    'cajun:fixture_cajun_u01_l01': frozen({
      completed: true,
      completedAt: new Date(2026, 2, 4, 23, 30, 0).toISOString()
    }),
    'kreole:fixture_kreole_u01_l01': frozen({
      completed: true,
      completedAt: new Date(2026, 2, 4, 23, 30, 0).toISOString()
    })
  }),
  reviewLessonTodayByLanguage: frozen({
    cajun: frozen({
      'cajun:fixture_cajun_u01_review': frozen({
        completed: true,
        completedAt: clock.localCalendarLateEvening().toISOString()
      })
    }),
    kreole: frozen({
      'kreole:fixture_kreole_u01_review': frozen({
        completed: true,
        completedAt: clock.localCalendarLateEvening().toISOString()
      })
    })
  }),
  establishedLessonToday: frozen({
    'cajun:fixture_cajun_u01_l01': frozen({
      completed: true,
      completedAt: new Date(2026, 2, 4, 23, 30, 0).toISOString()
    }),
    'cajun:fixture_cajun_u01_review': frozen({
      completed: true,
      completedAt: clock.localCalendarLateEvening().toISOString()
    })
  }),
  priorLessonsByLanguage: frozen({
    'cajun:fixture_cajun_u03_l01': frozen({
      completed: true,
      completedAt: clock.studyDay().toISOString()
    }),
    'kreole:fixture_kreole_u02_l01': frozen({
      completed: true,
      completedAt: clock.studyDay().toISOString()
    })
  }),
  allLessonsComplete: frozen({
    'cajun:fixture_cajun_u01_l01': frozen({ completed: true }),
    'cajun:fixture_cajun_u01_review': frozen({ completed: true }),
    'cajun:fixture_cajun_u02_l01': frozen({ completed: true }),
    'cajun:fixture_cajun_u03_l01': frozen({ completed: true })
  }),
  empty: frozen({})
});

// Day 2 after First greetings: one Card is due for Review. The missed choice
// Card is not due, so Review cannot clear it and the Mistakes step stays.
export const dailyPlanHistory = frozen({
  profileCajun: profiles.established,
  lessonProgress: frozen({
    'cajun:fixture_cajun_u01_l01': frozen({
      ...completedLessons.cajunFirst,
      completedAt: clock.studyDay().toISOString()
    })
  }),
  reviewState: frozen({
    'fixture:cajun:greeting:listen': reviewState(clock.sameStudyDay()),
    'fixture:cajun:greeting:choice': reviewState(clock.futureDue(), 1)
  }),
  pendingMistakes: frozen({
    cajun: frozen({
      [pendingMistakes.cajun.greetingChoice.cardId]: frozen({
        ...pendingMistakes.cajun.greetingChoice,
        timestamp: clock.studyDay().toISOString()
      })
    })
  })
});

export const leaderboardEntries = frozen({
  marie: frozen({ name: 'Marie', xp: 40 }),
  beau: frozen({ name: 'Beau', xp: 90 })
});

export const leaderboards = frozen({
  empty: frozen([]),
  sorted: frozen([leaderboardEntries.beau, leaderboardEntries.marie])
});
