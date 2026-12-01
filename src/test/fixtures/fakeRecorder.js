import { jest } from '@jest/globals';
import { useAudioRecorder, useAudioRecorderState } from 'expo-audio';

// Installs a fake expo-audio recorder. `recorder.state` is the native status:
// getStatus() reads it now, and the status hook reports it on each render, the
// way its poll would. Change `state` to model the native side moving on its own.
export function installFakeRecorder({ durationMillis = 1200, uri = 'file:///attempt.m4a' } = {}) {
  const state = { isRecording: false, durationMillis };
  const recorder = {
    uri,
    state,
    getStatus: jest.fn(() => ({ ...state })),
    prepareToRecordAsync: jest.fn(async () => {}),
    record: jest.fn(() => { state.isRecording = true; }),
    stop: jest.fn(async () => { state.isRecording = false; })
  };
  useAudioRecorder.mockReturnValue(recorder);
  useAudioRecorderState.mockImplementation(() => ({ ...state }));
  return recorder;
}
