#!/usr/bin/env node
/**
 * Writes .cursor/agents/*.md from .opencode/agents/*.md: same prompt body, Cursor frontmatter.
 *
 * Usage: npm run agents:sync
 * A jest test fails when the Cursor files are out of date.
 */

import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { readText, repoRoot, runReport } from './lib/repo.mjs';

const CURSOR = {
  'coding-specialist': {
    description: 'Implement one bounded repository slice test-first with its tests. Use when a validated plan is ready and a single vertical slice should be coded.',
    model: 'composer-2.5',
    readonly: false
  },
  explore: {
    description: 'Read-only reconnaissance of repository structure, behavior, and authority with cited evidence. Use for locating code, tracing modules, or answering codebase questions.',
    model: 'composer-2.5-fast',
    readonly: true
  },
  general: {
    description: 'Execute bounded repository work when no narrower specialist owns it: git and gh operations, small fixes, verification.',
    model: 'composer-2.5-fast',
    readonly: false
  }
};

const GENERATED = '<!-- Generated from .opencode/agents by `npm run agents:sync`. Edit the source, not this file. -->';

function body(markdown) {
  const match = /^---\n[\s\S]*?\n---\n/.exec(markdown);
  if (!match) throw new Error('OpenCode agent file has no frontmatter');
  return markdown.slice(match[0].length).replace(/^\n+/, '');
}

/** Returns { '.cursor/agents/<name>.md': content } for every agent in CURSOR. */
export function cursorAgents(root = repoRoot()) {
  return Object.fromEntries(Object.entries(CURSOR).map(([name, fm]) => {
    const source = readText(join(root, '.opencode/agents', `${name}.md`));
    const header = ['---', `name: ${name}`, `description: ${JSON.stringify(fm.description)}`, `model: ${fm.model}`, `readonly: ${fm.readonly}`, '---'];
    return [`.cursor/agents/${name}.md`, `${header.join('\n')}\n\n${GENERATED}\n\n${body(source)}`];
  }));
}

runReport(import.meta.url, () => {
  const root = repoRoot();
  const files = cursorAgents(root);
  for (const [path, content] of Object.entries(files)) writeFileSync(join(root, path), content);
  return { ok: true, lines: Object.keys(files).map((path) => `wrote ${path}`) };
});
