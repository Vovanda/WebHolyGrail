import { RscEntryLexicalField } from '@payloadcms/richtext-lexical/rsc';
import { getTranslation } from '@payloadcms/translations';
import type { ComponentProps } from 'react';

import { CompactRichTextShell } from './CompactRichTextShell';

type LexicalRscProps = ComponentProps<typeof RscEntryLexicalField>;

/**
 * Серверная обёртка над `RscEntryLexicalField` для вложенных полей `richText`
 * (внутри блоков и массивов, `depth > 0`).
 *
 * @remarks
 * Сохраняет полный серверный рендер Lexical (фичи, схемы, начальное состояние),
 * а клиентская оболочка `CompactRichTextShell` сворачивает поле в одну строку
 * с открытием редактора в фулскрин-модалке без лишних отступов.
 */
export async function CompactRichTextField(props: LexicalRscProps) {
  const field = props.field as {
    name?: string;
    label?: Parameters<typeof getTranslation>[0];
    required?: boolean;
    admin?: { description?: Parameters<typeof getTranslation>[0] };
    editor?: { editorConfig?: LexicalRscProps['sanitizedEditorConfig'] };
  };
  const clientField = props.clientField as
    | { name?: string; label?: Parameters<typeof getTranslation>[0] }
    | undefined;
  const path = props.path ?? clientField?.name ?? field.name ?? '';
  const rawLabel = field.label ?? clientField?.label ?? field.name ?? 'Текст';
  const labelText =
    typeof rawLabel === 'string'
      ? rawLabel
      : String(getTranslation(rawLabel, props.i18n) || field.name || 'Текст');

  const rawDesc = field.admin?.description;
  const descriptionText =
    typeof rawDesc === 'string'
      ? rawDesc
      : rawDesc
        ? String(getTranslation(rawDesc, props.i18n) || '')
        : undefined;

  const sanitizedEditorConfig = props.sanitizedEditorConfig ?? field.editor?.editorConfig;

  return (
    <CompactRichTextShell
      path={path}
      label={labelText}
      required={Boolean(field.required)}
      description={descriptionText}
    >
      <RscEntryLexicalField
        {...props}
        {...(sanitizedEditorConfig ? { sanitizedEditorConfig } : {})}
      />
    </CompactRichTextShell>
  );
}
