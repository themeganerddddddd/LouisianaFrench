import { screen } from '@testing-library/react-native';

import { press } from '../../test/activityInteractions';
import { clock } from '../../test/fixtures/clock';
import { dailyPlanHistory } from '../../test/fixtures/learnerProgress/learnerProgressFixtures';
import { seedAsyncStorage } from '../../test/fixtures/learnerProgress/seedAsyncStorage';
import { renderApp } from '../../test/renderApp';
import { setupAppTests, setupUser } from '../../test/setupAppTest';

jest.mock('../../data/lessonLoader', () =>
  require('../../test/fixtures/catalog/activities').fixtureCatalog
);

setupAppTests();

function openHome() {
  return renderApp({ initialRouteName: 'Home', initialParams: { language: 'cajun' } });
}

async function expectPlan(status, action) {
  expect(await screen.findByLabelText(status)).toBeOnTheScreen();
  expect(screen.getByTestId('home-plan-cta')).toHaveTextContent(action);
}

describe('Home daily plan across days', () => {
  it('walks day 2 from saved history to all done, then starts a new plan on day 3', async () => {
    jest.setSystemTime(clock.consecutiveStudyDay());
    await seedAsyncStorage(dailyPlanHistory);
    const user = setupUser();
    const { unmount } = openHome();

    await expectPlan('0 of 3 done', 'Start Daily Review · ~1 min');
    expect(screen.getByTestId('home-plan-step-practice')).toHaveTextContent(/Mistakes$/);
    await user.press(screen.getByTestId('home-plan-cta'));
    expect(await screen.findByText('1 / 1')).toBeOnTheScreen();
    await press(user, 'Ça va?');
    await press(user, 'Check');
    await press(user, 'Next Question');
    await user.press(await screen.findByText('Back to Home'));

    await expectPlan('1 of 3 done', 'Continue to lesson');
    await user.press(screen.getByTestId('home-plan-cta'));
    expect(await screen.findByText('Match the words')).toBeOnTheScreen();
    await press(user, 'Hello');
    await press(user, 'Bonjour');
    await press(user, 'How’s it going?');
    await press(user, 'Ça va?');
    await press(user, 'Next Question');
    await user.press(await screen.findByText('Back to Home'));

    await expectPlan('2 of 3 done', 'Fix 1 mistake');
    await user.press(screen.getByTestId('home-plan-cta'));
    await user.type(await screen.findByPlaceholderText('Type your answer'), 'Ça va?');
    await press(user, 'Check');
    await press(user, 'Next Question');

    expect(await screen.findByTestId('home-plan-completion')).toBeOnTheScreen();
    expect(screen.getByLabelText('3 of 3 done')).toBeOnTheScreen();

    unmount();
    jest.setSystemTime(clock.followingStudyEvening());
    openHome();

    await expectPlan('0 of 3 done', 'Start Daily Review · ~1 min');
    expect(screen.getByTestId('home-plan-step-practice')).toHaveTextContent(/Speech$/);
    expect(screen.getByTestId('home-plan-helper'))
      .toHaveTextContent('No mistakes to fix — speech practice instead.');
  });
});
