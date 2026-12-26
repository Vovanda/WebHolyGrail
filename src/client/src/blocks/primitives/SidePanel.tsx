'use client';

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { cn } from '@/lib/utils';

import {
  getActiveDockWidth,
  notifyPanelClosed,
  notifyPanelOpened,
  setBodySwapWidth,
  usePanelDock,
  type DockPanelEntry,
} from './SidePanel/panel-dock';
import type { CloseReason, PanelOpenOrigin } from './SidePanel/panel-machine';
import { useEscapeClose } from './SidePanel/useEscapeClose';
import { useOutsideClose } from './SidePanel/useOutsideClose';
import { usePanelMount } from './SidePanel/usePanelMount';
import { usePanelOpen } from './SidePanel/usePanelOpen';
import { usePanelSettled } from './SidePanel/usePanelSettled';
import { useSwipeClose } from './SidePanel/useSwipeClose';

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

/**
 * Боковая панель, которая сдвигает контент, а не перекрывает его.
 *
 * @remarks
 * Второй режим боковой панели рядом с overlay-drawer навигации: там окно
 * ложится поверх страницы, здесь страница отъезжает. Разница по смыслу: overlay
 * говорит «вернись, когда закончишь», сдвиг — «это часть той же работы»,
 * поэтому список серии, оглавление и фильтры удобнее сдвигом.
 *
 * Состояние живёт внутри панели, а центр отодвигается правилом в стилях по
 * признаку на `body`. Это сделано намеренно: конфигурация панелей у нас
 * сериализуемая (R5+) и React-узлов не хранит, а поднимать состояние в лейаут
 * ради одного числа значило бы связать его со всеми страницами сразу.
 *
 * На узком экране страница отъезжает целиком, на широком — ужимается: место
 * есть, и выталкивать правый край за экран незачем.
 *
 * Заботы разнесены по модулям в `./SidePanel/`: чистый конечный автомат
 * `panel-machine.ts`, синхронный адаптер дока `panel-dock.ts` (публикация на `body`
 * и 1-слотная история), синхронизация ширины окна `useViewportSync.ts`, открытие,
 * монтирование портала, оседание, закрытие по клику/Esc и свайп. Сам компонент
 * собирает их и рендерит три clip-хоста.
 */
export interface SidePanelProps {
  /**
   * Кнопка, которая открывает панель. Рисуется вызывающим кодом.
   *
   * @remarks
   * Необязательна: панель открывают и снаружи - нажатием по карточке в списке
   * или адресом страницы. Тогда своей кнопки у неё нет вовсе.
   */
  readonly trigger?: (props: { open: () => void; isOpen: boolean }) => React.ReactNode;
  /**
   * Открыта ли панель, когда этим распоряжается вызывающий код.
   *
   * @remarks
   * Без этого поля панель ведёт себя как прежде: держит состояние сама и
   * открывается только своей кнопкой. С ним - слушается снаружи, и закрытие
   * (крестик, Escape, нажатие мимо) сообщается через `onOpenChange`.
   *
   * Второй вход понадобился карточке, которую открывают по адресу с решёткой:
   * нажали в списке - панель выехала, поделились ссылкой - открылась сразу.
   */
  readonly open?: boolean;
  /** Панель просит открыть или закрыть себя: нажали мимо, крестик, Escape. */
  readonly onOpenChange?: (open: boolean) => void;
  readonly children: React.ReactNode;
  readonly side?: 'left' | 'right';
  /**
   * Ширина панели: она же задаёт, насколько отъезжает контент.
   *
   * @remarks
   * На телефоне панель занимает почти весь экран, оставляя полоску страницы
   * сбоку. Полоска нужна: по ней видно, что страница никуда не делась и лежит
   * рядом, а нажатие по ней возвращает обратно.
   */
  readonly width?: string;
  readonly title?: string | undefined;
  /** Иконка панели для переключения иконками-табами, когда на одной стороне открыто/зарегистрировано `>= 2` панелей. */
  readonly icon?: React.ReactNode | undefined;
  /** @deprecated Не используется (R10-совместимость сигнатуры). */
  readonly minTop?: number;
  /** @deprecated Панель всегда начинается от верхнего края экрана (R10-совместимость сигнатуры). */
  readonly alignTop?: 'screen' | 'trigger';
  /** В режиме «рядом» (`squeeze`) не закрывать панель кликом мимо — закрытие по крестику или Esc. По умолчанию `true` для всех сдвигающих панелей. */
  readonly keepOpenOnDesktop?: boolean;
  /** Shareable hash этой панели (например `#d=dog:mars`), если она синхронизируется с адресом. */
  readonly hash?: string | null | undefined;
  /** Управлять ли 1-слотной записью в `window.history` через конечный автомат дока (по умолчанию `true`). */
  readonly manageHistory?: boolean | undefined;
  readonly className?: string;
}

