'use client';

import { getTranslation } from '@payloadcms/translations';
import { FieldDescription, useTranslation } from '@payloadcms/ui';
import type { StaticDescription, StaticLabel } from 'payload';

import { HelpTip } from './HelpTip';
import { useNativePayloadMode } from './use-native-payload-mode';

interface FieldHelpDescriptionProps {
  readonly className?: string;
  readonly description?: StaticDescription;
  readonly field?: {
    readonly label?: StaticLabel;
    readonly admin?: {
      readonly description?: StaticDescription;
    };
  };
  readonly marginPlacement?: 'bottom' | 'top';
  readonly path?: string;
}

/**
 * Адаптер публичного слота `admin.components.Description`: в компактном режиме
 * прячет текст подсказки под кнопку `?`, а в `comfortable` возвращает штатный
 * `FieldDescription` Payload.
 */
export function FieldHelpDescription({
  className,
  description,
  field,
  marginPlacement,
  path,
}: FieldHelpDescriptionProps) {
  const nativePayload = useNativePayloadMode();
  const { i18n } = useTranslation();

  const raw = description ?? field?.admin?.description;
  if (!raw) return null;

  if (nativePayload) {
    return (
      <FieldDescription
        {...(className !== undefined ? { className } : {})}
        description={raw}
        {...(marginPlacement !== undefined ? { marginPlacement } : {})}
        path={path ?? ''}
      />
    );
  }

  const text = getTranslation(raw, i18n);
  if (typeof text !== 'string' || !text.trim()) return null;

  const rawLabel = field?.label;
  const label = rawLabel ? getTranslation(rawLabel, i18n) : undefined;

  return (
    <HelpTip
      className="whg-field-help"
      text={text}
      label={typeof label === 'string' ? label : undefined}
    />
  );
}
