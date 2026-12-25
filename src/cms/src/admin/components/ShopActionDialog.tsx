'use client';

import { Button } from '@payloadcms/ui';
import { useEffect, useId, useState } from 'react';

import { InspectorModal } from './InspectorModal';

export interface ShopDialogInput {
  readonly label: string;
  readonly placeholder?: string;
  readonly defaultValue?: string;
  readonly required?: boolean;
  readonly multiline?: boolean;
  readonly maxLength?: number;
  readonly validate?: (value: string) => string | null;
}

export interface ShopActionDialogProps {
  readonly open: boolean;
  readonly title: string;
  readonly description?: string | undefined;
  readonly confirmLabel: string;
  readonly cancelLabel?: string;
  readonly tone?: 'primary' | 'danger';
  readonly busy?: boolean;
  readonly input?: ShopDialogInput | undefined;
  readonly onConfirm: (value: string) => void;
  readonly onCancel: () => void;
}

/**
 * Стилизованная модалка подтверждения и ввода причины/суммы для действий
 * магазина в админке — вместо нативных `window.confirm` и `window.prompt`.
 */
export function ShopActionDialog({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel = 'Отмена',
  tone = 'primary',
  busy = false,
  input,
  onConfirm,
  onCancel,
}: ShopActionDialogProps) {
  const inputId = useId();
  const [value, setValue] = useState(input?.defaultValue ?? '');
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setValue(input?.defaultValue ?? '');
      setLocalError(null);
    }
  }, [open, input?.defaultValue]);

  const submit = () => {
    const trimmed = value.trim();
    if (input?.required && !trimmed) {
      setLocalError('Заполните это поле.');
      return;
    }
    const err = input?.validate?.(value) ?? null;
    if (err) {
      setLocalError(err);
      return;
    }
    setLocalError(null);
    onConfirm(trimmed);
  };

  return (
    <InspectorModal
      open={open}
      onClose={busy ? () => undefined : onCancel}
      title={title}
      footer={
        <div className="whg-shop-dialog__actions">
          <Button
            type="button"
            buttonStyle="secondary"
            size="medium"
            margin={false}
            disabled={busy}
            onClick={onCancel}
          >
            {cancelLabel}
          </Button>
          <Button
            type="button"
            buttonStyle={tone === 'danger' ? 'error' : 'primary'}
            size="medium"
            margin={false}
            disabled={busy || (Boolean(input?.required) && !value.trim())}
            onClick={submit}
          >
            {confirmLabel}
          </Button>
        </div>
      }
    >
      <div className="whg-shop-dialog__body">
        {description && <p className="whg-shop-dialog__desc">{description}</p>}
        {input && (
          <label className="whg-shop-dialog__field" htmlFor={inputId}>
            <span className="whg-shop-dialog__label">{input.label}</span>
            {input.multiline ? (
              <textarea
                id={inputId}
                className="whg-shop-dialog__input"
                rows={3}
                maxLength={input.maxLength ?? 200}
                value={value}
                placeholder={input.placeholder}
                onChange={(e) => {
                  setValue(e.target.value);
                  if (localError) setLocalError(null);
                }}
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                    e.preventDefault();
                    submit();
                  }
                }}
                autoFocus
              />
            ) : (
              <input
                id={inputId}
                type="text"
                className="whg-shop-dialog__input"
                maxLength={input.maxLength ?? 80}
                value={value}
                placeholder={input.placeholder}
                onChange={(e) => {
                  setValue(e.target.value);
                  if (localError) setLocalError(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    submit();
                  }
                }}
                autoFocus
              />
            )}
          </label>
        )}
        {localError && (
          <p className="whg-order-panel__error" role="alert">
            {localError}
          </p>
        )}
      </div>
    </InspectorModal>
  );
}