export function SidePanel({
  trigger,
  children,
  side = 'left',
  width = 'min(20rem, 86vw)',
  title,
  icon,
  alignTop = 'screen',
  open: openFromOutside,
  onOpenChange,
  keepOpenOnDesktop = true,
  hash = null,
  manageHistory = true,
  className,
}: SidePanelProps) {
  const panelId = useId();
  const { open, setOpen, close } = usePanelOpen(openFromOutside, onOpenChange);
  const [swapped, setSwapped] = useState(false);
  const [swapInWidth, setSwapInWidth] = useState<string | null>(null);
  const prevOpenRef = useRef(false);
  const prevSideRef = useRef(side);
  const prevHashRef = useRef(hash);
  const prevWidthRef = useRef(width);
  const keepOpenRef = useRef(keepOpenOnDesktop);
  keepOpenRef.current = keepOpenOnDesktop;
  const userActionRef = useRef(false);
  const dockClosingRef = useRef(false);
  const mounted = usePanelMount();
  const settled = usePanelSettled(open);

  const triggerRef = useRef<HTMLSpanElement | null>(null);
  const panelRef = useRef<HTMLElement | null>(null);
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const slitHostRef = useRef<HTMLDivElement | null>(null);

  const closeFromDock = useCallback(() => {
    dockClosingRef.current = true;
    close();
  }, [close]);

  const requestClose = useCallback(
    (reason: CloseReason) => {
      dockClosingRef.current = false;
      const closed = notifyPanelClosed({ id: panelId, side, reason, keepOpenOnDesktop });
      if (!closed) return;
      if (!dockClosingRef.current) {
        dockClosingRef.current = true;
        close();
      }
    },
    [panelId, side, keepOpenOnDesktop, close],
  );

  const handleSuperseded = useCallback(() => setSwapped(true), []);
  const activate = useCallback(() => {
    userActionRef.current = true;
    setOpen(true);
  }, [setOpen]);
  const closeByButton = useCallback(() => requestClose('button'), [requestClose]);
  const closeByEscape = useCallback(() => requestClose('escape'), [requestClose]);
  const closeBySwipe = useCallback(() => requestClose('swipe'), [requestClose]);
  const setOpenFromOutsideClick = useCallback(
    (next: boolean | ((value: boolean) => boolean)) => {
      const resolved = typeof next === 'function' ? next(open) : next;
      if (!resolved) requestClose('outside');
    },
    [open, requestClose],
  );

  // [DOCK-I3] Регистрация в реестре выполняется в useLayoutEffect до notifyPanelOpened.
  const dockTabs = usePanelDock({
    id: panelId,
    side,
    title: title ?? 'Панель',
    width,
    icon,
    open,
    pinTab: Boolean(trigger),
    activate,
    deactivate: closeByButton,
    deactivateFromDock: closeFromDock,
    onSuperseded: handleSuperseded,
  });

  /*
    [DOCK-T1 / DOCK-T2 / DOCK-I3] Синхронная (до paint) отправка переходов в конечный автомат дока:
    - при подмене панели на той же стороне (`DOCK-T2`) новая панель и `body` на 1 кадр встают
      в прежнюю ширину (`data-swap-in="snap"`), а затем синхронно перетекают в собственную `width`;
    - при контролируемом закрытии снаружи (`open={false}`) обновляет автомат и `body`.
  */
  useIsomorphicLayoutEffect(() => {
    const wasOpen = prevOpenRef.current;
    const prevSide = prevSideRef.current;
    const prevHash = prevHashRef.current;
    const prevWidthVal = prevWidthRef.current;
    prevOpenRef.current = open;
    prevSideRef.current = side;
    prevHashRef.current = hash;
    prevWidthRef.current = width;

    if (!open) {
      setSwapInWidth(null);
      if (wasOpen) {
        const fromDock = dockClosingRef.current;
        dockClosingRef.current = false;
        if (!fromDock) {
          notifyPanelClosed({
            id: panelId,
            side: prevSide,
            reason: 'button',
            keepOpenOnDesktop: keepOpenRef.current,
          });
        }
      }
      return;
    }

    const sideChanged = wasOpen && prevSide !== side;
    if (sideChanged) {
      notifyPanelClosed({
        id: panelId,
        side: prevSide,
        reason: 'unmount',
        keepOpenOnDesktop: keepOpenRef.current,
      });
    }

    setSwapped(false);
    dockClosingRef.current = false;

    if (!wasOpen || sideChanged) {
      const isUser = userActionRef.current;
      userActionRef.current = false;
      const origin: PanelOpenOrigin = hash ? 'hash' : isUser ? 'user' : 'initial';
      const fallbackWidth = getActiveDockWidth(side, panelId);
      const { swapFromWidth } = notifyPanelOpened({
        id: panelId,
        side,
        width,
        origin,
        hash,
        manageHistory,
      });
      const startWidth = swapFromWidth ?? fallbackWidth;
      if (!startWidth || startWidth === width) {
        setSwapInWidth(null);
        return;
      }
      setSwapInWidth(startWidth);
      setBodySwapWidth(side, startWidth);
      return;
    }

    if (prevHash !== hash || prevWidthVal !== width) {
      notifyPanelOpened({
        id: panelId,
        side,
        width,
        origin: hash ? 'hash' : 'user',
        hash,
        manageHistory,
      });
    }
  }, [open, side, panelId, width, hash, manageHistory]);

  /*
    [DOCK-T2] Отдельный эффект для 2-rAF сброса `swapInWidth`, чтобы изменение
    `hash`/`manageHistory` в течение первых двух кадров не отменяло возврат ширины.
  */
  useEffect(() => {
    if (!swapInWidth || !open) return;
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        setSwapInWidth(null);
        setBodySwapWidth(side, width);
      });
    });
    return () => {
      cancelAnimationFrame(raf1);
      if (raf2) cancelAnimationFrame(raf2);
    };
  }, [swapInWidth, open, side, width]);

  const effectiveWidth = swapInWidth ?? width;

  useOutsideClose({
    open,
    keepOpenOnDesktop,
    setOpen: setOpenFromOutsideClick,
    panelRef,
    triggerRef,
  });
  useEscapeClose({ open, close: closeByEscape });
  useSwipeClose({
    open,
    mounted,
    side,
    width,
    close: closeBySwipe,
    panelRef,
    sheetRef,
    slitHostRef,
  });

  const toggle = useCallback(() => {
    if (open) {
      requestClose('button');
      return;
    }
    userActionRef.current = true;
    setOpen(true);
  }, [open, requestClose, setOpen]);

  const layerStyle = {
    '--side-panel-width': effectiveWidth,
  } as React.CSSProperties;

  return (
    <>
      {/* Своей кнопки может не быть вовсе: панель открывают снаружи. */}
      {trigger && (
        <span ref={triggerRef} className="contents">
          {trigger({ open: toggle, isOpen: open })}
        </span>
      )}

      {/*
        Панель живёт в самом низу страницы, отдельно от каркаса.
        Каркас при открытии отъезжает целиком, а `fixed` внутри сдвинутого
        родителя отсчитывается от него же - панель уехала бы вместе со
        страницей и скрылась за краем экрана.
      */}
      {mounted &&
        createPortal(
          <>
            {/*
              [DOCK-I1 / DOCK-I2 / DOCK-I3] Три слоя панели в едином корневом z-порядке,
              каждый в своём фиксированном clip-хосте (.side-panel-clip, overflow: hidden)
              ровно по границе центра:
              - z-13: непрозрачный лист фона панели (.side-panel-sheet)
              - z-14: цветные засветы от стенок (RowSlitGlow внутри Header/center/Footer)
              - z-15: контент панели (.side-panel--push)
              - z-18: чёрная тень глубины щели (.side-panel-slit-host)
            */}
            <div
              aria-hidden="true"
              data-layer="sheet"
              data-open={open ? 'true' : 'false'}
              data-swapped={swapped ? 'true' : undefined}
              data-swap-in={swapInWidth ? 'snap' : undefined}
              data-side={side}
              style={layerStyle}
              className="side-panel-clip yarl__no_scroll_padding"
            >
              <div
                ref={sheetRef}
                aria-hidden="true"
                data-open={open ? 'true' : 'false'}
                data-swapped={swapped ? 'true' : undefined}
                data-swap-in={swapInWidth ? 'snap' : undefined}
                data-side={side}
                className="side-panel-sheet"
              />
            </div>
            <div
              data-layer="content"
              data-open={open ? 'true' : 'false'}
              data-swapped={swapped ? 'true' : undefined}
              data-swap-in={swapInWidth ? 'snap' : undefined}
              data-side={side}
              style={layerStyle}
              className="side-panel-clip yarl__no_scroll_padding"
            >
              <aside
                ref={panelRef}
                aria-hidden={!open}
                data-open={open ? 'true' : 'false'}
                data-swapped={swapped ? 'true' : undefined}
                data-swap-in={swapInWidth ? 'snap' : undefined}
                data-settled={settled ? 'true' : 'false'}
                data-side={side}
                className={cn('side-panel--push', panelClasses({ side, alignTop }), className)}
              >
                {/*
                  Шапка панели идёт вровень с шапкой сайта: та же высота, та же
                  нижняя кромка. Когда на стороне `>= 2` панелей, рядом с крестиком
                  показываются компактные иконки-табы переключения (модель AVOX).
                */}
                <div className="flex h-[var(--header-height)] shrink-0 items-center justify-between gap-2 border-b border-border px-4">
                  <span className="min-w-0 truncate text-body font-medium text-ink">
                    {title ?? 'Панель'}
                  </span>
                  <div className="flex shrink-0 items-center gap-1">
                    {dockTabs.length >= 2 && (
                      <DockTabStrip tabs={dockTabs} activeId={panelId} side={side} />
                    )}
                    {/* Тот же вид, что у кнопки меню: обе живут в одной полосе по верху. */}
                    <button
                      type="button"
                      onClick={closeByButton}
                      aria-label="Закрыть"
                      className="action-button"
                    >
                      <svg
                        width="16"
                        height="16"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        aria-hidden="true"
                      >
                        <path d="M6 6l12 12M18 6L6 18" />
                      </svg>
                    </button>
                  </div>
                </div>

                {/* Прокручивается содержимое, а не панель целиком. */}
                <div className="side-panel__body flex-1 overflow-y-auto overscroll-contain p-4">
                  {children}
                </div>
              </aside>
            </div>
            {/*
              Единый контейнер теней глубины щели на z-18 (строго НАД контентом z-15 и
              ПОД стенками z-20/z-30) внутри своего clip-хоста по границе центра.
            */}
            <div
              aria-hidden="true"
              data-layer="slit"
              data-open={open ? 'true' : 'false'}
              data-swapped={swapped ? 'true' : undefined}
              data-swap-in={swapInWidth ? 'snap' : undefined}
              data-side={side}
              style={layerStyle}
              className="side-panel-clip yarl__no_scroll_padding"
            >
              <div
                ref={slitHostRef}
                aria-hidden="true"
                data-open={open ? 'true' : 'false'}
                data-swapped={swapped ? 'true' : undefined}
                data-swap-in={swapInWidth ? 'snap' : undefined}
                data-side={side}
                className="side-panel-slit-host"
              >
                <SidePanelSlitEdge edge="outer" side={side} open={open} />
                <SidePanelSlitEdge edge="inner" side={side} open={open} />
              </div>
            </div>
          </>,
          document.body,
        )}
    </>
  );
}

