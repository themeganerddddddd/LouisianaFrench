import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { AppState, Linking } from 'react-native';
import {
  createAudioPlayer,
  getRecordingPermissionsAsync,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorderState
} from 'expo-audio';
import { getAllWords, getLessonsByLanguage } from '../../data/lessonLoader';
import { installFakeRecorder } from '../../test/fixtures/fakeRecorder';
import { recordPracticeCompletion, recordStudyAndXp } from '../../utils/storage';

import SpeechPracticeScreen from '../SpeechPracticeScreen';

jest.mock('../../data/audioManifest', () => ({
  getAudioSource: jest.fn(() => 1)
}));

const RECORDING = 'Recording. Say the phrase, then tap Stop recording.';
const MICROPHONE_OFF = 'The microphone is off for this app. Tap Record to ask again. If no prompt appears, turn it on in this device\'s Settings.';
const LISTEN = 'Listen to your recording before deciding whether to move on.';
const TOO_SHORT = 'That attempt was too short. Record the full phrase and try again.';

function lastAudioMode() {
  return setAudioModeAsync.mock.calls.at(-1)?.[0];
}

// The react-native preset mocks AppState, so its calls hold every listener the screen added.
function returnToApp() {
  return act(async () => {
    AppState.addEventListener.mock.calls
      .filter(([type]) => type === 'change')
      .forEach(([, listener]) => listener('active'));
  });
}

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
    getRecordingPermissionsAsync.mockReset();
    getRecordingPermissionsAsync.mockResolvedValue({ granted: true });
    setAudioModeAsync.mockClear();
    AppState.addEventListener.mockClear();
  });

  describe('Daily Speech Practice', () => {
    it('awards 1 XP per accepted attempt and stops after 5 accepts', async () => {
      installFakeRecorder();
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

      installFakeRecorder();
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
      installFakeRecorder();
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

      installFakeRecorder();
      render(<SpeechPracticeScreen language="cajun" />);

      await completeOneAttempt({ expectReset: false });

      expect(screen.getByText('Sounds good, next phrase')).toBeDisabled();
      resolveWrite();
      await waitFor(() => expect(screen.getByText('merci')).toBeOnTheScreen());
    });

    it('says the microphone was denied and lets the learner record again', async () => {
      const recorder = installFakeRecorder();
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

    it('keeps the finished take when the microphone is denied on Record again', async () => {
      installFakeRecorder();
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

    it('drops the finished take when the next take cannot start', async () => {
      const recorder = installFakeRecorder();
      render(<SpeechPracticeScreen language="cajun" />);
      fireEvent.press(screen.getByText('Record'));
      fireEvent.press(await screen.findByText('Stop recording'));
      expect(await screen.findByText('Play my recording')).toBeOnTheScreen();

      recorder.prepareToRecordAsync.mockRejectedValueOnce(new Error('Recorder is not ready.'));
      fireEvent.press(screen.getByText('Record again'));

      expect(await screen.findByText('Recorder is not ready.')).toBeOnTheScreen();
      expect(screen.queryByText('Play my recording')).not.toBeOnTheScreen();
      expect(screen.queryByText('Sounds good, next phrase')).not.toBeOnTheScreen();
      expect(screen.getByText('Record')).toBeEnabled();
      expect(lastAudioMode()).toMatchObject({ allowsRecording: false });
    });

    it('ignores a second tap while the take starts, and shows Stop once the recorder reports it', async () => {
      const recorder = installFakeRecorder();
      recorder.record.mockImplementation(() => {});
      const { rerender } = render(<SpeechPracticeScreen language="cajun" />);

      fireEvent.press(screen.getByText('Record'));
      expect(await screen.findByText(RECORDING)).toBeOnTheScreen();
      expect(screen.getByTestId('speech-practice-record')).toBeDisabled();
      fireEvent.press(screen.getByTestId('speech-practice-record'));

      recorder.state.isRecording = true;
      rerender(<SpeechPracticeScreen language="cajun" />);

      expect(await screen.findByRole('button', { name: 'Stop recording' })).toBeEnabled();
      expect(recorder.prepareToRecordAsync).toHaveBeenCalledTimes(1);
      expect(recorder.record).toHaveBeenCalledTimes(1);
      expect(recorder.stop).not.toHaveBeenCalled();
    });

    it('offers Record again when the take never starts', async () => {
      jest.useFakeTimers();
      try {
        const recorder = installFakeRecorder();
        recorder.record.mockImplementation(() => {});
        render(<SpeechPracticeScreen language="cajun" />);
        fireEvent.press(screen.getByText('Record'));
        expect(await screen.findByText(RECORDING)).toBeOnTheScreen();

        await act(async () => { jest.advanceTimersByTime(3000); });

        expect(screen.getByText('Recording did not start. Tap Record to try again.')).toBeOnTheScreen();
        expect(screen.getByRole('button', { name: 'Record' })).toBeEnabled();
      } finally {
        jest.useRealTimers();
      }
    });

    it('stops the recorder and leaves recording mode when the take does not start in time', async () => {
      jest.useFakeTimers();
      try {
        const recorder = installFakeRecorder();
        recorder.record.mockImplementation(() => {});
        render(<SpeechPracticeScreen language="cajun" />);
        fireEvent.press(screen.getByText('Record'));
        expect(await screen.findByText(RECORDING)).toBeOnTheScreen();

        await act(async () => { jest.advanceTimersByTime(3000); });

        expect(await screen.findByText('Recording did not start. Tap Record to try again.')).toBeOnTheScreen();
        expect(recorder.stop).toHaveBeenCalledTimes(1);
        expect(lastAudioMode()).toMatchObject({ allowsRecording: false });
      } finally {
        jest.useRealTimers();
      }
    });

    it('still says the take did not start when stopping it fails', async () => {
      jest.useFakeTimers();
      try {
        const recorder = installFakeRecorder();
        recorder.record.mockImplementation(() => {});
        recorder.stop.mockRejectedValueOnce(new Error('Recorder is not recording.'));
        render(<SpeechPracticeScreen language="cajun" />);
        fireEvent.press(screen.getByText('Record'));
        expect(await screen.findByText(RECORDING)).toBeOnTheScreen();

        await act(async () => { jest.advanceTimersByTime(3000); });

        expect(await screen.findByText('Recording did not start. Tap Record to try again.')).toBeOnTheScreen();
        expect(screen.getByRole('button', { name: 'Record' })).toBeEnabled();
      } finally {
        jest.useRealTimers();
      }
    });

    it('stops the recorder once when Stop is pressed twice before the screen updates', async () => {
      const recorder = installFakeRecorder();
      recorder.stop.mockImplementation(async () => {
        await null;
        if (!recorder.state.isRecording) throw new Error('Recorder is not recording.');
        recorder.state.isRecording = false;
      });
      render(<SpeechPracticeScreen language="cajun" />);
      fireEvent.press(screen.getByText('Record'));
      const stop = await screen.findByRole('button', { name: 'Stop recording' });

      await act(async () => {
        fireEvent.press(stop);
        fireEvent.press(stop);
      });

      expect(await screen.findByText(LISTEN)).toBeOnTheScreen();
      expect(recorder.stop).toHaveBeenCalledTimes(1);
      expect(screen.getByText('Play my recording')).toBeEnabled();
    });

    it('goes back to Record and says why when the recorder status cannot be read', async () => {
      const recorder = installFakeRecorder();
      recorder.getStatus.mockImplementation(() => { throw new Error('Recorder status is unavailable.'); });
      render(<SpeechPracticeScreen language="cajun" />);
      fireEvent.press(screen.getByText('Record'));

      fireEvent.press(await screen.findByRole('button', { name: 'Stop recording' }));

      expect(await screen.findByText('Recorder status is unavailable.')).toBeOnTheScreen();
      expect(screen.getByRole('button', { name: 'Record' })).toBeEnabled();
    });

    it('says no recording was produced when Stop leaves no file', async () => {
      installFakeRecorder({ uri: null });
      render(<SpeechPracticeScreen language="cajun" />);
      fireEvent.press(screen.getByText('Record'));

      fireEvent.press(await screen.findByRole('button', { name: 'Stop recording' }));

      expect(await screen.findByText('No learner recording was produced.')).toBeOnTheScreen();
      expect(screen.getByRole('button', { name: 'Record' })).toBeEnabled();
    });

    it('shows the error and stays ready when the permission request fails', async () => {
      installFakeRecorder();
      requestRecordingPermissionsAsync.mockRejectedValueOnce(new Error('Permission service is unavailable.'));
      render(<SpeechPracticeScreen language="cajun" />);

      fireEvent.press(screen.getByText('Record'));

      expect(await screen.findByText('Permission service is unavailable.')).toBeOnTheScreen();
      expect(screen.queryByRole('button', { name: 'Open Settings' })).not.toBeOnTheScreen();
      expect(screen.getByRole('button', { name: 'Record' })).toBeEnabled();
    });

    it('stops a running take when the phrase changes', async () => {
      const recorder = installFakeRecorder();
      const { rerender } = render(<SpeechPracticeScreen language="cajun" word={TWO_AUDIO_WORDS[0]} />);
      fireEvent.press(screen.getByText('Record'));
      expect(await screen.findByRole('button', { name: 'Stop recording' })).toBeOnTheScreen();

      rerender(<SpeechPracticeScreen language="cajun" word={TWO_AUDIO_WORDS[1]} />);

      expect(await screen.findByRole('button', { name: 'Record' })).toBeEnabled();
      expect(recorder.stop).toHaveBeenCalledTimes(1);
      expect(lastAudioMode()).toMatchObject({ allowsRecording: false });
      expect(screen.getByText('Play the speaker, then record yourself saying the same phrase.')).toBeOnTheScreen();
    });

    it.each(['setAudioModeAsync', 'prepareToRecordAsync'])(
      'does not start the take when the phrase changes during %s',
      async (step) => {
        const recorder = installFakeRecorder();
        let finishStep;
        const pending = () => new Promise((resolve) => { finishStep = resolve; });
        if (step === 'setAudioModeAsync') setAudioModeAsync.mockImplementationOnce(pending);
        else recorder.prepareToRecordAsync.mockImplementationOnce(pending);
        const { rerender } = render(<SpeechPracticeScreen language="cajun" word={TWO_AUDIO_WORDS[0]} />);
        fireEvent.press(screen.getByText('Record'));
        await waitFor(() => expect(finishStep).toBeDefined());

        rerender(<SpeechPracticeScreen language="cajun" word={TWO_AUDIO_WORDS[1]} />);
        await act(async () => { finishStep(); });

        expect(recorder.record).not.toHaveBeenCalled();
        expect(screen.getByRole('button', { name: 'Record' })).toBeEnabled();
        expect(lastAudioMode()).toMatchObject({ allowsRecording: false });
      }
    );

    it('keeps recording mode on for a new take while an abandoned take is still ending', async () => {
      const recorder = installFakeRecorder();
      let finishOldStop;
      recorder.stop.mockImplementationOnce(() => new Promise((resolve) => { finishOldStop = resolve; }));
      const { rerender } = render(<SpeechPracticeScreen language="cajun" word={TWO_AUDIO_WORDS[0]} />);
      fireEvent.press(screen.getByText('Record'));
      expect(await screen.findByRole('button', { name: 'Stop recording' })).toBeOnTheScreen();
      rerender(<SpeechPracticeScreen language="cajun" word={TWO_AUDIO_WORDS[1]} />);
      fireEvent.press(await screen.findByRole('button', { name: 'Record' }));
      expect(await screen.findByRole('button', { name: 'Stop recording' })).toBeOnTheScreen();

      await act(async () => { finishOldStop(); });

      expect(lastAudioMode()).toMatchObject({ allowsRecording: true });
      expect(screen.getByRole('button', { name: 'Stop recording' })).toBeEnabled();
    });

    it('goes back to Record when Stop fails because the take already ended', async () => {
      const recorder = installFakeRecorder();
      recorder.stop.mockImplementationOnce(async () => {
        recorder.state.isRecording = false;
        throw new Error('Recording was interrupted.');
      });
      render(<SpeechPracticeScreen language="cajun" />);

      fireEvent.press(screen.getByText('Record'));
      fireEvent.press(await screen.findByRole('button', { name: 'Stop recording' }));

      expect(await screen.findByText('Recording was interrupted.')).toBeOnTheScreen();
      expect(screen.getByRole('button', { name: 'Record' })).toBeEnabled();
      expect(screen.queryByRole('button', { name: 'Stop recording' })).not.toBeOnTheScreen();
    });

    it('says the take stopped, and leaves recording mode, when a short take ends without Stop', async () => {
      const recorder = installFakeRecorder({ durationMillis: 300 });
      const { rerender } = render(<SpeechPracticeScreen language="cajun" />);
      fireEvent.press(screen.getByText('Record'));
      expect(await screen.findByRole('button', { name: 'Stop recording' })).toBeOnTheScreen();

      recorder.state.isRecording = false;
      rerender(<SpeechPracticeScreen language="cajun" />);

      expect(await screen.findByText('Recording stopped. Tap Record to try again.')).toBeOnTheScreen();
      expect(screen.getByRole('button', { name: 'Record' })).toBeEnabled();
      expect(screen.queryByText(RECORDING)).not.toBeOnTheScreen();
      expect(lastAudioMode()).toMatchObject({ allowsRecording: false });
    });

    it('keeps a long enough take that ends without Stop, and leaves recording mode', async () => {
      const recorder = installFakeRecorder({ durationMillis: 1200 });
      const { rerender } = render(<SpeechPracticeScreen language="cajun" />);
      fireEvent.press(screen.getByText('Record'));
      expect(await screen.findByRole('button', { name: 'Stop recording' })).toBeOnTheScreen();

      recorder.state.isRecording = false;
      rerender(<SpeechPracticeScreen language="cajun" />);

      expect(await screen.findByText(LISTEN)).toBeOnTheScreen();
      expect(screen.getByText('Play my recording')).toBeEnabled();
      expect(screen.getByRole('button', { name: 'Record again' })).toBeEnabled();
      expect(lastAudioMode()).toMatchObject({ allowsRecording: false });
    });

    it('stops the recorder to finish a take that ended on its own', async () => {
      const recorder = installFakeRecorder({ durationMillis: 1200 });
      recorder.stop.mockRejectedValueOnce(new Error('Recorder is not recording.'));
      const { rerender } = render(<SpeechPracticeScreen language="cajun" />);
      fireEvent.press(screen.getByText('Record'));
      expect(await screen.findByRole('button', { name: 'Stop recording' })).toBeOnTheScreen();

      recorder.state.isRecording = false;
      rerender(<SpeechPracticeScreen language="cajun" />);

      expect(await screen.findByText(LISTEN)).toBeOnTheScreen();
      expect(recorder.stop).toHaveBeenCalledTimes(1);
    });

    it('reads the take length from the recorder, not the last status poll', async () => {
      const recorder = installFakeRecorder({ durationMillis: 300 });
      useAudioRecorderState.mockImplementation(() => ({ ...recorder.state, durationMillis: 1200 }));
      render(<SpeechPracticeScreen language="cajun" />);

      fireEvent.press(screen.getByText('Record'));
      fireEvent.press(await screen.findByRole('button', { name: 'Stop recording' }));

      expect(await screen.findByText(
        'That attempt was too short. Record the full phrase and try again.'
      )).toBeOnTheScreen();
      expect(screen.queryByText('Sounds good, next phrase')).not.toBeOnTheScreen();
    });

    it('stops my recording playing before the next take starts', async () => {
      createAudioPlayer.mockClear();
      installFakeRecorder();
      render(<SpeechPracticeScreen language="cajun" />);
      fireEvent.press(screen.getByText('Record'));
      fireEvent.press(await screen.findByText('Stop recording'));
      fireEvent.press(await screen.findByText('Play my recording'));
      expect(await screen.findByText('If it sounds acceptable to you, move to the next phrase.')).toBeOnTheScreen();

      fireEvent.press(screen.getByText('Record again'));

      expect(await screen.findByRole('button', { name: 'Stop recording' })).toBeOnTheScreen();
      expect(createAudioPlayer.mock.results[0].value).toMatchObject({ playing: false, released: true });
    });

    it('offers Open Settings when a denial does not say whether the device will ask again', async () => {
      requestRecordingPermissionsAsync.mockResolvedValueOnce({ granted: false });
      installFakeRecorder();
      render(<SpeechPracticeScreen language="cajun" />);

      fireEvent.press(screen.getByText('Record'));

      expect(await screen.findByRole('button', { name: 'Open Settings' })).toBeOnTheScreen();
      expect(screen.getByText(MICROPHONE_OFF)).toBeOnTheScreen();
    });

    it('says a take under the minimum length is too short', async () => {
      installFakeRecorder({ durationMillis: 400 });
      render(<SpeechPracticeScreen language="cajun" />);

      fireEvent.press(screen.getByText('Record'));
      fireEvent.press(await screen.findByText('Stop recording'));

      expect(await screen.findByText(
        'That attempt was too short. Record the full phrase and try again.'
      )).toBeOnTheScreen();
      expect(screen.queryByText('Sounds good, next phrase')).not.toBeOnTheScreen();
    });

    it.each([[undefined], [NaN], [Infinity]])('says a take of unknown length (%p) is too short', async (durationMillis) => {
      const recorder = installFakeRecorder();
      recorder.getStatus.mockImplementation(() => ({ isRecording: recorder.state.isRecording, durationMillis }));
      render(<SpeechPracticeScreen language="cajun" />);

      fireEvent.press(screen.getByText('Record'));
      fireEvent.press(await screen.findByRole('button', { name: 'Stop recording' }));

      expect(await screen.findByText(TOO_SHORT)).toBeOnTheScreen();
      expect(screen.queryByText('Sounds good, next phrase')).not.toBeOnTheScreen();
    });

    it('shows the kept take again when the learner comes back with the microphone on', async () => {
      installFakeRecorder();
      render(<SpeechPracticeScreen language="cajun" />);
      fireEvent.press(screen.getByText('Record'));
      fireEvent.press(await screen.findByRole('button', { name: 'Stop recording' }));
      expect(await screen.findByText('Play my recording')).toBeOnTheScreen();
      requestRecordingPermissionsAsync.mockResolvedValueOnce({ granted: false, canAskAgain: false });
      fireEvent.press(screen.getByText('Record again'));
      expect(await screen.findByRole('button', { name: 'Open Settings' })).toBeOnTheScreen();

      await returnToApp();

      expect(await screen.findByText(LISTEN)).toBeOnTheScreen();
      expect(screen.queryByRole('button', { name: 'Open Settings' })).not.toBeOnTheScreen();
      expect(screen.getByText('Play my recording')).toBeEnabled();
    });

    // Any text that changes during the take, even text hidden from accessibility,
    // keeps Android sending events, so uiautomator never sees a settled Stop control.
    it('keeps the Stop control steady while the take runs', async () => {
      const recorder = installFakeRecorder({ durationMillis: 1200 });
      const { rerender } = render(<SpeechPracticeScreen language="cajun" />);

      fireEvent.press(screen.getByText('Record'));
      const stop = await screen.findByRole('button', { name: 'Stop recording' });
      expect(stop).toHaveTextContent('Stop recording');

      recorder.state.durationMillis = 2300;
      rerender(<SpeechPracticeScreen language="cajun" />);

      expect(screen.getByRole('button', { name: 'Stop recording' })).toHaveTextContent('Stop recording');
    });

    describe('when the device will not ask for the microphone again', () => {
      let openSettings;

      beforeEach(() => {
        openSettings = jest.spyOn(Linking, 'openSettings').mockResolvedValue(undefined);
        requestRecordingPermissionsAsync.mockResolvedValueOnce({ granted: false, canAskAgain: false });
      });

      afterEach(() => {
        openSettings.mockRestore();
      });

      it('offers Open Settings and opens them', async () => {
        const recorder = installFakeRecorder();
        render(<SpeechPracticeScreen language="cajun" />);

        fireEvent.press(screen.getByText('Record'));

        expect(await screen.findByText(MICROPHONE_OFF)).toBeOnTheScreen();
        expect(recorder.record).not.toHaveBeenCalled();
        expect(screen.getByText('Record')).toBeEnabled();

        fireEvent.press(screen.getByRole('button', { name: 'Open Settings' }));

        expect(openSettings).toHaveBeenCalledTimes(1);
      });

      it('keeps Open Settings when Settings cannot open, and says so', async () => {
        openSettings.mockRejectedValueOnce(new Error('No settings activity'));
        installFakeRecorder();
        render(<SpeechPracticeScreen language="cajun" />);
        fireEvent.press(screen.getByText('Record'));
        fireEvent.press(await screen.findByRole('button', { name: 'Open Settings' }));

        expect(await screen.findByText(
          'Could not open Settings. Open them from the home screen.'
        )).toBeOnTheScreen();
        expect(screen.getByRole('button', { name: 'Open Settings' })).toBeEnabled();
      });

      it('still applies a microphone check after a new message, while the microphone stays blocked', async () => {
        openSettings.mockRejectedValueOnce(new Error('No settings activity'));
        installFakeRecorder();
        render(<SpeechPracticeScreen language="cajun" />);
        fireEvent.press(screen.getByText('Record'));
        expect(await screen.findByRole('button', { name: 'Open Settings' })).toBeOnTheScreen();
        let finishCheck;
        getRecordingPermissionsAsync.mockImplementationOnce(() => new Promise((resolve) => { finishCheck = resolve; }));
        await returnToApp();
        fireEvent.press(screen.getByRole('button', { name: 'Open Settings' }));
        expect(await screen.findByText('Could not open Settings. Open them from the home screen.')).toBeOnTheScreen();

        await act(async () => { finishCheck({ granted: true, canAskAgain: true }); });

        expect(screen.queryByRole('button', { name: 'Open Settings' })).not.toBeOnTheScreen();
        expect(screen.getByText('Play the speaker, then record yourself saying the same phrase.')).toBeOnTheScreen();
      });

      it('removes Open Settings once the microphone is allowed again', async () => {
        installFakeRecorder();
        render(<SpeechPracticeScreen language="cajun" />);
        fireEvent.press(screen.getByText('Record'));
        expect(await screen.findByRole('button', { name: 'Open Settings' })).toBeOnTheScreen();

        fireEvent.press(screen.getByText('Record'));

        expect(await screen.findByRole('button', { name: 'Stop recording' })).toBeOnTheScreen();
        expect(screen.queryByRole('button', { name: 'Open Settings' })).not.toBeOnTheScreen();
      });

      it('keeps Record ready to ask again, since a dismissed prompt reports the same', async () => {
        installFakeRecorder();
        render(<SpeechPracticeScreen language="cajun" />);
        fireEvent.press(screen.getByText('Record'));
        expect(await screen.findByText(MICROPHONE_OFF)).toBeOnTheScreen();

        fireEvent.press(screen.getByRole('button', { name: 'Record' }));

        expect(await screen.findByRole('button', { name: 'Stop recording' })).toBeOnTheScreen();
        expect(requestRecordingPermissionsAsync).toHaveBeenCalledTimes(2);
      });

      it('clears the blocked message when the learner comes back with the microphone on', async () => {
        installFakeRecorder();
        render(<SpeechPracticeScreen language="cajun" />);
        fireEvent.press(screen.getByText('Record'));
        fireEvent.press(await screen.findByRole('button', { name: 'Open Settings' }));

        getRecordingPermissionsAsync.mockResolvedValueOnce({ granted: true, canAskAgain: true });
        await returnToApp();

        await waitFor(() => expect(screen.queryByRole('button', { name: 'Open Settings' })).not.toBeOnTheScreen());
        expect(screen.queryByText(MICROPHONE_OFF)).not.toBeOnTheScreen();
        expect(screen.getByText('Play the speaker, then record yourself saying the same phrase.')).toBeOnTheScreen();
        expect(requestRecordingPermissionsAsync).toHaveBeenCalledTimes(1);
      });

      it('ignores a microphone check that comes back after the learner started a take', async () => {
        installFakeRecorder();
        render(<SpeechPracticeScreen language="cajun" />);
        fireEvent.press(screen.getByText('Record'));
        expect(await screen.findByRole('button', { name: 'Open Settings' })).toBeOnTheScreen();
        let finishCheck;
        getRecordingPermissionsAsync.mockImplementationOnce(() => new Promise((resolve) => { finishCheck = resolve; }));
        await returnToApp();

        fireEvent.press(screen.getByRole('button', { name: 'Record' }));
        expect(await screen.findByRole('button', { name: 'Stop recording' })).toBeOnTheScreen();
        await act(async () => { finishCheck({ granted: true, canAskAgain: true }); });

        expect(screen.getByText(RECORDING)).toBeOnTheScreen();
        expect(screen.getByRole('button', { name: 'Stop recording' })).toBeEnabled();
      });
    });

    it('leaves recorder disposal to useAudioRecorder', async () => {
      const recorder = installFakeRecorder();
      const { unmount } = render(<SpeechPracticeScreen language="cajun" />);
      fireEvent.press(screen.getByText('Record'));
      expect(await screen.findByRole('button', { name: 'Stop recording' })).toBeOnTheScreen();

      unmount();

      expect(recorder.stop).not.toHaveBeenCalled();
    });
  });

  describe('Audio playback', () => {
    function players() {
      return createAudioPlayer.mock.results.map((result) => result.value);
    }

    beforeEach(() => {
      createAudioPlayer.mockClear();
      installFakeRecorder();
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