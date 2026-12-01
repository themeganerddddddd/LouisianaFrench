import { fireEvent, render, screen, within } from '@testing-library/react-native';
import ActivityRenderer from '../../components/ActivityRenderer';
import { getAudioSource } from '../audioManifest';
import { getAllActivities, getLessonsByLanguage } from '../lessonLoader';

const LANGUAGES = ['cajun', 'kreole'];
const ID = 'activity';

function pressChoice(pattern, text) {
  const choice = screen
    .queryAllByTestId(pattern)
    .find(
      (element) =>
        !element.props.accessibilityState?.disabled &&
        within(element).queryByText(text) !== null
    );

  if (!choice) throw new Error(`No "${text}" choice to press`);
  fireEvent.press(choice);
}

const CHOICE = new RegExp(`^${ID}-choice-\\d+$`);
const RIGHT_CHOICE = new RegExp(`^${ID}-choice-right-\\d+$`);

function check() {
  fireEvent.press(screen.getByTestId(`${ID}-check`));
}

// Each entry gives the Activity's own Catalog answer the way a learner would.
const ANSWER_BY_TYPE = {
  intro_card: () => {},
  multiple_choice: (activity) => {
    pressChoice(CHOICE, activity.answer);
    check();
  },
  listening_target_choice: (activity) => {
    pressChoice(CHOICE, activity.answer);
    check();
  },
  select_multiple: (activity) => {
    activity.answers.forEach((answer) => pressChoice(CHOICE, answer));
    check();
  },
  typing: (activity) => {
    fireEvent.changeText(screen.getByTestId(`${ID}-answer`), activity.answer);
    check();
  },
  sentence_build: (activity) => {
    activity.answerTokens.forEach((token) => pressChoice(CHOICE, token));
    check();
  },
  match_pairs: (activity) => {
    activity.pairs.forEach((pair) => {
      pressChoice(CHOICE, pair.left);
      pressChoice(RIGHT_CHOICE, pair.right);
    });
  }
};

function catalogAudioKeys(language) {
  const used = [];

  for (const lesson of getLessonsByLanguage(language)) {
    for (const word of lesson.words || []) {
      used.push({ audioKey: word.audioKey, usedBy: `${lesson.id} Word ${word.rowId}` });
    }
  }

  for (const activity of getAllActivities(language)) {
    const keys = [
      activity.audioKey,
      ...Object.values(activity.optionAudioMap || {}),
      ...(activity.pairs || []).map((pair) => pair.audioKey)
    ];
    keys.forEach((audioKey) => used.push({ audioKey, usedBy: activity.cardId }));
  }

  return used.filter(({ audioKey }) => audioKey);
}

describe('shipped Catalog playthrough', () => {
  const cases = LANGUAGES.flatMap((language) =>
    getAllActivities(language).map((activity) => ({ language, activity }))
  );

  it.each(cases)(
    '$activity.cardId ($activity.type) accepts its own answer',
    ({ language, activity }) => {
      const answer = ANSWER_BY_TYPE[activity.type];
      if (!answer) throw new Error(`No way to answer type ${activity.type}`);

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

      answer(activity);
      if (activity.type !== 'intro_card') {
        expect(
          within(screen.getByTestId(`${ID}-feedback-correct`)).getByText('Correct!')
        ).toBeOnTheScreen();
      }
      fireEvent.press(screen.getByTestId(`${ID}-next`));

      expect(onCorrect).toHaveBeenCalledTimes(1);
      expect(onWrong).not.toHaveBeenCalled();
    }
  );

  it.each(LANGUAGES)('resolves every %s Audio key to a bundled asset', (language) => {
    const unresolved = catalogAudioKeys(language)
      .filter(({ audioKey }) => !getAudioSource(language, audioKey))
      .map(({ audioKey, usedBy }) => `${audioKey} (${usedBy})`);

    expect([...new Set(unresolved)]).toEqual([]);
  });
});
