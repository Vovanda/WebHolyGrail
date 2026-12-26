import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { panelClasses } from './SidePanel';
import { SidePanelBootstrap } from './SidePanelBootstrap';

const GLOBALS_CSS = readFileSync(resolve(__dirname, '../../styles/globals.css'), 'utf8');
const SIDE_PANEL_CSS = readFileSync(resolve(__dirname, '../../styles/side-panel.css'), 'utf8');
const SIDEPANEL_TSX = readFileSync(resolve(__dirname, './SidePanel.tsx'), 'utf8');

describe('[DOCK-I1 / DOCK-I2 / DOCK-I3] SidePanel — инварианты геометрии, теней и pre-paint', () => {
  it('[DOCK-I1] panelClasses зеркальны для left и right, не вешают box-shadow и не конфликтуют с clip-хостом', () => {
    const left = panelClasses({ side: 'left', alignTop: 'screen' });
    const right = panelClasses({ side: 'right', alignTop: 'screen' });
    expect(left).toContain('side-panel--left');
    expect(left).not.toContain('side-panel--right');
    expect(right).toContain('side-panel--right');
    expect(right).not.toContain('side-panel--left');
    expect(left).not.toMatch(/\b(fixed|left-0|right-0|shadow-)/);
    expect(right).not.toMatch(/\b(fixed|left-0|right-0|shadow-)/);
  });

  it('SidePanelBootstrap выставляет prepaint, panelLayout и таймер-страховку без конфликта с порталом', () => {
    const html = renderToStaticMarkup(
      <SidePanelBootstrap side="right" hashKinds={['item', 'video']} />,
    );
    expect(html).toContain("b.dataset.sidePanelRight='prepaint'");
    expect(html).toContain("b.dataset.resizing='prepaint'");
    expect(html).toContain('b.dataset.panelLayout=');
    expect(html).toContain('setTimeout(');
    expect(html).not.toContain("b.dataset.sidePanelRight='open'");
  });

  it('pre-paint псевдоэлементы body::before/::after срабатывают только на data-side-panel-*="prepaint" и не конфликтуют с frozen', () => {
    expect(SIDE_PANEL_CSS).toContain("body[data-side-panel-left='prepaint']::before");
    expect(SIDE_PANEL_CSS).toContain("body[data-side-panel-right='prepaint']::after");
    expect(SIDE_PANEL_CSS).not.toMatch(/body\[data-side-panel-left\]::before/);
    expect(SIDE_PANEL_CSS).not.toMatch(/body\[data-side-panel-right\]::after/);
    expect(SIDE_PANEL_CSS).not.toContain('body[data-viewport-frozen]::after');
  });

  it('тени щели всегда тёмные (rgb 0 0 0), в том числе в тёмной теме — без белого свечения от --color-ink', () => {
    expect(SIDE_PANEL_CSS).toMatch(/--side-panel-shadow-strong:\s*rgb\(0 0 0/);
    expect(SIDE_PANEL_CSS).toMatch(
      /:root\[data-theme='dark'\][\s\S]*?--side-panel-shadow-strong:\s*rgb\(0 0 0/,
    );
    expect(SIDE_PANEL_CSS).not.toMatch(/--side-panel-shadow-[a-z]+:\s*color-mix\([^)]*--color-ink/);
  });

  it('[DOCK-I2] clip-хосты z-13/15/18 и единый хост теней .side-panel-slit-host обрезают без clip-path, mask-image и прозрачности', () => {
    const cssCode = SIDE_PANEL_CSS.replace(/\/\*[\s\S]*?\*\//g, '');
    expect(cssCode).toMatch(/\.side-panel-clip\s*\{[^}]*overflow:\s*hidden;/s);
    expect(cssCode).toMatch(
      /\.side-panel-slit-host\s*\{[^}]*z-index:\s*18;[^}]*overflow:\s*hidden;/s,
    );
    expect(cssCode).not.toContain('clip-path:');
    expect(cssCode).not.toMatch(/\.side-panel-(push|sheet)[^{]*\{[^}]*mask-image:/s);
    expect(cssCode).not.toMatch(/\.side-panel--(push|sheet)[^{]*\{[^}]*opacity:\s*0\b/s);
    expect(cssCode).not.toMatch(/@media\s*\([^)]*130[01]px/);
    expect(GLOBALS_CSS).toContain("@import './side-panel.css';");

    // Секция 10 (data-resizing / swapped / swap-in) идёт в самом конце файла с !important,
    // чтобы не проигрывать правилам squeeze (0,3,1) и settling.
    const squeezeClipIdx = cssCode.indexOf("body[data-panel-layout='squeeze'] .side-panel-clip");
    const resizingIdx = cssCode.indexOf('body[data-resizing]');
    const swapInIdx = cssCode.indexOf("[data-swap-in='snap']");
    expect(resizingIdx).toBeGreaterThan(squeezeClipIdx);
    expect(swapInIdx).toBeGreaterThan(squeezeClipIdx);
    expect(cssCode.slice(resizingIdx)).toContain('transition: none !important;');
    // Точная формула squeeze-крыльев без дыры между крылом и панелью на 1366–1920px.
    expect(cssCode).toContain('calc(max(0px, var(--sq-offset)) - var(--side-panel-left, 0px))');
  });

  it('[DOCK-I3] SidePanel инициализирует prevOpenRef=false (маунт с open=true регистрируется в автомате) и отслеживает смену side', () => {
    expect(SIDEPANEL_TSX).toContain('const prevOpenRef = useRef(false);');
    expect(SIDEPANEL_TSX).toContain('const prevSideRef = useRef(side);');
  });

  it('тело панели .side-panel__body не добавляет искусственный pb-16, вызывающий лишний скролл', () => {
    expect(SIDEPANEL_TSX).toContain('side-panel__body');
    expect(SIDEPANEL_TSX).not.toMatch(/side-panel__body[^"]*pb-16/);
  });

  it('подложка модалок и кнопки поверх фото используют тёмные scrim-токены, а не --color-ink', () => {
    expect(SIDE_PANEL_CSS).toMatch(/--scrim-on-media:\s*rgb\(0 0 0/);
    expect(SIDE_PANEL_CSS).toMatch(/--scrim-backdrop:\s*rgb\(0 0 0/);
    expect(GLOBALS_CSS).toMatch(/\.action-button--on-media\s*\{[^}]*var\(--scrim-on-media\)/s);
    expect(GLOBALS_CSS).toMatch(
      /\[data-part='detail-backdrop'\]\s*\{[^}]*var\(--scrim-backdrop\)/s,
    );
  });
});
