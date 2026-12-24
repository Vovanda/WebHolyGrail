'use client';

import { useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';

import { cn } from '@/lib/utils';

import { useEscapeClose } from './SidePanel/useEscapeClose';
import { useOutsideClose } from './SidePanel/useOutsideClose';
import { usePanelBodyState } from './SidePanel/usePanelBodyState';
import { usePanelMount } from './SidePanel/usePanelMount';
import { usePanelOpen } from './SidePanel/usePanelOpen';
import { usePanelSettled } from './SidePanel/usePanelSettled';
import { usePanelTop } from './SidePanel/usePanelTop';
import { usePanelYield } from './SidePanel/usePanelYield';
import { useSwipeClose } from './SidePanel/useSwipeClose';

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
 * Заботы разнесены по хукам в `./SidePanel/`: открытие, монтирование портала,
 * оседание, верх от кнопки, публикация на `body`, ширина окна, закрытие по
 * клику/Esc, свайп. Сам компонент собирает их и рендерит слои.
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
  /** Наименьший отступ сверху, когда кнопка уехала за верх экрана: под шапку сайта. */
  readonly minTop?: number;
  /**
   * Откуда панель начинается по высоте.
   *
   * @remarks
   * `screen` - от верхнего края, во всю высоту: так ведёт себя навигация.
   * `trigger` - от кнопки, которой её открыли. Второе нужно там, где выше
   * кнопки на странице стоит что-то своё - баннер, заголовок плейлиста, - и
   * панель во весь экран накрывала бы его, а список оказывался бы далеко от
   * места, куда человек нажал.
   */
  readonly alignTop?: 'screen' | 'trigger';
  /** В режиме «рядом» (`squeeze`) не закрывать панель кликом мимо — закрытие по крестику или Esc. По умолчанию `true` для всех сдвигающих панелей. */
  readonly keepOpenOnDesktop?: boolean;
  readonly className?: string;
}

export function SidePanel({
  trigger,
  children,
  side = 'left',
  width = 'min(20rem, 86vw)',
  title,
  minTop = 80,
  alignTop = 'screen',
  open: openFromOutside,
  onOpenChange,
  keepOpenOnDesktop = true,
  className,
}: SidePanelProps) {
  const { open, setOpen, close } = usePanelOpen(openFromOutside, onOpenChange);
  const mounted = usePanelMount();
  const settled = usePanelSettled(open);

  const triggerRef = useRef<HTMLSpanElement | null>(null);
  const panelRef = useRef<HTMLElement | null>(null);
  const sheetRef = useRef<HTMLDivElement | null>(null);

  const { top, followTrigger } = usePanelTop({
    open,
    mounted,
    alignTop,
    minTop,
    triggerRef,
    panelRef,
  });
  usePanelBodyState({ open, side, width });
  useOutsideClose({ open, keepOpenOnDesktop, setOpen, panelRef, triggerRef });
  useEscapeClose({ open, close });
  usePanelYield({ open, side, close });
  useSwipeClose({ open, mounted, side, width, close, panelRef, sheetRef });

  const toggle = useCallback(() => {
    followTrigger();
    setOpen((value) => !value);
  }, [followTrigger, setOpen]);

  const layerStyle = {
    '--side-panel-width': width,
    ...(alignTop === 'trigger' ? { top: `${top}px` } : {}),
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
              Слои панели в едином глобальном порядке z-index:
              - z-13: непрозрачный лист фона панели (.side-panel-sheet)
              - z-14: цветные засветы от стенок (RowSlitGlow внутри Header/center/Footer — скроллятся 1:1 с ними!)
              - z-15: контент панели (.side-panel--push, прозрачный фон — фото и кнопки не красятся)
              - z-18: чёрная тень глубины щели (строго НАД контентом панели и ПОД стенками z-20)
            */}
            <div
              ref={sheetRef}
              aria-hidden="true"
              data-open={open ? 'true' : 'false'}
              data-side={side}
              style={layerStyle}
              className="side-panel-sheet"
            />
            <aside
              ref={panelRef}
              aria-hidden={!open}
              data-open={open ? 'true' : 'false'}
              data-settled={settled ? 'true' : 'false'}
              data-side={side}
              style={layerStyle}
              className={cn(
                'side-panel--push yarl__no_scroll_padding',
                panelClasses({ side, alignTop }),
                className,
              )}
            >
              {/*
                Шапка панели стоит на месте: прокручивается только содержимое.
                Иначе вместе со словом уезжает и закрытие, а другого видимого
                способа закрыть панель нет.
              */}
              {/*
                Шапка панели идёт вровень с шапкой сайта: та же высота, та же
                нижняя кромка. Иначе панель читается как приклеенная сбоку,
                а не как часть той же страницы.
              */}
              <div className="flex h-[var(--header-height)] shrink-0 items-center justify-between gap-2 border-b border-border px-4">
                <span className="text-body font-medium text-ink">{title ?? 'Панель'}</span>
                {/* Тот же вид, что у кнопки меню: обе живут в одной полосе по верху. */}
                <button
                  type="button"
                  onClick={close}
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

              {/* Прокручивается содержимое, а не панель целиком. */}
              <div className="side-panel__body flex-1 overflow-y-auto overscroll-contain p-4">
                {children}
              </div>
            </aside>
            {/*
              Единый контейнер теней глубины щели на z-18 (строго НАД контентом z-15 и
              ПОД стенками z-20/z-30) с overflow: hidden ровно по прямоугольнику панели:
              тени физически не могут вылезти за край панели даже при прозрачном
              PageBackdrop ([data-backdrop]) или в момент закрытия.
            */}
            <div
              aria-hidden="true"
              data-open={open ? 'true' : 'false'}
              data-side={side}
              style={layerStyle}
              className="side-panel-slit-host yarl__no_scroll_padding"
            >
              <SidePanelSlitEdge edge="outer" side={side} open={open} />
              <SidePanelSlitEdge edge="inner" side={side} open={open} />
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
  // Слой, сдвиг и движение заданы в стилях по признакам `data-open`
  // и `data-side`: классы-утилиты лежат слоем выше и перебивали правило
  // для широкого экрана, из-за чего панель влетала от края вместо того,
  // чтобы проступить на месте.
  return [
    'fixed bottom-0 flex flex-col overflow-hidden',
    // Начатая от кнопки панель не скругляется: скруглённый угол читается как
    // обрезанный кусок, а панель - это край экрана, а не карточка.
    //
    // Верх задан в стилях, а не классом: на широком экране панель начинается
    // ниже шапки сайта - шапка лежит слоем выше и накрывала бы её.
    alignTop === 'trigger' ? 'border-t' : '',
    // Заливка и лёгкая тень шва заданы в globals.css (.side-panel--push).
    'border-border',
    // Границы с обеих сторон: на широком экране панель встаёт по краю страницы,
    // а до края окна остаётся ещё поле, и внешний край панели повисает в пустоте.
    // Прижатая к краю окна вторую границу не показывает - она уходит за край.
    'border-x',
    mirrored ? 'left-0' : 'right-0',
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
