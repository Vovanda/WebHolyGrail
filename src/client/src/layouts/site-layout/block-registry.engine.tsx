import type { ReactNode } from 'react';
import type { BlockNode, SiteSettings } from 'contracts';
import { scopedAppearance, shopSettings, isModuleEnabled, moduleOfBlock } from 'contracts';

import { Header } from '@/blocks/layout/Header';
import { Footer } from '@/blocks/layout/Footer';
import { BannerSliderBlock } from '@/blocks/primitives/BannerSliderBlock';
import { CarouselSection } from '@/blocks/primitives/CarouselSection';
import { NavDrawer } from '@/blocks/layout/NavDrawer';
import { Hero } from '@/blocks/primitives/Hero';
import { HeroSplit } from '@/blocks/primitives/HeroSplit';
import { HeroCinematic } from '@/blocks/primitives/HeroCinematic';
import { CustomMarkup } from '@/blocks/primitives/CustomMarkup';
import { RequestForm } from '@/blocks/primitives/RequestForm';
import { DocumentList } from '@/blocks/primitives/DocumentList';
import { Cart } from '@/blocks/primitives/Shop/Cart';
import { Showcase } from '@/blocks/primitives/Shop/Showcase';
import { Gallery } from '@/blocks/primitives/Gallery';
import { InstallSnippet } from '@/blocks/primitives/InstallSnippet';
import { StackTransparency } from '@/blocks/primitives/StackTransparency';
import { ComparisonTable } from '@/blocks/primitives/ComparisonTable';
import { FeatureGrid } from '@/blocks/primitives/FeatureGrid';
import { BuiltWith } from '@/blocks/primitives/BuiltWith';
import { CtaBanner } from '@/blocks/primitives/CtaBanner';
import { Quote } from '@/blocks/primitives/Quote';
import { QuoteCycle } from '@/blocks/primitives/QuoteCycle';
import { Timeline } from '@/blocks/primitives/Timeline';
import { Prose } from '@/blocks/primitives/Prose';
import { WaveDivider } from '@/blocks/primitives/Separator/WaveDivider';
import { AchievementBanner } from '@/blocks/primitives/AchievementBanner';
import { CertifiedNotice } from '@/blocks/primitives/CertifiedNotice';
import { ReusableRef } from '@/blocks/primitives/ReusableRef';
import { PageRef } from '@/blocks/primitives/PageRef';
import { CollapsibleSection } from '@/blocks/primitives/CollapsibleSection';
import { FaqAccordion } from '@/blocks/primitives/FaqAccordion';
import { ArticlesSection } from '@/blocks/primitives/Blog/ArticlesSection';
import { ThreadsSection } from '@/blocks/primitives/Blog/ThreadsSection';
import { VideoSetSection } from '@/blocks/primitives/Video/VideoSetSection';
import { VideoSection } from '@/blocks/primitives/Video/VideoSection';
import { RichTextBlock } from '@/blocks/primitives/RichText';
import { PageOutlet } from '@/blocks/system/PageOutlet';
// WHG-specific landing blocks

/**
 * Реестр блоков движка - маппинг имени блока на компонент.
 *
 * @remarks
 * Набор ездит обновлением целиком и всегда полон: новый общий блок доезжает
 * до сайтов сам. Доменные блоки сайта дописываются в точке сборки рядом -
 * `block-registry.tsx`, которую обновление не трогает.
 *
 * Раньше реестр ездил зеркалом целиком, и регистрация доменного блока сайта
 * стиралась каждым обновлением (R10): в описании это даже было узаконено
 * словами «строку регистрации придётся вернуть».
 */
type BlockRenderer = (node: BlockNode, settings: SiteSettings, children?: ReactNode) => ReactNode;

