'use client';

import { getTranslation } from '@payloadcms/translations';
import { ArrayField, useFormFields, useTranslation } from '@payloadcms/ui';
import type { ArrayFieldClientComponent } from 'payload';
import { useEffect, useMemo, useRef, useState } from 'react';

import { HelpTip } from './HelpTip';
import { InspectorModal } from './InspectorModal';
import { computePagination } from './list-pagination';
import {
  fitVisibleChipCount,
  formatPluralRu,
  summarizeArrayPreview,
  type ArrayPreviewSummary,
} from './smart-row-label';
import { useNativePayloadMode } from './use-native-payload-mode';

const ARRAY_PAGE_SIZE = 8;

let chipCanvasCtx: CanvasRenderingContext2D | null | undefined;

function measureChipWidth(label: string): number {
  if (chipCanvasCtx === undefined) {
    try {
      chipCanvasCtx = document.createElement('canvas').getContext('2d');
    } catch {
      chipCanvasCtx = null;
    }
  }
  const textWidth = chipCanvasCtx
    ? (() => {
        chipCanvasCtx.font = '400 11.5px system-ui, sans-serif';
        return Math.ceil(chipCanvasCtx.measureText(label).width);
      })()
    : label.length * 7;
  // +14px горизонтальный padding и +2px рамка чипа.
  return Math.min(180, textWidth + 16);
}

function readRowsPreview(
  fields: Record<string, { value?: unknown } | undefined>,
  basePath: string,
): Array<Record<string, unknown>> {
  const prefix = `${basePath}.`;
  const byIndex = new Map<number, Record<string, unknown>>();
  const arrayMeta = fields[basePath];
  const metaRowsCount =
    arrayMeta && typeof (arrayMeta as { rows?: unknown }).rows === 'object'
      ? Array.isArray((arrayMeta as { rows?: unknown[] }).rows)
        ? (arrayMeta as { rows: unknown[] }).rows.length
        : 0
      : typeof arrayMeta?.value === 'number'
        ? arrayMeta.value
        : 0;

  for (const [key, entry] of Object.entries(fields)) {
    if (!key.startsWith(prefix)) continue;
    const rest = key.slice(prefix.length);
    const dot = rest.indexOf('.');
    if (dot <= 0) continue;
    const rawIdx = rest.slice(0, dot);
    if (!/^\d+$/.test(rawIdx)) continue;
    const index = Number(rawIdx);
    const subKey = rest.slice(dot + 1);
    if (subKey.includes('.')) continue;

    let row = byIndex.get(index);
    if (!row) {
      row = {};
      byIndex.set(index, row);
    }
    row[subKey] = entry?.value;
  }

  const maxFromFields = byIndex.size > 0 ? Math.max(...byIndex.keys()) + 1 : 0;
  const total = Math.max(metaRowsCount, maxFromFields);
  if (total === 0) return [];

  const result: Array<Record<string, unknown>> = [];
  for (let i = 0; i < total; i += 1) {
    result.push(byIndex.get(i) ?? {});
  }
  return result;
}

/**
 * Обёртка над вложенным `ArrayField`: в форме показывает одну компактную строку
 * с чипами-превью, а редактирование открывает в чистом окне `InspectorModal`
 * со встроенной пагинацией по 8 строк.
 */