/**
 * Классы панели: положение, оформление и состояние.
 *
 * @remarks
 * Вынесено отдельной функцией, чтобы левая и правая стороны оставались
 * зеркальными. Раньше это проверялось только глазами, и любая правка одной
 * стороны легко расходилась с другой.
 *
 * Панель читается как углубление в странице: фон темнее и по верхней кромке
 * идёт тень внутрь. Без этого список висит на том же фоне, что и страница.
 *
 * Длительность и кривая движения общие со страницей: панель и содержимое едут
 * как одно целое, без догоняющего рывка.
 */
export function panelClasses({
  side,
  alignTop,
}: {
  readonly side: 'left' | 'right';
  readonly alignTop: 'screen' | 'trigger';
}): string {
  const mirrored = side === 'left';
  // Положение и сдвиг внутри .side-panel-clip задаются в styles/side-panel.css по data-side и data-open:
  // утилиты fixed/left-0/right-0 не вешаем, чтобы не конфликтовать с привязкой к внутренней стенке хоста.
  return [
    'flex flex-col overflow-hidden',
    alignTop === 'trigger' ? 'border-t' : '',
    'border-border',
    'border-x',
    mirrored ? 'side-panel--left' : 'side-panel--right',
  ]
    .filter(Boolean)
    .join(' ');
}

