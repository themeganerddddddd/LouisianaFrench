import { createNavigationContainerRef } from '@react-navigation/native';
import { useLayoutEffect } from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { createAudioPlayer, useAudioRecorder, useAudioRecorderState } from 'expo-audio';
import {
  AccessibilityInfo,
  AppState,
  BackHandler,
  DeviceEventEmitter,
  LayoutAnimation,
  Platform,
  StyleSheet
} from 'react-native';

import * as audioManifest from '../../data/audioManifest';
import {
  activityByCardId,
  lessonById
} from '../../test/fixtures/catalog/activities';
import { clock } from '../../test/fixtures/clock';
import { installFakeRecorder } from '../../test/fixtures/fakeRecorder';
import { buildCardReviewState } from '../../test/fixtures/learnerProgress/cardBuilder';
import {
  completedLessons,
  dailyReviewLogs,
  homeProjectionProgress,
  lastWorkedUnits,
  pendingMistakes,
  practiceLogs,
  profiles,
  reviewStates,
  wordMastery
} from '../../test/fixtures/learnerProgress/learnerProgressFixtures';
import { seedAsyncStorage } from '../../test/fixtures/learnerProgress/seedAsyncStorage';
import { renderApp } from '../../test/renderApp';
import { setupAppTests, setupUser } from '../../test/setupAppTest';
import * as activityOutcome from '../../utils/activityOutcome';
import * as homeProjection from '../../utils/homeProjection';
import * as storage from '../../utils/storage';
import * as reviewQueue from '../../utils/reviewQueue';
import { updateCardReview } from '../../utils/spacedRepetition';
import MistakeReviewScreen from '../MistakeReviewScreen';
import {
  getDailyReviewLog,
  getDefaultLanguage,
  getLanguageDailyReviewLog,
  getLastWorkedUnit,
  getLessonProgress,
  getPendingMistakes,
  getProfile,
  getReviewState,
  getTodayKey,
  getTodayPractice,
  getWordProgress,
  hasSelectedLanguage,
  markLanguageSelected,
  setDefaultLanguage
} from '../../utils/storage';

jest.mock('expo-status-bar', () => {
  const React = require('react');
  const { View } = require('react-native');

  return {
    StatusBar: (props) => React.createElement(View, props)
  };
});

jest.mock('../../data/lessonLoader', () =>
  require('../../test/fixtures/catalog/activities').fixtureCatalog
);

setupAppTests();

beforeEach(() => {
  jest.setSystemTime(clock.dueNow());
});

const FULL_SCREEN_PHONE_METRICS = {
  frame: { x: 0, y: 0, width: 412, height: 915 },
  insets: { top: 38, right: 0, bottom: 24, left: 0 }
};

function projectionFixture({ language = 'cajun', title = 'Projected Unit', xp = 91 } = {}) {
  return {
    language,
    dashboard: {
      xp,
      streak: 7,
      masteredWords: 1,
      totalWords: 2,
      masteryPercent: 50,
      reviewCount: 4,
      pendingMistakeCount: 2,
      reviewEnabled: true
    },
    plan: {
      steps: [],
      completedCount: 0,
      activeAction: null,
      helperText: null,
      allDone: false
    },
    currentUnit: null,
    catalogComplete: false,
    firstDay: false,
    units: [{
      unitCode: 'u99',
      unitLabel: 'Unit 99',
      title,
      masteredWords: 1,
      totalWords: 2,
      masteryPercent: 50,
      completedLessons: 1,
      totalLessons: 1,
      lessons: [{
        id: 'projected_lesson',
        title: 'Projected lesson',
        wordCount: 2,
        typeLabel: 'Core lesson',
        complete: true
      }]
    }],
    initialExpandedUnit: 'u99'
  };
}

function planProjectionFixture({
  language = 'cajun',
  steps = [
    { id: 'review', label: 'Review', complete: false },
    { id: 'lesson', label: 'Lesson', complete: false },
    { id: 'practice', label: 'Mistakes', complete: false }
  ],
  activeAction,
  helperText = null,
  allDone = false
} = {}) {
  const action = activeAction === undefined
    ? {
        kind: 'review',
        label: 'Start Daily Review · ~2 min',
        destination: 'DailyReview',
        params: { language }
      }
    : activeAction;

  return {
    ...projectionFixture({ language }),
    language,
    plan: {
      steps,
      completedCount: steps.filter((step) => step.complete).length,
      totalCount: steps.filter((step) => !step.excluded).length,
      activeAction: action,
      helperText,
      allDone
    }
  };
}

describe('LoadingScreen', () => {
  it('routes first launch to Language selection', async () => {
    renderApp({ initialRouteName: 'Loading' });

    expect(screen.getByText('Learn')).toBeOnTheScreen();
    expect(screen.getByText('Louisiana Languages')).toBeOnTheScreen();
    expect(screen.queryByLabelText('Report a bug')).toBeNull();

    await act(async () => {
      jest.advanceTimersByTime(3000);
    });

    expect(await screen.findByText('Choose your language')).toBeOnTheScreen();
  });

  it('routes a returning learner to Home with the saved Language', async () => {
    await setDefaultLanguage('kreole');
    await markLanguageSelected();

    renderApp({ initialRouteName: 'Loading' });

    await act(async () => {
      jest.advanceTimersByTime(3000);
    });

    expect(await screen.findByText('Kouri-Vini')).toBeOnTheScreen();
  });
});

describe('LanguageSelectScreen', () => {
  it('persists Louisiana French and opens Home', async () => {
    const user = setupUser();
    renderApp({ initialRouteName: 'LanguageSelect' });

    expect(screen.getByText('Choose your language')).toBeOnTheScreen();
    expect(screen.getByText('French')).toBeOnTheScreen();
    expect(screen.getByText('Kouri-Vini')).toBeOnTheScreen();
    expect(screen.getByLabelText('Report a bug')).toBeOnTheScreen();

    await user.press(screen.getByText('French'));

    expect(await screen.findByText('Louisiana French')).toBeOnTheScreen();
    expect(await getDefaultLanguage()).toBe('cajun');
    expect(await hasSelectedLanguage()).toBe(true);
  });

  it('keeps both Languages reachable in a short landscape viewport', async () => {
    renderApp({
      initialRouteName: 'LanguageSelect',
      safeAreaMetrics: {
        frame: { x: 0, y: 0, width: 844, height: 390 },
        insets: { top: 0, right: 48, bottom: 21, left: 48 }
      }
    });

    const scroll = screen.getByTestId('language-select-scroll');
    expect(scroll).toBeOnTheScreen();
    expect(scroll.props.contentContainerStyle).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          paddingTop: 24,
          paddingBottom: 45,
          paddingLeft: 48,
          paddingRight: 48
        })
      ])
    );
    expect(screen.getByText('French')).toBeOnTheScreen();
    expect(screen.getByText('Kouri-Vini')).toBeOnTheScreen();
  });
});

