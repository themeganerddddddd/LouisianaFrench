import { screen, within } from '@testing-library/react-native';
import { expect } from '@jest/globals';

export async function press(user, label, { testID } = {}) {
  if (!testID) {
    const [target] = screen.queryAllByText(label);
    if (!target) throw new Error(`No "${label}" control on the screen`);
    await user.press(target);
    return;
  }

  const target = screen
    .queryAllByTestId(testID)
    .find(
      (element) =>
        !element.props.accessibilityState?.disabled &&
        within(element).queryAllByText(label).length > 0
    );
  if (!target) throw new Error(`No enabled "${label}" control matching ${testID}`);
  await user.press(target);
}

export async function chooseAndCheck(user, answer, options) {
  await press(user, answer, options);
  await press(user, 'Check');
}

export function expectFirstWrong(hint) {
  expect(screen.getByText('Not quite')).toBeOnTheScreen();
  if (hint) expect(screen.getByText(hint)).toBeOnTheScreen();
}

export async function retry(user) {
  await press(user, 'Try Again');
  expect(screen.queryByText('Not quite')).toBeNull();
}

export function expectFinalWrong(answer) {
  expect(screen.getByText('Let’s move on')).toBeOnTheScreen();
  if (answer) expect(screen.getByText(`Answer: ${answer}`)).toBeOnTheScreen();
}

export async function finishCorrect(user, onCorrect) {
  expect(screen.getByText('Correct!')).toBeOnTheScreen();
  await press(user, 'Next Question');
  expect(onCorrect).toHaveBeenCalledTimes(1);
}

export async function finishWrong(user, onWrong, answer) {
  await press(user, 'Continue');
  expect(onWrong).toHaveBeenCalledWith(answer);
}
