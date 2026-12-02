import {
  createAudioPlayer,
  getRecordingPermissionsAsync,
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState
} from 'expo-audio';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Linking, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { getAudioSource } from '../data/audioManifest';
import { getAllWords, getLessonsByLanguage } from '../data/lessonLoader';
import { pickSpeechWords } from '../speechPractice/pickSpeechWords';
import { releaseAudioPlayer } from '../utils/audioPlayer';
import {
  getLessonProgress,
  getWordProgress,
  recordPracticeCompletion,
  recordStudyAndXp
} from '../utils/storage';

const MIN_ATTEMPT_MS = 600;
export const SPEECH_WORD_LIMIT = 5;
const INITIAL_STATUS = 'Play the speaker, then record yourself saying the same phrase.';
const SAVE_FAILED_STATUS = 'Could not save this attempt. Try again.';
const SAVED_NEXT_FAILED_STATUS = 'This attempt was saved, but the next step could not start. Try again.';
const RECORDING_STATUS = 'Recording. Say the phrase, then tap Stop recording.';
// Android reports a dismissed prompt and a permanent denial the same way, so both read right.
const MICROPHONE_OFF_STATUS =
  'The microphone is off for this app. Tap Record to ask again. If no prompt appears, turn it on in this device\'s Settings.';
// The status poll runs every 100 ms; a take it has not seen by then did not start.
const TAKE_START_TIMEOUT_MS = 2000;
const RECORD_CONTROL = {
  stop: { label: 'Stop recording', testID: 'speech-practice-stop' },
  again: { label: 'Record again', testID: 'speech-practice-record-again' },
  record: { label: 'Record', testID: 'speech-practice-record' }
};
const PHASE_STATUS = {
  blocked: MICROPHONE_OFF_STATUS,
  starting: RECORDING_STATUS,
  recording: RECORDING_STATUS,
  stopping: RECORDING_STATUS
};
const WORKING_PHASES = ['asking', 'starting', 'stopping', 'saving'];
// phase: idle | blocked (microphone off) | asking (permission, then setup) | starting (until the
// recorder reports the take) | recording | stopping | saving.
// attempt: { uri, reviewed }, a finished take long enough to keep, until the next take passes its checks.
// notice: a message shown instead of the status the phase and attempt give, until the next move.
const IDLE_TAKE = { phase: 'idle', attempt: null, notice: null };
// A read that never settles used to leave Daily Speech Practice blank.
const DAILY_PROGRESS_LOAD_TIMEOUT_MS = 8000;

function moveTo(changes) {
  return (take) => ({ ...take, notice: null, ...changes });
}

function lostTakeStatus(reason, failure, uri) {
  if (reason === 'timeout') return 'Recording did not start. Tap Record to try again.';
  if (failure) return failure.message || 'Could not record. Tap Record to try again.';
  if (reason === 'stop') {
    return uri ? 'That attempt was too short. Record the full phrase and try again.' : 'No learner recording was produced.';
  }
  return reason === 'interrupted' ? 'Recording stopped. Tap Record to try again.' : null;
}

function takeStatus({ phase, attempt, notice }, word) {
  if (notice) return notice;
  if (PHASE_STATUS[phase]) return PHASE_STATUS[phase];
  if (!attempt) return INITIAL_STATUS;
  if (!attempt.reviewed) return 'Listen to your recording before deciding whether to move on.';
  return word
    ? 'If it sounds acceptable to you, tap Sounds good to finish.'
    : 'If it sounds acceptable to you, move to the next phrase.';
}