export const engineRegistry: Record<string, BlockRenderer> = {
  header: (node, settings) => <Header node={node} settings={settings} />,
  footer: (node, settings) => <Footer node={node} settings={settings} />,
  'banner-slider': (node, settings) => <BannerSliderBlock node={node} settings={settings} />,
  carousel: (node, settings) => <CarouselSection node={node} settings={settings} />,
  'nav-drawer': (node, settings) => <NavDrawer node={node} settings={settings} />,
  hero: (node, settings) => <Hero node={node} settings={settings} />,
  'hero-split': (node, settings) => <HeroSplit node={node} settings={settings} />,
  'hero-cinematic': (node, settings) => <HeroCinematic node={node} settings={settings} />,
  'custom-markup': (node, settings) => <CustomMarkup node={node} settings={settings} />,
  'request-form': (node, settings) => <RequestForm node={node} settings={settings} />,
  'document-list': (node, settings) => <DocumentList node={node} settings={settings} />,
  'shop-showcase': (node, settings) => <Showcase node={node} settings={settings} />,
  'shop-cart': (node, settings) => (
    <Cart node={node} checkout={shopSettings(settings?.shop).checkout} />
  ),
  gallery: (node, settings) => <Gallery node={node} settings={settings} />,
  'install-snippet': (node, settings) => <InstallSnippet node={node} settings={settings} />,
  'stack-transparency': (node, settings) => <StackTransparency node={node} settings={settings} />,
  'comparison-table': (node, settings) => <ComparisonTable node={node} settings={settings} />,
  'feature-grid': (node, settings) => <FeatureGrid node={node} settings={settings} />,
  'built-with': (node, settings) => <BuiltWith node={node} settings={settings} />,
  'cta-banner': (node, settings) => <CtaBanner node={node} settings={settings} />,
  quote: (node, settings) => <Quote node={node} settings={settings} />,
  'quote-cycle': (node, settings) => <QuoteCycle node={node} settings={settings} />,
  timeline: (node, settings) => <Timeline node={node} settings={settings} />,
  prose: (node, settings) => <Prose node={node} settings={settings} />,
  'wave-divider': (node, settings) => <WaveDivider node={node} settings={settings} />,
  'achievement-banner': (node, settings) => <AchievementBanner node={node} settings={settings} />,
  'certified-notice': (node, settings) => <CertifiedNotice node={node} settings={settings} />,
  collapsible: (node, settings) => <CollapsibleSection node={node} settings={settings} />,
  'faq-accordion': (node, settings) => <FaqAccordion node={node} settings={settings} />,
  'articles-section': (node, settings) => <ArticlesSection node={node} settings={settings} />,
  'threads-section': (node) => <ThreadsSection node={node} />,
  video: (node, settings) => <VideoSection node={node} settings={settings} />,
  videoSet: (node, settings) => <VideoSetSection node={node} settings={settings} />,
  'rich-text': (node, settings) => <RichTextBlock node={node} settings={settings} />,
  'reusable-ref': (node, settings) => <ReusableRef node={node} settings={settings} />,
  'page-ref': (node, settings) => <PageRef node={node} settings={settings} />,
  'page-outlet': (_node, _settings, children) => <PageOutlet>{children}</PageOutlet>,
  // WHG-specific landing blocks
};

/**
 * CSS-классы скрытия блока на брейкпоинтах согласно `data.visibility`.
 *
 * @remarks
 * Дефолт всех `*` — `true` (видно везде), чтобы существующие записи без
 * `visibility` не пропали. Возвращает пустую строку если все три true
 * (нет смысла лепить классы).
 *
 * Breakpoints (Tailwind default):
 *  - mobile:  < 768px       (`max-md:`)
 *  - tablet:  768–1023px    (`md:max-lg:`)
 *  - desktop: ≥ 1024px      (`lg:`)
 */
function visibilityClass(node: BlockNode): string {
  const v = (
    node.data as
      | { visibility?: { desktop?: boolean; tablet?: boolean; mobile?: boolean } }
      | undefined
  )?.visibility;
  if (!v) return '';
  const desktop = v.desktop ?? true;
  const tablet = v.tablet ?? true;
  const mobile = v.mobile ?? true;
  if (desktop && tablet && mobile) return '';
  const classes: string[] = [];
  if (!mobile) classes.push('max-md:hidden');
  if (!tablet) classes.push('md:max-lg:hidden');
  if (!desktop) classes.push('lg:hidden');
  return classes.join(' ');
}