/**
 * Одна кромка чёрной тени глубины щели (`z-18`, над контентом панели `z-15` и под стенками `z-20`).
 * Цветные засветы живут внутри самих полос (`RowSlitGlow`, `z-14`), поэтому скроллятся 1:1 с ними.
 */
function SidePanelSlitEdge({
  edge,
  side,
  open,
}: {
  readonly edge: 'outer' | 'inner';
  readonly side: 'left' | 'right';
  readonly open: boolean;
}) {
  return (
    <div
      aria-hidden="true"
      data-open={open ? 'true' : 'false'}
      data-side={side}
      data-edge={edge}
      className="side-panel-slit"
    >
      <span className="side-panel-slit__shadow" />
    </div>
  );
}

/** Полоса иконок-табов для переключения между несколькими панелями одной стороны (модель AVOX). */
function DockTabStrip({
  tabs,
  activeId,
  side,
}: {
  readonly tabs: readonly DockPanelEntry[];
  readonly activeId: string;
  readonly side: 'left' | 'right';
}) {
  const listRef = useRef<HTMLDivElement | null>(null);

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const keys = ['ArrowLeft', 'ArrowRight', 'Home', 'End'];
    if (!keys.includes(event.key)) return;
    const buttons = listRef.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]');
    if (!buttons || buttons.length === 0) return;
    const current = Array.from(buttons).indexOf(document.activeElement as HTMLButtonElement);
    let next = current;
    if (event.key === 'ArrowRight') next = (current + 1) % buttons.length;
    else if (event.key === 'ArrowLeft') next = (current - 1 + buttons.length) % buttons.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = buttons.length - 1;
    if (next >= 0 && next !== current) {
      event.preventDefault();
      buttons[next]?.focus();
    }
  };

  return (
    <>
      <div
        ref={listRef}
        role="tablist"
        aria-label="Переключение панелей"
        data-part="side-panel-tabs"
        onKeyDown={onKeyDown}
        className="flex items-center gap-1"
      >
        {tabs.map((tab) => {
          const active = tab.id === activeId;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              tabIndex={active ? 0 : -1}
              title={tab.title}
              aria-label={tab.title}
              data-part="side-panel-tab"
              data-active={active ? 'true' : undefined}
              onClick={() => (active ? tab.deactivate() : tab.activate())}
              className={cn('action-button', active && '!border-accent !bg-accent !text-accent-fg')}
            >
              {tab.icon ?? <DefaultPanelIcon side={side} />}
            </button>
          );
        })}
      </div>
      <span aria-hidden="true" className="mx-0.5 h-4 w-px bg-border" />
    </>
  );
}

function DefaultPanelIcon({ side }: { readonly side: 'left' | 'right' }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <line x1={side === 'left' ? 9 : 15} y1="4" x2={side === 'left' ? 9 : 15} y2="20" />
    </svg>
  );
}
