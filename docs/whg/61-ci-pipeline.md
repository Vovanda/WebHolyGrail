# PR CI и автоматические стражи (`.github/workflows/ci.yml`)

Конвейер PR CI реализует многослойную стратегию [ADR-008](../adr/008-testing-strategy.md): каждый класс дефектов ловится самым быстрым слоем до переноса в `dev` и `trunk`.

## Структура джобов

1. **`changes` (scope-гейт):** вызывает `scripts/ci-scope.mjs` против `origin/<base_ref>...HEAD`. Если PR меняет только документацию (`docs/`, `*.md`, `.agents/`, `design/`, `.vscode/`, `LICENSE`), тяжёлые шаги пропускаются и PR завершается за ~1 минуту.
2. **`typecheck-test` (единственный обязательный чек для rulesets и `promote.yml`):**
   - Всегда (включая docs-only PR): `gitleaks` (открытый CLI v8.24.2 с проверкой SHA256 по `.gitleaks.toml`), `prettier --check` по изменённым файлам PR, `scripts/zones.mjs --check`, `scripts/template-drift.mjs`.
   - При изменении кода: генерация артефактов Payload (`generate:types` + `generate:importmap`), `check:schema`, `tsc --noEmit` (`pnpm -r lint`), `vitest --coverage` (с R10-fallback на `pnpm -r test`, если `@vitest/coverage-v8` не установлен в инстансе).
3. **`build-api-e2e` (при изменении кода; не добавляется в `required_status_checks`, чтобы docs-only PR проходили `promote.yml`):**
   - Production-сборка `pnpm --filter client run build`.
   - На репозитории с `seed:qa` (upstream): `pnpm qa:prepare` поверх локальной SQLite без MinIO, подъём `cms :3001` и `client :3000` (`next start`), полный прогон **Bruno** (`pnpm test:api:ci`: 31 запрос `01-smoke` + `02-security` + `03-scenarios`), **Playwright** `qa-stand.spec.ts` (матрица `390/820/1440px` × `light/dark` на **Chromium + WebKit**, 0 ошибок консоли и горизонтального скролла), `observability.spec.ts` и `side-panel.spec.ts`.
   - В downstream-инстансах, где `seed:qa` нет (зона `skip`), `build-api-e2e` всё равно проверяет `next build` и мягко пропускает QA-стенд (R10).

## Локальный запуск аналогичных проверок

```bash
# Форматирование и зоны
pnpm exec prettier --check "contracts/src/**/*.{ts,tsx}" "src/cms/src/**/*.{ts,tsx}" "src/client/src/**/*.{ts,tsx}" "scripts/**/*.{mjs,js}"
node scripts/zones.mjs --check

# Покрытие unit-тестов
pnpm -r test -- --coverage --coverage.reporter=text-summary

# Матрица 3 ширины × 2 темы на QA-стенде
QA_STAND=1 pnpm --filter client exec playwright test playwright/qa-stand.spec.ts
```
