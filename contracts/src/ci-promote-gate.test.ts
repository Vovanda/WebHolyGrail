import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';

import { afterAll, describe, expect, it } from 'vitest';

/**
 * Скрипты гейтов переноса (scripts/wait-for-checks.sh и check-signatures.sh).
 *
 * @remarks
 * Скрипты - барьер, на котором держится fast-forward в защищённые ветки:
 * проверка подписи головы и обязательных чеков. Тест гоняет их на живом
 * git-репозитории (bare origin, ветки dev/feat) с подписанными и
 * неподписанными коммитами - в том числе с большим сообщением, на котором
 * пайп `cat-file | grep -q` давал ложный «без подписи» (SIGPIPE + pipefail).
 * `gh` подменяется фейковым скриптом в PATH: он отдаёт правила ветки и
 * check-runs, поэтому wait-for-checks проверяется целиком, без сети.
 */
const SCRIPTS = resolve(__dirname, '../../scripts');
const WAIT = resolve(SCRIPTS, 'wait-for-checks.sh');
const SIGN = resolve(SCRIPTS, 'check-signatures.sh');

const dir = mkdtempSync(resolve(tmpdir(), 'ci-gate-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

/** Один эфемерный ключ подписи на прогон: генерируется до тестов, если есть ssh-keygen. */
const keyBase = resolve(dir, 'signing-key');
const hasKeygen =
  spawnSync('ssh-keygen', ['-V'], { encoding: 'utf8' }).status !== null &&
  spawnSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-f', keyBase], {
    encoding: 'utf8',
  }).status === 0;
// Скрипты гейтов живут в template-репо (зона skip); в дочерних инстансах без
// них тесты пропускаются, как и promote/signatures в ci-workflows.test.ts.
const canTestSign = hasKeygen && existsSync(SIGN);
const canTestWait = hasKeygen && existsSync(WAIT);

const git = (cwd: string, ...args: string[]): string =>
  execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

/** Свежий репо с bare origin, base на dev и веткой feat с одним коммитом. */
const setup = (name: string, { signed, big }: { signed: boolean; big?: boolean }) => {
  const root = resolve(dir, name);
  const repo = resolve(root, 'repo');
  const bare = resolve(root, 'origin.git');
  execFileSync('git', ['init', '-q', '-b', 'dev', repo]);
  execFileSync('git', ['init', '-q', '--bare', bare]);
  git(repo, 'config', 'user.email', 'test@example.com');
  git(repo, 'config', 'user.name', 'Test');
  git(repo, 'config', 'gpg.format', 'ssh');
  git(repo, 'config', 'user.signingkey', `${keyBase}.pub`);
  git(repo, 'remote', 'add', 'origin', bare);

  writeFileSync(resolve(repo, 'a.txt'), 'base\n');
  git(repo, 'add', 'a.txt');
  git(repo, 'commit', '-q', '-m', 'base');
  const base = git(repo, 'rev-parse', 'HEAD').trim();

  git(repo, 'checkout', '-q', '-b', 'feat');
  writeFileSync(resolve(repo, 'b.txt'), 'feature\n');
  git(repo, 'add', 'b.txt');
  const msgFile = resolve(root, 'msg.txt');
  writeFileSync(msgFile, big ? 'x'.repeat(300_000) : 'feature commit');
  // Глобальный commit.gpgsign=true подписал бы и «неподписанный» коммит.
  if (signed) git(repo, 'commit', '-q', '-S', '-F', msgFile);
  else git(repo, '-c', 'commit.gpgsign=false', 'commit', '-q', '-F', msgFile);
  const head = git(repo, 'rev-parse', 'HEAD').trim();

  git(repo, 'push', '-q', 'origin', 'dev', 'feat');
  return { repo, bare, base, head };
};

/** Фейковый gh: правила ветки (имя чека как ответ --jq) и check-runs (JSON для jq). */
const fakeGh = (root: string, checkConclusion: string): string => {
  const bin = resolve(root, 'bin');
  execFileSync('mkdir', ['-p', bin]);
  const script = `#!/usr/bin/env bash
args="$*"
if [[ "$args" == *"rules/branches/"* ]]; then
  echo 'typecheck-test'
elif [[ "$args" == *"check-runs"* ]]; then
  echo '{"check_runs":[{"name":"typecheck-test","status":"completed","conclusion":"${checkConclusion}"}]}'
else
  echo "fake gh: unhandled $args" >&2
  exit 1
fi
`;
  writeFileSync(resolve(bin, 'gh'), script, { mode: 0o755 });
  return bin;
};

const run = (script: string, args: string[], cwd: string, path?: string) =>
  spawnSync('bash', [script, ...args], {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, PATH: path ? `${path}:${process.env.PATH}` : process.env.PATH },
  });

describe('check-signatures.sh: подпись дошедшего коммита', () => {
  it.skipIf(!canTestSign)(
    'подписанный коммит с большим сообщением проходит без ложного SIGPIPE',
    () => {
      const { repo, base } = setup('sign-ok', { signed: true, big: true });
      const r = run(SIGN, ['feat', base], repo);
      expect(r.stderr).toBe('');
      expect(r.status).toBe(0);
      expect(r.stdout).toContain('сохраняет подпись');
    },
  );

  it.skipIf(!canTestSign)('неподписанный коммит ловится с именем коммита', () => {
    const { repo, base, head } = setup('sign-bad', { signed: false });
    const r = run(SIGN, ['feat', base], repo);
    expect(r.status).toBe(1);
    expect(r.stdout).toContain(head.slice(0, 7));
    expect(r.stdout).toContain('без подписи');
  });
});

describe('wait-for-checks.sh: гейт переноса', () => {
  it.skipIf(!canTestWait)('подписанная голова с зелёным обязательным чеком пропускается', () => {
    const { repo, root } = {
      ...setup('wait-ok', { signed: true, big: true }),
      root: resolve(dir, 'wait-ok'),
    };
    const bin = fakeGh(root, 'success');
    const r = run(WAIT, ['owner/repo', 'dev', 'feat', '1'], repo, bin);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain('несёт подпись');
  });

  it.skipIf(!canTestWait)('неподписанная голова останавливает перенос до чеков', () => {
    const root = resolve(dir, 'wait-unsigned');
    const { repo } = setup('wait-unsigned', { signed: false });
    const bin = fakeGh(root, 'success');
    const r = run(WAIT, ['owner/repo', 'dev', 'feat', '1'], repo, bin);
    expect(r.status).toBe(1);
    expect(r.stdout + r.stderr).toContain('не несёт подписи');
  });

  it.skipIf(!canTestWait)('красный обязательный чек останавливает перенос', () => {
    const root = resolve(dir, 'wait-red');
    const { repo } = setup('wait-red', { signed: true });
    const bin = fakeGh(root, 'failure');
    const r = run(WAIT, ['owner/repo', 'dev', 'feat', '1'], repo, bin);
    expect(r.status).toBe(1);
    expect(r.stdout + r.stderr).toContain('не прошёл');
  });
});
