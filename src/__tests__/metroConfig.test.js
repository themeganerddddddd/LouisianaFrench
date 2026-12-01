const path = require('path');

const root = process.cwd();

function blocked(file) {
  const config = require(path.join(root, 'metro.config.js'));
  const list = [].concat(config.resolver.blockList ?? []);
  return list.some((pattern) => pattern.test(path.join(root, file)));
}

describe('Metro config', () => {
  it('keeps root env files Expo does not load out of the bundle', () => {
    const others = ['.env.db.local', '.env.preview', '.env.example'];
    expect(others.filter(blocked)).toEqual(others);
  });

  it('still lets Expo read its own env files and the app source', () => {
    const own = ['.env', '.env.local', '.env.development', '.env.development.local', '.env.production', '.env.production.local'];
    expect([...own, 'src/screens/HomeScreen.js', 'App.js'].filter(blocked)).toEqual([]);
  });
});
