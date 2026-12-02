// Shared Jest setup.
//
// Mocks native dependencies so module and rendered tests can run in the Jest
// environment without touching production code. Add further isolation here
// only as new tests require it.

// react-native's index loads each component on first access. On a cold
// transform cache TextInput and Modal take seconds to compile, which landed in
// the first test that rendered them and pushed it past the 5 s test timeout on
// CI. Setup files run outside any test timeout.
void require('react-native').TextInput;
void require('react-native').Modal;

// A shell that exports these would give Home a live Supabase client, possibly
// production, or switch the connector to the fake account client.
for (const name of Object.keys(process.env)) {
  if (name.startsWith('EXPO_PUBLIC_SUPABASE_') || name === 'EXPO_PUBLIC_E2E') delete process.env[name];
}

// App code catches network errors, so a thrown error alone would not fail the
// test. Record each attempt and fail the test after it ends. afterAll catches a
// call that lands after the last afterEach. A call after this file's afterAll is
// not caught, and one that lands after a test's afterEach is blamed on the next test.
const networkAttempts = [];
function blockNetwork(attempt) {
  networkAttempts.push(attempt);
  return new Error(`Jest blocks the network: ${attempt}. Mock the seam that makes this call.`);
}
function failOnNetworkAttempts() {
  const attempts = networkAttempts.splice(0);
  if (attempts.length) {
    throw new Error(`This test tried to reach the network: ${attempts.join(', ')}. Mock the seam that makes the call.`);
  }
}
global.fetch = async (input) => {
  throw blockNetwork(`fetch ${input?.url ?? input}`);
};
// Has the surface a client calls, so the attempt is recorded in open, not lost to a TypeError.
global.XMLHttpRequest = class {
  static UNSENT = 0;
  static OPENED = 1;
  static HEADERS_RECEIVED = 2;
  static LOADING = 3;
  static DONE = 4;
  readyState = 0;
  open(method, url) {
    throw blockNetwork(`XMLHttpRequest ${method} ${url}`);
  }
  send() {
    throw blockNetwork('XMLHttpRequest send');
  }
  setRequestHeader() {}
  overrideMimeType() {}
  addEventListener() {}
  removeEventListener() {}
  abort() {}
  getResponseHeader() {
    return null;
  }
  getAllResponseHeaders() {
    return '';
  }
};
global.WebSocket = class {
  constructor(url) {
    throw blockNetwork(`WebSocket ${url}`);
  }
};
afterEach(failOnNetworkAttempts);
afterAll(failOnNetworkAttempts);

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

jest.mock('react-native-safe-area-context', () =>
  require('react-native-safe-area-context/jest/mock').default
);

// Models expo-audio on iOS and Android: remove() only unregisters the player
// and does not stop it; pause() and release() stop it; release() does not
// unregister it; any call after release() throws.
function mockAudioPlayer() {
  const player = { playing: false, registered: true, released: false };
  const call = (fn) =>
    jest.fn(() => {
      if (player.released) throw new Error('Audio player was already released');
      fn();
    });
  player.play = call(() => { player.playing = true; });
  player.pause = call(() => { player.playing = false; });
  player.remove = call(() => { player.registered = false; });
  player.release = jest.fn(() => {
    player.playing = false;
    player.released = true;
  });
  return player;
}

jest.mock('expo-audio', () => ({
  RecordingPresets: { HIGH_QUALITY: {} },
  getRecordingPermissionsAsync: jest.fn(async () => ({ granted: true })),
  requestRecordingPermissionsAsync: jest.fn(async () => ({ granted: true })),
  setAudioModeAsync: jest.fn(async () => {}),
  createAudioPlayer: jest.fn(() => mockAudioPlayer()),
  // Like the real hook, one recorder per mounted screen.
  useAudioRecorder: jest.fn(() => require('react').useMemo(() => ({
    getStatus: jest.fn(() => ({ isRecording: false, durationMillis: 0 })),
    prepareToRecordAsync: jest.fn(async () => {}),
    record: jest.fn(),
    stop: jest.fn(async () => {}),
    uri: null,
    isRecording: false
  }), [])),
  useAudioRecorderState: jest.fn(() => ({
    isRecording: false,
    durationMillis: 0
  }))
}));

jest.mock('react-native-gesture-handler', () => {
  const React = require('react');
  const { View } = require('react-native');

  return {
    GestureHandlerRootView: ({ children, ...props }) =>
      React.createElement(View, props, children),
    Swipeable: View,
    DrawerLayout: View,
    State: {},
    PanGestureHandler: View,
    BaseButton: View,
    RectButton: View,
    BorderlessButton: View,
    FlatList: View,
    gestureHandlerRootHOC: (component) => component,
    Directions: {}
  };
});

// SDK 58 vector-icon font loading goes through expo-asset; keep icons renderable
// in Jest without registering real font modules.
jest.mock('@expo/vector-icons', () => {
  const React = require('react');
  const { Text } = require('react-native');
  const Icon = ({ name, testID, ...props }) =>
    React.createElement(Text, { testID, accessibilityLabel: name, ...props }, name);
  return new Proxy(
    {},
    {
      get: (_target, prop) => {
        if (prop === '__esModule') return true;
        if (prop === 'default') return Icon;
        return Icon;
      }
    }
  );
});
