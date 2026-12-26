'use client';

import { useEffect, useState } from 'react';

import type { TelemetryPruneReport, TelemetryRetentionConfig } from 'contracts';

import { formatBytes } from './observability-format';

/**
 * Форма политики хранения телеметрии и внешних панелей для `/admin/observability`.
 *
 * @remarks
 * Вынесена в отдельный компонент, чтобы фильтрация журнала не затирала
 * несохранённый ввод администратора. Кнопки пресетов держат тач-цель 40px,
 * а подтверждение очистки отменяется по `Escape` (без `window.confirm`).
 */

const RAW_PRESETS = [7, 30, 90, 365] as const;
const DAILY_PRESETS = [90, 365, 730] as const;

const cardStyle: React.CSSProperties = {
  background: 'var(--theme-elevation-50)',
  border: '1px solid var(--theme-elevation-150)',
  borderRadius: 6,
  padding: 16,
  display: 'flex',
  flexDirection: 'column',
  gap: 10,
};

const btnStyle: React.CSSProperties = {
  minHeight: 40,
  padding: '0 14px',
  borderRadius: 4,
  border: '1px solid var(--theme-elevation-250)',
  background: 'var(--theme-elevation-0)',
  color: 'var(--theme-text)',
  cursor: 'pointer',
  font: 'inherit',
  fontWeight: 500,
};

const activeBtnStyle: React.CSSProperties = {
  ...btnStyle,
  background: 'var(--theme-text)',
  color: 'var(--theme-elevation-0)',
  borderColor: 'var(--theme-text)',
};

const inputStyle: React.CSSProperties = {
  minHeight: 40,
  padding: '0 10px',
  borderRadius: 4,
  border: '1px solid var(--theme-elevation-250)',
  background: 'var(--theme-elevation-0)',
  color: 'var(--theme-text)',
  font: 'inherit',
};

