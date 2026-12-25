'use client';

import { useField } from '@payloadcms/ui';
import { useRef, useState, type ReactNode } from 'react';

import { HelpTip } from './HelpTip';
import { InspectorModal } from './InspectorModal';
import { summarizeLexicalPreview } from './lexical-preview';
import { formatPluralRu } from './smart-row-label';
import { useNativePayloadMode } from './use-native-payload-mode';

/**
 * Компактная строка для вложенных полей `richText` внутри блоков:
 * показывает короткое текстовое превью и число слов, а сам редактор Lexical
 * открывает в удобном центрированном окне на ПК и фулскрин-модалке на мобилке.
 * В режиме `comfortable` («Штатный Payload») рендерит редактор напрямую.
 */
export function CompactRichTextShell({
  path,
  label,
  required,
  description,
  children,
}: {
  readonly path: string;
  readonly label: string;
  readonly required?: boolean | undefined;
  readonly description?: string | undefined;
  readonly children: ReactNode;
}) {
  const nativePayload = useNativePayloadMode();
  const { value } = useField<unknown>({ path });
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  if (nativePayload) {
    return <>{children}</>;
  }

  const summary = summarizeLexicalPreview(value);
  const wordsText =
    summary.words > 0 ? formatPluralRu(summary.words, ['слово', 'слова', 'слов']) : '';

  return (
    <div className="whg-code-wrap whg-richtext-wrap">
      <button
        ref={triggerRef}
        type="button"
        className="whg-code-row whg-richtext-row"
        onClick={() => setOpen(true)}
      >
        <span className="whg-code-row__label">
          {label}
          {required && <span className="required">*</span>}
        </span>
        <span className="whg-code-row__preview">
          {summary.words === 0 ? (
            <span className="whg-array-empty">Пусто</span>
          ) : (
            <>
              <span className="whg-richtext-snippet">{summary.snippet}</span>
              <span className="whg-array-count">{wordsText}</span>
            </>
          )}
          <span className="whg-row-action">Открыть</span>
        </span>
      </button>
      {description && description.trim() && (
        <HelpTip className="whg-field-help whg-field-help--row" text={description} label={label} />
      )}

      <InspectorModal
        open={open}
        onClose={() => setOpen(false)}
        title={label}
        badge={wordsText || undefined}
        size="fullscreen"
        returnFocusTo={triggerRef}
        keepMounted
      >
        <div className="whg-modal-richtext">{children}</div>
      </InspectorModal>
    </div>
  );
}