describe('HomeScreen', () => {
  it('opens the About menu from the header pelican', async () => {
    const user = setupUser();
    renderApp({ initialRouteName: 'Home', initialParams: { language: 'cajun' } });

    await user.press(await screen.findByLabelText('About menu'));

    expect(screen.getByTestId('home-about-menu')).toBeOnTheScreen();
  });

  it.each([
    ['mobile', FULL_SCREEN_PHONE_METRICS],
    ['desktop', {
      frame: { x: 0, y: 0, width: 1440, height: 900 },
      insets: { top: 0, right: 0, bottom: 0, left: 0 }
    }]
  ])('keeps the About menu anchored and bounded on %s', async (_viewport, safeAreaMetrics) => {
    const user = setupUser();
    renderApp({
      initialRouteName: 'Home',
      initialParams: { language: 'cajun' },
      safeAreaMetrics
    });

    const pelican = await screen.findByLabelText('About menu');
    expect(pelican.props.accessibilityRole).toBe('button');
    await user.press(pelican);

    expect(screen.getByTestId('home-about-menu')).toHaveStyle({
      top: safeAreaMetrics.insets.top + 68,
      left: 20,
      width: 236,
      backgroundColor: '#FFFFFF',
      borderColor: '#2771CB'
    });
    expect(screen.getByTestId('about-menu-section')).toHaveStyle({
      backgroundColor: '#FFFFFF'
    });
    expect(screen.getByText('About Us')).toHaveStyle({ color: '#102A43' });
  });

  it('dismisses the About menu from the pelican and Android back', async () => {
    const user = setupUser();
    const backHandler = jest.spyOn(BackHandler, 'addEventListener');

    try {
      renderApp({ initialRouteName: 'Home', initialParams: { language: 'cajun' } });
      const pelican = await screen.findByLabelText('About menu');

      await user.press(pelican);
      await user.press(pelican);
      expect(screen.queryByTestId('home-about-menu')).toBeNull();

      await user.press(pelican);
      const listener = backHandler.mock.calls
        .filter(([eventName]) => eventName === 'hardwareBackPress')
        .at(-1)[1];
      await act(async () => listener());
      expect(screen.queryByTestId('home-about-menu')).toBeNull();
    } finally {
      backHandler.mockRestore();
    }
  });

  it('completes the About journey without affecting Home', async () => {
    const user = setupUser();
    renderApp({ initialRouteName: 'Home', initialParams: { language: 'cajun' } });

    async function openLeaves() {
      await user.press(screen.getByLabelText('About menu'));
      await user.press(screen.getByRole('button', { name: 'About Us' }));
    }

    await openLeaves();
    const leaves = screen.getByTestId('about-menu-leaves');
    expect(within(leaves).getAllByRole('button').map((button) => button.props.accessibilityLabel))
      .toEqual(['Acknowledgements', 'Privacy', 'FAQ']);
    expect(screen.getByTestId('about-menu-support')).toBeOnTheScreen();
    expect(screen.queryByTestId('about-menu-leaf-support')).toBeNull();
    expect(screen.queryByTestId('about-menu-account')).toBeNull();
    expect(screen.queryByLabelText(/^Account/)).toBeNull();
    expect(screen.queryByText('Account settings')).toBeNull();
    expect(screen.queryByText('Why make this app')).toBeNull();
    expect(screen.queryByText('Remerciements')).toBeNull();
    expect(screen.queryByText('The team')).toBeNull();
    expect(screen.queryByText('Security/Privacy')).toBeNull();

    await user.press(screen.getByRole('button', { name: 'About Us' }));
    expect(screen.queryByTestId('about-menu-leaves')).toBeNull();
    expect(screen.getByRole('button', { name: 'About Us' }).props.accessibilityState)
      .toEqual({ expanded: false });
    await user.press(screen.getByRole('button', { name: 'About Us' }));

    await user.press(screen.getByRole('button', { name: 'Acknowledgements' }));
    expect(screen.queryByTestId('home-about-menu')).toBeNull();
    expect(await screen.findByText('Core team')).toBeOnTheScreen();
    expect(screen.getByText('Westley Sturham')).toBeOnTheScreen();
    expect(screen.getByText('Kouri-Vini')).toBeOnTheScreen();
    expect(screen.getByText('Zachary Fusilier')).toBeOnTheScreen();
    expect(screen.getByText('Jermaine Butler')).toBeOnTheScreen();
    expect(screen.getByText('Megan Constantin, CODOFIL')).toBeOnTheScreen();
    expect(screen.getByText('Sherman Cravins')).toBeOnTheScreen();
    expect(screen.getByText('Gail DuBois Broussard')).toBeOnTheScreen();
    expect(screen.getByText('Wil Fontenot')).toBeOnTheScreen();
    expect(screen.getByText('Lester Gauthier')).toBeOnTheScreen();
    expect(screen.getByText('Maggie Justus')).toBeOnTheScreen();
    expect(screen.getByText('Marguerite Justus, CODOFIL')).toBeOnTheScreen();
    await user.press(screen.getByTestId('about-text-close'));

    for (const [kind, title] of [
      ['privacy', 'Privacy'],
      ['faq', 'FAQ']
    ]) {
      await openLeaves();
      await user.press(screen.getByTestId(`about-menu-leaf-${kind}`));
      expect(await screen.findByText(title)).toBeOnTheScreen();
      if (kind === 'privacy') {
        expect(screen.getByText('Progress on this device')).toBeOnTheScreen();
      }
      if (kind === 'faq') {
        expect(screen.getByText('Which languages can I learn?')).toBeOnTheScreen();
      }
      await user.press(screen.getByTestId('about-text-close'));
      expect(screen.getByText('Louisiana French')).toBeOnTheScreen();
    }

    await user.press(screen.getByLabelText('About menu'));
    await user.press(screen.getByTestId('about-menu-support'));
    expect(screen.queryByTestId('home-about-menu')).toBeNull();
    await act(async () => {
      jest.advanceTimersByTime(200);
    });
    expect(await screen.findByText('Tell us what went wrong.')).toBeOnTheScreen();
    await user.press(screen.getByLabelText('Cancel bug report'));
    expect(screen.queryByText('Tell us what went wrong.')).toBeNull();
    expect(screen.getByText('Louisiana French')).toBeOnTheScreen();

    expect(screen.getByTestId('home-plan')).toBeOnTheScreen();
    expect(screen.getByTestId('home-language-flag')).toBeOnTheScreen();
    await user.press(screen.getByLabelText('Louisiana French flag'));
    expect(await screen.findByText('Kouri-Vini')).toBeOnTheScreen();
    await user.press(screen.getByLabelText('About menu'));
    expect(screen.getByTestId('home-about-menu')).toHaveStyle({ borderColor: '#08834C' });
  });

  it.each([
    ['cajun', 'Louisiana French', 'First greetings'],
    ['kreole', 'Kouri-Vini', 'First pronouns']
  ])('renders the zero-progress first-day Home for %s', async (language, languageName, lessonTitle) => {
    renderApp({ initialRouteName: 'Home', initialParams: { language } });

    expect(await screen.findByText(languageName)).toBeOnTheScreen();
    expect(screen.getByTestId('home-stats')).toHaveTextContent(
      "Welcome! Let's learn new words."
    );
    expect(screen.getByTestId('home-plan-status')).toHaveTextContent('Day 1');
    expect(screen.getAllByText('Lesson')).toHaveLength(2);
    expect(screen.getByTestId('home-plan-helper')).toHaveTextContent(
      "Reviews unlock once you've learned new words."
    );
    expect(screen.getByTestId('home-plan-cta')).toHaveTextContent('Start your new lesson');
    expect(screen.getByTestId('home-plan-cta')).toHaveStyle({ marginTop: 12 });
    expect(screen.getByTestId('home-review-control')).toBeDisabled();
    expect(screen.getByTestId('home-review-control').props.accessibilityState).toEqual({
      disabled: true
    });
    expect(screen.getByTestId('home-mistakes-control')).toBeDisabled();
    expect(screen.queryByTestId('review-count')).toBeNull();
    expect(screen.queryByTestId('mistakes-count')).toBeNull();
    expect(screen.getByText('START HERE')).toBeOnTheScreen();

    const currentUnit = screen.getByTestId('home-current-unit');
    expect(within(currentUnit).getByText(lessonTitle)).toBeOnTheScreen();
    expect(within(currentUnit).getByText('New lesson · 2 words')).toBeOnTheScreen();
    expect(within(currentUnit).getByText('Start')).toBeOnTheScreen();
    expect(screen.getByTestId('home-current-unit-progress')).toHaveStyle({ width: '0%' });
  });

  it('keeps first-day controls truthful through Lesson and Review progress', async () => {
    jest.setSystemTime(clock.localCalendarLateEvening());
    const firstRender = renderApp({ initialRouteName: 'Home', initialParams: { language: 'cajun' } });

    await screen.findByText('START HERE');
    fireEvent.press(screen.getByTestId('home-review-control'));
    expect(screen.getByText('Louisiana French')).toBeOnTheScreen();
    firstRender.unmount();

    await seedAsyncStorage({
      lessonProgress: homeProjectionProgress.lessonToday,
      wordProgress: { 'cajun:fixture_cajun_w01': wordMastery.learningAfterWrong }
    });
    const oneLessonRender = renderApp({
      initialRouteName: 'Home',
      initialParams: { language: 'cajun' }
    });

    expect(await screen.findByTestId('home-plan-status')).toHaveTextContent('Day 1');
    expect(screen.getByTestId('home-plan-stepper')).toHaveAccessibleName('Day 1');
    expect(screen.getByTestId('home-plan-circle-lesson-1')).toHaveTextContent('✓');
    expect(screen.getByTestId('home-plan-cta')).toHaveTextContent('Continue to lesson');
    expect(screen.getByTestId('home-review-control')).toBeEnabled();
    expect(screen.getByText('START HERE')).toBeOnTheScreen();
    oneLessonRender.unmount();

    await seedAsyncStorage({
      lessonProgress: homeProjectionProgress.twoLessonsToday,
      reviewState: {
        'fixture:cajun:greeting:choice': buildCardReviewState({
          nextReviewAt: clock.pastDue().toISOString()
        })
      }
    });
    renderApp({ initialRouteName: 'Home', initialParams: { language: 'cajun' } });

    expect(await screen.findByTestId('home-plan-circle-lesson-2')).toHaveTextContent('✓');
    expect(within(screen.getByTestId('home-plan-step-review')).getByText('Review')).toBeOnTheScreen();
    expect(screen.getByTestId('home-plan-status')).toHaveTextContent('Day 1');
    expect(screen.getByTestId('home-plan-stepper')).toHaveAccessibleName('Day 1');
    expect(screen.getByTestId('home-plan-cta')).toHaveTextContent('Start Daily Review · ~1 min');
  });

  it.each([
    ['nothing is due', {}, '2 of 2 done'],
    [
      'Review is done',
      {
        reviewState: {
          'fixture:cajun:greeting:choice': buildCardReviewState({
            nextReviewAt: clock.pastDue().toISOString()
          })
        },
        dailyReviewLogV2Cajun: dailyReviewLogs.today
      },
      '3 of 3 done'
    ]
  ])('shows the done count on Day 1 once every step is done and %s', async (_state, progress, status) => {
    jest.setSystemTime(clock.localCalendarLateEvening());
    await seedAsyncStorage({ lessonProgress: homeProjectionProgress.twoLessonsToday, ...progress });
    renderApp({ initialRouteName: 'Home', initialParams: { language: 'cajun' } });

    expect(await screen.findByTestId('home-plan-status')).toHaveTextContent(status);
    expect(screen.getByTestId('home-plan-stepper')).toHaveAccessibleName(status);
    expect(screen.getByTestId('home-plan-completion')).toBeOnTheScreen();
  });

  it.each([
    ['cajun', 'kreole'],
    ['kreole', 'cajun']
  ])('keeps a finished %s Day 1 out of the %s Day 1 status', async (studied, other) => {
    jest.setSystemTime(clock.localCalendarLateEvening());
    const twoLessonsTodayByLanguage = {
      cajun: homeProjectionProgress.twoLessonsToday,
      kreole: {
        ...homeProjectionProgress.kreoleLessonToday,
        ...homeProjectionProgress.reviewLessonTodayByLanguage.kreole
      }
    };
    await seedAsyncStorage({ lessonProgress: twoLessonsTodayByLanguage[studied] });
    const studiedRender = renderApp({ initialRouteName: 'Home', initialParams: { language: studied } });

    expect(await screen.findByTestId('home-plan-status')).toHaveTextContent('2 of 2 done');
    studiedRender.unmount();
    renderApp({ initialRouteName: 'Home', initialParams: { language: other } });

    expect(await screen.findByTestId('home-plan-status')).toHaveTextContent('Day 1');
  });

  it.each([
    [
      'on Day 1 after two Lessons',
      { lessonProgress: homeProjectionProgress.twoLessonsToday },
      clock.localCalendarLateEvening(),
      '2 of 2 done',
      'home-plan-completion'
    ],
    [
      'on a returning day with every Card due later',
      {
        lessonProgress: homeProjectionProgress.priorLessonsByLanguage,
        reviewState: reviewStates.allFuture
      },
      clock.dueNow(),
      '0 of 2 done',
      'home-plan-cta'
    ]
  ])('shows No review %s and leaves it out of the plan', async (
    _day,
    progress,
    now,
    count,
    planControlId
  ) => {
    jest.setSystemTime(now);
    await seedAsyncStorage(progress);
    renderApp({ initialRouteName: 'Home', initialParams: { language: 'cajun' } });

    const reviewStep = await screen.findByTestId('home-plan-step-review');
    expect(within(reviewStep).getByText('No review')).toBeOnTheScreen();
    expect(reviewStep).toBeDisabled();
    expect(reviewStep.props.onPress).toBeUndefined();
    expect(screen.getByTestId('home-plan-circle-review')).toHaveTextContent('–');
    expect(screen.getByTestId('home-plan-stepper')).toHaveAccessibleName(count);
    expect(screen.getByTestId(planControlId)).not.toHaveTextContent(/Daily Review/);
    expect(await getLanguageDailyReviewLog('cajun')).toEqual({});
  });

  it('keeps excluded-review plan circles and connectors top-aligned', async () => {
    jest.setSystemTime(clock.dueNow());
    await seedAsyncStorage({});
    renderApp({ initialRouteName: 'Home', initialParams: { language: 'cajun' } });

    const reviewStep = await screen.findByTestId('home-plan-step-review');
    expect(within(reviewStep).getByText('No review')).toBeOnTheScreen();
    expect(screen.getByTestId('home-plan-helper')).toHaveTextContent(
      "Reviews unlock once you've learned new words."
    );
    expect(screen.getByTestId('home-plan-stepper')).toHaveStyle({ alignItems: 'flex-start' });
    expect(screen.getByTestId('home-plan-connector-0')).toHaveStyle({ marginTop: 13.5 });
    expect(screen.getByTestId('home-plan-connector-1')).toHaveStyle({ marginTop: 13.5 });
    expect(within(reviewStep).getByText('No review')).toHaveStyle({ textAlign: 'center' });
  });

  it('shows the Review step once a Card reviewed yesterday evening reaches its exact due time', async () => {
    const reviewedAt = clock.sameStudyDay();
    const interval = 1;
    const dueAt = new Date(reviewedAt);
    dueAt.setDate(dueAt.getDate() + interval);
    await seedAsyncStorage({
      lessonProgress: homeProjectionProgress.priorLessonsByLanguage,
      reviewState: {
        'fixture:cajun:greeting:choice': buildCardReviewState({
          interval,
          nextReviewAt: dueAt.toISOString()
        })
      }
    });

    jest.setSystemTime(clock.consecutiveStudyDay());
    const morning = renderApp({ initialRouteName: 'Home', initialParams: { language: 'cajun' } });
    expect(
      within(await screen.findByTestId('home-plan-step-review')).getByText('No review')
    ).toBeOnTheScreen();
    morning.unmount();

    jest.setSystemTime(clock.consecutiveStudyEvening());
    renderApp({ initialRouteName: 'Home', initialParams: { language: 'cajun' } });
    const reviewStep = await screen.findByTestId('home-plan-step-review');
    expect(within(reviewStep).getByText('Review')).toBeOnTheScreen();
    expect(reviewStep).toBeEnabled();
  });

  it.each([
    ['nothing is due and the Lesson is done', {}, '1 of 2 done'],
    [
      'nothing is due and every planned step is done',
      { practiceLog: { cajun: practiceLogs.todaySpeech } },
      '2 of 2 done'
    ],
    [
      'Review and every other step are done',
      {
        practiceLog: { cajun: practiceLogs.todaySpeech },
        dailyReviewLogV2Cajun: dailyReviewLogs.today
      },
      '3 of 3 done'
    ]
  ])('shows the returning-day status when %s', async (_state, progress, status) => {
    jest.setSystemTime(clock.localCalendarLateEvening());
    await seedAsyncStorage({
      lessonProgress: homeProjectionProgress.establishedLessonToday,
      ...progress
    });
    renderApp({ initialRouteName: 'Home', initialParams: { language: 'cajun' } });

    expect(await screen.findByTestId('home-plan-status')).toHaveTextContent(status);
    expect(screen.getByTestId('home-plan-stepper')).toHaveAccessibleName(status);
  });

  it('shows Day 1 for Kouri-Vini after Louisiana French study on earlier days', async () => {
    jest.setSystemTime(clock.localCalendarLateEvening());
    await seedAsyncStorage({ lessonProgress: homeProjectionProgress.lessonYesterday });
    const cajunRender = renderApp({ initialRouteName: 'Home', initialParams: { language: 'cajun' } });

    expect(await screen.findByTestId('home-plan-status')).toHaveTextContent('0 of 2 done');
    cajunRender.unmount();
    renderApp({ initialRouteName: 'Home', initialParams: { language: 'kreole' } });

    expect(await screen.findByTestId('home-plan-status')).toHaveTextContent('Day 1');
  });

  it.each([
    ['cajun', 'kreole'],
    ['kreole', 'cajun']
  ])('keeps %s progress out of the %s plan status', async (studied, other) => {
    jest.setSystemTime(clock.localCalendarLateEvening());
    await seedAsyncStorage({
      lessonProgress: {
        ...homeProjectionProgress.bothLanguagesLessonYesterday,
        ...homeProjectionProgress.reviewLessonTodayByLanguage[studied]
      },
      practiceLog: { [studied]: practiceLogs.todaySpeech },
      [studied === 'cajun' ? 'dailyReviewLogV2Cajun' : 'dailyReviewLogV2Kreole']: dailyReviewLogs.today
    });
    const studiedRender = renderApp({ initialRouteName: 'Home', initialParams: { language: studied } });

    expect(await screen.findByTestId('home-plan-status')).toHaveTextContent('3 of 3 done');
    studiedRender.unmount();
    renderApp({ initialRouteName: 'Home', initialParams: { language: other } });

    expect(await screen.findByTestId('home-plan-status')).toHaveTextContent('0 of 2 done');
  });

  it('enables first-day Mistakes only for an active-Language pending Card', async () => {
    await seedAsyncStorage({
      pendingMistakes: {
        cajun: {
          [pendingMistakes.cajun.greetingChoice.cardId]: pendingMistakes.cajun.greetingChoice
        }
      }
    });
    renderApp({ initialRouteName: 'Home', initialParams: { language: 'cajun' } });

    const mistakes = await screen.findByTestId('home-mistakes-control');
    expect(mistakes).toBeEnabled();
    expect(mistakes.props.accessibilityState).toEqual({ disabled: false });
    expect(screen.getByTestId('mistakes-count')).toHaveTextContent('1');
  });

  it('positions the top bar below the device safe area', async () => {
    renderApp({
      initialRouteName: 'Home',
      initialParams: { language: 'cajun' },
      safeAreaMetrics: FULL_SCREEN_PHONE_METRICS
    });

    await screen.findByText('Louisiana French');

    expect(screen.getByTestId('home-top-bar')).toHaveStyle({
      paddingTop: FULL_SCREEN_PHONE_METRICS.insets.top + 16,
      paddingHorizontal: 20,
      paddingBottom: 20
    });
    expect(screen.getByTestId('home-status-bar').props.style).toBe('light');
  });

  describe.each([
    ['a bottom inset', FULL_SCREEN_PHONE_METRICS],
    ['no insets', { ...FULL_SCREEN_PHONE_METRICS, insets: { top: 0, right: 0, bottom: 0, left: 0 } }]
  ])('on a phone with %s', (_label, safeAreaMetrics) => {
    const { insets } = safeAreaMetrics;

    async function openBugReport() {
      const user = setupUser();
      renderApp({ initialRouteName: 'Home', initialParams: { language: 'cajun' }, safeAreaMetrics });
      await screen.findByText('Louisiana French');
      await user.press(screen.getByLabelText('Report a bug'));
      return screen.getByTestId('bug-report-overlay');
    }

    it('keeps the scroll content and bug report sheet above the bottom inset', async () => {
      renderApp({ initialRouteName: 'Home', initialParams: { language: 'cajun' }, safeAreaMetrics });
      await screen.findByText('Louisiana French');

      expect(
        StyleSheet.flatten(screen.getByTestId('home-scroll').props.contentContainerStyle)
      ).toMatchObject({ paddingBottom: insets.bottom + 14 });
      screen.unmount();

      expect(await openBugReport()).toHaveStyle({ paddingBottom: insets.bottom + 14 });
    });

    const screenHeight = safeAreaMetrics.frame.height;
    const keyboardTop = 615;
    const statusBarHeight = 38;
    // Mirrors ReactRootView.checkForKeyboardEvents: Android reports the IME height without
    // the navigation bar, and a hide screenY equal to the visible window height.
    const KEYBOARD_EVENTS = {
      ios: {
        show: ['keyboardWillShow', { screenY: keyboardTop, height: screenHeight - keyboardTop }],
        hide: ['keyboardWillHide', { screenY: screenHeight, height: 0 }]
      },
      android: {
        show: ['keyboardDidShow', {
          screenY: keyboardTop,
          height: screenHeight - keyboardTop - insets.bottom
        }],
        hide: ['keyboardDidHide', {
          screenY: screenHeight - statusBarHeight - insets.bottom,
          height: 0
        }]
      }
    };

    afterEach(() => {
      jest.restoreAllMocks();
    });

    function sheetBottomEdge() {
      const { height = screenHeight, paddingBottom } = StyleSheet.flatten(
        screen.getByTestId('bug-report-overlay').props.style
      );
      return height - paddingBottom;
    }

    function emitKeyboard([eventName, coordinates]) {
      act(() => {
        DeviceEventEmitter.emit(eventName, {
          endCoordinates: { screenX: 0, width: 412, ...coordinates }
        });
      });
    }

    it('lifts the bug report sheet 14dp above the iOS keyboard and lowers it when the keyboard hides', async () => {
      jest.replaceProperty(Platform, 'OS', 'ios');
      const overlay = await openBugReport();
      fireEvent(overlay, 'layout', {
        persist: () => {},
        nativeEvent: { layout: { x: 0, y: 0, width: 412, height: screenHeight } }
      });

      emitKeyboard(KEYBOARD_EVENTS.ios.show);
      await waitFor(() => expect(sheetBottomEdge()).toBe(keyboardTop - 14));

      emitKeyboard(KEYBOARD_EVENTS.ios.hide);
      await waitFor(() =>
        expect(sheetBottomEdge()).toBe(screenHeight - insets.bottom - 14)
      );
    });

    it('lifts the Android bug report sheet above the keyboard when the Modal is not resized', async () => {
      jest.replaceProperty(Platform, 'OS', 'android');
      const overlay = await openBugReport();
      fireEvent(overlay, 'layout', {
        persist: () => {},
        nativeEvent: { layout: { x: 0, y: 0, width: 412, height: screenHeight } }
      });
      const closedMaxHeight = StyleSheet.flatten(
        screen.getByTestId('bug-report-sheet').props.style
      ).maxHeight;

      emitKeyboard(KEYBOARD_EVENTS.android.show);
      await waitFor(() => {
        expect(sheetBottomEdge()).toBe(keyboardTop - 14);
        expect(StyleSheet.flatten(screen.getByTestId('bug-report-sheet').props.style).maxHeight).toBeLessThan(closedMaxHeight);
      });

      emitKeyboard(KEYBOARD_EVENTS.android.hide);
      await waitFor(() =>
        expect(sheetBottomEdge()).toBe(screenHeight - insets.bottom - 14)
      );
    });

      it('allows the Android Modal to use the resized window without extra keyboard padding', async () => {
      jest.replaceProperty(Platform, 'OS', 'android');
      const overlay = await openBugReport();
      // When the Activity has resized below the keyboard, the remaining overlap is zero.
      const { height } = StyleSheet.flatten(overlay.props.style);
      expect(height ?? screenHeight).toBeGreaterThan(0);
      emitKeyboard(['keyboardDidShow', { screenY: screenHeight + 50, height: 240 }]);
      expect(overlay).toHaveStyle({ paddingBottom: insets.bottom + 14 });
    });

  it('keeps the bug report sheet above the inset for a floating Android keyboard', async () => {
      jest.replaceProperty(Platform, 'OS', 'android');
      const overlay = await openBugReport();

      // A floating keyboard has no bottom IME inset, so RN reports 0 minus the navigation bar.
      emitKeyboard(['keyboardDidShow', { screenY: keyboardTop, height: -Math.max(insets.bottom, 24) }]);

      expect(overlay).toHaveStyle({ paddingBottom: insets.bottom + 14 });
    });
  });

  it('keeps the dashboard controls available at mobile and desktop render widths', async () => {
    const mobile = renderApp({
      initialRouteName: 'Home',
      initialParams: { language: 'cajun' },
      safeAreaMetrics: {
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, right: 0, bottom: 0, left: 0 }
      }
    });

    expect(await screen.findByText('Review')).toBeOnTheScreen();
    expect(screen.getByTestId('home-review-control')).toHaveStyle({
      minWidth: 48,
      minHeight: 48
    });
    mobile.unmount();

    renderApp({
      initialRouteName: 'Home',
      initialParams: { language: 'cajun' },
      safeAreaMetrics: {
        frame: { x: 0, y: 0, width: 1440, height: 900 },
        insets: { top: 0, right: 0, bottom: 0, left: 0 }
      }
    });

    expect(await screen.findByText('Review')).toBeOnTheScreen();
    expect(screen.getByText('Dictionary')).toBeOnTheScreen();
    expect(screen.getByText('Mistakes')).toBeOnTheScreen();
  });

  it('renders both Language identities with their gradient themes', async () => {
    await seedAsyncStorage({
      profile: profiles.establishedStudiedYesterday,
      lessonProgress: {
        'cajun:fixture_cajun_u01_l01': completedLessons.cajunFirst
      },
      wordProgress: {
        'cajun:fixture_cajun_w01': wordMastery.mastered
      },
      lastWorkedUnit: lastWorkedUnits.cajunUnitOne,
      dailyReviewLog: {}
    });

    renderApp({
      initialRouteName: 'Home',
      initialParams: { language: 'cajun' }
    });

    expect(await screen.findByText('Louisiana French')).toBeOnTheScreen();
    expect(screen.getByTestId('home-top-bar').props.colors).toEqual([0xff498bdc, 0xff2771cb]);
    expect(screen.getByTestId('home-pelican')).toHaveStyle({
      width: 42,
      height: 42,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: '#FFFFFF',
      overflow: 'hidden',
      backgroundColor: '#FFFFFF'
    });
    expect(screen.getByTestId('home-stats')).toHaveTextContent('⚡ 40 · 🔥 2 · 25% mastered');
    expect(screen.getByTestId('home-language-flag-image')).toHaveStyle({
      width: 60,
      height: 38,
      borderRadius: 4,
      borderWidth: 1,
      borderColor: '#FFFFFF'
    });
    expect(screen.queryAllByTestId('home-language-flag-image').length).toBe(1);
    expect(screen.getByTestId('home-review-control')).toBeOnTheScreen();
    expect(screen.getByTestId('home-dictionary-control')).toBeOnTheScreen();
    expect(screen.getByTestId('home-hub-control')).toBeOnTheScreen();
    expect(screen.getByTestId('home-mistakes-control')).toBeOnTheScreen();
    expect(screen.getByTestId('home-review-icon')).toBeOnTheScreen();
    expect(screen.getByTestId('home-dictionary-icon')).toBeOnTheScreen();
    expect(screen.getByTestId('home-hub-icon')).toBeOnTheScreen();
    expect(screen.getByTestId('home-mistakes-icon')).toBeOnTheScreen();
    expect(screen.getByTestId('home-review-circle')).toHaveStyle({ width: 46, height: 46 });
    expect(screen.getByTestId('home-review-control')).toHaveStyle({
      minWidth: 48,
      minHeight: 48
    });
    expect(screen.getByText('Louisiana French')).toHaveStyle({
      fontSize: 22,
      fontWeight: '800',
      color: '#FFFFFF'
    });
    expect(screen.getByText('Dictionary')).toBeOnTheScreen();
    expect(screen.getByText('Hub')).toBeOnTheScreen();
    expect(
      within(screen.getByTestId('unit-toggle-u01')).getByText('Greetings & Politeness')
    ).toBeOnTheScreen();
    expect(screen.getByText('First greetings')).toBeOnTheScreen();
    expect(screen.getByLabelText('Report a bug')).toBeOnTheScreen();
  });

  it('opens the catalog navigator after ten T-Boy taps', async () => {
    renderApp({
      initialRouteName: 'Home',
      initialParams: { language: 'cajun' }
    });

    expect(await screen.findByText('Louisiana French')).toBeOnTheScreen();
    const tboy = screen.getByTestId('home-tboy');

    for (let tap = 0; tap < 9; tap += 1) {
      fireEvent.press(tboy);
      expect(screen.queryByTestId('debug-catalog-modal')).toBeNull();
    }

    fireEvent.press(tboy);
    expect(await screen.findByTestId('debug-catalog-modal')).toBeOnTheScreen();
    expect(screen.getByText('Catalog navigator')).toBeOnTheScreen();
  });

  it('jumps to a chosen Activity from the catalog navigator', async () => {
    const user = setupUser();

    renderApp({
      initialRouteName: 'Home',
      initialParams: { language: 'cajun' }
    });

    expect(await screen.findByText('Louisiana French')).toBeOnTheScreen();
    const tboy = screen.getByTestId('home-tboy');

    for (let tap = 0; tap < 10; tap += 1) {
      fireEvent.press(tboy);
    }

    expect(await screen.findByTestId('debug-catalog-modal')).toBeOnTheScreen();
    await user.press(screen.getByTestId('debug-catalog-unit-u01'));
    await user.press(screen.getByTestId('debug-catalog-lesson-fixture_cajun_u01_l01'));
    await user.press(screen.getByTestId('debug-catalog-activity-fixture:cajun:greeting:choice'));

    expect(await screen.findByText("Choose the match for 'How’s it going?'")).toBeOnTheScreen();
    expect(screen.getByText('3 / 4')).toBeOnTheScreen();
    expect(screen.queryByTestId('debug-catalog-modal')).toBeNull();
  });

  it('renders Catalog and Learner Progress values from one Home projection snapshot', async () => {
    const getProjection = jest
      .spyOn(homeProjection, 'getHomeProjection')
      .mockResolvedValue(projectionFixture());

    try {
      await seedAsyncStorage({ lastWorkedUnit: { cajun: 'u99' } });
      renderApp({
        initialRouteName: 'Home',
        initialParams: { language: 'cajun' }
      });

      expect(await screen.findByText('Projected Unit')).toBeOnTheScreen();
      expect(screen.getByTestId('home-stats')).toHaveTextContent('⚡ 91 · 🔥 7 · 50% mastered');
      expect(screen.getByTestId('review-count')).toHaveTextContent('4');
      expect(screen.getByTestId('mistakes-count')).toHaveTextContent('2');
      expect(screen.getByText('Projected lesson')).toBeOnTheScreen();
      expect(screen.queryByText('Greetings & Politeness')).toBeNull();
      expect(getProjection).toHaveBeenCalledWith('cajun');
    } finally {
      getProjection.mockRestore();
    }
  });

  it('renders the projected current Unit and opens its first unfinished Lesson', async () => {
    const user = setupUser();
    await seedAsyncStorage({
      lessonProgress: {
        'cajun:fixture_cajun_u01_l01': completedLessons.cajunFirst
      },
      wordProgress: {
        'cajun:fixture_cajun_w01': wordMastery.mastered
      }
    });

    renderApp({
      initialRouteName: 'Home',
      initialParams: { language: 'cajun' }
    });

    const currentUnit = await screen.findByTestId('home-current-unit');
    expect(screen.getByTestId('home-current-unit-arrow')).toBeOnTheScreen();
    expect(screen.getByText('WHERE YOU LEFT OFF')).toHaveStyle({
      color: '#64748B',
      fontSize: 12,
      fontWeight: '800',
      letterSpacing: 0.48
    });
    expect(currentUnit).toHaveStyle({
      backgroundColor: '#FFFFFF',
      borderColor: '#E2E8F0',
      borderRadius: 18,
      borderWidth: 1,
      overflow: 'hidden'
    });
    expect(within(currentUnit).getByText('Unit 1')).toBeOnTheScreen();
    expect(within(currentUnit).getByText('Greetings & Politeness')).toBeOnTheScreen();
    expect(within(currentUnit).getByText('1 / 2 words · 1 / 2 lessons')).toBeOnTheScreen();
    expect(screen.getByTestId('home-current-unit-progress')).toHaveStyle({
      width: '50%',
      height: 10,
      backgroundColor: '#7DD3FC'
    });
    expect(within(currentUnit).getByText('Greetings review')).toBeOnTheScreen();
    expect(within(currentUnit).getByText('Next up · 1 words · Review')).toBeOnTheScreen();

    await user.press(screen.getByTestId('home-current-unit-continue'));

    expect(await screen.findByText('Match the words')).toBeOnTheScreen();
  });

  it.each([
    ['cajun', [0xff498bdc, 0xff2771cb], '#2771CB', '#7DD3FC'],
    ['kreole', [0xff0aa35f, 0xff066b3f], '#08834C', '#6EE7B7']
  ])('uses the approved %s current Unit colors without changing its structure', async (
    language,
    gradient,
    accent,
    progress
  ) => {
    await seedAsyncStorage({ lessonProgress: homeProjectionProgress.priorLessonsByLanguage });
    renderApp({ initialRouteName: 'Home', initialParams: { language } });

    const currentUnit = await screen.findByTestId('home-current-unit');
    expect(screen.getByTestId('home-current-unit-header').props.colors).toEqual(gradient);
    expect(screen.getByTestId('home-current-unit-continue')).toHaveStyle({
      backgroundColor: accent,
      borderRadius: 999
    });
    expect(screen.getByTestId('home-current-unit-progress')).toHaveStyle({
      backgroundColor: progress,
      height: 10
    });
    expect(within(currentUnit).getByText('Next up · 2 words · Core lesson')).toBeOnTheScreen();
  });

  it('renders coherent completed and zero-Lesson Catalog fallbacks', async () => {
    const completed = {
      ...planProjectionFixture({
        steps: [
          { id: 'review', label: 'Review', complete: true },
          { id: 'lesson', label: 'Lesson', complete: true },
          { id: 'practice', label: 'Speech', complete: false }
        ],
        activeAction: {
          kind: 'speech',
          label: 'Practice Speech',
          destination: 'Advanced',
          params: { language: 'cajun' }
        },
        helperText: 'No mistakes to fix — speech practice instead.'
      }),
      catalogComplete: true
    };
    const empty = {
      ...projectionFixture({ title: 'Unused Unit' }),
      catalogComplete: true,
      units: []
    };
    const getProjection = jest.spyOn(homeProjection, 'getHomeProjection')
      .mockResolvedValueOnce(completed)
      .mockResolvedValueOnce(empty);

    try {
      const completedRender = renderApp({
        initialRouteName: 'Home',
        initialParams: { language: 'cajun' }
      });

      expect(within(await screen.findByTestId('home-catalog-complete')).getByText(
        'You completed every Lesson in this Language.'
      )).toBeOnTheScreen();
      expect(screen.queryByTestId('home-current-unit')).toBeNull();
      expect(screen.getByTestId('home-plan-cta')).toHaveTextContent('Practice Speech');
      completedRender.unmount();

      renderApp({
        initialRouteName: 'Home',
        initialParams: { language: 'cajun' }
      });

      expect(within(await screen.findByTestId('home-catalog-complete')).getByText(
        'No Lessons are available for this Language yet.'
      )).toBeOnTheScreen();
      expect(screen.queryByTestId('home-current-unit')).toBeNull();
    } finally {
      getProjection.mockRestore();
    }
  });

  it('ignores a stale focus projection after the active Language changes', async () => {
    const user = setupUser();
    const backHandler = jest.spyOn(BackHandler, 'addEventListener');
    let resolveStaleCajun;
    let cajunCalls = 0;
    const staleCajun = new Promise((resolve) => {
      resolveStaleCajun = resolve;
    });
    const getProjection = jest
      .spyOn(homeProjection, 'getHomeProjection')
      .mockImplementation((language) => {
        if (language === 'cajun') {
          cajunCalls += 1;
          return cajunCalls === 2
            ? staleCajun
            : Promise.resolve(projectionFixture());
        }

        return Promise.resolve(projectionFixture({
          language: 'kreole',
          title: 'Kouri Projected Unit',
          xp: 73
        }));
      });

    try {
      renderApp({
        initialRouteName: 'Home',
        initialParams: { language: 'cajun' }
      });

      expect(await screen.findByText('Louisiana French')).toBeOnTheScreen();
      await user.press(screen.getByTestId('home-review-control'));
      expect(await screen.findByText('Daily Review')).toBeOnTheScreen();

      const backListener = backHandler.mock.calls.find(
        ([eventName]) => eventName === 'hardwareBackPress'
      )[1];
      await act(async () => {
        backListener();
      });
      await user.press(screen.getByLabelText('Louisiana French flag'));

      expect(await screen.findByText('Kouri-Vini')).toBeOnTheScreen();
      await act(async () => {
        resolveStaleCajun(projectionFixture({ xp: 12 }));
      });

      expect(screen.getByText('Kouri-Vini')).toBeOnTheScreen();
      expect(screen.getByTestId('home-stats')).toHaveTextContent('⚡ 73 · 🔥 7 · 50% mastered');
      expect(getProjection).toHaveBeenCalledWith('cajun');
      expect(getProjection).toHaveBeenCalledWith('kreole');
    } finally {
      backHandler.mockRestore();
      getProjection.mockRestore();
    }
  });

  it('renders the Kouri-Vini identity and theme after a saved Language switch', async () => {
    await setDefaultLanguage('kreole');

    renderApp({
      initialRouteName: 'Home',
      initialParams: { language: 'kreole' }
    });

    expect(await screen.findByText('Kouri-Vini')).toBeOnTheScreen();
    expect(screen.getByTestId('home-top-bar').props.colors).toEqual([0xff0aa35f, 0xff066b3f]);
    expect(screen.getByText('Dictionary')).toBeOnTheScreen();
  });

  it('shows the active Language XP and streak with its mastery, including zero mastery', async () => {
    await seedAsyncStorage({
      profileCajun: profiles.establishedStudiedYesterday,
      profileKreole: profiles.kouriViniStudiedYesterday,
      profileMigrated: true,
      lessonProgress: homeProjectionProgress.priorLessonsByLanguage,
      wordProgress: {}
    });

    renderApp({
      initialRouteName: 'Home',
      initialParams: { language: 'kreole' }
    });

    expect(await screen.findByTestId('home-stats')).toHaveTextContent(
      '⚡ 12 · 🔥 5 · 0% mastered'
    );
  });

  async function openHomeWithSevenDayStreak(lastStudyDate) {
    await seedAsyncStorage({
      profileCajun: { ...profiles.established, streak: 7, lastStudyDate },
      profileMigrated: true,
      lessonProgress: homeProjectionProgress.priorLessonsByLanguage
    });
    AppState.addEventListener.mockClear();
    renderApp({ initialRouteName: 'Home', initialParams: { language: 'cajun' } });
  }

  function returnToForeground() {
    const homeListeners = AppState.addEventListener.mock.calls.filter(([type]) => type === 'change');
    expect(homeListeners).toHaveLength(1);
    act(() => homeListeners[0][1]('active'));
  }

  // The Mar 14, 2027 US DST change makes Sun -> Mon 23 hours and Sat -> Mon 47 hours.
  it.each([
    [7, 'today', new Date(2026, 0, 20, 20), new Date(2026, 0, 20, 9).toISOString()],
    [7, 'yesterday', new Date(2026, 0, 20, 9), new Date(2026, 0, 19, 23).toISOString()],
    [0, '3 days ago', new Date(2026, 0, 20, 9), new Date(2026, 0, 17, 9).toISOString()],
    [0, 'on an unreadable date', new Date(2026, 0, 20, 9), 'not-a-date'],
    [7, 'yesterday across the DST change', new Date(2027, 2, 15, 9), new Date(2027, 2, 14, 9).toISOString()],
    [0, '2 days ago across the DST change', new Date(2027, 2, 15, 9), new Date(2027, 2, 13, 9).toISOString()]
  ])('shows streak %d on Home for a 7-day streak last studied %s', async (shownStreak, _label, now, lastStudyDate) => {
    jest.setSystemTime(now);
    await openHomeWithSevenDayStreak(lastStudyDate);

    expect(await screen.findByTestId('home-stats')).toHaveTextContent(
      `⚡ 40 · 🔥 ${shownStreak} · 0% mastered`
    );
  });

  it('shows the broken streak when the app returns to the foreground on a later day', async () => {
    jest.setSystemTime(new Date(2026, 0, 20, 23));
    await openHomeWithSevenDayStreak(new Date(2026, 0, 19, 9).toISOString());
    expect(await screen.findByTestId('home-stats')).toHaveTextContent('⚡ 40 · 🔥 7 · 0% mastered');

    jest.setSystemTime(new Date(2026, 0, 21, 8));
    returnToForeground();

    await waitFor(() =>
      expect(screen.getByTestId('home-stats')).toHaveTextContent('⚡ 40 · 🔥 0 · 0% mastered')
    );
  });

  it('shows the broken streak at midnight while Home stays open', async () => {
    jest.setSystemTime(new Date(2026, 0, 20, 23, 59));
    await openHomeWithSevenDayStreak(new Date(2026, 0, 19, 9).toISOString());
    expect(await screen.findByTestId('home-stats')).toHaveTextContent('⚡ 40 · 🔥 7 · 0% mastered');

    act(() => jest.advanceTimersByTime(2 * 60 * 1000));

    await waitFor(() =>
      expect(screen.getByTestId('home-stats')).toHaveTextContent('⚡ 40 · 🔥 0 · 0% mastered')
    );
  });

  describe('Home loads after a return to the foreground', () => {
    let getProjection;
    let loads;

    beforeEach(async () => {
      loads = [];
      getProjection = jest.spyOn(homeProjection, 'getHomeProjection').mockImplementation(
        () => new Promise((resolve, reject) => loads.push({ resolve, reject }))
      );
      jest.setSystemTime(new Date(2026, 0, 20, 23));
      await seedAsyncStorage({ lastWorkedUnit: { cajun: 'u99' } });
      AppState.addEventListener.mockClear();
      renderApp({ initialRouteName: 'Home', initialParams: { language: 'cajun' } });
      await waitFor(() => expect(loads).toHaveLength(1));
    });

    afterEach(() => getProjection.mockRestore());

    async function overlapWithNextDayLoad() {
      jest.setSystemTime(new Date(2026, 0, 21, 8));
      returnToForeground();
      await waitFor(() => expect(loads).toHaveLength(2));
      await act(() => loads[1].resolve(projectionFixture({ xp: 22 })));
      expect(screen.getByTestId('home-stats')).toHaveTextContent('⚡ 22 · 🔥 7 · 50% mastered');
    }

    it('keeps the newest load when an older one finishes last', async () => {
      await overlapWithNextDayLoad();

      await act(() => loads[0].resolve(projectionFixture({ xp: 11 })));

      expect(screen.getByTestId('home-stats')).toHaveTextContent('⚡ 22 · 🔥 7 · 50% mastered');
    });

    it('opens the last worked Unit once, even when an older load finishes last', async () => {
      const user = setupUser();
      await overlapWithNextDayLoad();
      expect(screen.getByText('Projected lesson')).toBeOnTheScreen();
      await user.press(screen.getByTestId('unit-toggle-u99'));
      expect(screen.queryByText('Projected lesson')).toBeNull();

      await act(() => loads[0].resolve(projectionFixture({ xp: 11 })));

      expect(screen.queryByText('Projected lesson')).toBeNull();
    });

    it('does not load again when the app returns to the foreground on the same day', async () => {
      await act(() => loads[0].resolve(projectionFixture({ xp: 11 })));

      jest.setSystemTime(new Date(2026, 0, 20, 23, 30));
      returnToForeground();

      expect(getProjection).toHaveBeenCalledTimes(1);
    });

    it('keeps the shown projection when a later load fails', async () => {
      await act(() => loads[0].resolve(projectionFixture({ xp: 11 })));
      jest.setSystemTime(new Date(2026, 0, 21, 8));
      returnToForeground();
      await waitFor(() => expect(loads).toHaveLength(2));

      // Jest fails the test if the rejection goes unhandled before setImmediate.
      await act(async () => {
        loads[1].reject(new Error('storage unavailable'));
        await new Promise((resolve) => jest.requireActual('timers').setImmediate(resolve));
      });

      expect(screen.getByTestId('home-stats')).toHaveTextContent('⚡ 11 · 🔥 7 · 50% mastered');
    });
  });

  it('returns zero mastery when the active Catalog has no Words', async () => {
    const catalog = require('../../test/fixtures/catalog/activities').fixtureCatalog;
    const getAllWords = jest.spyOn(catalog, 'getAllWords').mockReturnValue([]);

    try {
      await seedAsyncStorage({
        profile: profiles.establishedStudiedYesterday,
        lessonProgress: homeProjectionProgress.priorLessonsByLanguage
      });
      renderApp({
        initialRouteName: 'Home',
        initialParams: { language: 'cajun' }
      });

      expect(await screen.findByTestId('home-stats')).toHaveTextContent(
        '⚡ 40 · 🔥 2 · 0% mastered'
      );
    } finally {
      getAllWords.mockRestore();
    }
  });

  it('toggles and persists the current Language while refreshing header badges', async () => {
    const user = setupUser();
    await seedAsyncStorage({
      profileCajun: profiles.establishedStudiedYesterday,
      profileKreole: profiles.kouriViniStudiedYesterday,
      profileMigrated: true,
      lessonProgress: homeProjectionProgress.priorLessonsByLanguage,
      reviewState: {
        ...reviewStates.dueWithMissed,
        'fixture:kreole:pronouns:choice': {
          ...reviewStates.languageIsolation.kreole['fixture:kreole:pronouns:choice']
        }
      },
      pendingMistakes: {
        cajun: {
          [pendingMistakes.cajun.greetingChoice.cardId]: pendingMistakes.cajun.greetingChoice
        },
        kreole: {
          [pendingMistakes.kreole.pronounsChoice.cardId]: pendingMistakes.kreole.pronounsChoice
        }
      }
    });

    renderApp({
      initialRouteName: 'Home',
      initialParams: { language: 'cajun' }
    });

    expect(await screen.findByTestId('review-count')).toHaveTextContent('3');
    expect(screen.getByTestId('review-count')).toHaveStyle({
      backgroundColor: '#FFCD00'
    });
    expect(screen.getByTestId('mistakes-count')).toHaveTextContent('1');
    expect(screen.getByTestId('home-stats')).toHaveTextContent('⚡ 40 · 🔥 2 · 0% mastered');
    await user.press(screen.getByLabelText('Louisiana French flag'));

    expect(await screen.findByText('Kouri-Vini')).toBeOnTheScreen();
    expect(screen.getByTestId('review-count')).toHaveTextContent('1');
    expect(screen.getByTestId('mistakes-count')).toHaveTextContent('1');
    expect(screen.getByTestId('home-stats')).toHaveTextContent('⚡ 12 · 🔥 5 · 0% mastered');
    expect(await getDefaultLanguage()).toBe('kreole');
  });

  it('does not show the previous Language Home status after tapping the flag', async () => {
    jest.setSystemTime(clock.localCalendarLateEvening());
    const realGetHomeProjection = homeProjection.getHomeProjection;
    let releaseKreoleLoad;
    const kreoleLoad = new Promise((resolve) => {
      releaseKreoleLoad = resolve;
    });
    const getProjection = jest
      .spyOn(homeProjection, 'getHomeProjection')
      .mockImplementation(async (nextLanguage) => {
        if (nextLanguage === 'kreole') {
          await kreoleLoad;
        }
        return realGetHomeProjection(nextLanguage);
      });

    try {
      // Returning-day Louisiana French at "2 of 3 done"; Kouri-Vini stays "0 of 2 done".
      await seedAsyncStorage({
        lessonProgress: {
          ...homeProjectionProgress.priorLessonsByLanguage,
          ...homeProjectionProgress.establishedLessonToday
        },
        dailyReviewLogV2Cajun: dailyReviewLogs.today,
        reviewState: reviewStates.allFuture
      });

      renderApp({
        initialRouteName: 'Home',
        initialParams: { language: 'cajun' }
      });

      expect(await screen.findByLabelText('2 of 3 done')).toBeOnTheScreen();

      await act(async () => {
        fireEvent.press(screen.getByLabelText('Louisiana French flag'));
      });

      expect(await screen.findByText('Kouri-Vini')).toBeOnTheScreen();
      expect(screen.queryByLabelText('2 of 3 done')).toBeNull();
      expect(screen.queryByTestId('home-plan')).toBeNull();

      await act(async () => {
        releaseKreoleLoad();
      });

      expect(await screen.findByLabelText('0 of 2 done')).toBeOnTheScreen();
    } finally {
      getProjection.mockRestore();
    }
  });

  it('moves shared XP and streak into the saved default Language only', async () => {
    const user = setupUser();
    await seedAsyncStorage({
      profile: profiles.establishedStudiedYesterday,
      lessonProgress: homeProjectionProgress.priorLessonsByLanguage
    });
    await setDefaultLanguage('kreole');

    renderApp({
      initialRouteName: 'Home',
      initialParams: { language: 'kreole' }
    });

    expect(await screen.findByTestId('home-stats')).toHaveTextContent('⚡ 40 · 🔥 2 · 0% mastered');
    await user.press(screen.getByLabelText('Kouri-Vini flag'));

    expect(await screen.findByText('Louisiana French')).toBeOnTheScreen();
    expect(screen.getByTestId('home-stats')).toHaveTextContent('⚡ 0 · 🔥 0 · 0% mastered');
  });

  it('counts only Cards due now in the Review badge', async () => {
    await seedAsyncStorage({
      lessonProgress: homeProjectionProgress.priorLessonsByLanguage,
      reviewState: reviewStates.overlap
    });

    renderApp({
      initialRouteName: 'Home',
      initialParams: { language: 'cajun' }
    });

    expect(await screen.findByTestId('review-count')).toHaveTextContent('1');

    expect(screen.getByTestId('home-review-control')).toBeEnabled();
  });

  it('does not show a Review badge for all-future Cards and Daily Review is empty', async () => {
    await seedAsyncStorage({
      lessonProgress: homeProjectionProgress.priorLessonsByLanguage,
      reviewState: reviewStates.allFuture
    });
    const user = setupUser();

    renderApp({
      initialRouteName: 'Home',
      initialParams: { language: 'cajun' }
    });

    expect(await screen.findByText('Louisiana French')).toBeOnTheScreen();
    expect(screen.getByTestId('home-review-control')).toBeEnabled();
    expect(screen.getByTestId('home-review-circle')).toBeTruthy();
    expect(screen.queryByTestId('review-count')).toBeNull();
    await user.press(screen.getByTestId('home-review-control'));
    expect(await screen.findByText('No review cards are due right now.')).toBeOnTheScreen();
    expect(screen.queryByText('1 / 5')).toBeNull();
  });

  it('refreshes the Review badge on focus without remounting Home', async () => {
    const user = setupUser();
    const backHandler = jest.spyOn(BackHandler, 'addEventListener');

    try {
      await seedAsyncStorage({ lessonProgress: homeProjectionProgress.priorLessonsByLanguage });
      renderApp({
        initialRouteName: 'Home',
        initialParams: { language: 'cajun' }
      });

      await screen.findByText('Louisiana French');
      await user.press(screen.getByTestId('home-review-control'));
      expect(await screen.findByText('Daily Review')).toBeOnTheScreen();

      await seedAsyncStorage({ reviewState: reviewStates.dueWithMissed });
      const backListener = backHandler.mock.calls.find(
        ([eventName]) => eventName === 'hardwareBackPress'
      )[1];
      await act(async () => {
        backListener();
      });

      expect(await screen.findByTestId('review-count')).toHaveTextContent('3');
    } finally {
      backHandler.mockRestore();
    }
  });

  it('refreshes the focused Home header data without remounting', async () => {
    const user = setupUser();
    const backHandler = jest.spyOn(BackHandler, 'addEventListener');

    try {
      await seedAsyncStorage({
        profile: profiles.fresh,
        lessonProgress: homeProjectionProgress.priorLessonsByLanguage,
        wordProgress: {}
      });
      renderApp({
        initialRouteName: 'Home',
        initialParams: { language: 'cajun' }
      });

      expect(await screen.findByTestId('home-stats')).toHaveTextContent(
        '⚡ 0 · 🔥 0 · 0% mastered'
      );
      await user.press(screen.getByTestId('home-review-control'));

      await seedAsyncStorage({
        profileCajun: profiles.establishedStudiedYesterday,
        wordProgress: {
          'cajun:fixture_cajun_w01': wordMastery.mastered
        }
      });
      const backListener = backHandler.mock.calls.find(
        ([eventName]) => eventName === 'hardwareBackPress'
      )[1];
      await act(async () => {
        backListener();
      });

      expect(await screen.findByTestId('home-stats')).toHaveTextContent(
        '⚡ 40 · 🔥 2 · 25% mastered'
      );
    } finally {
      backHandler.mockRestore();
    }
  });

  it('collapses Units by default and allows only one open Unit', async () => {
    const user = setupUser();

    renderApp({
      initialRouteName: 'Home',
      initialParams: { language: 'cajun' }
    });

    expect(
      within(await screen.findByTestId('unit-toggle-u01')).getByText('Greetings & Politeness')
    ).toBeOnTheScreen();
    expect(screen.getAllByText('First greetings')).toHaveLength(1);
    expect(screen.getByTestId('unit-toggle-u01').props.accessibilityState).toEqual({
      expanded: false
    });

    await user.press(screen.getByTestId('unit-toggle-u01'));

    expect(screen.getAllByText('First greetings')).toHaveLength(2);
    expect(screen.getByTestId('unit-toggle-u01').props.accessibilityState).toEqual({
      expanded: true
    });

    await user.press(screen.getByTestId('unit-toggle-u02'));

    expect(screen.getAllByText('First greetings')).toHaveLength(1);
    expect(screen.getByText('Everyday phrases')).toBeOnTheScreen();
    expect(screen.getByTestId('unit-toggle-u01').props.accessibilityState).toEqual({
      expanded: false
    });
    expect(screen.getByTestId('unit-toggle-u02').props.accessibilityState).toEqual({
      expanded: true
    });

    await user.press(screen.getByTestId('unit-toggle-u02'));

    expect(screen.queryByText('Everyday phrases')).toBeNull();
    expect(screen.getByTestId('unit-toggle-u02').props.accessibilityState).toEqual({
      expanded: false
    });
  });

  it('schedules a layout transition when a Unit expands or collapses', async () => {
    const user = setupUser();
    const configureNext = jest
      .spyOn(LayoutAnimation, 'configureNext')
      .mockImplementation(() => {});

    try {
      renderApp({
        initialRouteName: 'Home',
        initialParams: { language: 'cajun' }
      });

      expect(
        within(await screen.findByTestId('unit-toggle-u01')).getByText('Greetings & Politeness')
      ).toBeOnTheScreen();
      expect(configureNext).not.toHaveBeenCalled();

      await user.press(screen.getByTestId('unit-toggle-u01'));

      expect(configureNext).toHaveBeenCalledWith({
        duration: 220,
        create: {
          type: LayoutAnimation.Types.easeInEaseOut,
          property: LayoutAnimation.Properties.scaleY
        },
        update: {
          type: LayoutAnimation.Types.easeInEaseOut
        },
        delete: {
          type: LayoutAnimation.Types.easeInEaseOut,
          property: LayoutAnimation.Properties.scaleY
        }
      });

      await user.press(screen.getByTestId('unit-toggle-u01'));

      expect(configureNext).toHaveBeenCalledTimes(2);
    } finally {
      configureNext.mockRestore();
    }
  });

  it('opens Dictionary and Advanced with the active Language', async () => {
    const user = setupUser();
    renderApp({
      initialRouteName: 'Home',
      initialParams: { language: 'cajun' }
    });

    expect(await screen.findByText('Dictionary')).toBeOnTheScreen();

    await user.press(screen.getByTestId('home-dictionary-control'));
    expect(await screen.findByText('French Dictionary')).toBeOnTheScreen();

    renderApp({
      initialRouteName: 'Home',
      initialParams: { language: 'cajun' }
    });
    await screen.findByText('Louisiana French');
    await user.press(screen.getByTestId('home-hub-control'));
    expect(await screen.findByText('Advanced French Hub')).toBeOnTheScreen();
  });

  it('shows an empty Mistakes control as disabled without a badge or navigation', async () => {
    renderApp({
      initialRouteName: 'Home',
      initialParams: { language: 'cajun' }
    });

    const control = await screen.findByTestId('home-mistakes-control');

    expect(control.props.accessibilityState).toEqual({ disabled: true });
    expect(control.props.accessibilityLabel).toBe('Mistakes, none pending');
    expect(control).toHaveStyle({ alignItems: 'center', minWidth: 48, minHeight: 48 });
    expect(screen.getByText('Mistakes')).toHaveStyle({ marginTop: 6 });
    expect(screen.queryByTestId('mistakes-count')).toBeNull();
    expect(control).toHaveStyle({ opacity: 0.55 });

    fireEvent.press(control);
    expect(screen.getByText('Louisiana French')).toBeOnTheScreen();
  });

  it('shows the active Language pending count and opens the persisted Card after remount', async () => {
    await seedAsyncStorage({
      pendingMistakes: {
        cajun: {
          [pendingMistakes.cajun.greetingChoice.cardId]: pendingMistakes.cajun.greetingChoice
        }
      }
    });

    const firstRender = renderApp({
      initialRouteName: 'Home',
      initialParams: { language: 'cajun' }
    });

    expect(await screen.findByTestId('mistakes-count')).toHaveTextContent('1');
    expect(screen.getByTestId('mistakes-count')).toHaveStyle({
      backgroundColor: '#DC2626'
    });
    expect(screen.getByTestId('home-mistakes-control').props.accessibilityLabel)
      .toBe('Mistakes, 1 pending');
    firstRender.unmount();

    renderApp({
      initialRouteName: 'Home',
      initialParams: { language: 'cajun' }
    });

    await screen.findByTestId('mistakes-count');
    fireEvent.press(screen.getByTestId('home-mistakes-control'));
    expect(await screen.findByText("Choose the match for 'How’s it going?'")).toBeOnTheScreen();
  });

  it('keeps the Mistakes count and Catalog queue independent while switching Languages', async () => {
    const user = setupUser();
    await seedAsyncStorage({
      pendingMistakes: {
        cajun: {
          [pendingMistakes.cajun.greetingChoice.cardId]: pendingMistakes.cajun.greetingChoice
        },
        kreole: {
          [pendingMistakes.kreole.pronounsChoice.cardId]: pendingMistakes.kreole.pronounsChoice
        }
      }
    });

    renderApp({
      initialRouteName: 'Home',
      initialParams: { language: 'cajun' }
    });

    expect(await screen.findByTestId('mistakes-count')).toHaveTextContent('1');
    await user.press(screen.getByLabelText('Louisiana French flag'));

    expect(await screen.findByText('Kouri-Vini')).toBeOnTheScreen();
    expect(screen.getByTestId('mistakes-count')).toHaveTextContent('1');
    expect(screen.getByTestId('home-mistakes-control').props.accessibilityLabel)
      .toBe('Mistakes, 1 pending');
    fireEvent.press(screen.getByTestId('home-mistakes-control'));
    expect(await screen.findByText("Choose the match for 'we'")).toBeOnTheScreen();
  });

  it('refreshes the pending count on focus without remounting Home', async () => {
    const user = setupUser();
    const backHandler = jest.spyOn(BackHandler, 'addEventListener');

    try {
      await seedAsyncStorage({ lessonProgress: homeProjectionProgress.priorLessonsByLanguage });
      renderApp({
        initialRouteName: 'Home',
        initialParams: { language: 'cajun' }
      });

      await screen.findByText('Louisiana French');
      expect(screen.getByTestId('home-review-control')).toBeEnabled();
      await user.press(screen.getByTestId('home-review-control'));
      expect(await screen.findByText('Daily Review')).toBeOnTheScreen();

      await seedAsyncStorage({
        pendingMistakes: {
          cajun: {
            [pendingMistakes.cajun.greetingChoice.cardId]: pendingMistakes.cajun.greetingChoice
          }
        }
      });
      const backListener = backHandler.mock.calls.find(
        ([eventName]) => eventName === 'hardwareBackPress'
      )[1];

      await act(async () => {
        backListener();
      });

      expect(await screen.findByTestId('mistakes-count')).toHaveTextContent('1');
    } finally {
      backHandler.mockRestore();
    }
  });

  it('cleans obsolete Cards silently without XP or Practice completion', async () => {
    await seedAsyncStorage({
      pendingMistakes: {
        cajun: { [pendingMistakes.obsoleteCard.cardId]: pendingMistakes.obsoleteCard }
      }
    });

    renderApp({
      initialRouteName: 'Home',
      initialParams: { language: 'cajun' }
    });

    await screen.findByTestId('mistakes-count');
    fireEvent.press(screen.getByTestId('home-mistakes-control'));
    expect(await screen.findByText('Louisiana French')).toBeOnTheScreen();
    expect(screen.queryByText('Session Complete 🎉')).toBeNull();
    expect(await getPendingMistakes('cajun')).toEqual([]);
    expect(await getTodayPractice('cajun')).toBeNull();
    expect((await getProfile('cajun')).xp).toBe(0);
  });

  it('shows pressed scale feedback and reduced-motion opacity feedback', async () => {
    await seedAsyncStorage({
      pendingMistakes: {
        cajun: {
          [pendingMistakes.cajun.greetingChoice.cardId]: pendingMistakes.cajun.greetingChoice
        }
      }
    });
    const initialRender = renderApp({
      initialRouteName: 'Home',
      initialParams: { language: 'cajun' }
    });

    await screen.findByTestId('mistakes-count');
    const control = screen.getByTestId('home-mistakes-control');
    fireEvent(control, 'responderGrant', {
      persist: () => {},
      nativeEvent: { timestamp: Date.now() }
    });
    expect(screen.getByTestId('home-mistakes-control')).toHaveStyle({
      transform: [{ scale: 0.94 }]
    });
    initialRender.unmount();

    const reduceMotion = jest
      .spyOn(AccessibilityInfo, 'isReduceMotionEnabled')
      .mockResolvedValue(true);

    try {
      const firstRender = renderApp({
        initialRouteName: 'Home',
        initialParams: { language: 'cajun' }
      });
      await screen.findByTestId('mistakes-count');
      firstRender.unmount();

      renderApp({
        initialRouteName: 'Home',
        initialParams: { language: 'cajun' }
      });
      await screen.findByTestId('mistakes-count');
      const reducedControl = screen.getByTestId('home-mistakes-control');
      fireEvent(reducedControl, 'responderGrant', {
        persist: () => {},
        nativeEvent: { timestamp: Date.now() }
      });
      expect(screen.getByTestId('home-mistakes-control')).toHaveStyle({ opacity: 0.7 });
      expect(screen.getByTestId('home-mistakes-control')).not.toHaveStyle({
        transform: [{ scale: 0.94 }]
      });
    } finally {
      reduceMotion.mockRestore();
    }
  });

  it('renders the active Review action and simplified Lesson action', async () => {
    const user = setupUser();
    const getProjection = jest.spyOn(homeProjection, 'getHomeProjection')
      .mockResolvedValueOnce(planProjectionFixture())
      .mockResolvedValueOnce(planProjectionFixture({
        steps: [
          { id: 'review', label: 'Review', complete: true },
          { id: 'lesson', label: 'Lesson', complete: false },
          { id: 'practice', label: 'Mistakes', complete: false }
        ],
        activeAction: {
          kind: 'lesson',
          label: 'Continue lesson · First greetings',
          destination: 'Lesson',
          params: { language: 'cajun', lessonId: 'fixture_cajun_u01_l01' }
        }
      }));

    try {
      const firstRender = renderApp({
        initialRouteName: 'Home',
        initialParams: { language: 'cajun' }
      });

      expect(await screen.findByTestId('home-plan-cta')).toHaveTextContent(
        'Start Daily Review · ~2 min'
      );
      await user.press(screen.getByTestId('home-plan-cta'));
      expect(await screen.findByText('Daily Review')).toBeOnTheScreen();

      firstRender.unmount();
      renderApp({
        initialRouteName: 'Home',
        initialParams: { language: 'cajun' }
      });

      expect(await screen.findByTestId('home-plan-cta')).toHaveTextContent(
        'Continue to lesson'
      );
      expect(screen.getByLabelText('Continue to lesson')).toBeOnTheScreen();
      await user.press(screen.getByTestId('home-plan-cta'));
      expect(await screen.findByText('New word')).toBeOnTheScreen();
    } finally {
      getProjection.mockRestore();
    }
  });

  it.each([
    [1, 'Fix 1 mistake'],
    [2, 'Fix 2 mistakes']
  ])('uses singular/plural Mistake Review CTA copy for %i pending Cards', async (count, label) => {
    const getProjection = jest.spyOn(homeProjection, 'getHomeProjection')
      .mockResolvedValue(planProjectionFixture({
        steps: [
          { id: 'review', label: 'Review', complete: true },
          { id: 'lesson', label: 'Lesson', complete: true },
          { id: 'practice', label: 'Mistakes', complete: false }
        ],
        activeAction: {
          kind: 'mistakes',
          label,
          destination: 'MistakeReview',
          params: { language: 'cajun', source: 'home' }
        }
      }));

    try {
      renderApp({
        initialRouteName: 'Home',
        initialParams: { language: 'cajun' }
      });

      expect(await screen.findByTestId('home-plan-cta')).toHaveTextContent(label);
    } finally {
      getProjection.mockRestore();
    }
  });

  it('keeps a later completed step done while the earlier Review step is active', async () => {
    const getProjection = jest.spyOn(homeProjection, 'getHomeProjection')
      .mockResolvedValue(planProjectionFixture({
        steps: [
          { id: 'review', label: 'Review', complete: false },
          { id: 'lesson', label: 'Lesson', complete: true },
          { id: 'practice', label: 'Mistakes', complete: false }
        ]
      }));

    try {
      renderApp({
        initialRouteName: 'Home',
        initialParams: { language: 'cajun' }
      });

      await screen.findByTestId('home-plan');
      expect(screen.getByTestId('home-plan-circle-review')).toHaveStyle({
        backgroundColor: '#FFFFFF'
      });
      expect(screen.getByTestId('home-plan-circle-lesson')).toHaveStyle({
        backgroundColor: '#7DD3FC'
      });
      expect(screen.getByTestId('home-plan-circle-practice')).toHaveStyle({
        borderWidth: 2,
        borderColor: 'rgba(255,255,255,0.35)'
      });
      expect(screen.getByTestId('home-plan-status')).toHaveTextContent('1 of 3 done');
    } finally {
      getProjection.mockRestore();
    }
  });

  it('substitutes Speech with the exact helper and Advanced destination', async () => {
    const user = setupUser();
    const getProjection = jest.spyOn(homeProjection, 'getHomeProjection')
      .mockResolvedValue(planProjectionFixture({
        steps: [
          { id: 'review', label: 'Review', complete: true },
          { id: 'lesson', label: 'Lesson', complete: true },
          { id: 'practice', label: 'Speech', complete: false }
        ],
        activeAction: {
          kind: 'speech',
          label: 'Practice Speech',
          destination: 'Advanced',
          params: { language: 'cajun' }
        },
        helperText: 'No mistakes to fix — speech practice instead.'
      }));

    try {
      renderApp({
        initialRouteName: 'Home',
        initialParams: { language: 'cajun' }
      });

      expect(await screen.findByTestId('home-plan-helper')).toHaveTextContent(
        'No mistakes to fix — speech practice instead.'
      );
      expect(screen.getByText('Speech')).toBeOnTheScreen();
      await user.press(screen.getByTestId('home-plan-cta'));
      expect(await screen.findByText('Advanced French Hub')).toBeOnTheScreen();
    } finally {
      getProjection.mockRestore();
    }
  });

  it('completes the scored 5-accept Speech session and returns to a complete Home', async () => {
    const user = setupUser();
    const getProjection = jest.spyOn(homeProjection, 'getHomeProjection')
      .mockResolvedValueOnce(planProjectionFixture({
        language: 'cajun',
        steps: [
          { id: 'review', label: 'Review', complete: true },
          { id: 'lesson', label: 'Lesson', complete: true },
          { id: 'practice', label: 'Speech', complete: false }
        ],
        activeAction: {
          kind: 'speech',
          label: 'Practice Speech',
          destination: 'Advanced',
          params: { language: 'cajun', scored: true }
        },
        helperText: 'No mistakes to fix — speech practice instead.'
      }))
      .mockResolvedValue(planProjectionFixture({
        language: 'cajun',
        steps: [
          { id: 'review', label: 'Review', complete: true },
          { id: 'lesson', label: 'Lesson', complete: true },
          { id: 'practice', label: 'Speech', complete: true }
        ],
        activeAction: null,
        allDone: true
      }));
    const defaultRecorder = useAudioRecorder.getMockImplementation();
    const defaultRecorderState = useAudioRecorderState.getMockImplementation();
    installFakeRecorder({ uri: 'file:///accepted-attempt.m4a' });

    try {
      jest.setSystemTime(clock.localCalendarLateEvening());
      renderApp({ initialRouteName: 'Home', initialParams: { language: 'cajun' } });

      expect(await screen.findByTestId('home-plan-cta')).toHaveTextContent('Practice Speech');
      expect(await getTodayPractice('cajun')).toBeNull();
      await user.press(screen.getByTestId('home-plan-cta'));

      expect(await screen.findByText('Advanced French Hub')).toBeOnTheScreen();

      async function acceptSpeechAttempt() {
        await user.press(screen.getByText('Record'));
        expect(await screen.findByText('Stop recording')).toBeOnTheScreen();
        await user.press(screen.getByText('Stop recording'));
        expect(await screen.findByText('Play my recording')).toBeOnTheScreen();
        await user.press(screen.getByText('Play my recording'));
        expect(await screen.findByText('Sounds good, next phrase')).toBeEnabled();
        await user.press(screen.getByText('Sounds good, next phrase'));
      }

      for (let i = 0; i < 4; i += 1) {
        await acceptSpeechAttempt();
        expect(await screen.findByText('Record')).toBeOnTheScreen();
      }
      // The single audio word in the fixture cycles; the 5th accept completes the session.
      await acceptSpeechAttempt();

      expect(await screen.findByTestId('home-plan-completion')).toBeDisabled();
      expect(screen.getByTestId('home-plan-circle-practice')).toHaveStyle({
        backgroundColor: '#7DD3FC'
      });
      expect(await getTodayPractice('cajun')).toEqual(expect.objectContaining({ type: 'speech' }));
      expect(await getTodayPractice('kreole')).toBeNull();
      expect((await getProfile('cajun')).xp).toBe(5);
    } finally {
      getProjection.mockRestore();
      useAudioRecorder.mockImplementation(defaultRecorder);
      useAudioRecorderState.mockImplementation(defaultRecorderState);
    }
  });

  it('opens Daily Speech Practice on the most recent Unit 3 Word for a Unit 3 learner', async () => {
    const user = setupUser();
    const catalog = require('../../test/fixtures/catalog/activities').fixtureCatalog;
    const realGetLessons = catalog.getLessonsByLanguage;
    const getLessons = jest.spyOn(catalog, 'getLessonsByLanguage').mockImplementation((language) =>
      realGetLessons.call(catalog, language).map((lesson) => (lesson.id === 'fixture_cajun_u03_l01'
        ? { ...lesson, words: [{ ...lesson.words[0], audioKey: 'fixture_cajun_bonjour_audio' }] }
        : lesson))
    );
    const getProjection = jest.spyOn(homeProjection, 'getHomeProjection')
      .mockResolvedValue(planProjectionFixture({
        language: 'cajun',
        steps: [
          { id: 'review', label: 'Review', complete: true },
          { id: 'lesson', label: 'Lesson', complete: true },
          { id: 'practice', label: 'Speech', complete: false }
        ],
        activeAction: {
          kind: 'speech',
          label: 'Practice Speech',
          destination: 'Advanced',
          params: { language: 'cajun', scored: true }
        },
        helperText: 'No mistakes to fix — speech practice instead.'
      }));
    const unitThreeCompletedAt = new Date(clock.lessonCompletion().getTime() + 86400000);

    try {
      await seedAsyncStorage({
        lessonProgress: {
          'cajun:fixture_cajun_u01_l01': completedLessons.cajunFirst,
          'cajun:fixture_cajun_u03_l01': {
            completed: true,
            completedAt: unitThreeCompletedAt.toISOString()
          }
        }
      });
      renderApp({ initialRouteName: 'Home', initialParams: { language: 'cajun' } });

      await user.press(await screen.findByTestId('home-plan-cta'));

      expect(await screen.findByText('être')).toBeOnTheScreen();
      expect(screen.getByText('Attempt 1/5')).toBeOnTheScreen();
      expect(screen.queryByText('Bonjour')).toBeNull();
    } finally {
      getProjection.mockRestore();
      getLessons.mockRestore();
    }
  });

  it('opens Free Speech Practice from Home on every Catalog Word with Audio for a Unit 3 learner', async () => {
    const user = setupUser();
    const catalog = require('../../test/fixtures/catalog/activities').fixtureCatalog;
    const realGetLessons = catalog.getLessonsByLanguage;
    const getLessons = jest.spyOn(catalog, 'getLessonsByLanguage').mockImplementation((language) =>
      realGetLessons.call(catalog, language).map((lesson) => (lesson.id === 'fixture_cajun_u03_l01'
        ? { ...lesson, words: [{ ...lesson.words[0], audioKey: 'fixture_cajun_bonjour_audio' }] }
        : lesson))
    );
    const audioWords = catalog.getAllWords('cajun').filter((w) => w.audioKey);
    const unitThreeCompletedAt = new Date(clock.lessonCompletion().getTime() + 86400000);

    try {
      await seedAsyncStorage({
        lessonProgress: {
          'cajun:fixture_cajun_u01_l01': completedLessons.cajunFirst,
          'cajun:fixture_cajun_u03_l01': {
            completed: true,
            completedAt: unitThreeCompletedAt.toISOString()
          }
        }
      });
      renderApp({ initialRouteName: 'Home', initialParams: { language: 'cajun' } });

      await user.press(await screen.findByTestId('home-hub-control'));

      expect(await screen.findByText(audioWords[0].target)).toBeOnTheScreen();
      expect(audioWords[0].target).toBe('Bonjour');
      expect(screen.getByText(`Phrase 1/${audioWords.length}`)).toBeOnTheScreen();
      expect(screen.queryByText('être')).toBeNull();
    } finally {
      getLessons.mockRestore();
    }
  });

  it.each([
    ['cajun', '#102A43', '#2771CB', '#7DD3FC'],
    ['kreole', '#064E32', '#08834C', '#6EE7B7']
  ])('uses the approved %s plan tokens', async (
    language,
    planBackground,
    accent,
    softAccent
  ) => {
    const getProjection = jest.spyOn(homeProjection, 'getHomeProjection')
      .mockResolvedValueOnce(planProjectionFixture({
        language,
        activeAction: {
          kind: 'review',
          label: 'Start Daily Review · ~2 min',
          destination: 'DailyReview',
          params: { language }
        }
      }))
      .mockResolvedValueOnce(planProjectionFixture({
        language,
        steps: [
          { id: 'review', label: 'Review', complete: true },
          { id: 'lesson', label: 'Lesson', complete: true },
          { id: 'practice', label: 'Speech', complete: true }
        ],
        activeAction: null,
        allDone: true
      }));

    try {
      const activeRender = renderApp({ initialRouteName: 'Home', initialParams: { language } });

      expect(await screen.findByTestId('home-plan-cta')).toHaveStyle({
        backgroundColor: accent,
        borderRadius: 12,
        paddingVertical: 13
      });
      activeRender.unmount();
      renderApp({ initialRouteName: 'Home', initialParams: { language } });

      expect(await screen.findByTestId('home-plan')).toHaveStyle({
        backgroundColor: planBackground,
        borderRadius: 18,
        padding: 18,
        marginBottom: 12
      });
      expect(screen.getByTestId('home-plan-circle-lesson')).toHaveStyle({
        backgroundColor: softAccent
      });
      expect(
        within(screen.getByTestId('home-plan-circle-lesson')).getByText('✓')
      ).toHaveStyle({ color: planBackground });
      const completion = screen.getByTestId('home-plan-completion');
      expect(completion).toBeDisabled();
      expect(completion).toHaveStyle({
        backgroundColor: '#64748B',
        borderRadius: 12,
        paddingVertical: 13
      });
      expect(screen.getByText("All done with today's plan! Practice more in the Hub")).toHaveStyle({
        color: '#FFFFFF',
        fontSize: 15,
        fontWeight: '800'
      });
      expect(screen.getByTestId('home-plan-title')).toHaveStyle({
        fontSize: 18,
        fontWeight: '900'
      });
      expect(screen.queryByTestId('home-plan-cta')).toBeNull();
    } finally {
      getProjection.mockRestore();
    }
  });

  it('uses reduced-motion opacity instead of CTA scale feedback', async () => {
    const reduceMotion = jest
      .spyOn(AccessibilityInfo, 'isReduceMotionEnabled')
      .mockResolvedValue(true);
    const getProjection = jest.spyOn(homeProjection, 'getHomeProjection')
      .mockResolvedValue(planProjectionFixture());

    try {
      renderApp({ initialRouteName: 'Home', initialParams: { language: 'cajun' } });
      const cta = await screen.findByTestId('home-plan-cta');
      fireEvent(cta, 'responderGrant', {
        persist: () => {},
        nativeEvent: { timestamp: Date.now() }
      });
      expect(screen.getByTestId('home-plan-cta')).toHaveStyle({ opacity: 0.7 });
      expect(screen.getByTestId('home-plan-cta')).not.toHaveStyle({
        transform: [{ scale: 0.97 }]
      });
    } finally {
      reduceMotion.mockRestore();
      getProjection.mockRestore();
    }
  });

  it('removes the old stats cards and full-width navigation controls', async () => {
    renderApp({
      initialRouteName: 'Home',
      initialParams: { language: 'cajun' }
    });

    expect(await screen.findByText('Louisiana French')).toBeOnTheScreen();
    expect(screen.queryByText('Open Dictionary')).toBeNull();
    expect(screen.queryByText('Advanced / Review Hub')).toBeNull();
    expect(screen.queryByText('Daily Review')).toBeNull();
    expect(screen.queryByText('XP')).toBeNull();
    expect(screen.queryByText('Streak')).toBeNull();
    expect(screen.queryByText('Mastered')).toBeNull();
  });
});

