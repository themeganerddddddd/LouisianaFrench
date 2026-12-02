const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { checkExport, readMarker } = require('../check-export');
const { FAKE_ACCOUNT_MARKER } = require('../../../src/test/fakeAccountClient');

function exportWith(files) {
  const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'lf-export-'));
  for (const [name, body] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dist, name)), { recursive: true });
    fs.writeFileSync(path.join(dist, name), body);
  }
  return dist;
}

describe('production export check', () => {
  it('reads the marker the fake account client carries', () => {
    expect(readMarker()).toBe(FAKE_ACCOUNT_MARKER);
  });

  it('passes an export without the fake', () => {
    const dist = exportWith({ 'android/_expo/static/js/android/index.hbc': 'bundle', 'ios/metadata.json': '{}' });
    expect(checkExport(dist)).toEqual(expect.objectContaining({ ok: true }));
  });

  it('fails an export whose bundle carries the fake', () => {
    const dist = exportWith({ 'ios/_expo/static/js/ios/index.hbc': `\0\x01${FAKE_ACCOUNT_MARKER}\0` });
    const result = checkExport(dist);
    expect(result.ok).toBe(false);
    expect(result.lines.join('\n')).toContain('index.hbc');
  });

  it('fails when there is no export to scan', () => {
    expect(checkExport(path.join(os.tmpdir(), 'lf-export-missing')).ok).toBe(false);
    expect(checkExport(exportWith({ 'metadata.json': '{}' })).ok).toBe(false);
  });
});
