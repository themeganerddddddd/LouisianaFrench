#!/usr/bin/env node
'use strict';

// Fails when the production export (`npm run build` -> dist/) contains the E2E fake account client.
// Usage: node scripts/release/check-export.js [dist]

const fs = require('node:fs');
const path = require('node:path');

const ROOT = process.cwd();
const FAKE = path.join(ROOT, 'src', 'test', 'fakeAccountClient.ts');

function readMarker() {
  const found = fs.readFileSync(FAKE, 'utf8').match(/FAKE_ACCOUNT_MARKER = '([^']+)'/);
  if (!found) throw new Error(`no FAKE_ACCOUNT_MARKER in ${path.relative(ROOT, FAKE)}`);
  return found[1];
}

function listFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? listFiles(full) : [full];
  });
}

// Hermes bytecode keeps string literals as plain bytes, so a byte search covers .js and .hbc bundles.
function checkExport(dist, marker = readMarker()) {
  if (!fs.existsSync(dist)) return { ok: false, lines: [`no export at ${dist}; run npm run build first`] };
  const files = listFiles(dist);
  const bundles = files.filter((file) => /\.(js|hbc)$/.test(file));
  if (bundles.length === 0) return { ok: false, lines: [`no .js or .hbc bundles under ${dist}`] };
  const hits = files.filter((file) => fs.readFileSync(file).includes(marker));
  const lines = [`scanned ${files.length} files (${bundles.length} bundles) under ${dist}`];
  if (hits.length === 0) return { ok: true, lines: [...lines, 'ok: no E2E fake account client in the export'] };
  return { ok: false, lines: [...lines, 'E2E fake account client found in:', ...hits.map((file) => `  ${path.relative(ROOT, file)}`)] };
}

if (require.main === module) {
  const { ok, lines } = checkExport(path.resolve(process.argv[2] || path.join(ROOT, 'dist')));
  (ok ? console.log : console.error)(lines.join('\n'));
  process.exitCode = ok ? 0 : 1;
}

module.exports = { checkExport, readMarker };