export function ObservabilityRetentionForm({
  config,
  isAdmin,
  onUpdated,
}: {
  readonly config: TelemetryRetentionConfig | null;
  readonly isAdmin: boolean;
  readonly onUpdated: () => Promise<void>;
}) {
  const [rawDays, setRawDays] = useState(config?.rawRetentionDays ?? 30);
  const [dailyDays, setDailyDays] = useState(config?.dailyRetentionDays ?? 365);
  const [maxDbMb, setMaxDbMb] = useState(config?.maxDbMb ?? 200);
  const [vlogsUrl, setVlogsUrl] = useState(config?.victorialogsUrl ?? '');
  const [umamiUrl, setUmamiUrl] = useState(config?.umamiUrl ?? '');
  const [savingConfig, setSavingConfig] = useState(false);
  const [configNotice, setConfigNotice] = useState<string | null>(null);

  const [confirmPrune, setConfirmPrune] = useState(false);
  const [pruning, setPruning] = useState(false);
  const [pruneNotice, setPruneNotice] = useState<string | null>(null);

  // Синхронизируем форму только при изменении сохранённых значений конфига на сервере.
  const configKey = config
    ? `${config.rawRetentionDays}|${config.dailyRetentionDays}|${config.maxDbMb}|${config.victorialogsUrl}|${config.umamiUrl}`
    : '';

  useEffect(() => {
    if (!config) return;
    setRawDays(config.rawRetentionDays);
    setDailyDays(config.dailyRetentionDays);
    setMaxDbMb(config.maxDbMb);
    setVlogsUrl(config.victorialogsUrl);
    setUmamiUrl(config.umamiUrl);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [configKey]);

  useEffect(() => {
    if (!confirmPrune) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setConfirmPrune(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmPrune]);

  async function saveConfig(e: React.FormEvent) {
    e.preventDefault();
    if (!isAdmin) return;
    setSavingConfig(true);
    setConfigNotice(null);
    try {
      const res = await fetch('/api/observability/config', {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          rawRetentionDays: Number(rawDays),
          dailyRetentionDays: Number(dailyDays),
          maxDbMb: Number(maxDbMb),
          victorialogsUrl: vlogsUrl.trim(),
          umamiUrl: umamiUrl.trim(),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setConfigNotice(`Ошибка: ${data.error ?? res.status}`);
        return;
      }
      setConfigNotice('Настройки хранения сохранены.');
      await onUpdated();
    } catch {
      setConfigNotice('Не удалось сохранить настройки.');
    } finally {
      setSavingConfig(false);
    }
  }

  async function runPrune() {
    if (!isAdmin) return;
    setPruning(true);
    setPruneNotice(null);
    try {
      const res = await fetch('/api/observability/prune', {
        method: 'POST',
        credentials: 'include',
      });
      const data = (await res.json().catch(() => ({}))) as {
        report?: TelemetryPruneReport;
        error?: string;
      };
      if (!res.ok || !data.report) {
        setPruneNotice(`Ошибка очистки: ${data.error ?? res.status}`);
        return;
      }
      const r = data.report;
      setPruneNotice(
        `Очистка выполнена: удалено сырых ${r.deletedRawByAge + r.deletedRawBySize}, суточных ${r.deletedDailyByAge}. Размер: ${formatBytes(r.dbBytesAfter)}.`,
      );
      setConfirmPrune(false);
      await onUpdated();
    } catch {
      setPruneNotice('Не удалось выполнить очистку.');
    } finally {
      setPruning(false);
    }
  }

  return (
    <section style={cardStyle} aria-label="Настройки хранения телеметрии">
      <h2 style={{ margin: 0, fontSize: 16 }}>Политика хранения и внешние панели</h2>
      <p style={{ margin: 0, fontSize: 13, opacity: 0.75 }}>
        Сырые логи автоматически удаляются старше выбранного срока и при превышении лимита МБ, а
        суточные агрегаты сохраняются на длинный период для срезов 90 дней и 1 год.
      </p>

      <form
        onSubmit={(e) => void saveConfig(e)}
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(220px, 100%), 1fr))',
          gap: 14,
          alignItems: 'end',
        }}
      >
        <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13 }}>
          <span>Хранение сырых логов (дней, 1–730)</span>
          <input
            type="number"
            min={1}
            max={730}
            disabled={!isAdmin}
            value={rawDays}
            onChange={(e) => setRawDays(Number(e.target.value))}
            style={inputStyle}
          />
          {isAdmin && (
            <span style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {RAW_PRESETS.map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setRawDays(d)}
                  style={{ ...btnStyle, minHeight: 40, padding: '0 10px', fontSize: 12 }}
                >
                  {d}д
                </button>
              ))}
            </span>
          )}
        </label>

        <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13 }}>
          <span>Хранение суточных агрегатов (дней, 7–1825)</span>
          <input
            type="number"
            min={7}
            max={1825}
            disabled={!isAdmin}
            value={dailyDays}
            onChange={(e) => setDailyDays(Number(e.target.value))}
            style={inputStyle}
          />
          {isAdmin && (
            <span style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {DAILY_PRESETS.map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDailyDays(d)}
                  style={{ ...btnStyle, minHeight: 40, padding: '0 10px', fontSize: 12 }}
                >
                  {d}д
                </button>
              ))}
            </span>
          )}
        </label>

        <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13 }}>
          <span>Лимит базы telemetry.db (МБ, 10–2048)</span>
          <input
            type="number"
            min={10}
            max={2048}
            disabled={!isAdmin}
            value={maxDbMb}
            onChange={(e) => setMaxDbMb(Number(e.target.value))}
            style={inputStyle}
          />
        </label>

        <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13 }}>
          <span>URL VictoriaLogs (опционально)</span>
          <input
            type="url"
            placeholder="https://logs.example.ru"
            disabled={!isAdmin}
            value={vlogsUrl}
            onChange={(e) => setVlogsUrl(e.target.value)}
            style={inputStyle}
          />
        </label>

        <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13 }}>
          <span>URL Umami (опционально)</span>
          <input
            type="url"
            placeholder="https://stats.example.ru"
            disabled={!isAdmin}
            value={umamiUrl}
            onChange={(e) => setUmamiUrl(e.target.value)}
            style={inputStyle}
          />
        </label>

        {isAdmin && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <button type="submit" disabled={savingConfig} style={activeBtnStyle}>
              {savingConfig ? 'Сохранение...' : 'Сохранить политику'}
            </button>

            {!confirmPrune ? (
              <button
                type="button"
                onClick={() => setConfirmPrune(true)}
                disabled={pruning}
                style={btnStyle}
              >
                Очистить сейчас
              </button>
            ) : (
              <span style={{ display: 'inline-flex', gap: 6 }}>
                <button
                  type="button"
                  onClick={() => void runPrune()}
                  disabled={pruning}
                  style={{
                    ...btnStyle,
                    borderColor: 'var(--theme-error-500, #dc2626)',
                    color: 'var(--theme-error-500, #dc2626)',
                  }}
                >
                  {pruning ? 'Очистка...' : 'Подтвердить очистку'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmPrune(false)}
                  disabled={pruning}
                  style={btnStyle}
                >
                  Отмена
                </button>
              </span>
            )}
          </div>
        )}
      </form>

      {!isAdmin && (
        <p style={{ margin: 0, fontSize: 12, opacity: 0.7 }}>
          Изменять политику хранения и запускать очистку может только администратор.
        </p>
      )}
      {configNotice && (
        <p role="status" style={{ margin: 0, fontSize: 13 }}>
          {configNotice}
        </p>
      )}
      {pruneNotice && (
        <p role="status" style={{ margin: 0, fontSize: 13 }}>
          {pruneNotice}
        </p>
      )}
    </section>
  );
}
