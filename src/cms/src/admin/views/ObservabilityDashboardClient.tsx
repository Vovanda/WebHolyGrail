'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import {
  OBSERVABILITY_RANGES,
  type LogLevel,
  type LogStream,
  type ObservabilityEventsResponse,
  type ObservabilityRange,
  type ObservabilitySummaryResponse,
} from 'contracts';

import { ObservabilityRetentionForm } from './ObservabilityRetentionForm';
import {
  COMPONENT_LABELS,
  LEVEL_LABELS,
  RANGE_LABELS,
  RATING_LABELS,
  STREAM_LABELS,
  formatBytes,
  formatHealthStatus,
  formatMetricValue,
  formatShortTimestamp,
} from './observability-format';

/**
 * Клиентский интерфейс встроенного дашборда `/admin/observability` (ADR-009).
 *
 * @remarks
 * Стилизован только на штатных CSS-переменных темы Payload (`--theme-*`),
 * одинаково читается в светлой и тёмной темах и адаптируется от 360px.
 * Запросы сводки (`summary`) и журнала (`events`) разделены с `AbortController`,
 * чтобы фильтрация логов не перезапрашивала S3-здоровье и не сбрасывала форму.
 */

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

function toneColor(tone: 'ok' | 'warn' | 'error' | 'muted'): string {
  if (tone === 'ok') return 'var(--theme-success-500, #16a34a)';
  if (tone === 'warn') return 'var(--theme-warning-500, #d97706)';
  if (tone === 'error') return 'var(--theme-error-500, #dc2626)';
  return 'var(--theme-elevation-500)';
}

function ratingTone(rating: 'good' | 'needs-improvement' | 'poor'): 'ok' | 'warn' | 'error' {
  if (rating === 'good') return 'ok';
  if (rating === 'needs-improvement') return 'warn';
  return 'error';
}

function levelTone(level: LogLevel): 'error' | 'warn' | 'muted' {
  if (level === 'error') return 'error';
  if (level === 'warn') return 'warn';
  return 'muted';
}

function Badge({
  text,
  tone,
}: {
  readonly text: string;
  readonly tone: 'ok' | 'warn' | 'error' | 'muted';
}) {
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        padding: '2px 8px',
        borderRadius: 999,
        fontSize: 12,
        fontWeight: 600,
        border: `1px solid ${toneColor(tone)}`,
        color: toneColor(tone),
        whiteSpace: 'nowrap',
      }}
    >
      {text}
    </span>
  );
}