export const CollapsibleArrayField: ArrayFieldClientComponent = (props) => {
  const nativePayload = useNativePayloadMode();
  const { field, path: pathFromProps } = props;
  const fieldPath = pathFromProps ?? field.name;
  const { i18n } = useTranslation();

  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [showAll, setShowAll] = useState(false);
  const [visibleChips, setVisibleChips] = useState(3);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const previewRef = useRef<HTMLSpanElement | null>(null);
  const countRef = useRef<HTMLSpanElement | null>(null);
  const actionRef = useRef<HTMLSpanElement | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const prevLenRef = useRef(0);

  // Возвращаем примитивную строку, чтобы useFormFields не вызывал ререндер при правке других полей.
  const summaryJson = useFormFields(([fields]) => {
    const prefix = `${fieldPath}.`;
    const subset: Record<string, { value?: unknown } | undefined> = {};
    if (fields[fieldPath]) subset[fieldPath] = fields[fieldPath];
    for (const key of Object.keys(fields)) {
      if (key.startsWith(prefix)) subset[key] = fields[key];
    }
    return JSON.stringify(summarizeArrayPreview(readRowsPreview(subset, fieldPath)));
  });

  const summary = useMemo(() => JSON.parse(summaryJson) as ArrayPreviewSummary, [summaryJson]);
  const pagination = computePagination(summary.count, page, ARRAY_PAGE_SIZE);

  useEffect(() => {
    const el = previewRef.current;
    if (nativePayload || !el || summary.chips.length === 0) {
      setVisibleChips(summary.chips.length);
      return;
    }

    const recalc = () => {
      const containerW = el.clientWidth;
      if (containerW <= 0) return;
      const countW = countRef.current?.offsetWidth ?? 24;
      const actionW = actionRef.current?.offsetWidth ?? 68;
      // Вычитаем счётчик, кнопку «Открыть» и зазоры между ними.
      const available = containerW - countW - actionW - 14;
      const widths = summary.chips.map(measureChipWidth);
      const next = fitVisibleChipCount(widths, available, summary.count);
      setVisibleChips((prev) => (prev === next ? prev : next));
    };

    recalc();
    const ro = new ResizeObserver(recalc);
    ro.observe(el);
    return () => ro.disconnect();
  }, [nativePayload, summary.chips, summary.count]);

  useEffect(() => {
    if (summary.count > prevLenRef.current && summary.count > ARRAY_PAGE_SIZE && !showAll) {
      setPage(Math.max(1, Math.ceil(summary.count / ARRAY_PAGE_SIZE)));
    }
    prevLenRef.current = summary.count;
  }, [summary.count, showAll]);

  useEffect(() => {
    if (!open || !bodyRef.current) return;
    const container = bodyRef.current;
    const apply = () => {
      const items = container.querySelectorAll<HTMLElement>('.array-field__draggable-rows > div');
      items.forEach((el, idx) => {
        const hide =
          !showAll &&
          pagination.needsPagination &&
          (idx < pagination.start || idx >= pagination.end);
        if (el.classList.contains('whg-paged-hidden') !== hide) {
          el.classList.toggle('whg-paged-hidden', hide);
        }
      });
    };
    apply();
    const observer = new MutationObserver(apply);
    observer.observe(container, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [open, showAll, pagination.needsPagination, pagination.start, pagination.end, summary.count]);

  if (nativePayload) {
    return <ArrayField {...props} />;
  }

  const labelText = field.label ? getTranslation(field.label, i18n) : field.name;
  const rawDescription = field.admin?.description;
  const descriptionText =
    typeof rawDescription === 'string'
      ? rawDescription
      : rawDescription
        ? getTranslation(rawDescription, i18n)
        : '';

  const pager =
    summary.count > ARRAY_PAGE_SIZE ? (
      <div className="whg-pager">
        <span className="whg-pager__info">
          {showAll
            ? `Все ${summary.count}`
            : `${pagination.start + 1}–${pagination.end} из ${summary.count}`}
        </span>
        {!showAll && (
          <div className="whg-pager__nav">
            <button
              type="button"
              className="whg-pager__btn"
              disabled={pagination.page <= 1}
              onClick={() => setPage(pagination.page - 1)}
              aria-label="Предыдущая страница"
            >
              ‹
            </button>
            <span className="whg-pager__page">
              {pagination.page} / {pagination.totalPages}
            </span>
            <button
              type="button"
              className="whg-pager__btn"
              disabled={pagination.page >= pagination.totalPages}
              onClick={() => setPage(pagination.page + 1)}
              aria-label="Следующая страница"
            >
              ›
            </button>
          </div>
        )}
        <button
          type="button"
          className="whg-pager__btn"
          onClick={() => setShowAll((prev) => !prev)}
        >
          {showAll ? 'Страницами' : 'Все'}
        </button>
      </div>
    ) : null;

  const shownChips = summary.chips.slice(0, visibleChips);
  const overflowCount = Math.max(0, summary.count - shownChips.length);

  return (
    <div className="whg-array-wrap" data-whg-array-path={fieldPath}>
      <button
        ref={triggerRef}
        type="button"
        className="whg-array-summary"
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        <span className="whg-array-summary__label">{labelText}</span>
        <span ref={previewRef} className="whg-array-summary__preview">
          {summary.count === 0 ? (
            <span className="whg-array-empty">Пусто</span>
          ) : (
            <>
              <span
                ref={countRef}
                className="whg-array-count"
                title={formatPluralRu(summary.count, ['элемент', 'элемента', 'элементов'])}
              >
                {summary.count}
              </span>
              {shownChips.map((chip, idx) => (
                <span key={`${chip}-${idx}`} className="whg-array-chip" title={chip}>
                  {chip}
                </span>
              ))}
              {overflowCount > 0 && <span className="whg-array-more">+{overflowCount}</span>}
            </>
          )}
          <span ref={actionRef} className="whg-row-action">
            {summary.count === 0 ? '+ Добавить' : 'Открыть'}
          </span>
        </span>
      </button>
      {typeof descriptionText === 'string' && descriptionText.trim() && (
        <HelpTip
          className="whg-field-help whg-field-help--row"
          text={descriptionText}
          label={labelText}
        />
      )}

      <InspectorModal
        open={open}
        onClose={() => setOpen(false)}
        title={labelText}
        badge={summary.count > 0 ? summary.count : undefined}
        size="medium"
        returnFocusTo={triggerRef}
        footer={pager}
        keepMounted
      >
        <div ref={bodyRef} className="whg-modal-array">
          <ArrayField {...props} />
        </div>
      </InspectorModal>
    </div>
  );
};
