import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Linking } from 'react-native';
import {
  createAudioPlayer,
  requestRecordingPermissionsAsync,
  useAudioRecorder,
  useAudioRecorderState
} from 'expo-audio';
import { getAllWords, getLessonsByLanguage } from '../../data/lessonLoader';
import { recordPracticeCompletion, recordStudyAndXp } from '../../utils/storage';

import SpeechPracticeScreen from '../SpeechPracticeScreen';

jest.mock('../../data/audioManifest', () => ({
  getAudioSource: jest.fn(() => 1)
}));

const TWO_AUDIO_WORDS = [
  { target: 'bonjour', english: 'hello', audioKey: 'bonjour' },
  { target: 'merci', english: 'thank you', audioKey: 'merci' }
];

function lessonWith(words) {
  return [{ id: 'cajun_u01_l01', language: 'cajun', words }];
}

const TWO_AUDIO_WORD_LESSONS = lessonWith([
  { rowId: 'w01', target: 'bonjour', english: 'hello', audioKey: 'bonjour' },
  { rowId: 'w02', target: 'merci', english: 'thank you', audioKey: 'merci' }
]);

jest.mock('../../data/lessonLoader', () => ({
  getAllWords: jest.fn(() => TWO_AUDIO_WORDS),
  getLessonsByLanguage: jest.fn()
}));

jest.mock('../../utils/storage', () => ({
  getLessonProgress: jest.fn(async () => ({})),
  getWordProgress: jest.fn(async () => ({})),
  recordPracticeCompletion: jest.fn(async () => {}),
  recordStudyAndXp: jest.fn(async () => {})
}));

function makeRecorder() {
  let isRecording = false;
  const recorder = {
    uri: 'file:///attempt.m4a',
    prepareToRecordAsync: jest.fn(async () => {}),
    record: jest.fn(() => { isRecording = true; }),
    stop: jest.fn(async () => { isRecording = false; })
  };
  useAudioRecorder.mockReturnValue(recorder);
  useAudioRecorderState.mockImplementation(() => ({
    isRecording,
    durationMillis: 1200
  }));
  return recorder;
}

async function completeOneAttempt({ expectReset = true } = {}) {
  fireEvent.press(await screen.findByText('Record'));
  await waitFor(() => expect(screen.getByText('Stop recording')).toBeOnTheScreen());
  fireEvent.press(screen.getByText('Stop recording'));
  await waitFor(() => expect(screen.getByText('Play my recording')).toBeOnTheScreen());
  fireEvent.press(screen.getByText('Play my recording'));
  await waitFor(() => expect(screen.getByText('Sounds good, next phrase')).toBeEnabled());
  fireEvent.press(screen.getByText('Sounds good, next phrase'));
  if (expectReset) {
    await waitFor(() => expect(screen.getByText('Record')).toBeOnTheScreen());
  }
}

