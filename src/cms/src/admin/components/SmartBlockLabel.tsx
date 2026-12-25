'use client';

import { getTranslation } from '@payloadcms/translations';
import { Pill, useConfig, useField, useRowLabel, useTranslation } from '@payloadcms/ui';

import {
  classifyBlockTone,
  extractSmartBlockPreview,
  findBlockTitleField,
  type BlockTitleFieldInfo,
} from './smart-row-label';
import { useNativePayloadMode } from './use-native-payload-mode';

type BlockLabelProp = Parameters<typeof getTranslation>[0];

interface BlockConfigEntry {
  readonly labels?: { readonly singular?: BlockLabelProp };
  readonly fields?: readonly Record<string, unknown>[];
}

function InlineBlockTitle({
  path,
  fieldName,
  blockLabel,
  placeholder,
}: {
  readonly path: string;
  readonly fieldName: 'heading' | 'title';
  readonly blockLabel: string;
  readonly placeholder?: string | undefined;
}) {
  const { value, setValue, showError } = useField<string>({ path });
  const textValue = typeof value === 'string' ? value : '';

  return (
    <input
      type="text"
      className="whg-block-inline-title"
      data-whg-inline-field={fieldName}
      data-whg-inline-error={showError ? 'true' : undefined}
      value={textValue}
      placeholder={placeholder ? `${placeholder}…` : 'Заголовок секции…'}
      aria-label={`Заголовок блока «${blockLabel}»`}
      onChange={(e) => {
        e.stopPropagation();
        setValue(e.target.value);
      }}
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (e.key === ' ' || e.key === 'Enter') e.stopPropagation();
        if (e.key === 'Escape') e.currentTarget.blur();
      }}
    />
  );
}

/**
 * Шапка блока страницы: номер, пилюля типа блока и инлайн-заголовок секции
 * (в компактном режиме правится прямо в шапке без раскрытия блока).
 */
export function SmartBlockLabel({
  blockLabel,
  titleField: titleFieldProp,
}: {
  readonly blockLabel?: BlockLabelProp;
  readonly titleField?: BlockTitleFieldInfo | null;
}) {
  const { data, path, rowNumber } = useRowLabel<Record<string, unknown>>();
  const { config } = useConfig();
  const { i18n } = useTranslation();
  const nativePayload = useNativePayloadMode();

  const blockType = typeof data?.['blockType'] === 'string' ? data['blockType'] : '';
  const blocksMap = config.blocksMap as Record<string, BlockConfigEntry | undefined> | undefined;
  const blockConfig = blockType ? blocksMap?.[blockType] : undefined;
  const rawSingular = blockLabel ?? blockConfig?.labels?.singular;
  const resolvedLabel = rawSingular ? getTranslation(rawSingular, i18n) : blockType || 'Блок';
  const preview = extractSmartBlockPreview(data);
  const tone = classifyBlockTone(blockType);
  const resolvedTitleField =
    titleFieldProp !== undefined ? titleFieldProp : findBlockTitleField(blockConfig?.fields);
  const titleField = !nativePayload && path ? resolvedTitleField : null;

  return (
    <>
      <span className="blocks-field__block-number">
        {String((rowNumber ?? 0) + 1).padStart(2, '0')}
      </span>
      <span className="whg-block-dot" data-whg-block-tone={tone} aria-hidden="true" />
      <Pill
        className={`blocks-field__block-pill${blockType ? ` blocks-field__block-pill-${blockType}` : ''}`}
        pillStyle="white"
        size="small"
      >
        {resolvedLabel}
      </Pill>
      {titleField && path ? (
        <InlineBlockTitle
          path={`${path}.${titleField.name}`}
          fieldName={titleField.name}
          blockLabel={typeof resolvedLabel === 'string' ? resolvedLabel : blockType || 'Блок'}
          placeholder={titleField.label}
        />
      ) : (
        preview && <span className="whg-block-preview">{preview}</span>
      )}
    </>
  );
}