describe('LessonRunner', () => {
  it('runs the first Activity and advances on Continue', async () => {
    const user = setupUser();
    const lesson = lessonById('fixture_cajun_u01_l01');

    renderApp({
      initialRouteName: 'Lesson',
      initialParams: { language: 'cajun', lessonId: lesson.id }
    });

    expect(await screen.findByText('New word')).toBeOnTheScreen();
    expect(await getLastWorkedUnit('cajun')).toBe('u01');
    expect(screen.getByText('1 / 4')).toBeOnTheScreen();
    expect(screen.getByText('Bonjour')).toBeOnTheScreen();
    expect(screen.queryByLabelText('Report a bug')).toBeNull();

    await user.press(screen.getByText('Continue'));

    expect(await screen.findByText('Listening')).toBeOnTheScreen();
    expect(screen.getByText('2 / 4')).toBeOnTheScreen();
  });

  it('gives the Activity shell flex room so short landscape viewports can scroll', async () => {
    const lesson = lessonById('fixture_cajun_u01_l01');

    renderApp({
      initialRouteName: 'Lesson',
      initialParams: { language: 'cajun', lessonId: lesson.id },
      safeAreaMetrics: {
        frame: { x: 0, y: 0, width: 844, height: 390 },
        insets: { top: 0, right: 48, bottom: 21, left: 48 }
      }
    });

    expect(await screen.findByText('New word')).toBeOnTheScreen();
    expect(screen.getByTestId('lesson-activity-shell')).toHaveStyle({ flex: 1 });
    // Device check on Pixel landscape: Continue starts off-screen and must live
    // inside the Activity scroll shell so a swipe can reach it.
    expect(screen.getByTestId('activity-scroll')).toBeOnTheScreen();
    expect(screen.getByTestId('activity-scroll')).toHaveStyle({ flex: 1 });
    expect(screen.getByText('Continue')).toBeOnTheScreen();
  });

  it('bounds the Activity scroll shell on kreole New-word intro so Continue stays reachable', async () => {
    const lesson = lessonById('fixture_kreole_u01_l01', 'kreole');

    renderApp({
      initialRouteName: 'Lesson',
      initialParams: {
        language: 'kreole',
        lessonId: lesson.id,
        // Skip Unit preface so the New-word intro (and its scroll shell) mount.
        debugJump: true
      },
      // Tall-phone frame (Galaxy S24 class): intro content can still exceed the
      // fold; the scroll shell must be flex-bounded or Continue is unreachable.
      safeAreaMetrics: {
        frame: { x: 0, y: 0, width: 360, height: 780 },
        insets: { top: 32, right: 0, bottom: 24, left: 0 }
      }
    });

    expect(await screen.findByText('New word')).toBeOnTheScreen();
    expect(screen.getByTestId('activity-scroll')).toHaveStyle({ flex: 1 });
    expect(screen.getByText('Continue')).toBeOnTheScreen();
  });

  it('reaches MistakeReview after two wrong answers and completes after correction', async () => {
    const user = setupUser();
    const lesson = lessonById('fixture_cajun_u02_l01');

    renderApp({
      initialRouteName: 'Lesson',
      initialParams: { language: 'cajun', lessonId: lesson.id }
    });

    expect(await screen.findByText("Build: 'It's ready'")).toBeOnTheScreen();

    await user.press(screen.getByText("C'est"));
    await user.press(screen.getByText('Check'));
    expect(screen.getByText('Not quite')).toBeOnTheScreen();

    await user.press(screen.getByText('Try Again'));
    await user.press(screen.getByText('Check'));
    expect(screen.getByText('Let’s move on')).toBeOnTheScreen();

    await user.press(screen.getByText('Continue'));

    expect(await screen.findByText('Mistake Review')).toBeOnTheScreen();
    expect(await getPendingMistakes('cajun')).toEqual([
      expect.objectContaining({
        cardId: 'fixture:cajun:ready:build',
        source: 'lesson',
        sourceId: 'fixture_cajun_u02_l01',
        answer: "C'est"
      })
    ]);
    expect((await getReviewState())['fixture:cajun:ready:build'].lapses).toBe(1);

    await user.press(screen.getByText("C'est"));
    await user.press(screen.getByText('paré'));
    await user.press(screen.getByText('Check'));
    expect(screen.getByText('Correct!')).toBeOnTheScreen();

    await user.press(screen.getByText('Next Question'));

    expect(await screen.findByText('Session Complete 🎉')).toBeOnTheScreen();
    expect(screen.getByText(/Everyday phrases/)).toBeOnTheScreen();
    const repairedCard = (await getReviewState())['fixture:cajun:ready:build'];
    expect(repairedCard.lapses).toBe(0);
    expect(new Date(repairedCard.nextReviewAt) > clock.dueNow()).toBe(true);
  });

  it('completes the Lesson with its full XP after Mistake Review and shows it done on Home', async () => {
    const user = setupUser();

    renderApp({
      initialRouteName: 'Lesson',
      initialParams: { language: 'cajun', lessonId: 'fixture_cajun_u01_l01' }
    });

    expect(await screen.findByText('New word')).toBeOnTheScreen();
    await user.press(screen.getByText('Continue'));

    expect(await screen.findByText('Listen and choose the word')).toBeOnTheScreen();
    await user.press(screen.getByText('Bonjour'));
    await user.press(screen.getByText('Check'));
    await user.press(screen.getByText('Next Question'));

    expect(await screen.findByText("Choose the match for 'How’s it going?'")).toBeOnTheScreen();
    await user.press(screen.getByText('Bonjour'));
    await user.press(screen.getByText('Check'));
    await user.press(screen.getByText('Try Again'));
    await user.press(screen.getByText('Bonjour'));
    await user.press(screen.getByText('Check'));
    expect(screen.getByText('Let’s move on')).toBeOnTheScreen();
    await user.press(screen.getByText('Continue'));

    expect(await screen.findByText("Type: 'How’s it going?'")).toBeOnTheScreen();
    await user.type(screen.getByPlaceholderText('Type your answer'), 'Ça va?');
    await user.press(screen.getByText('Check'));
    await user.press(screen.getByText('Next Question'));

    expect(await screen.findByText('Mistake Review')).toBeOnTheScreen();
    await user.press(screen.getByText('Ça va?'));
    await user.press(screen.getByText('Check'));
    await user.press(screen.getByText('Next Question'));

    expect(await screen.findByText('Session Complete 🎉')).toBeOnTheScreen();
    expect(screen.getByText('⚡ 40')).toBeOnTheScreen();
    expect((await getProfile('cajun')).xp).toBe(40);
    expect((await getLessonProgress())['cajun:fixture_cajun_u01_l01'].completed).toBe(true);

    await user.press(screen.getByText('Back to Home'));
    const currentUnit = await screen.findByTestId('home-current-unit');
    expect(within(currentUnit).getByText(/1 \/ 2 lessons/)).toBeOnTheScreen();
  });

  it('marks an all-correct Lesson complete with its full XP', async () => {
    const user = setupUser();

    renderApp({
      initialRouteName: 'Lesson',
      initialParams: { language: 'cajun', lessonId: 'fixture_cajun_u03_l01' }
    });

    expect(await screen.findByText('A note before you begin')).toBeOnTheScreen();
    await user.press(screen.getByText('Start lesson'));
    expect(await screen.findByText('Listen and learn')).toBeOnTheScreen();
    await user.press(screen.getByText('Continue'));

    expect(await screen.findByText("Choose the match for 'to be'")).toBeOnTheScreen();
    await user.press(screen.getByText('être'));
    await user.press(screen.getByText('Check'));
    await user.press(screen.getByText('Next Question'));

    expect(await screen.findByText('Session Complete 🎉')).toBeOnTheScreen();
    expect((await getProfile('cajun')).xp).toBe(20);
    expect((await getLessonProgress())['cajun:fixture_cajun_u03_l01'].completed).toBe(true);
  });

  it('redirects to Home when the lesson is not found (KD-06)', async () => {
    renderApp({
      initialRouteName: 'Lesson',
      initialParams: { language: 'cajun', lessonId: 'nonexistent' }
    });

    expect(await screen.findByText('Louisiana French')).toBeOnTheScreen();
  });

  describe('Unit preface', () => {
    it('shows the preface Modal when Lesson 1 of a Unit with a preface is rendered', async () => {
      renderApp({
        initialRouteName: 'Lesson',
        initialParams: { language: 'cajun', lessonId: 'fixture_cajun_u03_l01' }
      });

      expect(await screen.findByText('A note before you begin')).toBeOnTheScreen();
      expect(screen.getByText('0 / 2')).toBeOnTheScreen();
      expect(screen.getByText('Before you begin')).toBeOnTheScreen();
    });

    it.each([
      ['device insets', FULL_SCREEN_PHONE_METRICS.insets],
      ['no insets', { top: 0, right: 0, bottom: 0, left: 0 }]
    ])('keeps the preface clear of the top and bottom insets with %s', async (_label, insets) => {
      renderApp({
        initialRouteName: 'Lesson',
        initialParams: { language: 'cajun', lessonId: 'fixture_cajun_u03_l01' },
        safeAreaMetrics: { ...FULL_SCREEN_PHONE_METRICS, insets }
      });

      expect(await screen.findByText('A note before you begin')).toBeOnTheScreen();
      expect(screen.getByTestId('preface-overlay')).toHaveStyle({
        paddingTop: insets.top + 20,
        paddingBottom: insets.bottom + 20
      });
    });

    it('dismisses the preface and renders the first Activity on "Start lesson"', async () => {
      const user = setupUser();

      renderApp({
        initialRouteName: 'Lesson',
        initialParams: { language: 'cajun', lessonId: 'fixture_cajun_u03_l01' }
      });

      expect(await screen.findByText('A note before you begin')).toBeOnTheScreen();

      await user.press(screen.getByText('Start lesson'));

      expect(await screen.findByText('Listen and learn')).toBeOnTheScreen();
      expect(screen.getByText('1 / 2')).toBeOnTheScreen();
      expect(screen.queryByText('A note before you begin')).toBeNull();
    });

    it('skips the preface for a Unit without a preface', async () => {
      renderApp({
        initialRouteName: 'Lesson',
        initialParams: { language: 'cajun', lessonId: 'fixture_cajun_u01_l01' }
      });

      expect(await screen.findByText('New word')).toBeOnTheScreen();
      expect(screen.queryByText('A note before you begin')).toBeNull();
      expect(screen.queryByLabelText('T-Boy: open Unit note')).toBeNull();
    });

    it('starts at the requested Activity and skips the preface on a debug jump', async () => {
      renderApp({
        initialRouteName: 'Lesson',
        initialParams: {
          language: 'cajun',
          lessonId: 'fixture_cajun_u03_l01',
          startActivityIndex: 0,
          debugJump: true
        }
      });

      expect(await screen.findByText('Listen and learn')).toBeOnTheScreen();
      expect(screen.queryByText('A note before you begin')).toBeNull();
      expect(screen.getByText('1 / 2')).toBeOnTheScreen();
    });

    it('does not show the preface when it was previously read', async () => {
      const { markPrefaceRead } = require('../../utils/storage');
      await markPrefaceRead('cajun:u03');

      renderApp({
        initialRouteName: 'Lesson',
        initialParams: { language: 'cajun', lessonId: 'fixture_cajun_u03_l01' }
      });

      expect(await screen.findByText('Listen and learn')).toBeOnTheScreen();
      expect(screen.queryByText('A note before you begin')).toBeNull();
    });

    it('shows "Unit note" button on ProgressHeader and opens preface in reference mode', async () => {
      const user = setupUser();

      renderApp({
        initialRouteName: 'Lesson',
        initialParams: { language: 'cajun', lessonId: 'fixture_cajun_u03_l01' }
      });

      // Dismiss the initial preface
      expect(await screen.findByText('A note before you begin')).toBeOnTheScreen();
      await user.press(screen.getByText('Start lesson'));

      // Activity should now be visible
      expect(await screen.findByText('Listen and learn')).toBeOnTheScreen();
      expect(screen.getByLabelText('T-Boy: open Unit note')).toBeOnTheScreen();
      expect(screen.getByText('1 / 2')).toBeOnTheScreen();

      // T-Boy should open the same reference-mode Unit note without changing progress.
      await user.press(screen.getByLabelText('T-Boy: open Unit note'));
      expect(await screen.findByText('Back to lesson')).toBeOnTheScreen();

      await user.press(screen.getByText('Back to lesson'));
      expect(screen.getByText('1 / 2')).toBeOnTheScreen();

      // "Unit note" button should be visible in ProgressHeader
      expect(screen.getByText('Unit note')).toBeOnTheScreen();

      // Tap "Unit note" to reopen the preface in reference mode
      await user.press(screen.getByText('Unit note'));

      // Modal should show "Back to lesson" (reference mode) instead of "Start lesson"
      expect(await screen.findByText('Back to lesson')).toBeOnTheScreen();
      expect(screen.queryByText('Start lesson')).toBeNull();
    });

    async function reachFinalWrongOnUnitNoteLesson(user) {
      const { markPrefaceRead } = require('../../utils/storage');
      await markPrefaceRead('cajun:u03');

      renderApp({
        initialRouteName: 'Lesson',
        initialParams: {
          language: 'cajun',
          lessonId: 'fixture_cajun_u03_l01',
          startActivityIndex: 1,
          debugJump: true
        }
      });

      expect(await screen.findByText("Choose the match for 'to be'")).toBeOnTheScreen();
      expect(screen.getByText('2 / 2')).toBeOnTheScreen();

      await user.press(screen.getByText('avoir'));
      await user.press(screen.getByText('Check'));
      expect(screen.getByText('Not quite')).toBeOnTheScreen();

      await user.press(screen.getByText('Try Again'));
      await user.press(screen.getByText('avoir'));
      await user.press(screen.getByText('Check'));
      expect(screen.getByText('Let’s move on')).toBeOnTheScreen();
    }

    it('keeps a final wrong answer after opening the Unit note from the header (#267)', async () => {
      const user = setupUser();
      await reachFinalWrongOnUnitNoteLesson(user);

      await user.press(screen.getByText('Unit note'));
      expect(await screen.findByText('Back to lesson')).toBeOnTheScreen();
      expect(screen.getByText('2 / 2')).toBeOnTheScreen();

      await user.press(screen.getByText('Back to lesson'));
      expect(screen.getByText('Let’s move on')).toBeOnTheScreen();
      expect(screen.queryByText('Correct!')).toBeNull();

      await user.press(screen.getByText('Continue'));
      expect(await screen.findByText('Mistake Review')).toBeOnTheScreen();
      expect(await getPendingMistakes('cajun')).toEqual([
        expect.objectContaining({
          cardId: 'fixture:cajun:to-be:choice',
          source: 'lesson',
          sourceId: 'fixture_cajun_u03_l01',
          answer: 'avoir'
        })
      ]);
    });

    it("keeps Activity state after opening the Unit note from T-Boy's Advice (#267)", async () => {
      const user = setupUser();
      const { markPrefaceRead } = require('../../utils/storage');
      await markPrefaceRead('cajun:u03');

      renderApp({
        initialRouteName: 'Lesson',
        initialParams: { language: 'cajun', lessonId: 'fixture_cajun_u03_l01' }
      });

      expect(await screen.findByText('Listen and learn')).toBeOnTheScreen();
      expect(screen.getByLabelText('T-Boy: open Unit note')).toBeOnTheScreen();
      expect(screen.getByText('1 / 2')).toBeOnTheScreen();

      await user.press(screen.getByLabelText('T-Boy: open Unit note'));
      expect(await screen.findByText('Back to lesson')).toBeOnTheScreen();
      expect(screen.getByText('1 / 2')).toBeOnTheScreen();
      expect(screen.getByText('Listen and learn')).toBeOnTheScreen();

      await user.press(screen.getByText('Back to lesson'));
      expect(screen.getByText('Listen and learn')).toBeOnTheScreen();
      expect(screen.getByText('1 / 2')).toBeOnTheScreen();
      expect(screen.getByText('Continue')).toBeOnTheScreen();

      await user.press(screen.getByText('Continue'));
      expect(await screen.findByText("Choose the match for 'to be'")).toBeOnTheScreen();
      expect(screen.getByText('2 / 2')).toBeOnTheScreen();
    });
  });
});