export function ObservabilityDashboardClient({ isAdmin }: { readonly isAdmin: boolean }) {
  const [range, setRange] = useState<ObservabilityRange>('7d');
  const [stream, setStream] = useState<LogStream | 'all'>('all');
  const [level, setLevel] = useState<LogLevel | 'all'>('all');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  const [summary, setSummary] = useState<ObservabilitySummaryResponse | null>(null);
  const [eventsData, setEventsData] = useState<ObservabilityEventsResponse | null>(null);
  const [loadingSummary, setLoadingSummary] = useState(true);
  const [loadingEvents, setLoadingEvents] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const summaryAbortRef = useRef<AbortController | null>(null);
  const eventsAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search.trim()), 250);
    return () => clearTimeout(t);
  }, [search]);

  const loadSummary = useCallback(async () => {
    summaryAbortRef.current?.abort();
    const ctrl = new AbortController();
    summaryAbortRef.current = ctrl;
    setLoadingSummary(true);
    setError(null);
    try {
      const res = await fetch(`/api/observability/summary?range=${encodeURIComponent(range)}`, {
        credentials: 'include',
        cache: 'no-store',
        signal: ctrl.signal,
      });
      if (!res.ok) {
        setError('Не удалось загрузить сводку телеметрии. Проверьте права доступа.');
        return;
      }
      const data = (await res.json()) as ObservabilitySummaryResponse;
      if (!ctrl.signal.aborted) setSummary(data);
    } catch (err) {
      if ((err as { name?: string })?.name !== 'AbortError') {
        setError('Сетевая ошибка при чтении сводки телеметрии.');
      }
    } finally {
      if (!ctrl.signal.aborted) setLoadingSummary(false);
    }
  }, [range]);

  const loadEvents = useCallback(async () => {
    eventsAbortRef.current?.abort();
    const ctrl = new AbortController();
    eventsAbortRef.current = ctrl;
    setLoadingEvents(true);
    try {
      const evParams = new URLSearchParams({
        range,
        stream,
        level,
        limit: '80',
      });
      if (debouncedSearch) evParams.set('q', debouncedSearch);

      const res = await fetch(`/api/observability/events?${evParams.toString()}`, {
        credentials: 'include',
        cache: 'no-store',
        signal: ctrl.signal,
      });
      if (!res.ok) return;
      const data = (await res.json()) as ObservabilityEventsResponse;
      if (!ctrl.signal.aborted) setEventsData(data);
    } catch {
      /* abort or transient network error */
    } finally {
      if (!ctrl.signal.aborted) setLoadingEvents(false);
    }
  }, [range, stream, level, debouncedSearch]);

  const refreshAll = useCallback(async () => {
    await Promise.all([loadSummary(), loadEvents()]);
  }, [loadSummary, loadEvents]);

  useEffect(() => {
    void loadSummary();
    return () => summaryAbortRef.current?.abort();
  }, [loadSummary]);

  useEffect(() => {
    void loadEvents();
    return () => eventsAbortRef.current?.abort();
  }, [loadEvents]);

  const visibleDays = summary?.dailySeries.slice(-60) ?? [];
  const maxDaily = Math.max(1, ...visibleDays.map((d) => d.total));
  const storagePct = summary
    ? Math.min(
        100,
        Math.round((summary.storage.dbBytes / (summary.storage.maxDbMb * 1024 * 1024)) * 100),
      )
    : 0;
  const loading = loadingSummary || loadingEvents;

  return (
    <div
      data-testid="observability-dashboard"
      style={{ padding: '24px 0 48px', display: 'flex', flexDirection: 'column', gap: 20 }}
    >
      {/* Шапка и переключение срезов */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 12,
        }}
      >
        <div>
          <h1 style={{ margin: 0 }}>Наблюдаемость и аналитика</h1>
          <p style={{ margin: '4px 0 0', opacity: 0.72 }}>
            Состояние сервисов, скорость загрузки (Web Vitals), воронка и логи трёх потоков.
          </p>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          <div
            role="group"
            aria-label="Срез периода"
            style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}
          >
            {OBSERVABILITY_RANGES.map((r) => (
              <button
                key={r}
                type="button"
                aria-pressed={range === r}
                data-range={r}
                onClick={() => setRange(r)}
                style={range === r ? activeBtnStyle : btnStyle}
              >
                {RANGE_LABELS[r]}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => void refreshAll()}
            disabled={loading}
            style={btnStyle}
          >
            {loading ? 'Обновление...' : 'Обновить'}
          </button>

          {summary?.config.victorialogsUrl && (
            <a
              href={summary.config.victorialogsUrl}
              target="_blank"
              rel="noopener noreferrer"
              style={{
                ...btnStyle,
                display: 'inline-flex',
                alignItems: 'center',
                textDecoration: 'none',
              }}
            >
              VictoriaLogs ↗
            </a>
          )}
          {summary?.config.umamiUrl && (
            <a
              href={summary.config.umamiUrl}
              target="_blank"
              rel="noopener noreferrer"
              style={{
                ...btnStyle,
                display: 'inline-flex',
                alignItems: 'center',
                textDecoration: 'none',
              }}
            >
              Umami ↗
            </a>
          )}
        </div>
      </div>

      {error && (
        <div
          role="alert"
          style={{
            ...cardStyle,
            borderColor: toneColor('error'),
            color: toneColor('error'),
          }}
        >
          {error}
        </div>
      )}

      {summary && (
        <>
          {/* Ряд 1: Здоровье компонентов + KPI + Хранилище */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(min(260px, 100%), 1fr))',
              gap: 16,
            }}
          >
            <section style={cardStyle} aria-label="Состояние компонентов">
              <div
                style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
              >
                <h2 style={{ margin: 0, fontSize: 16 }}>Здоровье CMS</h2>
                <Badge
                  text={
                    summary.health.status === 'ok'
                      ? 'В норме'
                      : summary.health.status === 'degraded'
                        ? 'Деградация'
                        : 'Авария'
                  }
                  tone={
                    summary.health.status === 'ok'
                      ? 'ok'
                      : summary.health.status === 'degraded'
                        ? 'warn'
                        : 'error'
                  }
                />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {Object.entries(summary.health.components).map(([key, check]) => {
                  const formatted = formatHealthStatus(check.status);
                  return (
                    <div
                      key={key}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 8,
                        fontSize: 13,
                      }}
                    >
                      <span>{COMPONENT_LABELS[key] ?? key}</span>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                        {check.durationMs > 0 && (
                          <span style={{ opacity: 0.65 }}>{check.durationMs} мс</span>
                        )}
                        <Badge text={formatted.label} tone={formatted.tone} />
                      </span>
                    </div>
                  );
                })}
              </div>
            </section>

            <section style={cardStyle} aria-label="Сводка событий">
              <h2 style={{ margin: 0, fontSize: 16 }}>
                События за {RANGE_LABELS[summary.range].toLowerCase()}
              </h2>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(3, 1fr)',
                  gap: 8,
                }}
              >
                <div>
                  <div style={{ fontSize: 24, fontWeight: 700 }}>{summary.totals.events}</div>
                  <div style={{ fontSize: 12, opacity: 0.7 }}>Всего</div>
                </div>
                <div>
                  <div
                    style={{
                      fontSize: 24,
                      fontWeight: 700,
                      color: summary.totals.errors > 0 ? toneColor('error') : 'inherit',
                    }}
                  >
                    {summary.totals.errors}
                  </div>
                  <div style={{ fontSize: 12, opacity: 0.7 }}>Ошибки</div>
                </div>
                <div>
                  <div
                    style={{
                      fontSize: 24,
                      fontWeight: 700,
                      color: summary.totals.warns > 0 ? toneColor('warn') : 'inherit',
                    }}
                  >
                    {summary.totals.warns}
                  </div>
                  <div style={{ fontSize: 12, opacity: 0.7 }}>Предупр.</div>
                </div>
              </div>
              <div
                style={{ display: 'flex', flexWrap: 'wrap', gap: 12, fontSize: 12, opacity: 0.8 }}
              >
                <span>client-ux: {summary.totals.byStream['client-ux']}</span>
                <span>client-ssr: {summary.totals.byStream['client-ssr']}</span>
                <span>cms: {summary.totals.byStream.cms}</span>
              </div>
            </section>

            <section style={cardStyle} aria-label="Хранилище телеметрии">
              <h2 style={{ margin: 0, fontSize: 16 }}>База телеметрии</h2>
              <div style={{ fontSize: 14 }}>
                <strong>{formatBytes(summary.storage.dbBytes)}</strong> из {summary.storage.maxDbMb}{' '}
                МБ ({storagePct}%)
              </div>
              <div
                style={{
                  height: 8,
                  borderRadius: 4,
                  background: 'var(--theme-elevation-150)',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    width: `${Math.max(2, storagePct)}%`,
                    height: '100%',
                    background: storagePct > 85 ? toneColor('error') : toneColor('ok'),
                  }}
                />
              </div>
              <div
                style={{
                  fontSize: 12,
                  opacity: 0.75,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 2,
                }}
              >
                <span>
                  Сырых записей: {summary.storage.rawCount} (срок: {summary.config.rawRetentionDays}{' '}
                  дн.)
                </span>
                <span>
                  Суточных агрегатов: {summary.storage.dailyCount} (срок:{' '}
                  {summary.config.dailyRetentionDays} дн.)
                </span>
              </div>
            </section>
          </div>

          {/* Ряд 2: График динамики по дням */}
          <section style={cardStyle} aria-label="Динамика событий по дням">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 style={{ margin: 0, fontSize: 16 }}>Динамика по дням</h2>
              <span style={{ fontSize: 12, opacity: 0.7 }}>
                {summary.dailySeries.length > 60
                  ? `Показаны последние 60 из ${summary.dailySeries.length} дней`
                  : `Дней с данными: ${summary.dailySeries.length}`}
              </span>
            </div>
            {visibleDays.length === 0 ? (
              <p style={{ margin: 0, opacity: 0.7, fontSize: 13 }}>
                За выбранный период данных ещё нет.
              </p>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'flex-end',
                    gap: 4,
                    minHeight: 110,
                    paddingTop: 12,
                  }}
                >
                  {visibleDays.map((point) => {
                    const totalH = Math.max(4, Math.round((point.total / maxDaily) * 88));
                    const errH =
                      point.errors > 0
                        ? Math.max(3, Math.round((point.errors / maxDaily) * 88))
                        : 0;
                    return (
                      <div
                        key={point.day}
                        title={`${point.day}: всего ${point.total}, ошибок ${point.errors}, предупр. ${point.warns}`}
                        style={{
                          flex: '1 0 10px',
                          maxWidth: 28,
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          gap: 4,
                        }}
                      >
                        <div
                          style={{
                            width: '100%',
                            height: totalH,
                            background: 'var(--theme-elevation-300)',
                            borderRadius: '3px 3px 0 0',
                            position: 'relative',
                            overflow: 'hidden',
                          }}
                        >
                          {errH > 0 && (
                            <div
                              style={{
                                position: 'absolute',
                                bottom: 0,
                                left: 0,
                                right: 0,
                                height: errH,
                                background: toneColor('error'),
                              }}
                            />
                          )}
                        </div>
                        <span style={{ fontSize: 10, opacity: 0.65 }}>{point.day.slice(5)}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </section>

          {/* Ряд 3: Core Web Vitals + Медленные маршруты */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(min(300px, 100%), 1fr))',
              gap: 16,
            }}
          >
            <section style={cardStyle} aria-label="Core Web Vitals">
              <h2 style={{ margin: 0, fontSize: 16 }}>Скорость сайта (Web Vitals)</h2>
              {summary.webVitals.length === 0 ? (
                <p style={{ margin: 0, opacity: 0.7, fontSize: 13 }}>
                  Метрики появятся после первых переходов посетителей на сайте.
                </p>
              ) : (
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                    <thead>
                      <tr
                        style={{
                          textAlign: 'left',
                          borderBottom: '1px solid var(--theme-elevation-150)',
                        }}
                      >
                        <th style={{ padding: '6px 8px 6px 0' }}>Метрика</th>
                        <th style={{ padding: 6 }}>Замеров</th>
                        <th style={{ padding: 6 }}>p50</th>
                        <th style={{ padding: 6 }}>p95</th>
                        <th style={{ padding: '6px 0 6px 6px' }}>Оценка</th>
                      </tr>
                    </thead>
                    <tbody>
                      {summary.webVitals.map((m) => (
                        <tr
                          key={m.name}
                          style={{ borderBottom: '1px solid var(--theme-elevation-100)' }}
                        >
                          <td style={{ padding: '8px 8px 8px 0', fontWeight: 600 }}>{m.name}</td>
                          <td style={{ padding: 8 }}>{m.count}</td>
                          <td style={{ padding: 8 }}>{formatMetricValue(m.p50, m.unit)}</td>
                          <td style={{ padding: 8 }}>{formatMetricValue(m.p95, m.unit)}</td>
                          <td style={{ padding: '8px 0 8px 8px' }}>
                            <Badge text={RATING_LABELS[m.rating]} tone={ratingTone(m.rating)} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section style={cardStyle} aria-label="Медленные маршруты">
              <h2 style={{ margin: 0, fontSize: 16 }}>Самые медленные страницы (p95)</h2>
              {summary.slowRoutes.length === 0 ? (
                <p style={{ margin: 0, opacity: 0.7, fontSize: 13 }}>
                  Нет замеров времени по маршрутам за этот период.
                </p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {summary.slowRoutes.map((r) => (
                    <div
                      key={r.route}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 8,
                        fontSize: 13,
                        borderBottom: '1px solid var(--theme-elevation-100)',
                        paddingBottom: 6,
                      }}
                    >
                      <code style={{ wordBreak: 'break-all' }}>{r.route}</code>
                      <span style={{ whiteSpace: 'nowrap', opacity: 0.85 }}>
                        p95: <strong>{formatMetricValue(r.p95Ms, 'ms')}</strong> ({r.count})
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* Ряд 4: Воронка и пустые поиски */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(min(300px, 100%), 1fr))',
              gap: 16,
            }}
          >
            <section style={cardStyle} aria-label="Воронка действий">
              <h2 style={{ margin: 0, fontSize: 16 }}>Воронка заявок, магазина и кодов</h2>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                  <thead>
                    <tr
                      style={{
                        textAlign: 'left',
                        borderBottom: '1px solid var(--theme-elevation-150)',
                      }}
                    >
                      <th style={{ padding: '6px 8px 6px 0' }}>Событие</th>
                      <th style={{ padding: 6 }}>Всего</th>
                      <th style={{ padding: 6 }}>Успешно</th>
                      <th style={{ padding: '6px 0 6px 6px' }}>Отказы</th>
                    </tr>
                  </thead>
                  <tbody>
                    {summary.funnel.map((row) => (
                      <tr
                        key={row.event}
                        style={{ borderBottom: '1px solid var(--theme-elevation-100)' }}
                      >
                        <td style={{ padding: '8px 8px 8px 0' }}>{row.label}</td>
                        <td style={{ padding: 8, fontWeight: 600 }}>{row.total}</td>
                        <td style={{ padding: 8, color: row.ok > 0 ? toneColor('ok') : 'inherit' }}>
                          {row.ok}
                        </td>
                        <td
                          style={{
                            padding: '8px 0 8px 8px',
                            color: row.fail > 0 ? toneColor('error') : 'inherit',
                          }}
                        >
                          {row.fail}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section style={cardStyle} aria-label="Пустые поиски по каталогу">
              <h2 style={{ margin: 0, fontSize: 16 }}>Пустые поиски по каталогу (0 результатов)</h2>
              {summary.emptySearches.length === 0 ? (
                <p style={{ margin: 0, opacity: 0.7, fontSize: 13 }}>
                  Пустых поисковых запросов за выбранный период не зафиксировано.
                </p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {summary.emptySearches.map((item) => (
                    <div
                      key={item.query}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        gap: 8,
                        fontSize: 13,
                        borderBottom: '1px solid var(--theme-elevation-100)',
                        paddingBottom: 6,
                      }}
                    >
                      <span>{item.query}</span>
                      <span style={{ opacity: 0.75, whiteSpace: 'nowrap' }}>
                        {item.count} раз · {formatShortTimestamp(item.lastSeen)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </>
      )}

      {/* Ряд 5: Лента логов и ошибок с фильтрами */}
      <section style={cardStyle} aria-label="Журнал событий и ошибок">
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 10,
          }}
        >
          <h2 style={{ margin: 0, fontSize: 16 }}>
            Журнал логов и ошибок {eventsData ? `(${eventsData.total})` : ''}
          </h2>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <select
              aria-label="Фильтр потока"
              value={stream}
              onChange={(e) => setStream(e.target.value as LogStream | 'all')}
              style={inputStyle}
            >
              {(['all', 'client-ux', 'client-ssr', 'cms'] as const).map((s) => (
                <option key={s} value={s}>
                  {STREAM_LABELS[s]}
                </option>
              ))}
            </select>

            <select
              aria-label="Фильтр уровня"
              value={level}
              onChange={(e) => setLevel(e.target.value as LogLevel | 'all')}
              style={inputStyle}
            >
              {(['all', 'error', 'warn', 'info'] as const).map((l) => (
                <option key={l} value={l}>
                  {LEVEL_LABELS[l]}
                </option>
              ))}
            </select>

            <input
              type="search"
              aria-label="Поиск по событиям"
              placeholder="Поиск: маршрут, событие, correlation_id..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{ ...inputStyle, minWidth: 200 }}
            />
          </div>
        </div>

        {!eventsData || eventsData.events.length === 0 ? (
          <p style={{ margin: 0, opacity: 0.7, fontSize: 13 }}>
            Подходящих записей за выбранный период нет.
          </p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
              <thead>
                <tr
                  style={{
                    textAlign: 'left',
                    borderBottom: '1px solid var(--theme-elevation-150)',
                  }}
                >
                  <th style={{ padding: '6px 8px 6px 0' }}>Время</th>
                  <th style={{ padding: 6 }}>Поток</th>
                  <th style={{ padding: 6 }}>Уровень</th>
                  <th style={{ padding: 6 }}>Событие</th>
                  <th style={{ padding: 6 }}>Маршрут</th>
                  <th style={{ padding: 6 }}>Сообщение</th>
                  <th style={{ padding: '6px 0 6px 6px' }}>Trace ID</th>
                </tr>
              </thead>
              <tbody>
                {eventsData.events.map((ev) => (
                  <tr
                    key={ev.id}
                    style={{
                      borderBottom: '1px solid var(--theme-elevation-100)',
                      verticalAlign: 'top',
                    }}
                  >
                    <td style={{ padding: '8px 8px 8px 0', whiteSpace: 'nowrap' }}>
                      {formatShortTimestamp(ev.ts)}
                    </td>
                    <td style={{ padding: 8, whiteSpace: 'nowrap' }}>
                      <code>{ev.stream}</code>
                    </td>
                    <td style={{ padding: 8 }}>
                      <Badge text={ev.level} tone={levelTone(ev.level)} />
                    </td>
                    <td style={{ padding: 8, whiteSpace: 'nowrap' }}>
                      <code>{ev.event}</code>
                      {ev.repeatCount > 1 && (
                        <span style={{ marginLeft: 6, opacity: 0.7 }}>×{ev.repeatCount}</span>
                      )}
                    </td>
                    <td style={{ padding: 8, maxWidth: 180, wordBreak: 'break-all' }}>
                      {ev.route ?? '—'}
                      {ev.status !== null && ` (${ev.status})`}
                      {ev.durationMs !== null && ` · ${Math.round(ev.durationMs)} мс`}
                    </td>
                    <td style={{ padding: 8, maxWidth: 320, wordBreak: 'break-word' }}>
                      {ev.message}
                    </td>
                    <td style={{ padding: '8px 0 8px 8px', whiteSpace: 'nowrap' }}>
                      {ev.correlationId ? (
                        <button
                          type="button"
                          title="Отфильтровать по этому correlation_id"
                          onClick={() => setSearch(ev.correlationId ?? '')}
                          style={{
                            border: 0,
                            background: 'transparent',
                            color: 'inherit',
                            textDecoration: 'underline',
                            cursor: 'pointer',
                            padding: 0,
                            font: 'inherit',
                          }}
                        >
                          <code>{ev.correlationId.slice(0, 12)}</code>
                        </button>
                      ) : (
                        '—'
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Ряд 6: Настройки ротации, лимита БД и внешних систем */}
      <ObservabilityRetentionForm
        config={summary?.config ?? null}
        isAdmin={isAdmin}
        onUpdated={refreshAll}
      />
    </div>
  );
}
