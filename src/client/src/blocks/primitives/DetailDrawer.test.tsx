import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { DetailDrawer } from './DetailDrawer';

describe('DetailDrawer', () => {
  it('delegates left/right placement to push SidePanel without modal backdrop', () => {
    const rightHtml = renderToStaticMarkup(
      <DetailDrawer slug="dog:mars" placement="right" title="Марс">
        <div>Карточка</div>
      </DetailDrawer>,
    );
    const leftHtml = renderToStaticMarkup(
      <DetailDrawer slug="dog:mars" placement="left">
        <div>Карточка</div>
      </DetailDrawer>,
    );

    // SidePanel монтирует портал в браузере и не рисует modal backdrop.
    expect(rightHtml).not.toContain('detail-backdrop');
    expect(leftHtml).not.toContain('detail-backdrop');
  });

  it('keeps center placement as modal dialog with backdrop', () => {
    const centerHtml = renderToStaticMarkup(
      <DetailDrawer slug="code:1" placement="center">
        <div>Ввод кода</div>
      </DetailDrawer>,
    );

    expect(centerHtml).toContain('detail-backdrop');
    expect(centerHtml).toContain('role="dialog"');
    expect(centerHtml).toContain('aria-modal="true"');
  });
});