describe('MistakeReviewScreen', () => {
  it('routes an empty non-home queue from an effect, not during render', () => {
    let committed = false;
    const navigation = {
      replace: jest.fn(() => {
        if (!committed) throw new Error('navigation.replace called during render');
      })
    };

    function RenderProbe() {
      useLayoutEffect(() => {
        committed = true;
      }, []);

      return (
        <MistakeReviewScreen
          route={{
            params: {
              language: 'cajun',
              lessonTitle: 'Greetings & Check-ins — First greetings',
              mistakes: [],
              lessonXp: 20
            }
          }}
          navigation={navigation}
        />
      );
    }

    expect(() => render(<RenderProbe />)).not.toThrow();
    expect(navigation.replace).toHaveBeenCalledTimes(1);
    expect(navigation.replace).toHaveBeenCalledWith('LessonComplete', {
      lessonTitle: 'Greetings & Check-ins — First greetings',
      xpEarned: 20,
      mistakesCount: 0,
      streak: null,
      scoreEarned: null,
      scorePossible: null,
      language: 'cajun'
    });
  });

  it('shows missed Activities and reaches completion after correction', async () => {
    const user = setupUser();
    const activity = activityByCardId('fixture:cajun:greeting:choice');

    renderApp({
      initialRouteName: 'MistakeReview',
      initialParams: {
        language: 'cajun',
        lessonId: 'fixture_cajun_u01_l01',
        lessonTitle: 'Greetings & Check-ins — First greetings',
        mistakes: [{ ...activity, userAnswer: 'Bonjour' }],
        lessonXp: 20
      }
    });

    expect(screen.getByText('Mistake Review')).toBeOnTheScreen();
    expect(screen.getByText('Let’s fix the questions you missed.')).toBeOnTheScreen();
    expect(screen.getByText("Choose the match for 'How’s it going?'")).toBeOnTheScreen();
    expect(screen.queryByLabelText('Report a bug')).toBeNull();

    await user.press(screen.getByText('Ça va?'));
    await user.press(screen.getByText('Check'));
    await user.press(screen.getByText('Next Question'));

    expect(await screen.findByText('Session Complete 🎉')).toBeOnTheScreen();
    expect(screen.getByText('Greetings & Check-ins — First greetings')).toBeOnTheScreen();
    expect((await getProfile('cajun')).xp).toBe(30);
    expect((await getLessonProgress())['cajun:fixture_cajun_u01_l01'].completed).toBe(true);
  });

  it('records a correct Word answer when a missed Card is corrected (KD-05)', async () => {
    const user = setupUser();
    const activity = activityByCardId('fixture:cajun:greeting:choice');
    await seedAsyncStorage({
      wordProgress: { 'cajun:fixture_cajun_w02': wordMastery.learningAfterWrong }
    });

    renderApp({
      initialRouteName: 'MistakeReview',
      initialParams: {
        language: 'cajun',
        lessonId: 'fixture_cajun_u01_l01',
        lessonTitle: 'Greetings & Check-ins — First greetings',
        mistakes: [{ ...activity, userAnswer: 'Bonjour' }],
        lessonXp: 20
      }
    });

    await user.press(screen.getByText('Ça va?'));
    await user.press(screen.getByText('Check'));
    await user.press(screen.getByText('Next Question'));

    expect(await screen.findByText('Session Complete 🎉')).toBeOnTheScreen();
    expect((await getWordProgress())['cajun:fixture_cajun_w02']).toEqual({
      seen: 2,
      correct: 1,
      wrong: 1,
      status: 'learning'
    });
  });

  it('adds no Word answer for a wrong answer and one correct answer after the fix', async () => {
    const user = setupUser();
    const { cardId } = pendingMistakes.cajun.greetingChoice;
    await seedAsyncStorage({
      pendingMistakes: { cajun: { [cardId]: pendingMistakes.cajun.greetingChoice } },
      wordProgress: { 'cajun:fixture_cajun_w02': wordMastery.learningAfterWrong }
    });

    renderApp({
      initialRouteName: 'Home',
      initialParams: { language: 'cajun' }
    });

    await screen.findByTestId('mistakes-count');
    fireEvent.press(screen.getByTestId('home-mistakes-control'));
    await screen.findByText("Choose the match for 'How’s it going?'");
    await user.press(screen.getByText('Bonjour'));
    await user.press(screen.getByText('Check'));
    await user.press(screen.getByText('Try Again'));
    await user.press(screen.getByText('Bonjour'));
    await user.press(screen.getByText('Check'));
    await user.press(screen.getByText('Continue'));

    expect(await screen.findByText("Choose the match for 'How’s it going?'")).toBeOnTheScreen();
    expect((await getWordProgress())['cajun:fixture_cajun_w02'])
      .toEqual(wordMastery.learningAfterWrong);

    await user.press(screen.getByText('Ça va?'));
    await user.press(screen.getByText('Check'));
    await user.press(screen.getByText('Next Question'));

    expect(await screen.findByText('Louisiana French')).toBeOnTheScreen();
    expect((await getWordProgress())['cajun:fixture_cajun_w02']).toEqual({
      seen: 2,
      correct: 1,
      wrong: 1,
      status: 'learning'
    });
  });

  it('removes only the corrected Card while the next pending Card remains', async () => {
    const user = setupUser();
    await seedAsyncStorage({
      pendingMistakes: {
        cajun: {
          [pendingMistakes.cajun.greetingChoice.cardId]: pendingMistakes.cajun.greetingChoice,
          [pendingMistakes.cajun.greetingListen.cardId]: pendingMistakes.cajun.greetingListen
        }
      }
    });

    renderApp({
      initialRouteName: 'Home',
      initialParams: { language: 'cajun' }
    });

    await screen.findByTestId('mistakes-count');
    fireEvent.press(screen.getByTestId('home-mistakes-control'));
    expect(await screen.findByText("Choose the match for 'How’s it going?'")).toBeOnTheScreen();
    await user.press(screen.getByText('Ça va?'));
    await user.press(screen.getByText('Check'));
    await user.press(screen.getByText('Next Question'));

    expect(await screen.findByText('Listen and choose the word')).toBeOnTheScreen();
    expect(await getPendingMistakes('cajun')).toEqual([pendingMistakes.cajun.greetingListen]);
    expect(await getTodayPractice('cajun')).toBeNull();
  });

  it('clears the Home Review badge after a due missed Card is corrected', async () => {
    const user = setupUser();
    const { cardId } = pendingMistakes.cajun.greetingChoice;
    await seedAsyncStorage({
      lessonProgress: homeProjectionProgress.priorLessonsByLanguage,
      reviewState: {
        [cardId]: buildCardReviewState({
          nextReviewAt: clock.pastDue().toISOString(),
          lapses: 1
        })
      },
      pendingMistakes: { cajun: { [cardId]: pendingMistakes.cajun.greetingChoice } }
    });

    renderApp({
      initialRouteName: 'Home',
      initialParams: { language: 'cajun' }
    });

    expect(await screen.findByTestId('review-count')).toHaveTextContent('1');
    fireEvent.press(screen.getByTestId('home-mistakes-control'));
    await screen.findByText("Choose the match for 'How’s it going?'");
    await user.press(screen.getByText('Ça va?'));
    await user.press(screen.getByText('Check'));
    await user.press(screen.getByText('Next Question'));

    await waitFor(() => expect(screen.getByTestId('home-stats')).toHaveTextContent(/^⚡ 10 /));
    expect(screen.queryByTestId('review-count') === null).toBe(true);
    expect(screen.queryByTestId('mistakes-count') === null).toBe(true);
    expect((await getReviewState())[cardId].lapses).toBe(0);
  });

  it('keeps a Home-launched Card visible after another wrong answer', async () => {
    const user = setupUser();
    await seedAsyncStorage({
      pendingMistakes: {
        cajun: {
          [pendingMistakes.cajun.greetingChoice.cardId]: pendingMistakes.cajun.greetingChoice
        }
      }
    });

    renderApp({
      initialRouteName: 'Home',
      initialParams: { language: 'cajun' }
    });

    await screen.findByTestId('mistakes-count');
    fireEvent.press(screen.getByTestId('home-mistakes-control'));
    await screen.findByText("Choose the match for 'How’s it going?'");
    await user.press(screen.getByText('Bonjour'));
    await user.press(screen.getByText('Check'));

    expect(screen.getByText('Not quite')).toBeOnTheScreen();
    expect(screen.getByText("Choose the match for 'How’s it going?'")).toBeOnTheScreen();
    expect(await getPendingMistakes('cajun')).toHaveLength(1);
  });

  it('clears the final Home Card, records Practice, awards 10 XP, and returns Home', async () => {
    const user = setupUser();
    await seedAsyncStorage({
      pendingMistakes: {
        cajun: {
          [pendingMistakes.cajun.greetingChoice.cardId]: pendingMistakes.cajun.greetingChoice
        },
        kreole: {
          [pendingMistakes.kreole.pronounsChoice.cardId]: pendingMistakes.kreole.pronounsChoice
        }
      }
    });

    renderApp({
      initialRouteName: 'Home',
      initialParams: { language: 'cajun' }
    });

    await screen.findByTestId('mistakes-count');
    fireEvent.press(screen.getByTestId('home-mistakes-control'));
    await screen.findByText("Choose the match for 'How’s it going?'");
    await user.press(screen.getByText('Ça va?'));
    await user.press(screen.getByText('Check'));
    await user.press(screen.getByText('Next Question'));

    expect(await screen.findByText('Louisiana French')).toBeOnTheScreen();
    expect(await getPendingMistakes('cajun')).toEqual([]);
    expect(await getPendingMistakes('kreole')).toEqual([
      pendingMistakes.kreole.pronounsChoice
    ]);
    expect((await getProfile('cajun')).xp).toBe(10);
    expect((await getProfile('kreole')).xp).toBe(0);
    expect(await getLessonProgress()).toEqual({});
    expect(await getTodayPractice('cajun')).toEqual({
      type: 'mistakeReview',
      completedAt: expect.any(String)
    });
  });
});

