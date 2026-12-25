'use client';

import { getTranslation } from '@payloadcms/translations';
import { UploadField, useField, useTranslation } from '@payloadcms/ui';
import type { UploadFieldClientComponent } from 'payload';
import { useEffect, useMemo, useRef, useState } from 'react';

import { HelpTip } from './HelpTip';
import { InspectorModal } from './InspectorModal';
import { computePagination } from './list-pagination';
import { formatPluralRu } from './smart-row-label';
import { useNativePayloadMode } from './use-native-payload-mode';

const UPLOAD_PREVIEW_LIMIT = 6;
const UPLOAD_PAGE_SIZE = 12;

interface MediaPreviewItem {
  readonly id: string;
  readonly filename: string;
  readonly mimeType: string;
  readonly src: string;
}

function normalizeIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const ids: string[] = [];
  for (const item of raw) {
    if (typeof item === 'string' || typeof item === 'number') {
      ids.push(String(item));
    } else if (item && typeof item === 'object' && 'id' in item) {
      const id = (item as { id?: unknown }).id;
      if (typeof id === 'string' || typeof id === 'number') ids.push(String(id));
    }
  }
  return ids;
}

function isVideoMedia(mimeType: string, filename: string): boolean {
  return (
    mimeType.startsWith('video/') ||
    mimeType.includes('mpegurl') ||
    /\.(m3u8|mp4|webm|mov)$/i.test(filename)
  );
}

function pickPreviewUrl(doc: Record<string, unknown>): string {
  const thumb = typeof doc['thumbnailURL'] === 'string' ? doc['thumbnailURL'] : '';
  const sizes = doc['sizes'] as Record<string, { url?: unknown } | undefined> | undefined;
  const smallThumb = typeof sizes?.['thumbnail']?.url === 'string' ? sizes['thumbnail'].url : '';
  const card = typeof sizes?.['card']?.url === 'string' ? sizes['card'].url : '';
  const url = typeof doc['url'] === 'string' ? doc['url'] : '';
  return thumb || smallThumb || card || url;
}

function extractInlineMedia(raw: unknown): Record<string, MediaPreviewItem> {
  const out: Record<string, MediaPreviewItem> = {};
  if (!Array.isArray(raw)) return out;
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const id = rec['id'];
    if (typeof id !== 'string' && typeof id !== 'number') continue;
    const filename = typeof rec['filename'] === 'string' ? rec['filename'] : String(id);
    const mimeType = typeof rec['mimeType'] === 'string' ? rec['mimeType'] : '';
    const src = pickPreviewUrl(rec);
    if (filename && (src || mimeType)) {
      out[String(id)] = { id: String(id), filename, mimeType, src };
    }
  }
  return out;
}

function PreviewThumb({ item }: { readonly item: MediaPreviewItem | undefined }) {
  const [broken, setBroken] = useState(false);
  const mime = item?.mimeType ?? '';
  const name = item?.filename ?? '';
  const isImage = mime.startsWith('image/');
  const isVideo = isVideoMedia(mime, name);

  if (isImage && item?.src && !broken) {
    return (
      <span className="whg-upload-thumb" title={item.filename}>
        <img src={item.src} alt={item.filename} onError={() => setBroken(true)} />
      </span>
    );
  }

  return (
    <span
      className="whg-upload-thumb whg-upload-thumb--icon"
      title={item?.filename ?? 'Файл'}
      aria-hidden="true"
    >
      {isVideo ? (
        <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor">
          <path d="M8 5v14l11-7z" />
        </svg>
      ) : isImage ? (
        <svg
          viewBox="0 0 24 24"
          width="14"
          height="14"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <rect x="3" y="4" width="18" height="16" rx="2" />
          <circle cx="8.5" cy="9" r="1.5" />
          <path d="m21 15-4.5-4.5L6 20" />
        </svg>
      ) : (
        <svg
          viewBox="0 0 24 24"
          width="14"
          height="14"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
        >
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
          <path d="M14 2v6h6" />
        </svg>
      )}
    </span>
  );
}

/**
 * Компактная строка множественного `upload`: в форме показывает до 6 миниатюр
 * в ряд и счётчик, а добавление/перестановка/удаление идут в чистом окне поверх
 * с пагинацией по 12 файлов.
 */
