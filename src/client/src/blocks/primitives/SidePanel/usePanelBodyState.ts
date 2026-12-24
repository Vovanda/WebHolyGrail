'use client';

import { useEffect, useRef } from 'react';

/** Запасная длительность хода панели, если переменная в стилях не читается (мс). */
const FALLBACK_MOTION_MS = 520;

/** Длительность хода панели: берётся из той же переменной, что задаёт ход в стилях. */
function motionDuration(): number {
  const raw = getComputedStyle(document.documentElement)
    .getPropertyValue('--panel-motion-duration')
    .trim();
  const parsed = raw.endsWith('ms')
    ? parseFloat(raw)
    : raw.endsWith('s')
      ? parseFloat(raw) * 1000
      : FALLBACK_MOTION_MS;
  return Number.isFinite(parsed) && parsed > 0 ? parsed : FALLBACK_MOTION_MS;
}

/**
 * Публикация открытости панели на `body`.
 *
 * @remarks
 * Центр отодвигается правилом в стилях по признаку на `body` (`data-side-panel-*`)
 * и по ширине `--side-panel-<side>`. Стороны считаются порознь: при открытой
 * левой и открывшейся правой страница доезжает на разницу одним движением.
 *
 * При закрытии, пока открыта вторая панель, признак закрывающейся держится до
 * конца её хода: раскладка «обе панели» (сжатый центр) не должна слетать
 * на полпути, иначе центр распрямляется рывком, а уезжающая панель оказывается
 * поверх него. Когда второй панели нет, признак снимается сразу - страница
 * возвращается вместе с панелью. При размонтировании на переходе в другой
 * раздел новой странице даётся один кадр подхватить открытую панель.
 */
export function usePanelBodyState({
  open,
  side,
  width,
}: {
  readonly open: boolean;
  readonly side: 'left' | 'right';
  readonly width: string;
}): void {
  const openRef = useRef(open);
  openRef.current = open;

  useEffect(() => {
    if (!open) return;
    const body = document.body;
    const dataKey = side === 'left' ? 'sidePanelLeft' : 'sidePanelRight';
    const otherKey = side === 'left' ? 'sidePanelRight' : 'sidePanelLeft';
    const cssKey = side === 'left' ? '--side-panel-left' : '--side-panel-right';
    const release = () => {
      delete body.dataset[dataKey];
      body.style.removeProperty(cssKey);
    };
    /* Признак снимаем, только если на этой стороне уже нет открытой панели (своя заново открылась или новая страница). */
    const releaseUnlessReopened = () => {
      if (!document.querySelector(`aside[data-side="${side}"][data-open="true"]`)) release();
    };
    body.dataset[dataKey] = 'open';
    body.style.setProperty(cssKey, width);
    return () => {
      if (openRef.current) {
        requestAnimationFrame(releaseUnlessReopened);
        return;
      }
      /* 'prepaint' - подложка до гидратации, не открытая панель: её ход держать незачем. */
      if (body.dataset[otherKey] === 'open') {
        window.setTimeout(releaseUnlessReopened, motionDuration());
        return;
      }
      release();
    };
  }, [open, side, width]);
}
