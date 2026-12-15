'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { cn } from '@/lib/utils';

let clientHydrated = false;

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
  /** На широком экране (>= 1024px) не закрывать панель кликом мимо — закрытие по крестику или Esc. */
  readonly keepOpenOnDesktop?: boolean;
  readonly className?: string;
}

/** Сколько карточек должно быть видно, чтобы список читался списком. */
const MIN_VISIBLE_CARDS = 3;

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
  keepOpenOnDesktop = false,
  className,
}: SidePanelProps) {
  /*
    Состояние живёт внутри, пока снаружи не сказали иначе. Так панель с кнопкой
    работает как прежде, а та, что открывается адресом, слушается вызывающего.
  */
  const outer = openFromOutside !== undefined;
  const [own, setOwn] = useState(false);
  const open = outer ? openFromOutside : own;
  const setOpen = useCallback(
    (next: boolean | ((value: boolean) => boolean)) => {
      const value = typeof next === 'function' ? next(open) : next;
      if (!outer) setOwn(value);
      onOpenChange?.(value);
    },
    [open, outer, onOpenChange],
  );
  // Портал доступен только в браузере: на сервере узла body ещё нет.
  // После первой гидратации при мягком переходе между страницами магазина портал
  // может монтироваться сразу, чтобы открытая панель не пропадала на кадр.
  const [mounted, setMounted] = useState(() => clientHydrated);
  useEffect(() => {
    clientHydrated = true;
    setMounted(true);
  }, []);

  // Скроллбар панели показывается только после завершения выезда и мгновенно
  // прячется при начале закрытия, чтобы серая полоса не портила кромку в движении.
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    if (!open) {
      setSettled(false);
      return;
    }
    if (typeof document !== 'undefined' && document.body.dataset['resizing'] === 'true') {
      setSettled(true);
      return;
    }
    const raw =
      typeof window !== 'undefined'
        ? getComputedStyle(document.documentElement)
            .getPropertyValue('--panel-motion-duration')
            .trim()
        : '';
    const parsed = raw.endsWith('ms')
      ? parseFloat(raw)
      : raw.endsWith('s')
        ? parseFloat(raw) * 1000
        : 520;
    const ms = Number.isFinite(parsed) && parsed > 0 ? parsed : 520;
    const t = setTimeout(() => setSettled(true), ms);
    return () => clearTimeout(t);
  }, [open]);

  const close = useCallback(() => setOpen(false), [setOpen]);

  const triggerRef = useRef<HTMLSpanElement | null>(null);
  const panelRef = useRef<HTMLElement | null>(null);
  const sheetRef = useRef<HTMLDivElement | null>(null);
  // Верх панели: с какой высоты экрана она начинается.
  const [top, setTop] = useState(0);

  /*
    Верх панели держится уровня кнопки, пока та видна, и прилипает к верху
    экрана, когда кнопка уезжает выше. Страница при этом стоит на месте:
    человек нажал в середине статьи и остался там же, а список появился рядом.
  */
  const followTrigger = useCallback(() => {
    if (alignTop !== 'trigger') return;
    // На телефоне панель занимает экран целиком и идёт от верха: равняться там
    // не с чем - страницы рядом не видно, а кнопка остаётся за кадром.
    if (window.innerWidth < 1024) {
      setTop(0);
      return;
    }
    // Координаты берём у самой кнопки: обёртка стоит с `display: contents`,
    // своего бокса не имеет и отдаёт нули.
    const rect = triggerRef.current?.firstElementChild?.getBoundingClientRect();
    if (!rect) return;

    let next = Math.max(rect.top, minTop);

    /*
      Панель, начатая слишком низко, показывает пустоту и край первой карточки.
      Считаем, сколько нужно на три карточки с шапкой, и поднимаем верх ровно
      настолько, чтобы они поместились.

      Три - тот минимум, по которому видно, что это список, а не одинокая
      карточка внизу экрана.
    */
    const panel = panelRef.current;
    const card = panel?.querySelector('li, [data-panel-card]');
    const head = panel?.firstElementChild;
    if (card && head) {
      const needed =
        card.getBoundingClientRect().height * MIN_VISIBLE_CARDS +
        head.getBoundingClientRect().height;
      const available = window.innerHeight - next;
      if (available < needed) next = Math.max(minTop, window.innerHeight - needed);
    }

    setTop(next);
  }, [alignTop, minTop]);

  useEffect(() => {
    if (!open || alignTop !== 'trigger') return;
    followTrigger();
    window.addEventListener('scroll', followTrigger, { passive: true });
    window.addEventListener('resize', followTrigger);
    return () => {
      window.removeEventListener('scroll', followTrigger);
      window.removeEventListener('resize', followTrigger);
    };
  }, [open, alignTop, followTrigger]);

  /*
    Сколько отодвинуто с каждой стороны. Стороны считаются порознь: при
    открытой левой и открывшейся правой страница доезжает на разницу одним
    движением. С общим признаком на обе стороны сдвиг менял знак и проходил
    через ноль - страница дёргалась к исходному месту и обратно.
  */
  const openRef = useRef(open);
  openRef.current = open;

  useEffect(() => {
    if (!open) return;
    const body = document.body;
    const dataKey = side === 'left' ? 'sidePanelLeft' : 'sidePanelRight';
    const cssKey = side === 'left' ? '--side-panel-left' : '--side-panel-right';
    body.dataset[dataKey] = 'open';
    body.style.setProperty(cssKey, width);
    return () => {
      // Если пользователь закрыл панель (`openRef.current === false`), снимаем признак сразу,
      // чтобы страница вернулась плавно вместе с панелью. Если компонент размонтировался
      // при переходе на другой раздел, даём новой странице один кадр подхватить открытую панель.
      if (!openRef.current) {
        delete body.dataset[dataKey];
        body.style.removeProperty(cssKey);
        return;
      }
      requestAnimationFrame(() => {
        if (!document.querySelector(`aside[data-side="${side}"][data-open="true"]`)) {
          delete body.dataset[dataKey];
          body.style.removeProperty(cssKey);
        }
      });
    };
  }, [open, side, width]);

  /*
    Пока тянут край окна, движение выключено.

    Ширина панели и отступ страницы считаются от ширины окна, а на них висит
    переход - при плавном растягивании каркас догонял окно с задержкой и всё
    дёргалось. Признак снимается через мгновение после последнего изменения,
    и обычное открытие панели снова идёт с движением.
  */
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;

    // Публикуем реальную ширину окна без полосы прокрутки (как foqlens/panel.js),
    // чтобы --side-gutter и положение панели совпадали с листом пиксель в пиксель.
    function syncViewportWidth() {
      const w = document.body.clientWidth || document.documentElement.clientWidth;
      document.documentElement.style.setProperty('--vw', `${w}px`);
    }
    syncViewportWidth();

    // ResizeObserver на <body> ловит появление/исчезновение скроллбара (как в foqlens/panel.js).
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncViewportWidth) : null;
    ro?.observe(document.body);

    function onResize() {
      syncViewportWidth();
      document.body.dataset['resizing'] = 'true';
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        delete document.body.dataset['resizing'];
      }, 160);
    }

    window.addEventListener('resize', onResize);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', onResize);
      if (timer) clearTimeout(timer);
      delete document.body.dataset['resizing'];
    };
  }, []);

  /*
    Нажатие мимо панели её закрывает, и при этом доходит до того, на что
    нажали: кнопки в шапке - тема, меню - остаются рабочими с первого раза.
    Прозрачный слой поверх страницы съедал бы это первое нажатие.

    Закрываем по нажатию целиком, а не по его началу. На узком окне страница
    возвращается на всю ширину панели, и кнопка, которая едет вместе с ней,
    успевала уйти из-под пальца между началом нажатия и его концом: панель
    закрывалась, а меню не открывалось - приходилось нажимать второй раз.
    К концу нажатия кнопка своё уже отработала.
  */
  useEffect(() => {
    if (!open) return;
    function onClick(event: MouseEvent) {
      const target = event.target as Element | null;
      if (!target) return;
      const path = typeof event.composedPath === 'function' ? event.composedPath() : [];
      if (
        panelRef.current &&
        (panelRef.current.contains(target) || path.includes(panelRef.current))
      ) {
        return;
      }
      if (
        triggerRef.current &&
        (triggerRef.current.contains(target) || path.includes(triggerRef.current))
      ) {
        return;
      }
      // Порталы поверх панели (PhotoLightbox / yet-another-react-lightbox, диалоги)
      // монтируются прямо в document.body снаружи panelRef: клик по их кнопкам
      // (зум, стрелки, слайд) не должен закрывать SidePanel на мобилке (< 1024px).
      if (
        target.closest('.yarl__root, .yarl__portal, [role="dialog"]') ||
        path.some(
          (node) =>
            node instanceof Element && node.matches('.yarl__root, .yarl__portal, [role="dialog"]'),
        )
      ) {
        return;
      }
      // На ПК сдвигающая панель стоит рядом с контентом (карта/каталог/новости):
      // клик мимо неё не должен закрывать панель и дёргать страницу туда-сюда — есть крестик и Esc.
      if (keepOpenOnDesktop && window.innerWidth >= 1024) return;
      // Клик по другой карточке (#d= / data-detail-dialog) обновляет содержимое
      // открытой панели, а не закрывает её.
      if (target.closest('[data-detail-dialog], a[href^="#d="]')) return;
      // На широком экране быстрые фильтры, сброс и поиск относятся к той же работе,
      // что и открытая панель — не захлопываем её при клике по ним.
      if (window.innerWidth >= 1024 && target.closest('[data-side-panel-keep]')) return;
      setOpen(false);
    }
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, [open, keepOpenOnDesktop]);

  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      // Escape должен закрывать только верхний модал (PhotoLightbox / диалог), а не панель под ним.
      if (
        document.querySelector('.yarl__portal, .yarl__root, [role="dialog"][aria-modal="true"]')
      ) {
        return;
      }
      close();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, close]);

  /*
    Закрытие боковой панели свайпом к её краю на тачскринах:
    для left — свайп влево, для right — свайп вправо. Во время жеста
    синхронно двигаем и саму панель, и --side-panel-<side> на body, чтобы
    страница, крылья и тени ехали за пальцем 1:1; карусели и вертикальный
    скролл внутри панели не перехватываются.
  */
  useEffect(() => {
    if (!open) return;
    const panel = panelRef.current;
    if (!panel) return;

    const cssKey = side === 'left' ? '--side-panel-left' : '--side-panel-right';
    const dir = side === 'left' ? -1 : 1;

    let tracking = false;
    let lockedHorizontal = false;
    let startX = 0;
    let startY = 0;
    let startTime = 0;
    let dragPx = 0;
    let panelW = 0;

    const hasHorizontalScroller = (target: EventTarget | null): boolean => {
      let el = target instanceof Element ? target : null;
      while (el && el !== panel) {
        if (el.getAttribute('data-part') === 'carousel-viewport') return true;
        if (el.scrollWidth > el.clientWidth + 2) {
          const ox = window.getComputedStyle(el).overflowX;
          if (ox === 'auto' || ox === 'scroll') return true;
        }
        el = el.parentElement;
      }
      return false;
    };

    const resetInlineDrag = () => {
      delete document.body.dataset['resizing'];
      panel.style.removeProperty('transform');
      sheetRef.current?.style.removeProperty('transform');
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      if (hasHorizontalScroller(e.target)) return;
      const t = e.touches[0]!;
      tracking = true;
      lockedHorizontal = false;
      startX = t.clientX;
      startY = t.clientY;
      startTime = Date.now();
      dragPx = 0;
      panelW = panel.getBoundingClientRect().width || 320;
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!tracking || e.touches.length !== 1) return;
      const t = e.touches[0]!;
      const dx = t.clientX - startX;
      const dy = t.clientY - startY;

      if (!lockedHorizontal) {
        if (Math.abs(dy) > 10 && Math.abs(dy) >= Math.abs(dx)) {
          tracking = false;
          return;
        }
        if (dx * dir > 12 && Math.abs(dx) > Math.abs(dy) * 1.25) {
          lockedHorizontal = true;
          document.body.dataset['resizing'] = 'true';
        } else {
          return;
        }
      }

      if (e.cancelable) e.preventDefault();
      dragPx = Math.max(0, Math.min(panelW, dx * dir));
      const tx = `translateX(${dir * dragPx}px)`;
      panel.style.transform = tx;
      if (sheetRef.current) sheetRef.current.style.transform = tx;
      document.body.style.setProperty(cssKey, `max(0px, calc(${width} - ${dragPx}px))`);
    };

    const onTouchEnd = () => {
      if (!tracking) return;
      tracking = false;
      if (!lockedHorizontal) return;
      lockedHorizontal = false;

      const elapsed = Math.max(1, Date.now() - startTime);
      const velocity = dragPx / elapsed;
      const shouldClose =
        dragPx >= Math.max(72, panelW * 0.25) || (dragPx >= 36 && velocity >= 0.45);

      resetInlineDrag();
      if (shouldClose) {
        close();
      } else {
        document.body.style.setProperty(cssKey, width);
      }
    };

    panel.addEventListener('touchstart', onTouchStart, { passive: true });
    panel.addEventListener('touchmove', onTouchMove, { passive: false });
    panel.addEventListener('touchend', onTouchEnd, { passive: true });
    panel.addEventListener('touchcancel', onTouchEnd, { passive: true });

    return () => {
      panel.removeEventListener('touchstart', onTouchStart);
      panel.removeEventListener('touchmove', onTouchMove);
      panel.removeEventListener('touchend', onTouchEnd);
      panel.removeEventListener('touchcancel', onTouchEnd);
      if (lockedHorizontal) {
        resetInlineDrag();
        document.body.style.setProperty(cssKey, width);
      }
    };
  }, [open, side, width, close]);

  const toggle = () => {
    followTrigger();
    setOpen((value) => !value);
  };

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
              <div className="side-panel__body flex-1 overflow-y-auto overscroll-contain p-4 pb-16">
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
