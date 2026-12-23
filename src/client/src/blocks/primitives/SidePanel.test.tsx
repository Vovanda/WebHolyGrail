import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { panelClasses } from './SidePanel';
import { SidePanelBootstrap } from './SidePanelBootstrap';

const GLOBALS_CSS = readFileSync(resolve(__dirname, '../../styles/globals.css'), 'utf8');
const SIDEPANEL_TSX = readFileSync(resolve(__dirname, './SidePanel.tsx'), 'utf8');
const OUTSIDE_CLOSE = readFileSync(resolve(__dirname, './SidePanel/useOutsideClose.ts'), 'utf8');
const ESCAPE_CLOSE = readFileSync(resolve(__dirname, './SidePanel/useEscapeClose.ts'), 'utf8');

describe('SidePanel — инварианты геометрии, теней и pre-paint', () => {
  it('panelClasses зеркальны для left и right и не вешают box-shadow на саму панель', () => {
    const left = panelClasses({ side: 'left', alignTop: 'screen' });
    const right = panelClasses({ side: 'right', alignTop: 'screen' });
    expect(left).toContain('left-0');
    expect(left).not.toContain('right-0');
    expect(right).toContain('right-0');
    expect(right).not.toContain('left-0');
    expect(left).not.toMatch(/\bshadow-/);
    expect(right).not.toMatch(/\bshadow-/);
  });

  it('SidePanelBootstrap выставляет prepaint (не open), чтобы body::before/::after не конфликтовали с порталом', () => {
    const html = renderToStaticMarkup(
      <SidePanelBootstrap side="right" hashKinds={['item', 'video']} />,
    );
    expect(html).toContain("b.dataset.sidePanelRight='prepaint'");
    expect(html).toContain("b.dataset.resizing='true'");
    expect(html).not.toContain("b.dataset.sidePanelRight='open'");
  });

  it('pre-paint псевдоэлементы body::before/::after срабатывают только на data-side-panel-*="prepaint"', () => {
    expect(GLOBALS_CSS).toContain("body[data-side-panel-left='prepaint']::before");
    expect(GLOBALS_CSS).toContain("body[data-side-panel-right='prepaint']::after");
    expect(GLOBALS_CSS).not.toMatch(/body\[data-side-panel-left\]::before/);
    expect(GLOBALS_CSS).not.toMatch(/body\[data-side-panel-right\]::after/);
  });

  it('тени щели всегда тёмные (rgb 0 0 0), в том числе в тёмной теме — без белого свечения от --color-ink', () => {
    expect(GLOBALS_CSS).toMatch(/--side-panel-shadow-strong:\s*rgb\(0 0 0/);
    expect(GLOBALS_CSS).toMatch(
      /:root\[data-theme='dark'\][\s\S]*?--side-panel-shadow-strong:\s*rgb\(0 0 0/,
    );
    expect(GLOBALS_CSS).not.toMatch(/--side-panel-shadow-[a-z]+:\s*color-mix\([^)]*--color-ink/);
  });

  it('единый хост теней .side-panel-slit-host обрезает тени по контуру панели на z-18', () => {
    expect(GLOBALS_CSS).toMatch(
      /\.side-panel-slit-host\s*\{[^}]*z-index:\s*18;[^}]*overflow:\s*hidden;/s,
    );
  });

  it('тело панели .side-panel__body не добавляет искусственный pb-16, вызывающий лишний скролл', () => {
    expect(SIDEPANEL_TSX).toContain('side-panel__body');
    expect(SIDEPANEL_TSX).not.toMatch(/side-panel__body[^"]*pb-16/);
  });

  it('клик и Escape внутри лайтбокса/диалога не закрывают SidePanel', () => {
    expect(OUTSIDE_CLOSE).toContain('.yarl__root');
    expect(OUTSIDE_CLOSE).toContain('[role="dialog"]');
    expect(ESCAPE_CLOSE).toContain('[role="dialog"][aria-modal="true"]');
  });

  it('подложка модалок и кнопки поверх фото используют тёмные scrim-токены, а не --color-ink', () => {
    expect(GLOBALS_CSS).toMatch(/--scrim-on-media:\s*rgb\(0 0 0/);
    expect(GLOBALS_CSS).toMatch(/--scrim-backdrop:\s*rgb\(0 0 0/);
    expect(GLOBALS_CSS).toMatch(/\.action-button--on-media\s*\{[^}]*var\(--scrim-on-media\)/s);
    expect(GLOBALS_CSS).toMatch(
      /\[data-part='detail-backdrop'\]\s*\{[^}]*var\(--scrim-backdrop\)/s,
    );
  });
});
