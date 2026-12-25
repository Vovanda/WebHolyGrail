'use client';

import { useRowLabel } from '@payloadcms/ui';

import { formatSmartRowLabel } from './smart-row-label';

/**
 * Универсальный заголовок строки массива в админке Payload.
 * Подставляется врапером `admin-polish.ts` там, где не задан свой `RowLabel`.
 */
export function SmartRowLabel() {
  const { data, rowNumber } = useRowLabel<Record<string, unknown>>();
  return <span>{formatSmartRowLabel(data, rowNumber)}</span>;
}