/**
 * Рендерит один BlockNode. Неизвестный тип логируется и игнорируется (graceful) —
 * чтобы новый блок в Payload-конфиге не положил весь сайт пока его React-имплементация
 * не доехала.
 *
 * Применяет visibility (если в `data.visibility` отключён один или несколько
 * брейкпоинтов — оборачивает в `<div>` с media-query классами).
 */
export function renderBlockNode(
  node: BlockNode,
  settings: SiteSettings,
  children?: ReactNode,
  registry: Record<string, BlockRenderer> = engineRegistry,
): ReactNode {
  /*
    Блок выключенного модуля не схлопывается: страница не должна прыгать, а
    владелец - гадать, куда делся блок. На его месте нейтральная плашка, данные
    блока в базе целы, и включённый модуль вернёт его как был.
  */
  if (!isModuleEnabled(settings.toggles ?? {}, moduleOfBlock(node.blockType))) {
    return (
      <section
        data-part="block-unavailable"
        className="mx-auto my-8 flex min-h-48 max-w-5xl items-center justify-center rounded-lg border border-border px-6 text-center text-muted"
      >
        Временно недоступно
      </section>
    );
  }
  const renderer = registry[node.blockType];
  if (!renderer) {
    if (process.env.NODE_ENV === 'development') {
      // eslint-disable-next-line no-console
      console.warn(
        `[block-registry] blockType="${node.blockType}" (id=${node.id}) не зарегистрирован. ` +
          `Добавь компонент в blocks/ и регистрируй здесь. Пока пропускаю.`,
      );
    }
    return null;
  }
  const rendered = renderer(node, settings, children);
  const vClass = visibilityClass(node);

  /*
    Свой стиль блока подставляется здесь, а не в каждом блоке: точка одна
    на все, и новый блок получает это сам собой.

    Стиль ограничен признаком блока: он действует на сам блок и на его
    содержимое и не достаёт до остальной страницы. Признак берётся от самой
    записи - у двух блоков одного вида на странице стили не перепутаются.

    Правило целится в содержимое обёртки, а не в саму обёртку: отступы и
    скругление у блока держит его собственный класс, и с обёртки до него
    не дотянуться - владелец пишет padding, а на странице ничего не меняется.

    Обёртка одна на признак и на видимость: вторая между ними увела бы стиль
    на пустой промежуточный узел.
  */
  const css = scopedAppearance(String(node.id ?? ''), blockCss(node), 'child');
  const anchor = blockAnchor(node);
  const wrapperClass = [anchor ? 'scroll-mt-24' : '', vClass].filter(Boolean).join(' ');

  if (!css && !wrapperClass && !anchor) return rendered;

  return (
    <>
      {css ? <style>{css}</style> : null}
      <div
        id={anchor}
        className={wrapperClass || undefined}
        data-block={css ? String(node.id ?? '') : undefined}
      >
        {rendered}
      </div>
    </>
  );
}

/** Свой стиль, если владелец его задал. */
function blockCss(node: BlockNode): string {
  const data = node.data as Record<string, unknown> | undefined;
  const css = data?.['appearanceCss'];
  return typeof css === 'string' ? css : '';
}

/**
 * Якорь секции для ссылок вида `/#stack`, `/#features`, `/#growth`.
 *
 * @remarks
 * Берётся из явного `anchor` или стандартного поля Payload `blockName` —
 * без отдельной миграции БД. Принимает только латинский slug (`[a-zA-Z][a-zA-Z0-9_-]*`),
 * чтобы произвольные подписи блоков в админке не становились битыми `id`.
 * Для `request-form` якорь ставит сам компонент, дубль здесь не нужен.
 */
export function blockAnchor(node: BlockNode): string | undefined {
  if (node.blockType === 'request-form') return undefined;
  const data = node.data as Record<string, unknown> | undefined;
  const raw = data?.['anchor'] ?? data?.['blockName'];
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  return /^[a-zA-Z][a-zA-Z0-9_-]*$/.test(trimmed) ? trimmed : undefined;
}
