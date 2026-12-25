'use client';

import { getTranslation } from '@payloadcms/translations';
import { CodeField, useField, useTranslation } from '@payloadcms/ui';
import type { CodeFieldClientComponent } from 'payload';
import { useRef, useState } from 'react';

import { HelpTip } from './HelpTip';
import { InspectorModal } from './InspectorModal';
import { summarizeCodePreview } from './list-pagination';
import { formatPluralRu } from './smart-row-label';
import { useNativePayloadMode } from './use-native-payload-mode';

/**
 * Компактная строка для полей `code`: показывает первую строку и количество
 * строк кода в форме, а полный редактор открывает в чистом широком окне поверх.
 */
export const CompactCodeField: CodeFieldClientComponent = (props) => {
  const nativePayload = useNativePayloadMode();
  const { field, path: pathFromProps } = props;
  const fieldPath = pathFromProps ?? field.name;
  const { i18n } = useTranslation();
  const { value } = useField<string>({ path: fieldPath });

  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  if (nativePayload) {
    return <CodeField {...props} />;
  }

  const labelText = field.label ? getTranslation(field.label, i18n) : field.name;
  const rawDescription = field.admin?.description;
  const descriptionText =
    typeof rawDescription === 'string'
      ? rawDescription
      : rawDescription
        ? getTranslation(rawDescription, i18n)
        : '';
  const summary = summarizeCodePreview(value);
  const linesText =
    summary.lines > 0 ? formatPluralRu(summary.lines, ['строка', 'строки', 'строк']) : '';

  return (
    <div className="whg-code-wrap">
      <button ref={triggerRef} type="button" className="whg-code-row" onClick={() => setOpen(true)}>
        <span className="whg-code-row__label">
          {labelText}
          {field.required && <span className="required">*</span>}
        </span>
        <span className="whg-code-row__preview">
          {summary.lines === 0 ? (
            <span className="whg-array-empty">Пусто</span>
          ) : (
            <>
              <span className="whg-code-snippet">{summary.firstLine}</span>
              <span className="whg-array-count">{linesText}</span>
            </>
          )}
          <span className="whg-row-action">Открыть</span>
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
        badge={linesText || undefined}
        size="wide"
        returnFocusTo={triggerRef}
        keepMounted
      >
        <div className="whg-modal-code">
          <CodeField {...props} />
        </div>
      </InspectorModal>
    </div>
  );
};
