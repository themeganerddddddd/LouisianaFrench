import { fireEvent, render, screen } from '@testing-library/react-native';
import ActivityRenderer from '../../components/ActivityRenderer';
import { chooseAndCheck, finishCorrect, press } from '../../test/activityInteractions';
import { audioManifest } from '../audioManifest';
import { getAllActivities } from '../lessonLoader';

const LANGUAGES = Object.keys(audioManifest);
const ID = 'activity';
const LEFT = new RegExp(`^${ID}-choice-\\d+$`);
const RIGHT = new RegExp(`^${ID}-choice-right-\\d+$`);
const choice = { testID: LEFT };

// userEvent's press delays add minutes across the whole Catalog.
const user = { press: async (element) => fireEvent.press(element) };

async function check(user) {
  await press(user, 'Check');
}

const ANSWER_BY_TYPE = {
  multiple_choice: (user, { answer }) => chooseAndCheck(user, answer, choice),
  listening_target_choice: (user, { answer }) => chooseAndCheck(user, answer, choice),
  select_multiple: async (user, { answers }) => {
    for (const answer of answers) await press(user, answer, choice);
    await check(user);
  },
  typing: async (user, { answer }) => {
    fireEvent.changeText(screen.getByTestId(`${ID}-answer`), answer);
    await check(user);
  },
  sentence_build: async (user, { answerTokens }) => {
    for (const token of answerTokens) await press(user, token, choice);
    await check(user);
  },
  match_pairs: async (user, { pairs }) => {
    for (const { left, right } of pairs) {
      await press(user, left, choice);
      await press(user, right, { testID: RIGHT });
    }
  }
};

describe('shipped Catalog playthrough', () => {
  const cases = LANGUAGES.flatMap((language) =>
    getAllActivities(language).map((activity) => ({ language, activity }))
  );

  it.each(cases)(
    '$activity.cardId ($activity.type) accepts its own answer',
    async ({ language, activity }) => {
      const onCorrect = jest.fn();
      const onWrong = jest.fn();
      render(
        <ActivityRenderer
          activity={activity}
          language={language}
          onCorrect={onCorrect}
          onWrong={onWrong}
          testIDPrefix={ID}
        />
      );

      if (activity.type === 'intro_card') {
        await press(user, 'Continue');
        expect(onCorrect).toHaveBeenCalledTimes(1);
      } else {
        const answer = ANSWER_BY_TYPE[activity.type];
        if (!answer) throw new Error(`No way to answer type ${activity.type}`);
        await answer(user, activity);
        await finishCorrect(user, onCorrect);
      }

      expect(onWrong).not.toHaveBeenCalled();
    }
  );
});
