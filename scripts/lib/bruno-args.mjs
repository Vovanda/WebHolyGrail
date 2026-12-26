import { basename } from 'node:path';

/**
 * Чистая сборка аргументов для `bru run` с защитой `prod-readonly` (ADR-008).
 *
 * Окружение `prod-readonly` никогда не должно запускать пишущие сценарии
 * `03-scenarios/` или запросы без тега `readonly`: предохранитель стоит на
 * уровне раннера, а не на памяти оператора.
 */

const VALUE_FLAGS = new Set([
  '--env',
  '--env-file',
  '--global-env',
  '--tags',
  '--exclude-tags',
  '--env-var',
  '--global-env-var',
  '--output',
  '-o',
  '--format',
  '-f',
  '--reporter-json',
  '--reporter-junit',
  '--reporter-html',
  '--cacert',
  '--sandbox',
  '--delay',
  '--csv-file-path',
  '--json-file-path',
  '--iteration-count',
  '--workspace-path',
  '--secrets-env-file',
  '--client-cert-config',
]);

function normalizeEnvName(value) {
  return basename(value.replace(/\\/g, '/'))
    .replace(/\.bru$/i, '')
    .toLowerCase();
}

function collectFlags(argv) {
  const values = new Map();
  const positionals = [];

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '--') continue;

    const eqIdx = token.indexOf('=');
    if (token.startsWith('-') && eqIdx > 0) {
      const name = token.slice(0, eqIdx);
      const val = token.slice(eqIdx + 1);
      if (!val) {
        throw new Error(`Флаг "${name}" передан без значения.`);
      }
      const list = values.get(name) ?? [];
      list.push(val);
      values.set(name, list);
      continue;
    }

    if (VALUE_FLAGS.has(token)) {
      const next = argv[i + 1];
      if (!next || next === '--' || next.startsWith('-')) {
        throw new Error(`Флаг "${token}" требует явного значения.`);
      }
      const list = values.get(token) ?? [];
      list.push(next);
      values.set(token, list);
      i += 1;
      continue;
    }

    if (!token.startsWith('-')) {
      positionals.push(token);
    }
  }

  return { values, positionals };
}

/**
 * Формирует аргументы `bru run ...` для запуска из `tests/api/`.
 * Вырезает standalone-разделитель `--` от `pnpm run ... -- ...` и жёстко
 * защищает режим `prod-readonly` от любых пишущих или обходных флагов.
 *
 * @param {readonly string[]} rawArgv
 * @returns {{ env: string, args: string[] }}
 */
export function buildBrunoArgs(rawArgv) {
  // pnpm передаёт литерал "--" перед пользовательскими аргументами; без очистки
  // yargs внутри bru перестаёт разбирать все флаги после него.
  const argv = rawArgv.filter((token) => token !== '--');
  const { values, positionals } = collectFlags(argv);

  const envValues = values.get('--env') ?? [];
  if (envValues.length > 1) {
    throw new Error(`Повторный флаг --env запрещён (${envValues.join(', ')}).`);
  }

  const envFileValues = values.get('--env-file') ?? [];
  const globalEnvValues = values.get('--global-env') ?? [];
  const tagValues = values.get('--tags') ?? [];
  const excludeTagValues = values.get('--exclude-tags') ?? [];

  const env = envValues[0] ?? 'local';
  const normalizedEnv = normalizeEnvName(env);
  const envFileTargetsProd = envFileValues.some((v) => normalizeEnvName(v) === 'prod-readonly');
  const isProdReadonly = normalizedEnv === 'prod-readonly' || envFileTargetsProd;

  if (isProdReadonly) {
    if (envFileValues.length > 0) {
      throw new Error('prod-readonly запрещает переопределение окружения через --env-file.');
    }
    if (globalEnvValues.length > 0) {
      throw new Error('prod-readonly запрещает --global-env.');
    }
    if (excludeTagValues.length > 0) {
      throw new Error('prod-readonly запрещает --exclude-tags (защита от ложнозелёного прогона).');
    }
    const forbidden = positionals.find((token) => /(^|[\\/])03-scenarios([\\/]|$)/i.test(token));
    if (forbidden) {
      throw new Error(
        `prod-readonly запрещает запуск пишущих сценариев ("${forbidden}"). Разрешены только read-only проверки с тегом readonly.`,
      );
    }
    if (tagValues.length > 1) {
      throw new Error('prod-readonly запрещает несколько флагов --tags.');
    }
    if (tagValues.length === 1 && tagValues[0] !== 'readonly') {
      throw new Error(
        `prod-readonly разрешает только --tags readonly (передано: "${tagValues[0]}").`,
      );
    }
  }

  const args = ['run'];
  if (!argv.includes('-r')) {
    args.push('-r');
  }
  if (envValues.length === 0 && envFileValues.length === 0) {
    args.push('--env', env);
  }
  if (isProdReadonly && tagValues.length === 0) {
    args.push('--tags', 'readonly');
  }

  args.push(...argv);
  return { env: isProdReadonly ? 'prod-readonly' : env, args };
}
