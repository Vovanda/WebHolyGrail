/**
 * Классификатор изменённых файлов для scope-гейта PR CI (ADR-008).
 *
 * Docs-only PR (только `docs/`, `*.md`, `.agents/`, `design/`, `.vscode/`, `LICENSE`)
 * завершается за ~1 минуту без тяжёлой сборки, Bruno и Playwright. Любой код,
 * скрипт, конфиг, зависимость или workflow запускает полный контур.
 */

const DOCS_ONLY_PATTERNS = [
  /^docs\//,
  /^\.agents\//,
  /^design\//,
  /^\.vscode\//,
  /(^|\/)[^/]+\.md$/i,
  /^LICENSE$/i,
];

function isDocOnlyPath(filePath) {
  const normalized = String(filePath).replace(/\\/g, '/').trim();
  if (!normalized) return true;
  return DOCS_ONLY_PATTERNS.some((re) => re.test(normalized));
}

/**
 * Определяет, затронут ли исполняемый код/конфигурация.
 * При пустом списке файлов безопасно возвращает `code: true`.
 *
 * @param {readonly string[]} changedFiles
 * @returns {{ code: boolean, docsOnly: boolean, matchedCodeFiles: string[] }}
 */
export function classifyChanges(changedFiles) {
  const cleaned = changedFiles.map((f) => String(f).trim()).filter(Boolean);
  if (cleaned.length === 0) {
    return { code: true, docsOnly: false, matchedCodeFiles: [] };
  }
  const matchedCodeFiles = cleaned.filter((file) => !isDocOnlyPath(file));
  const code = matchedCodeFiles.length > 0;
  return {
    code,
    docsOnly: !code,
    matchedCodeFiles,
  };
}
