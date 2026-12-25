'use client';

import { getTranslation } from '@payloadcms/translations';
import { Pill, useConfig, useRowLabel, useTranslation } from '@payloadcms/ui';

import { classifyBlockTone, extractSmartBlockPreview } from './smart-row-label';

type BlockLabelProp = Parameters<typeof getTranslation>[0];

/**
 * Шапка блока страницы: номер, пилюля типа блока и живое превью заголовка
 * вместо штатного «Без названия».
 */
export function SmartBlockLabel({ blockLabel }: { readonly blockLabel?: BlockLabelProp }) {
  const { data, rowNumber } = useRowLabel<Record<string, unknown>>();
  const { config } = useConfig();
  const { i18n } = useTranslation();

  const blockType = typeof data?.['blockType'] === 'string' ? data['blockType'] : '';
  const blocksMap = config.blocksMap as
    | Record<string, { labels?: { singular?: BlockLabelProp } } | undefined>
    | undefined;
  const rawSingular =
    blockLabel ?? (blockType ? blocksMap?.[blockType]?.labels?.singular : undefined);
  const resolvedLabel = rawSingular ? getTranslation(rawSingular, i18n) : blockType || 'Блок';
  const preview = extractSmartBlockPreview(data);
  const tone = classifyBlockTone(blockType);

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
      {preview && <span className="whg-block-preview">{preview}</span>}
    </>
  );
}
