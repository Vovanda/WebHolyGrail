/**
 * SidePanelBootstrap — синхронный pre-paint скрипт для push-панелей,
 * открывающихся по hash-адресу `#d=<kind>:<key>` (например, `DetailDrawer`).
 *
 * Запускается в начале `<body>` до первого кадра и гидратации React:
 * выставляет `data-resizing="true"`, `data-side-panel-{left|right}="prepaint"`,
 * ширину панели и реальную ширину окна `--vw` без скроллбара.
 * Благодаря этому при F5 или переходе по прямой ссылке с `#d=...` страница
 * сразу рисуется в открытом положении без прыжка и без анимации выезда.
 * После гидратации `SidePanel` переводит атрибут в `"open"`, и pre-paint
 * псевдоэлемент `body::before`/`::after` исчезает (не накладывается на тени
 * и не просвечивает сквозь прозрачные крылья во время анимации).
 */
export function SidePanelBootstrap({
  side,
  width = 'min(27.5rem, 90vw)',
  hashKinds,
}: {
  readonly side: 'left' | 'right';
  readonly width?: string;
  readonly hashKinds: readonly string[];
}) {
  const dataKey = side === 'left' ? 'sidePanelLeft' : 'sidePanelRight';
  const cssKey = side === 'left' ? '--side-panel-left' : '--side-panel-right';
  const escapedKinds = hashKinds
    .map((k) => k.replace(/[^a-z0-9_-]/gi, ''))
    .filter(Boolean)
    .join('|');
  if (!escapedKinds) return null;

  const safeWidth = width.replace(/['"\\;]/g, '');
  const code = `(function(){try{if(/^#d=(${escapedKinds})(:|%3A)/i.test(location.hash)){var b=document.body;if(!b.dataset.resizing)b.dataset.resizing='prepaint';b.dataset.${dataKey}='prepaint';b.style.setProperty('${cssKey}','${safeWidth}');var w=b.clientWidth||document.documentElement.clientWidth;if(w){document.documentElement.style.setProperty('--vw',w+'px');b.dataset.panelLayout=(window.matchMedia('(min-width:1024px)').matches&&w-440>=640)?'squeeze':'overlay';}setTimeout(function(){if(b.dataset.${dataKey}==='prepaint'){delete b.dataset.${dataKey};b.style.removeProperty('${cssKey}');if(b.dataset.resizing==='prepaint')delete b.dataset.resizing;}},1200);}}catch(e){}})();`;

  return <script dangerouslySetInnerHTML={{ __html: code }} />;
}