describe('LessonCompleteScreen', () => {
  it('shows session stats and returns Home', async () => {
    const user = setupUser();

    renderApp({
      initialRouteName: 'LessonComplete',
      initialParams: {
        lessonTitle: 'Greetings & Check-ins — First greetings',
        xpEarned: 30,
        mistakesCount: 1,
        streak: 2,
        language: 'cajun'
      }
    });

    expect(screen.getByText('Session Complete 🎉')).toBeOnTheScreen();
    expect(screen.getByText('Greetings & Check-ins — First greetings')).toBeOnTheScreen();
    expect(screen.getByText('⚡ 30')).toBeOnTheScreen();
    expect(screen.getByText('📝 1')).toBeOnTheScreen();
    expect(screen.getByText('🔥 Streak: 2')).toBeOnTheScreen();
    expect(screen.queryByText('Open Leaderboard (WIP)')).toBeNull();
    expect(screen.getByLabelText('Report a bug')).toBeOnTheScreen();

    await user.press(screen.getByText('Back to Home'));
    expect(await screen.findByText('Louisiana French')).toBeOnTheScreen();
  });

  it('keeps Back to Home inside a scroll shell for short landscape viewports', () => {
    renderApp({
      initialRouteName: 'LessonComplete',
      initialParams: {
        lessonTitle: 'Greetings & Check-ins — First greetings',
        xpEarned: 30,
        mistakesCount: 1,
        streak: 2,
        language: 'cajun'
      },
      safeAreaMetrics: {
        frame: { x: 0, y: 0, width: 844, height: 390 },
        insets: { top: 0, right: 48, bottom: 21, left: 48 }
      }
    });

    expect(screen.getByTestId('lesson-complete-scroll')).toBeOnTheScreen();
    expect(screen.getByText('Back to Home')).toBeOnTheScreen();
  });
});

