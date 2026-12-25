import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

const CMS_ROOT = resolve(__dirname, '../../..');

function readCmsFile(relPath: string): string {
  return readFileSync(resolve(CMS_ROOT, relPath), 'utf8');
}

describe('инварианты производительности и чистоты админки (нехрупкие регресс-тесты)', () => {
  it('InspectorSpineOverlay отписывает ResizeObserver от удалённых узлов и дебаунсит пересчёт', () => {
    const src = readCmsFile('src/admin/components/InspectorSpineOverlay.tsx');
    expect(src).toContain('resizeObserver.unobserve(');
    expect(src).toContain('SPINE_DEBOUNCE_MS');
    expect(src).toContain('isRelevantSpineMutation');
    expect(src).toContain('measureContainers');
    expect(src).toContain('commitContainerPlans');
  });

  it.each([
    'src/admin/components/OrderSummaryPanel.tsx',
    'src/admin/components/OrderBuyerPreviewField.tsx',
    'src/admin/components/ShopActionsField.tsx',
  ])('%s использует fetchJsonDedup вместо дублирующихся параллельных GET заказа', (file) => {
    const src = readCmsFile(file);
    expect(src).toContain('fetchJsonDedup');
  });

  it('провайдеры PreviewPaneControls и BlockDrawerControls фильтруют мутации DOM и не сдвигают useId', () => {
    const previewSrc = readCmsFile('src/admin/components/PreviewPaneControls.tsx');
    const drawerSrc = readCmsFile('src/admin/components/BlockDrawerControls.tsx');
    expect(previewSrc).toContain('return <>{children}</>;');
    expect(drawerSrc).toContain('return <>{children}</>;');
    expect(previewSrc).toContain('records.some');
    expect(drawerSrc).toContain('records.some');
  });

  it('next.config.ts отключает devtoolSegmentExplorer (защита от ложного 1 Issue в Next 15.5 dev)', () => {
    const cfg = readCmsFile('next.config.ts');
    expect(cfg).toContain('devtoolSegmentExplorer: false');
  });
});