export const CompactUploadManyField: UploadFieldClientComponent = (props) => {
  const nativePayload = useNativePayloadMode();
  const { field, path: pathFromProps } = props;
  const fieldPath = pathFromProps ?? field.name;
  const { i18n } = useTranslation();
  const { value } = useField<unknown>({ path: fieldPath });

  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [showAll, setShowAll] = useState(false);
  const [fetched, setFetched] = useState<Record<string, MediaPreviewItem>>({});
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const prevCountRef = useRef(0);
  const attemptedRef = useRef<Set<string>>(new Set());

  const ids = useMemo(() => normalizeIds(value), [value]);
  const inlineMap = useMemo(() => extractInlineMedia(value), [value]);
  const previewIds = useMemo(() => ids.slice(0, UPLOAD_PREVIEW_LIMIT), [ids]);
  const previewKey = previewIds.join(',');
  const total = ids.length;
  const pagination = computePagination(total, page, UPLOAD_PAGE_SIZE);

  useEffect(() => {
    if (nativePayload || !previewKey) return;
    const requested = previewKey.split(',').filter(Boolean);
    const missing = requested.filter((id) => !inlineMap[id] && !attemptedRef.current.has(id));
    if (missing.length === 0) return;

    for (const id of missing) attemptedRef.current.add(id);

    const controller = new AbortController();
    const params = new URLSearchParams();
    params.set('where[id][in]', missing.join(','));
    params.set('limit', String(missing.length));
    params.set('depth', '0');

    fetch(`/api/media?${params.toString()}`, {
      credentials: 'include',
      signal: controller.signal,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((json: { docs?: Array<Record<string, unknown>> } | null) => {
        if (!json?.docs) return;
        setFetched((prev) => {
          const next = { ...prev };
          for (const doc of json.docs ?? []) {
            const id = doc['id'];
            if (typeof id !== 'string' && typeof id !== 'number') continue;
            next[String(id)] = {
              id: String(id),
              filename: typeof doc['filename'] === 'string' ? doc['filename'] : String(id),
              mimeType: typeof doc['mimeType'] === 'string' ? doc['mimeType'] : '',
              src: pickPreviewUrl(doc),
            };
          }
          return next;
        });
      })
      .catch(() => {
        // Без сети или прав показываем нейтральные иконки файлов.
      });

    return () => controller.abort();
  }, [nativePayload, previewKey, inlineMap]);

  useEffect(() => {
    if (total > prevCountRef.current && total > UPLOAD_PAGE_SIZE && !showAll) {
      setPage(Math.max(1, Math.ceil(total / UPLOAD_PAGE_SIZE)));
    }
    prevCountRef.current = total;
  }, [total, showAll]);

  useEffect(() => {
    if (!open || !bodyRef.current) return;
    const container = bodyRef.current;
    const apply = () => {
      const items = container.querySelectorAll<HTMLElement>('.upload--has-many__dragItem');
      items.forEach((el, idx) => {
        const hide =
          !showAll &&
          pagination.needsPagination &&
          (idx < pagination.start || idx >= pagination.end);
        el.classList.toggle('whg-paged-hidden', hide);
      });
    };
    apply();
    const observer = new MutationObserver(apply);
    observer.observe(container, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [open, showAll, pagination.needsPagination, pagination.start, pagination.end, total]);

  if (nativePayload) {
    return <UploadField {...props} />;
  }

  const labelText = field.label ? getTranslation(field.label, i18n) : field.name;
  const rawDescription = field.admin?.description;
  const descriptionText =
    typeof rawDescription === 'string'
      ? rawDescription
      : rawDescription
        ? getTranslation(rawDescription, i18n)
        : '';
  const overflow = Math.max(0, total - previewIds.length);
  const countLabel = formatPluralRu(total, ['файл', 'файла', 'файлов']);

  const pager =
    total > UPLOAD_PAGE_SIZE ? (
      <div className="whg-pager">
        <span className="whg-pager__info">
          {showAll ? `Все ${total}` : `${pagination.start + 1}–${pagination.end} из ${total}`}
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

  return (
    <div className="whg-upload-wrap">
      <button
        ref={triggerRef}
        type="button"
        className="whg-upload-row"
        onClick={() => setOpen(true)}
      >
        <span className="whg-upload-row__label">
          {labelText}
          {field.required && <span className="required">*</span>}
        </span>
        <span className="whg-upload-row__preview">
          {total === 0 ? (
            <span className="whg-array-empty">Нет файлов</span>
          ) : (
            <>
              <span className="whg-upload-strip">
                {previewIds.map((id) => (
                  <PreviewThumb key={id} item={inlineMap[id] ?? fetched[id]} />
                ))}
              </span>
              {overflow > 0 && <span className="whg-array-more">+{overflow}</span>}
              <span className="whg-array-count" title={countLabel}>
                {countLabel}
              </span>
            </>
          )}
          <span className="whg-row-action">{total === 0 ? '+ Добавить' : 'Открыть'}</span>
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
        badge={total > 0 ? total : undefined}
        size="medium"
        returnFocusTo={triggerRef}
        footer={pager}
        keepMounted
        preload
      >
        <div ref={bodyRef} className="whg-modal-upload">
          <UploadField {...props} />
        </div>
      </InspectorModal>
    </div>
  );
};