describe('DailyReviewScreen', () => {
  it('shows an honest empty state at mobile and desktop sizes', async () => {
    const user = setupUser();

    const mobile = renderApp({
      initialRouteName: 'DailyReview',
      initialParams: { language: 'cajun' },
      safeAreaMetrics: FULL_SCREEN_PHONE_METRICS
    });

    expect(await screen.findByText('No review cards are due right now.')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Back to Home' })).toBeOnTheScreen();
    expect(screen.queryByText('1 / 5')).toBeNull();
    mobile.unmount();

    renderApp({
      initialRouteName: 'DailyReview',
      initialParams: { language: 'cajun' },
      safeAreaMetrics: {
        frame: { x: 0, y: 0, width: 1440, height: 900 },
        insets: { top: 0, right: 0, bottom: 0, left: 0 }
      }
    });

    expect(await screen.findByText('No review cards are due right now.')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Back to Home' })).toHaveStyle({ minWidth: 180 });
    expect(await getLanguageDailyReviewLog('cajun')).toEqual({});
    expect(await getDailyReviewLog()).toEqual({});

    await user.press(screen.getByRole('button', { name: 'Back to Home' }));
    expect(await screen.findByText('Louisiana French')).toBeOnTheScreen();
  });

  it('waits for the review queue before choosing the empty state or the Activity', async () => {
    jest.setSystemTime(clock.pastDue());
    await seedAsyncStorage({
      reviewState: {
        'fixture:cajun:greeting:choice': buildCardReviewState({
          nextReviewAt: clock.reviewStart().toISOString()
        })
      }
    });
    const dueQueue = await reviewQueue.getDailyReviewQueue('cajun');
    let resolveQueue;
    const queueLoad = jest.spyOn(reviewQueue, 'getDailyReviewQueue').mockReturnValue(
      new Promise((resolve) => {
        resolveQueue = resolve;
      })
    );

    try {
      renderApp({ initialRouteName: 'DailyReview', initialParams: { language: 'cajun' } });

      await act(async () => {
        jest.advanceTimersByTime(1000);
      });
      expect(queueLoad).toHaveBeenCalledWith('cajun');
      expect(screen.queryByText('No review cards are due right now.')).toBeNull();

      await act(async () => resolveQueue(dueQueue));
      expect(await screen.findByText('1 / 1')).toBeOnTheScreen();
      expect(screen.getByText('Ça va?')).toBeOnTheScreen();
      expect(screen.queryByText('No review cards are due right now.')).toBeNull();
    } finally {
      queueLoad.mockRestore();
    }
  });

  it('shows the empty state when the review queue fails to load', async () => {
    const queueLoad = jest
      .spyOn(reviewQueue, 'getDailyReviewQueue')
      .mockRejectedValue(new Error('storage unavailable'));

    try {
      renderApp({ initialRouteName: 'DailyReview', initialParams: { language: 'cajun' } });

      expect(await screen.findByText('No review cards are due right now.')).toBeOnTheScreen();
      expect(screen.getByRole('button', { name: 'Back to Home' })).toBeOnTheScreen();
      expect(await getDailyReviewLog()).toEqual({});
    } finally {
      queueLoad.mockRestore();
    }
  });

  it('describes due Cards in the subtitle, not weak words', async () => {
    jest.setSystemTime(clock.pastDue());

    await seedAsyncStorage({
      reviewState: {
        'fixture:cajun:greeting:choice': buildCardReviewState({
          nextReviewAt: clock.reviewStart().toISOString()
        })
      }
    });

    renderApp({
      initialRouteName: 'DailyReview',
      initialParams: { language: 'cajun' }
    });

    expect(await screen.findByText('1 / 1')).toBeOnTheScreen();
    expect(
      screen.getByText('Cards due now, with missed Cards first.')
    ).toBeOnTheScreen();
    expect(screen.queryByText(/weak words/i)).toBeNull();
  });

  it('completes when the sole due Card is answered correctly', async () => {
    jest.setSystemTime(clock.pastDue());

    await seedAsyncStorage({
      reviewState: {
        'fixture:cajun:greeting:choice': buildCardReviewState({
          nextReviewAt: clock.reviewStart().toISOString()
        })
      }
    });

    const user = setupUser();

    renderApp({
      initialRouteName: 'DailyReview',
      initialParams: { language: 'cajun' }
    });

    expect(await screen.findByText('1 / 1')).toBeOnTheScreen();

    await user.press(screen.getByText('Ça va?'));
    await user.press(screen.getByText('Check'));
    expect(screen.getByText('Correct!')).toBeOnTheScreen();

    await user.press(screen.getByText('Next Question'));

    expect(await screen.findByText('Session Complete 🎉')).toBeOnTheScreen();
    expect(screen.getByText('Daily Review')).toBeOnTheScreen();
    expect(await getLanguageDailyReviewLog('cajun')).toEqual({
      [getTodayKey()]: true
    });
    expect(await getLanguageDailyReviewLog('kreole')).toEqual({});
    expect(await getDailyReviewLog()).toEqual({ [getTodayKey()]: true });
  });

  it('clears the pending mistake and both Home badges after a correct answer', async () => {
    const user = setupUser();
    const { cardId } = pendingMistakes.cajun.greetingChoice;
    await seedAsyncStorage({
      lessonProgress: homeProjectionProgress.priorLessonsByLanguage,
      reviewState: {
        [cardId]: buildCardReviewState({
          nextReviewAt: clock.pastDue().toISOString(),
          lapses: 1
        })
      },
      pendingMistakes: { cajun: { [cardId]: pendingMistakes.cajun.greetingChoice } }
    });

    renderApp({
      initialRouteName: 'Home',
      initialParams: { language: 'cajun' }
    });

    expect(await screen.findByTestId('mistakes-count')).toHaveTextContent('1');
    await user.press(screen.getByTestId('home-review-control'));
    expect(await screen.findByText('1 / 1')).toBeOnTheScreen();
    await user.press(screen.getByText('Ça va?'));
    await user.press(screen.getByText('Check'));
    await user.press(screen.getByText('Next Question'));
    await user.press(await screen.findByText('Back to Home'));

    await waitFor(() => expect(screen.getByTestId('home-stats')).toHaveTextContent(/^⚡ 8 /));
    expect(screen.queryByTestId('mistakes-count') === null).toBe(true);
    expect(screen.queryByTestId('review-count') === null).toBe(true);
    expect(await getPendingMistakes('cajun')).toEqual([]);
  });

  it('completes after a final wrong answer without double-scoring (KD-01)', async () => {
    jest.setSystemTime(clock.pastDue());

    await seedAsyncStorage({
      reviewState: {
        'fixture:cajun:greeting:choice': buildCardReviewState({
          nextReviewAt: clock.reviewStart().toISOString()
        })
      }
    });

    const user = setupUser();

    renderApp({
      initialRouteName: 'DailyReview',
      initialParams: { language: 'cajun' }
    });

    expect(await screen.findByText('1 / 1')).toBeOnTheScreen();

    await user.press(screen.getByText('Bonjour'));
    await user.press(screen.getByText('Check'));
    expect(screen.getByText('Not quite')).toBeOnTheScreen();

    await user.press(screen.getByText('Try Again'));
    await user.press(screen.getByText('Bonjour'));
    await user.press(screen.getByText('Check'));
    expect(screen.getByText('Let’s move on')).toBeOnTheScreen();

    await user.press(screen.getByText('Continue'));

    expect(await screen.findByText('Session Complete 🎉')).toBeOnTheScreen();
    expect(screen.getByText('Daily Review')).toBeOnTheScreen();
    expect(screen.getByText('⚡ 0')).toBeOnTheScreen();
    expect(screen.getByText('📝 1')).toBeOnTheScreen();
    expect(await getLanguageDailyReviewLog('cajun')).toEqual({
      [getTodayKey()]: true
    });
    expect(await getLanguageDailyReviewLog('kreole')).toEqual({});
    expect(await getDailyReviewLog()).toEqual({ [getTodayKey()]: true });
    expect(await getPendingMistakes('cajun')).toEqual([
      expect.objectContaining({
        cardId: 'fixture:cajun:greeting:choice',
        answer: 'Bonjour',
        source: 'dailyReview',
        sourceId: null
      })
    ]);
  });

  it('clears the Home Review badge after a missed Card is answered correctly', async () => {
    await seedAsyncStorage({
      lessonProgress: homeProjectionProgress.priorLessonsByLanguage,
      reviewState: {
        'fixture:cajun:greeting:choice': buildCardReviewState({
          nextReviewAt: clock.pastDue().toISOString(),
          lapses: 1
        })
      }
    });
    const user = setupUser();

    renderApp({
      initialRouteName: 'Home',
      initialParams: { language: 'cajun' }
    });

    expect(await screen.findByTestId('review-count')).toHaveTextContent('1');
    await user.press(screen.getByTestId('home-review-control'));
    expect(await screen.findByText('1 / 1')).toBeOnTheScreen();
    await user.press(screen.getByText('Ça va?'));
    await user.press(screen.getByText('Check'));
    await user.press(screen.getByText('Next Question'));
    await user.press(await screen.findByText('Back to Home'));

    await waitFor(() => expect(screen.getByTestId('home-stats')).toHaveTextContent(/^⚡ 8 /));
    expect(screen.queryByTestId('review-count')).toBeNull();
  });

  it('clears the yellow Review badge after finishing a typing Card in Daily Review', async () => {
    await seedAsyncStorage({
      lessonProgress: homeProjectionProgress.priorLessonsByLanguage,
      reviewState: {
        'fixture:cajun:greeting:typing': buildCardReviewState({
          nextReviewAt: clock.pastDue().toISOString()
        })
      }
    });
    const user = setupUser();

    renderApp({
      initialRouteName: 'Home',
      initialParams: { language: 'cajun' }
    });
    expect(await screen.findByTestId('review-count')).toHaveTextContent('1');
    await user.press(screen.getByTestId('home-review-control'));
    await user.type(screen.getByPlaceholderText('Type your answer'), 'Ça va?');
    await user.press(screen.getByText('Check'));
    await user.press(screen.getByText('Next Question'));
    await user.press(await screen.findByText('Back to Home'));

    await waitFor(() => expect(screen.queryByTestId('review-count')).toBeNull());
    expect((await getReviewState())['fixture:cajun:greeting:typing'].repetitions).toBeGreaterThan(0);
  });

  it('does not count a Card missed in Daily Review until it is due again', async () => {
    await seedAsyncStorage({
      lessonProgress: homeProjectionProgress.priorLessonsByLanguage,
      reviewState: {
        'fixture:cajun:greeting:choice': buildCardReviewState({
          nextReviewAt: clock.pastDue().toISOString()
        })
      }
    });
    const user = setupUser();

    renderApp({
      initialRouteName: 'Home',
      initialParams: { language: 'cajun' }
    });

    expect(await screen.findByTestId('review-count')).toHaveTextContent('1');
    await user.press(screen.getByTestId('home-review-control'));
    expect(await screen.findByText('1 / 1')).toBeOnTheScreen();
    await user.press(screen.getByText('Bonjour'));
    await user.press(screen.getByText('Check'));
    await user.press(screen.getByText('Try Again'));
    await user.press(screen.getByText('Bonjour'));
    await user.press(screen.getByText('Check'));
    await user.press(screen.getByText('Continue'));
    await user.press(await screen.findByText('Back to Home'));

    expect(await screen.findByTestId('mistakes-count')).toHaveTextContent('1');
    expect(screen.queryByTestId('review-count')).toBeNull();
  });

  it('shows the Review badge for a missed Card 24 hours after the miss, not 23', async () => {
    const missedAt = clock.dueNow();
    const hoursAfterMiss = (hours) => new Date(missedAt.getTime() + hours * 60 * 60 * 1000);
    await seedAsyncStorage({ lessonProgress: homeProjectionProgress.priorLessonsByLanguage });
    await updateCardReview('fixture:cajun:greeting:choice', 2);

    jest.setSystemTime(hoursAfterMiss(23));
    const { unmount } = renderApp({
      initialRouteName: 'Home',
      initialParams: { language: 'cajun' }
    });

    await waitFor(() => expect(screen.getByTestId('home-stats')).toHaveTextContent(/^⚡/));
    expect(screen.queryByTestId('review-count')).toBeNull();
    unmount();

    jest.setSystemTime(hoursAfterMiss(24));
    renderApp({
      initialRouteName: 'Home',
      initialParams: { language: 'cajun' }
    });

    expect(await screen.findByTestId('review-count')).toHaveTextContent('1');
  });

  // #330: FeedbackFooter one-shot + failed recordActivityOutcome must not trap
  // Daily Review on Correct / Next Question (Kouri-Vini Typing path).
  it('re-enables Next Question after a failed Daily Review Typing advance', async () => {
    const typing = {
      ...activityByCardId('fixture:kreole:well:typing', 'kreole'),
      english: 'How is it going?',
      isReview: true
    };
    const nextCard = {
      ...activityByCardId('fixture:kreole:pronouns:choice', 'kreole'),
      isReview: true
    };
    const queueLoad = jest
      .spyOn(reviewQueue, 'getDailyReviewQueue')
      .mockResolvedValue([typing, nextCard]);
    const realRecord = activityOutcome.recordActivityOutcome.bind(activityOutcome);
    const record = jest
      .spyOn(activityOutcome, 'recordActivityOutcome')
      .mockRejectedValueOnce(new Error('storage unavailable'))
      .mockImplementation((...args) => realRecord(...args));

    try {
      const user = setupUser();
      renderApp({
        initialRouteName: 'DailyReview',
        initialParams: { language: 'kreole' }
      });

      expect(await screen.findByText('1 / 2')).toBeOnTheScreen();
      expect(screen.getByText("Type: 'How is it going?'")).toBeOnTheScreen();

      await user.type(screen.getByPlaceholderText('Type your answer'), 'Mo byin');
      await user.press(screen.getByText('Check'));
      expect(screen.getByText('Correct!')).toBeOnTheScreen();

      await user.press(screen.getByText('Next Question'));
      await waitFor(() => expect(record).toHaveBeenCalledTimes(1));
      await waitFor(() => expect(screen.getByText('Next Question')).not.toBeDisabled());
      expect(screen.getByText('1 / 2')).toBeOnTheScreen();

      await user.press(screen.getByText('Next Question'));
      expect(await screen.findByText('2 / 2')).toBeOnTheScreen();
      expect(record).toHaveBeenCalledTimes(2);
    } finally {
      queueLoad.mockRestore();
      record.mockRestore();
    }
  });
});

describe('DictionaryScreen', () => {
  it('shows each Word status inside that Word card', async () => {
    await seedAsyncStorage({ wordProgress: { 'cajun:fixture_cajun_w02': wordMastery.strong } });

    renderApp({ initialRouteName: 'Dictionary', initialParams: { language: 'cajun' } });

    const strongCard = await screen.findByTestId('dictionary-word-fixture_cajun_w02');
    expect(within(strongCard).getByText('Strong')).toBeOnTheScreen();
    const newCard = screen.getByTestId('dictionary-word-fixture_cajun_w01');
    expect(within(newCard).getByText('Hello')).toBeOnTheScreen();
    expect(within(newCard).getByText('New')).toBeOnTheScreen();
    expect(within(newCard).queryByText('Strong')).toBeNull();
  });

  it('refreshes Word status when the mounted screen regains focus', async () => {
    const navigationRef = createNavigationContainerRef();
    await seedAsyncStorage({ wordProgress: {} });

    renderApp({
      initialRouteName: 'Dictionary',
      initialParams: { language: 'cajun' },
      navigationRef
    });

    expect(await screen.findByText('Hello')).toBeOnTheScreen();
    expect(screen.queryByText('Mastered')).toBeNull();

    await act(async () => {
      navigationRef.navigate('Advanced', { language: 'cajun' });
    });
    await seedAsyncStorage({
      wordProgress: { 'cajun:fixture_cajun_w01': wordMastery.mastered }
    });
    await act(async () => {
      navigationRef.goBack();
    });

    expect(await screen.findByText('Mastered')).toBeOnTheScreen();

    await seedAsyncStorage({
      wordProgress: { 'kreole:fixture_kreole_w01': wordMastery.learningAfterWrong }
    });
    await act(async () => {
      navigationRef.setParams({ language: 'kreole' });
    });

    expect(await screen.findByText('Kouri-Vini Dictionary')).toBeOnTheScreen();
    expect(await screen.findByText('nouzòt')).toBeOnTheScreen();
    expect(screen.getByText('Learning')).toBeOnTheScreen();
  });

  it('ignores a Word progress load that finishes after the screen loses focus', async () => {
    const navigationRef = createNavigationContainerRef();
    await seedAsyncStorage({ wordProgress: {} });

    renderApp({
      initialRouteName: 'Dictionary',
      initialParams: { language: 'cajun' },
      navigationRef
    });
    expect(await screen.findByText('Hello')).toBeOnTheScreen();
    await act(async () => {
      navigationRef.navigate('Advanced', { language: 'cajun' });
    });

    let resolveLateLoad;
    const getWordProgress = jest
      .spyOn(storage, 'getWordProgress')
      .mockImplementationOnce(() => new Promise((resolve) => { resolveLateLoad = resolve; }));

    try {
      await act(async () => {
        navigationRef.goBack();
      });
      await act(async () => {
        navigationRef.navigate('Advanced', { language: 'cajun' });
      });
      expect(getWordProgress).toHaveBeenCalled();
      await act(async () => {
        resolveLateLoad({ 'cajun:fixture_cajun_w01': wordMastery.mastered });
      });

      expect(screen.queryByText('Mastered', { includeHiddenElements: true })).toBeNull();
    } finally {
      getWordProgress.mockRestore();
    }
  });

  it('allows the Dictionary title to wrap rather than clipping on narrow screens', async () => {
    renderApp({
      initialRouteName: 'Dictionary',
      initialParams: { language: 'kreole' },
      safeAreaMetrics: {
        frame: { x: 0, y: 0, width: 320, height: 568 },
        insets: { top: 20, bottom: 0, left: 0, right: 0 }
      }
    });
    expect(await screen.findByText('Kouri-Vini Dictionary')).toHaveStyle({
      flexWrap: 'wrap', flexShrink: 1
    });
  });

  it('applies the final top inset on the first render', async () => {
    renderApp({
      initialRouteName: 'Dictionary',
      initialParams: { language: 'cajun' },
      safeAreaMetrics: FULL_SCREEN_PHONE_METRICS
    });

    expect(screen.getByText('French Dictionary')).toBeOnTheScreen();

    expect(screen.getByTestId('dictionary-screen')).toHaveStyle({
      paddingTop: FULL_SCREEN_PHONE_METRICS.insets.top,
      paddingBottom: FULL_SCREEN_PHONE_METRICS.insets.bottom
    });
    expect(await screen.findByText('Hello')).toBeOnTheScreen();
  });

  it('lists Words, filters by search, and shows mastery status', async () => {
    const user = setupUser();
    await seedAsyncStorage({
      wordProgress: {
        'cajun:fixture_cajun_w01': wordMastery.mastered,
        'cajun:fixture_cajun_w02': wordMastery.learningAfterWrong
      }
    });

    renderApp({
      initialRouteName: 'Dictionary',
      initialParams: { language: 'cajun' }
    });

    expect(await screen.findByText('French Dictionary')).toBeOnTheScreen();

    expect(screen.getByText('Hello')).toBeOnTheScreen();
    expect(screen.getByText('Bonjour')).toBeOnTheScreen();
    expect(await screen.findByText('Mastered')).toBeOnTheScreen();
    expect(screen.getByText('Learning')).toBeOnTheScreen();
    expect(screen.getByText('Play audio')).toBeOnTheScreen();

    await user.type(
      screen.getByPlaceholderText('Search English, target word, or category'),
      'ready'
    );

    expect(await screen.findByText("It's ready")).toBeOnTheScreen();
    expect(screen.queryByText('Hello')).toBeNull();
    expect(screen.getByText("C'est paré")).toBeOnTheScreen();
  });

  it('filters by Unit tab', async () => {
    const user = setupUser();

    renderApp({
      initialRouteName: 'Dictionary',
      initialParams: { language: 'cajun' }
    });

    expect(await screen.findByText('All Words')).toBeOnTheScreen();
    expect(screen.getByLabelText('Report a bug')).toBeOnTheScreen();

    await user.press(screen.getAllByText('Names & Introductions')[0]);
    expect(await screen.findByText("It's ready")).toBeOnTheScreen();
    expect(screen.queryByText('Hello')).toBeNull();
  });

  describe('Audio playback', () => {
    function players() {
      return createAudioPlayer.mock.results.map((result) => result.value);
    }

    beforeEach(() => {
      createAudioPlayer.mockClear();
      jest.spyOn(audioManifest, 'getAudioSource').mockReturnValue(1);
    });

    afterEach(() => {
      jest.restoreAllMocks();
    });

    async function renderDictionary() {
      renderApp({
        initialRouteName: 'Dictionary',
        initialParams: { language: 'cajun' }
      });
      expect(await screen.findByText('Hello')).toBeOnTheScreen();
    }

    it('stops and releases the previous Audio when the learner plays it again', async () => {
      const user = setupUser();
      await renderDictionary();

      await user.press(screen.getByText('Play audio'));
      await user.press(screen.getByText('Play audio'));

      const [first, second] = players();
      expect(first).toMatchObject({ playing: false, registered: false, released: true });
      expect(second).toMatchObject({ playing: true, released: false });
    });

    it('stops and releases the Audio when the learner leaves the Dictionary', async () => {
      const user = setupUser();
      await renderDictionary();

      await user.press(screen.getByText('Play audio'));
      await user.press(screen.getByLabelText('Back to Home'));

      await waitFor(() =>
        expect(players()).toEqual([expect.objectContaining({ playing: false, registered: false, released: true })])
      );
    });
  });

  it('does not show Practice for a Word without audio', async () => {
    const user = setupUser();
    renderApp({ initialRouteName: 'Dictionary', initialParams: { language: 'cajun' } });

    expect(await screen.findByRole('button', { name: 'Practice' })).toBeOnTheScreen();
    await user.type(
      screen.getByPlaceholderText('Search English, target word, or category'),
      'How’s it going?'
    );

    expect(await screen.findByText('Ça va?')).toBeOnTheScreen();
    expect(screen.queryByText('Play audio')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Practice' })).toBeNull();
  });

  function addSecondAudioWord() {
    const catalog = require('../../test/fixtures/catalog/activities').fixtureCatalog;
    const realGetAllWords = catalog.getAllWords;
    const spy = jest.spyOn(catalog, 'getAllWords').mockImplementation((language) => {
      const words = realGetAllWords.call(catalog, language);
      if (language !== 'cajun') return words;
      const hello = words.find((w) => w.rowId === 'fixture_cajun_w01');
      return [...words, { ...hello, rowId: 'fixture_cajun_w05', english: 'Thank you', target: 'Merci' }];
    });
    return () => spy.mockRestore();
  }

  async function openSecondWordPractice(user) {
    renderApp({ initialRouteName: 'Dictionary', initialParams: { language: 'cajun' } });

    const practiceButtons = await screen.findAllByRole('button', { name: 'Practice' });
    expect(practiceButtons).toHaveLength(2);
    await user.press(practiceButtons[1]);

    expect(await screen.findByText('Record')).toBeOnTheScreen();
    expect(screen.getByText('Merci')).toBeOnTheScreen();
    expect(screen.getByText('Thank you')).toBeOnTheScreen();
    expect(screen.queryByText('Bonjour')).toBeNull();
  }

  it('provides a Home escape from single-Word speech, alongside Back to Dictionary', async () => {
    const user = setupUser();
    const restoreWords = addSecondAudioWord();
    try {
      await openSecondWordPractice(user);
      expect(screen.getByTestId('advanced-back-button')).toBeOnTheScreen();
      expect(screen.getByTestId('advanced-home-button')).toBeOnTheScreen();
      expect(within(screen.getByTestId('advanced-practice-scroll')).queryByTestId('advanced-home-button')).toBeNull();
      await user.press(screen.getByTestId('advanced-home-button'));
      expect(await screen.findByText('Louisiana French')).toBeOnTheScreen();
    } finally {
      restoreWords();
    }
  });

  it('opens single-Word SpeechPractice and returns to Dictionary on back', async () => {
    const user = setupUser();
    const restoreWords = addSecondAudioWord();

    try {
      await openSecondWordPractice(user);
      expect(screen.queryByText(/^Phrase /)).toBeNull();
      expect(screen.queryByText(/^Attempt /)).toBeNull();
      await user.press(screen.getByRole('button', { name: 'Back' }));

      expect(await screen.findByTestId('dictionary-screen')).toBeOnTheScreen();
      expect(screen.getByText('Hello')).toBeOnTheScreen();
    } finally {
      restoreWords();
    }
  });

  describe('No Practice credit from single-Word SpeechPractice', () => {
    let restoreRecorder;

    beforeEach(() => {
      const defaultRecorder = useAudioRecorder.getMockImplementation();
      const defaultRecorderState = useAudioRecorderState.getMockImplementation();
      installFakeRecorder({ uri: 'file:///dictionary-attempt.m4a' });
      restoreRecorder = () => {
        useAudioRecorder.mockImplementation(defaultRecorder);
        useAudioRecorderState.mockImplementation(defaultRecorderState);
      };
    });

    afterEach(() => restoreRecorder());

    async function acceptSingleWordAttempt(user) {
      await user.press(await screen.findByText('Record'));
      await user.press(await screen.findByText('Stop recording'));
      await user.press(await screen.findByText('Play my recording'));
      expect(
        await screen.findByText('If it sounds acceptable to you, tap Sounds good to finish.')
      ).toBeOnTheScreen();
      expect(screen.queryByText(/next phrase/)).toBeNull();
      expect(screen.getByText('Sounds good')).toBeEnabled();
      await user.press(screen.getByText('Sounds good'));

      expect(await screen.findByTestId('dictionary-screen')).toBeOnTheScreen();
    }

    it('accept does not complete the Speech step or give XP', async () => {
      const user = setupUser();
      const restoreWords = addSecondAudioWord();
      try {
        await openSecondWordPractice(user);
        await acceptSingleWordAttempt(user);
      } finally {
        restoreWords();
      }

      expect(await getTodayPractice('cajun')).toBeNull();
      expect((await getProfile('cajun')).xp).toBe(0);
    });
  });
});

describe('AdvancedScreen', () => {
  it('shows the Language-specific hub placeholder', async () => {
    renderApp({
      initialRouteName: 'Advanced',
      initialParams: { language: 'kreole' }
    });

    expect(screen.getByText('Advanced Kouri-Vini Hub')).toHaveStyle({ textAlign: 'center' });
    expect(screen.getByTestId('advanced-home-button')).toBeOnTheScreen();
    expect(screen.getByLabelText('Back to Home')).toBeOnTheScreen();
    expect(screen.getByText('Home')).toBeOnTheScreen();
    expect(screen.queryByText('Experimental speaking drills')).toBeNull();
    expect(screen.queryByText('Self-reviewed speech practice prototype')).toBeNull();
    expect(screen.getByText('Play Audio')).toBeOnTheScreen();
    expect(screen.getByText('Record')).toBeOnTheScreen();
    expect(screen.getByText(/Pronunciation is not graded/)).toBeOnTheScreen();
    expect(screen.getByLabelText('Report a bug')).toBeOnTheScreen();
  });

  it('returns to Home for both Languages from the hub home control', async () => {
    const user = setupUser();

    renderApp({
      initialRouteName: 'Advanced',
      initialParams: { language: 'kreole' }
    });

    expect(screen.getByText('Advanced Kouri-Vini Hub')).toBeOnTheScreen();
    await user.press(screen.getByTestId('advanced-home-button'));
    expect(await screen.findByText('Kouri-Vini')).toBeOnTheScreen();

    renderApp({
      initialRouteName: 'Advanced',
      initialParams: { language: 'cajun' }
    });

    expect(screen.getByText('Advanced French Hub')).toBeOnTheScreen();
    await user.press(screen.getByTestId('advanced-home-button'));
    expect(await screen.findByText('Louisiana French')).toBeOnTheScreen();
  });
});
