const HEADING_TAGS = new Set(['H1', 'H2', 'H3', 'H4', 'H5', 'H6']);
const HIGHLIGHT_ATTR = 'data-jump-highlight';

let activeEl: HTMLElement | null = null;
let clearTimer: ReturnType<typeof setTimeout> | null = null;

/**
 * Находит ближайший заголовок для мягкой подсветки при телепортации к `#anchorId`.
 *
 * @remarks
 * Если якорь висит на самой обёртке секции (`<div id="stack">`), подсвечивается
 * первый заголовок (`h1`–`h4`) внутри этой секции, чтобы взгляд сразу цеплялся
 * за название раздела, а не за пустую границу контейнера.
 */
export function findJumpHighlightTarget(
  anchorId: string,
  root?: Pick<Document, 'getElementById'>,
): HTMLElement | null {
  const doc = root ?? (typeof document !== 'undefined' ? document : undefined);
  if (!doc) return null;
  const cleanId = anchorId.replace(/^#/, '').trim();
  if (!cleanId) return null;

  let decoded = cleanId;
  try {
    decoded = decodeURIComponent(cleanId);
  } catch {
    decoded = cleanId;
  }

  const el = doc.getElementById(decoded) ?? doc.getElementById(cleanId);
  if (!el) return null;
  if (HEADING_TAGS.has(el.tagName) || el.id.startsWith('faq-')) {
    return el;
  }
  const innerHeading = el.querySelector<HTMLElement>('h1, h2, h3, h4');
  return innerHeading ?? el;
}

/**
 * Мягко подсвечивает целевой заголовок/блок на ~1.5 с при клике по якорной ссылке.
 */
export function triggerAnchorJumpHighlight(
  href: string,
  durationMs = 1550,
  root?: Pick<Document, 'getElementById'>,
): boolean {
  if ((typeof document === 'undefined' && !root) || !href.startsWith('#') || href.length < 2) {
    return false;
  }
  const target = findJumpHighlightTarget(href, root);
  if (!target) return false;

  if (clearTimer !== null) {
    clearTimeout(clearTimer);
    clearTimer = null;
  }
  if (activeEl && activeEl !== target) {
    activeEl.removeAttribute(HIGHLIGHT_ATTR);
  }

  // Сбрасываем атрибут и форсируем reflow, чтобы повторный клик по тому же якорю
  // снова проигрывал анимацию.
  target.removeAttribute(HIGHLIGHT_ATTR);
  void target.offsetWidth;
  target.setAttribute(HIGHLIGHT_ATTR, 'true');
  activeEl = target;

  clearTimer = setTimeout(() => {
    target.removeAttribute(HIGHLIGHT_ATTR);
    if (activeEl === target) activeEl = null;
    clearTimer = null;
  }, durationMs);

  return true;
}
