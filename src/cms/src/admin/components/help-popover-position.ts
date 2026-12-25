/**
 * Чистая геометрия позиционирования поповера подсказки `?` (R11).
 *
 * @remarks
 * Выравнивает поповер по правому краю кнопки, держит его в границах экрана
 * и переворачивает наверх, если снизу не хватает места.
 */

export interface RectBox {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

export interface SizeBox {
  readonly width: number;
  readonly height: number;
}

export interface HelpPopoverPosition {
  readonly left: number;
  readonly top: number;
  readonly placement: 'bottom' | 'top';
}

export function computeHelpPopoverPosition(
  anchor: RectBox,
  viewport: SizeBox,
  popover: SizeBox,
  margin = 8,
  gap = 6,
): HelpPopoverPosition {
  const maxLeft = Math.max(margin, viewport.width - popover.width - margin);
  const rawLeft = anchor.right - popover.width;
  const left = Math.round(Math.min(maxLeft, Math.max(margin, rawLeft)));

  const spaceBelow = viewport.height - margin - anchor.bottom - gap;
  const spaceAbove = anchor.top - margin - gap;
  const placement: 'bottom' | 'top' =
    spaceBelow < popover.height && spaceAbove > spaceBelow ? 'top' : 'bottom';

  const rawTop = placement === 'bottom' ? anchor.bottom + gap : anchor.top - gap - popover.height;
  const maxTop = Math.max(margin, viewport.height - popover.height - margin);
  const top = Math.round(Math.min(maxTop, Math.max(margin, rawTop)));

  return { left, top, placement };
}
