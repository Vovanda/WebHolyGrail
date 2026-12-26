#!/usr/bin/env node
/**
 * CLI scope-гейта для GitHub Actions: читает `git diff --name-only <base>...HEAD`
 * и печатает `code=true|false` и `docs_only=true|false`.
 */
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';

import { classifyChanges } from './lib/ci-scope.mjs';

const baseRef = process.argv[2] ?? '';
let files = [];

if (baseRef) {
  try {
    const out = execFileSync(
      'git',
      ['-c', 'core.quotepath=false', 'diff', '--name-only', '-z', `${baseRef}...HEAD`, '--'],
      { encoding: 'utf8' },
    );
    files = out.split('\0').filter(Boolean);
  } catch (err) {
    console.warn(`ci-scope: не удалось сравнить с ${baseRef}, включаю полный прогон:`, err.message);
    files = [];
  }
}

const result = classifyChanges(files);
console.log(
  `ci-scope: files=${files.length}, code=${result.code}, docs_only=${result.docsOnly}` +
    (result.matchedCodeFiles.length > 0
      ? ` (sample: ${result.matchedCodeFiles.slice(0, 5).join(', ')})`
      : ''),
);

const outFile = process.env['GITHUB_OUTPUT'];
if (outFile) {
  appendFileSync(outFile, `code=${result.code}\ndocs_only=${result.docsOnly}\n`, 'utf8');
}
