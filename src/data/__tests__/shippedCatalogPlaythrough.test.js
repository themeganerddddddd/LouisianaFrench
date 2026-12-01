import { fireEvent, render, screen } from '@testing-library/react-native';
import ActivityRenderer from '../../components/ActivityRenderer';
import { chooseAndCheck, finishCorrect, press } from '../../test/activityInteractions';
import { audioManifest } from '../audioManifest';
import cajunLessons from '../cajunLessons.json';
import kreoleLessons from '../kreoleLessons.json';
import { getAllActivities, getLessonsByLanguage } from '../lessonLoader';

// lessonLoader serves Cajun lessons for any Language but 'kreole', so list them explicitly.
const LANGUAGES = ['cajun', 'kreole'];
const ID = 'activity';
const LEFT = new RegExp(`^${ID}-choice-\\d+$`);
const RIGHT = new RegExp(`^${ID}-choice-right-\\d+$`);
const choice = { testID: LEFT };

// userEvent's press delays add minutes across the whole Catalog.
const user = { press: async (element) => fireEvent.press(element) };

const chooseSingle = ({ answer }) => chooseAndCheck(user, answer, choice);

const ANSWER_BY_TYPE = {
  multiple_choice: chooseSingle,
  listening_target_choice: chooseSingle,
  select_multiple: async ({ answers }) => {
    for (const answer of answers) await press(user, answer, choice);
    await press(user, 'Check');
  },
  typing: async ({ answer }) => {
    fireEvent.changeText(screen.getByTestId(`${ID}-answer`), answer);
    await press(user, 'Check');
  },
  sentence_build: async ({ answerTokens }) => {
    if (!answerTokens) throw new Error('No way to answer sentence_build without answerTokens');
    for (const token of answerTokens) await press(user, token, choice);
    await press(user, 'Check');
  },
  match_pairs: async ({ pairs }) => {
    for (const { left, right } of pairs) {
      await press(user, left, choice);
      await press(user, right, { testID: RIGHT });
    }
  }
};

describe('shipped Catalog playthrough', () => {
  it('covers every Language the Catalog ships', () => {
    const shipped = [...new Set([...cajunLessons, ...kreoleLessons].map((lesson) => lesson.language))];

    expect([...LANGUAGES].sort()).toEqual(shipped.sort());
    expect(Object.keys(audioManifest).sort()).toEqual([...LANGUAGES].sort());
    for (const language of LANGUAGES) {
      expect(getLessonsByLanguage(language).every((lesson) => lesson.language === language)).toBe(true);
    }
  });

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
        await answer(activity);
        await finishCorrect(user, onCorrect);
      }

      expect(onWrong).not.toHaveBeenCalled();
    }
  );
});