export default function SpeechPracticeScreen({
  language,
  scored = false,
  wordLimit = SPEECH_WORD_LIMIT,
  word,
  onComplete
}) {
  const isDailySpeechPractice = scored && !word;
  const freePracticeWords = useMemo(
    () => (word ? [word] : getAllWords(language).filter((w) => w.audioKey)),
    [language, word]
  );
  const [dailyPracticeWords, setDailyPracticeWords] = useState(null);
  const [loadError, setLoadError] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const practiceWords = isDailySpeechPractice ? dailyPracticeWords : freePracticeWords;
  const [wordIndex, setWordIndex] = useState(0);
  const [acceptedCount, setAcceptedCount] = useState(0);
  const practiceWord = practiceWords?.[wordIndex % practiceWords.length];
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recorderState = useAudioRecorderState(recorder, 100);
  // The recorder's poll, not the take, says whether audio is being captured.
  const isRecording = recorderState.isRecording;
  const [take, setTake] = useState(IDLE_TAKE);
  const soundRef = useRef(null);
  // Last-word accept saves XP, then the session. A retry must not award the XP again.
  const attemptSave = useRef({ xp: false, completion: false });

  const clearTake = useCallback((changes) => {
    releaseAudioPlayer(soundRef);
    setTake(moveTo({ attempt: null, ...changes }));
  }, []);

  // { started, ending, dropped } for the take that passed its checks, until its ending settles
  // or a newer take replaces it.
  const liveTake = useRef(null);

  // Runs at most once per take, and touches recording mode only while this take is still live.
  const endTake = useCallback(async (reason, failure = null) => {
    const live = liveTake.current;
    if (!live || live.ending) return;
    live.ending = true;
    setTake(moveTo({ phase: 'stopping' }));
    let durationMillis;
    let uri;
    try {
      const status = recorder.getStatus();
      durationMillis = status.durationMillis;
      // A take that already ended rejects stop(), but stop() still finalizes its file.
      if (live.started) await recorder.stop().catch((error) => { if (status.isRecording) throw error; });
      uri = recorder.uri;
    } catch (error) {
      failure ??= error;
    }
    if (liveTake.current !== live) return;
    await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
    if (liveTake.current !== live) return;
    liveTake.current = null;
    if (live.dropped) return;
    const keep = (reason === 'stop' || reason === 'interrupted') && !failure && uri
      && Number.isFinite(durationMillis) && durationMillis >= MIN_ATTEMPT_MS;
    if (keep) {
      setTake(moveTo({ phase: 'idle', attempt: { uri, reviewed: false } }));
    } else {
      clearTake({ phase: 'idle', notice: lostTakeStatus(reason, failure, uri) });
    }
  }, [recorder, clearTake]);

  useEffect(() => {
    if (liveTake.current) liveTake.current.dropped = true;
    endTake('dropped');
    clearTake({ phase: 'idle' });
  }, [practiceWord?.audioKey, endTake, clearTake]);

  useEffect(() => {
    return () => releaseAudioPlayer(soundRef);
  }, []);

  useEffect(() => {
    if (take.phase === 'recording' && !isRecording) endTake('interrupted');
    if (take.phase !== 'starting') return undefined;
    if (isRecording) {
      setTake(moveTo({ phase: 'recording' }));
      return undefined;
    }
    const timeoutId = setTimeout(() => endTake('timeout'), TAKE_START_TIMEOUT_MS);
    return () => clearTimeout(timeoutId);
  }, [take.phase, isRecording, endTake]);

  useEffect(() => {
    if (take.phase !== 'blocked') return undefined;
    // A check that settles after the take moved on is stale.
    let current = true;
    const subscription = AppState.addEventListener('change', async (appState) => {
      if (appState !== 'active') return;
      const permission = await getRecordingPermissionsAsync().catch(() => null);
      if (current && permission?.granted) setTake(moveTo({ phase: 'idle' }));
    });
    return () => {
      current = false;
      subscription.remove();
    };
  }, [take.phase]);

  useEffect(() => {
    if (!isDailySpeechPractice) return undefined;
    let settled = false;
    setLoadError(false);
    setDailyPracticeWords(null);
    const timeoutId = setTimeout(() => {
      if (settled) return;
      settled = true;
      setLoadError(true);
    }, DAILY_PROGRESS_LOAD_TIMEOUT_MS);

    Promise.all([getLessonProgress(), getWordProgress()])
      .then(([lessonProgress, wordProgress]) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeoutId);
        setLoadError(false);
        setDailyPracticeWords(pickSpeechWords({
          lessons: getLessonsByLanguage(language),
          lessonProgress,
          wordProgress,
          limit: wordLimit
        }));
      })
      .catch(() => {
        if (settled) return;
        settled = true;
        clearTimeout(timeoutId);
        setLoadError(true);
      });
    return () => {
      settled = true;
      clearTimeout(timeoutId);
    };
  }, [isDailySpeechPractice, language, wordLimit, loadAttempt]);

  async function play(source) {
    if (!source) return;
    releaseAudioPlayer(soundRef);
    const player = createAudioPlayer(source);
    soundRef.current = player;
    player.play();
  }

  async function beginRecording() {
    if (Platform.OS === 'web' && !globalThis.isSecureContext) {
      setTake(moveTo({
        notice: 'Microphone access requires localhost or HTTPS. Run npm start -- --web --localhost and use the printed localhost URL.'
      }));
      return;
    }

    setTake(moveTo({ phase: 'asking' }));
    const permission = await requestRecordingPermissionsAsync().catch((error) => ({ error }));
    if (!permission.granted) {
      const blocked = !permission.error && Platform.OS !== 'web' && permission.canAskAgain !== true;
      setTake(moveTo(blocked ? { phase: 'blocked' } : {
        phase: 'idle',
        notice: permission.error?.message || (Platform.OS === 'web'
          ? 'Microphone permission is blocked. Allow it in this site\'s browser settings, reload, and try again.'
          : 'Microphone permission was denied.')
      }));
      return;
    }

    const live = { started: false, ending: false, dropped: false };
    liveTake.current = live;
    try {
      // The recorder may reuse the previous take's file, so that take and its player go first.
      clearTake({ phase: 'asking' });
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      if (live.ending) return;
      await recorder.prepareToRecordAsync();
      if (live.ending) return;
      live.started = true;
      recorder.record();
      setTake(moveTo({ phase: 'starting' }));
    } catch (error) {
      endTake('failed', error);
    }
  }

  async function openSettings() {
    try {
      await Linking.openSettings();
    } catch {
      setTake(moveTo({ notice: 'Could not open Settings. Open them from the home screen.' }));
    }
  }

  async function reviewAttempt() {
    const { attempt } = take;
    try {
      await play({ uri: attempt.uri });
      setTake((current) => (current.attempt === attempt
        ? moveTo({ attempt: { ...attempt, reviewed: true } })(current)
        : current));
    } catch (error) {
      setTake(moveTo({ notice: error.message || 'Could not play your recording.' }));
    }
  }

  async function acceptAttempt() {
    if (word) {
      onComplete?.();
      return;
    }
    setTake(moveTo({ phase: 'saving' }));
    try {
      if (scored) {
        if (!attemptSave.current.xp) {
          await recordStudyAndXp(language, 1);
          attemptSave.current.xp = true;
        }
        if (acceptedCount + 1 >= wordLimit) {
          if (!attemptSave.current.completion) {
            await recordPracticeCompletion(language, 'speech');
            attemptSave.current.completion = true;
          }
          await onComplete?.();
          setTake(moveTo({ phase: 'idle' }));
          return;
        }
        attemptSave.current.xp = false;
        setAcceptedCount(acceptedCount + 1);
      } else {
        await recordPracticeCompletion(language, 'speech');
      }
      clearTake({ phase: 'idle' });
      setWordIndex((index) => (index + 1) % practiceWords.length);
    } catch {
      setTake(moveTo({
        phase: 'idle',
        notice: attemptSave.current.completion ? SAVED_NEXT_FAILED_STATUS : SAVE_FAILED_STATUS
      }));
    }
  }

  const accent = language === 'kreole' ? '#08834c' : '#2771CB';
  const working = WORKING_PHASES.includes(take.phase);
  const recording = take.phase === 'recording';
  const recordControl = RECORD_CONTROL[recording ? 'stop' : take.attempt ? 'again' : 'record'];
  const recordLabel = working ? 'Working...' : recordControl.label;
  const status = takeStatus(take, word);
  const statusTestID = status === SAVE_FAILED_STATUS
    ? 'speech-practice-save-failed'
    : status === SAVED_NEXT_FAILED_STATUS
      ? 'speech-practice-saved-next-failed'
      : 'speech-practice-status';

  if (loadError) {
    return (
      <View style={styles.card} testID="speech-practice-screen">
        <Text style={styles.status} testID="speech-practice-load-error">Daily Speech Practice could not be loaded.</Text>
        <TouchableOpacity
          style={[styles.primaryButton, { backgroundColor: accent }]}
          onPress={() => setLoadAttempt((attempt) => attempt + 1)}
          accessibilityRole="button"
          accessibilityLabel="Try again"
          testID="speech-practice-try-again"
        >
          <Text style={styles.primaryButtonText}>Try again</Text>
        </TouchableOpacity>
      </View>
    );
  }

  if (!practiceWords) {
    return (
      <View style={styles.card} testID="speech-practice-screen">
        <Text style={styles.status} testID="speech-practice-loading">Loading Daily Speech Practice.</Text>
      </View>
    );
  }

  if (!practiceWord) {
    return (
      <Text style={styles.status} testID="speech-practice-empty">
        No Word with Audio is available for this language.
      </Text>
    );
  }

  return (
    <View style={styles.card} testID="speech-practice-screen">
      <Text style={styles.phrase} testID="speech-practice-phrase">{practiceWord.target}</Text>
      <Text style={styles.translation}>{practiceWord.english}</Text>
      {word ? null : (
        <Text style={styles.progress} testID="speech-practice-progress">
          {scored
            ? `Attempt ${acceptedCount + 1}/${wordLimit}`
            : `Phrase ${wordIndex + 1}/${practiceWords.length}`}
        </Text>
      )}
      <Text style={styles.explanation}>
        Pronunciation is not graded. Make an attempt, listen to it, and decide when you are
        ready to continue.
      </Text>

      <TouchableOpacity
        style={[styles.secondaryButton, { borderColor: accent }]}
        onPress={() => play(getAudioSource(language, practiceWord.audioKey))}
        disabled={working || recording}
      >
        <Text style={[styles.secondaryButtonText, { color: accent }]}>Play Audio</Text>
      </TouchableOpacity>

      <TouchableOpacity
        style={[styles.primaryButton, { backgroundColor: recording ? '#B91C1C' : accent }]}
        onPress={recording ? () => endTake('stop') : beginRecording}
        disabled={working}
        accessibilityRole="button"
        accessibilityLabel={recordLabel}
        testID={recordControl.testID}
      >
        <Text style={styles.primaryButtonText} testID={working ? 'speech-practice-busy' : undefined}>
          {recordLabel}
        </Text>
      </TouchableOpacity>

      {take.phase === 'blocked' ? (
        <TouchableOpacity
          style={[styles.secondaryButton, { borderColor: accent }]}
          onPress={openSettings}
          accessibilityRole="button"
          accessibilityLabel="Open Settings"
          testID="speech-practice-open-settings"
        >
          <Text style={[styles.secondaryButtonText, { color: accent }]}>Open Settings</Text>
        </TouchableOpacity>
      ) : null}

      {take.attempt ? (
        <TouchableOpacity
          style={[styles.secondaryButton, { borderColor: '#64748B' }]}
          onPress={reviewAttempt}
          disabled={working}
        >
          <Text style={[styles.secondaryButtonText, { color: '#475569' }]}>Play my recording</Text>
        </TouchableOpacity>
      ) : null}

      {take.attempt ? (
        <TouchableOpacity
          style={[
            styles.approveButton,
            { backgroundColor: take.attempt.reviewed ? '#15803D' : '#94A3B8' }
          ]}
          onPress={acceptAttempt}
          disabled={!take.attempt.reviewed || working}
          testID="speech-practice-sounds-good"
        >
          <Text style={styles.primaryButtonText}>
            {word ? 'Sounds good' : 'Sounds good, next phrase'}
          </Text>
        </TouchableOpacity>
      ) : null}

      <Text style={styles.status} testID={statusTestID}>{status}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 20,
    borderWidth: 1,
    borderColor: '#CBD5E1'
  },
  phrase: {
    color: '#102A43',
    fontSize: 30,
    fontWeight: '900',
    textAlign: 'center'
  },
  translation: {
    color: '#64748B',
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'center',
    marginTop: 4
  },
  progress: {
    color: '#64748B',
    fontSize: 13,
    fontWeight: '800',
    textAlign: 'center',
    marginTop: 8
  },
  explanation: {
    color: '#475569',
    lineHeight: 20,
    textAlign: 'center',
    marginTop: 12,
    marginBottom: 2
  },
  primaryButton: {
    borderRadius: 16,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 10
  },
  approveButton: {
    borderRadius: 16,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 10
  },
  primaryButtonText: { color: '#FFFFFF', fontWeight: '900', fontSize: 16 },
  secondaryButton: {
    borderRadius: 16,
    borderWidth: 2,
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 10
  },
  secondaryButtonText: { fontWeight: '900', fontSize: 15 },
  status: {
    color: '#475569',
    textAlign: 'center',
    lineHeight: 20,
    fontWeight: '700',
    marginTop: 14
  }
});