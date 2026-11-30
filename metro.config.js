const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// Expo's dev env module require.contexts every root file starting with `.env`, but only parses
// `.env`, `.env.local`, `.env.development*` and `.env.production*`; any other (`.env.db.local`,
// `.env.preview`) would be bundled as JavaScript and fail. Keep those out of Metro's file map.
const otherEnvFiles = /[\\/]\.env\.(?!(?:local|development|production)(?:\.local)?$)[^\\/]*$/;
config.resolver.blockList = [].concat(config.resolver.blockList ?? [], otherEnvFiles);

module.exports = config;
