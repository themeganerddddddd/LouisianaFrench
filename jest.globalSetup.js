module.exports = async function globalSetup(_globalConfig, projectConfig) {
  process.env.TZ = 'America/Chicago';
  // Lets src/__tests__/jestNetworkGuard.test.js start a child Jest on the same transform cache.
  process.env.JEST_PARENT_CACHE_DIRECTORY = projectConfig.cacheDirectory;
};
