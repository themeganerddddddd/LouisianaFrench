/**
 * @jest-environment node
 */
// Jest here cannot load .mjs, so the generator runs in a child Node process.
const { spawnSync } = require('node:child_process');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { pathToFileURL } = require('node:url');

const root = join(require.resolve('../sync-agents.mjs'), '../../..');

function generated() {
  const url = pathToFileURL(require.resolve('../sync-agents.mjs')).href;
  const code = `const { cursorAgents } = await import(${JSON.stringify(url)});
process.stdout.write(JSON.stringify(cursorAgents(${JSON.stringify(root)})));`;
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8' });
  if (result.status !== 0) throw new Error(result.stderr);
  return JSON.parse(result.stdout);
}

describe('sync-agents', () => {
  it.each(Object.entries(generated()))('%s matches its .opencode/agents source (run npm run agents:sync)', (path, content) => {
    expect(readFileSync(join(root, path), 'utf8')).toBe(content);
  });
});
