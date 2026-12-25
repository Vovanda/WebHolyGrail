'use client';

import { useRowLabel } from '@payloadcms/ui';

import { formatMenuItemRowLabel, type MenuItemRowData } from './menu-item-row-label';

export { formatMenuItemRowLabel, type MenuItemRowData } from './menu-item-row-label';

/**
 * Заголовок строки пункта меню и подпунктов: подпись, адрес или источник.
 */
export function MenuItemRowLabel() {
  const { data, rowNumber } = useRowLabel<MenuItemRowData>();
  return <span>{formatMenuItemRowLabel(data, rowNumber)}</span>;
}