describe('speech practice screen', () => {
  beforeEach(() => {
    getAllWords.mockImplementation(() => TWO_AUDIO_WORDS);
    getLessonsByLanguage.mockImplementation(() => TWO_AUDIO_WORD_LESSONS);
    recordPracticeCompletion.mockClear();
    recordStudyAndXp.mockClear();
    requestRecordingPermissionsAsync.mockReset();
    requestRecordingPermissionsAsync.mockResolvedValue({ granted: true });
  });

  describe('Daily Speech Practice', () => {
    it('awards 1 XP per accepted attempt and stops after 5 accepts', async () => {
      makeRecorder();
      const onComplete = jest.fn();
      render(<SpeechPracticeScreen language="cajun" scored wordLimit={5} onComplete={onComplete} />);

      expect(recordStudyAndXp).not.toHaveBeenCalled();

      for (let i = 0; i < 4; i += 1) {
        await completeOneAttempt();
        expect(recordStudyAndXp).toHaveBeenCalledTimes(i + 1);
        expect(recordStudyAndXp).toHaveBeenLastCalledWith('cajun', 1);
      }

      await completeOneAttempt({ expectReset: false });

      await waitFor(() => expect(onComplete).toHaveBeenCalledTimes(1));
      expect(recordStudyAndXp).toHaveBeenCalledTimes(5);
      expect(recordPracticeCompletion).toHaveBeenCalledTimes(1);
      expect(recordPracticeCompletion).toHaveBeenCalledWith('cajun', 'speech');
    });

    it('cycles a single audio word through 5 accepts', async () => {
      getLessonsByLanguage.mockReturnValue(lessonWith([
        { rowId: 'w01', target: 'bonjour', english: 'hello', audioKey: 'bonjour' }
      ]));

      makeRecorder();
      const onComplete = jest.fn();
      render(<SpeechPracticeScreen language="cajun" scored wordLimit={5} onComplete={onComplete} />);

      expect(await screen.findByText('bonjour')).toBeOnTheScreen();

      for (let i = 0; i < 4; i += 1) {
        await completeOneAttempt();
      }

      await completeOneAttempt({ expectReset: false });

      await waitFor(() => expect(onComplete).toHaveBeenCalledTimes(1));
      expect(recordStudyAndXp).toHaveBeenCalledTimes(5);
      expect(recordPracticeCompletion).toHaveBeenCalledTimes(1);
      expect(recordPracticeCompletion).toHaveBeenCalledWith('cajun', 'speech');
    });

    it('shows a message when no audio words exist', async () => {
      getLessonsByLanguage.mockReturnValue(lessonWith([
        { rowId: 'w01', target: 'bonjour', english: 'hello' }
      ]));

      render(<SpeechPracticeScreen language="cajun" scored />);

      expect(await screen.findByText(/No Word with Audio is available/i)).toBeOnTheScreen();
      expect(recordStudyAndXp).not.toHaveBeenCalled();
    });
  });

  describe('Free Speech Practice', () => {
    it('calls recordPracticeCompletion on each accept without calling recordStudyAndXp', async () => {
      makeRecorder();
      render(<SpeechPracticeScreen language="cajun" />);

      await completeOneAttempt();

      expect(recordStudyAndXp).not.toHaveBeenCalled();
      expect(recordPracticeCompletion).toHaveBeenCalledTimes(1);
      expect(recordPracticeCompletion).toHaveBeenCalledWith('cajun', 'speech');
    });
  });

  describe('shared recording gates', () => {
    it('disables accept while write is in flight', async () => {
      let resolveWrite;
      recordPracticeCompletion.mockImplementationOnce(
        () => new Promise((r) => { resolveWrite = r; })
      );

      makeRecorder();
      render(<SpeechPracticeScreen language="cajun" />);

      await completeOneAttempt({ expectReset: false });

      expect(screen.getByText('Sounds good, next phrase')).toBeDisabled();
      resolveWrite();
      await waitFor(() => expect(screen.getByText('merci')).toBeOnTheScreen());
    });

    it('says the microphone was denied and lets the learner record again', async () => {
      const recorder = makeRecorder();
      requestRecordingPermissionsAsync.mockResolvedValueOnce({ granted: false, canAskAgain: true });
      render(<SpeechPracticeScreen language="cajun" />);

      fireEvent.press(screen.getByText('Record'));

      expect(await screen.findByText('Microphone permission was denied.')).toBeOnTheScreen();
      expect(recorder.record).not.toHaveBeenCalled();
      expect(screen.getByText('Record')).toBeEnabled();
      expect(screen.getByText('Play Audio')).toBeEnabled();

      fireEvent.press(screen.getByText('Record'));

      expect(await screen.findByText('Stop recording')).toBeOnTheScreen();
    });

    it('offers Open Settings once the device stops asking for the microphone', async () => {
      const openSettings = jest.spyOn(Linking, 'openSettings').mockResolvedValue(undefined);
      const recorder = makeRecorder();
      requestRecordingPermissionsAsync.mockResolvedValueOnce({ granted: false, canAskAgain: false });
      render(<SpeechPracticeScreen language="cajun" />);

      fireEvent.press(screen.getByText('Record'));

      expect(await screen.findByText(
        'The microphone is off for this app. Turn it on in this device\'s Settings, then tap Record.'
      )).toBeOnTheScreen();
      expect(recorder.record).not.toHaveBeenCalled();
      expect(screen.getByText('Record')).toBeEnabled();

      fireEvent.press(screen.getByRole('button', { name: 'Open Settings' }));

      expect(openSettings).toHaveBeenCalledTimes(1);
      openSettings.mockRestore();
    });

    it('keeps the finished take when the microphone is denied on Record again', async () => {
      makeRecorder();
      render(<SpeechPracticeScreen language="cajun" />);
      fireEvent.press(screen.getByText('Record'));
      fireEvent.press(await screen.findByText('Stop recording'));
      expect(await screen.findByText('Play my recording')).toBeOnTheScreen();

      requestRecordingPermissionsAsync.mockResolvedValueOnce({ granted: false, canAskAgain: true });
      fireEvent.press(screen.getByText('Record again'));

      expect(await screen.findByText('Microphone permission was denied.')).toBeOnTheScreen();
      expect(screen.getByText('Play my recording')).toBeEnabled();
      expect(screen.getByText('Sounds good, next phrase')).toBeOnTheScreen();
    });

    // Any text that changes during the take, even text hidden from accessibility,
    // keeps Android sending events, so uiautomator never sees a settled Stop control.
    it('keeps the Stop control steady while the take runs', async () => {
      let durationMillis = 1200;
      let isRecording = false;
      useAudioRecorder.mockReturnValue({
        uri: 'file:///attempt.m4a',
        prepareToRecordAsync: jest.fn(async () => {}),
        record: jest.fn(() => { isRecording = true; }),
        stop: jest.fn(async () => { isRecording = false; })
      });
      useAudioRecorderState.mockImplementation(() => ({ isRecording, durationMillis }));
      const { rerender } = render(<SpeechPracticeScreen language="cajun" />);

      fireEvent.press(screen.getByText('Record'));
      const stop = await screen.findByRole('button', { name: 'Stop recording' });
      expect(stop).toHaveTextContent('Stop recording');

      durationMillis = 2300;
      rerender(<SpeechPracticeScreen language="cajun" />);

      expect(screen.getByRole('button', { name: 'Stop recording' })).toHaveTextContent('Stop recording');
    });

    it('leaves recorder disposal to useAudioRecorder', () => {
      const stop = jest.fn();
      useAudioRecorder.mockReturnValue({ isRecording: true, stop });
      useAudioRecorderState.mockReturnValue({ isRecording: true, durationMillis: 800 });

      const { unmount } = render(<SpeechPracticeScreen language="cajun" />);
      unmount();

      expect(stop).not.toHaveBeenCalled();
    });
  });

  describe('Audio playback', () => {
    function players() {
      return createAudioPlayer.mock.results.map((result) => result.value);
    }

    beforeEach(() => {
      createAudioPlayer.mockClear();
      makeRecorder();
    });

    it('stops and releases the previous Audio when the learner plays it again', () => {
      render(<SpeechPracticeScreen language="cajun" />);

      fireEvent.press(screen.getByText('Play Audio'));
      fireEvent.press(screen.getByText('Play Audio'));

      const [first, second] = players();
      expect(first).toMatchObject({ playing: false, registered: false, released: true });
      expect(second).toMatchObject({ playing: true, released: false });
    });

    it('stops and releases the Audio when the screen unmounts', () => {
      const { unmount } = render(<SpeechPracticeScreen language="cajun" />);
      fireEvent.press(screen.getByText('Play Audio'));

      unmount();

      expect(players()).toEqual([expect.objectContaining({ playing: false, registered: false, released: true })]);
    });
  });
});