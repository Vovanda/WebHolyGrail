import type { MediaRef } from './media';
import type { LinkRef } from './blocks';
import type { ThemeConfig } from './theme';
import type { SiteLayoutConfig } from './layout';
import type { ResolvedSiteNavigation, SiteNavigationSettings } from './navigation';
import { isModuleEnabled } from './modules';
import { CATALOG_HREF, shopSettings, type ShopSettingsInput } from './shop';

/**
 * Пункт меню — ссылка, у которой может быть один уровень вложенности.
 *
 * @remarks
 * Отдельный тип, а не расширение {@link LinkRef}: тот описывает ссылки внутри
 * блоков, где вложенность бессмысленна. Уровень ровно один — меню сайта,
 * а не файловое дерево; вторая вложенность на телефоне уже не открывается
 * пальцем и в шапке не помещается.
 */
export interface NavItem {
  /** Внутренний путь (`/about`) или абсолютный URL. */
  readonly href: string;
  /** Подпись пункта. */
  readonly label: string;
  /** Открывать ли в новой вкладке. */
  readonly external?: boolean;
  /** Подпункты — разделы внутри направления. */
  readonly children?: readonly LinkRef[];
}

/**
 * Глобальные настройки сайта — синглтон. Источник правды — Payload Global `SiteSettings`.
 *
 * @remarks
 * Контакты, лого, навигация, реквизиты — то что одинаково для всех страниц.
 * Не путать с {@link PageDoc} — это страничный документ, может быть много.
 * Глобал — один на сайт.
 */
export interface SiteSettings {
  /** Имя сайта (для `<title>` суффикса, header). */
  readonly siteName: string;
  /** Лого в header. */
  readonly logo?: MediaRef;
  /** Контакты для footer и блока Contacts. */
  readonly contacts: ContactsInfo;
  /** Как оплатить счёт: реквизиты, показываются у неоплаченного счёта. */
  readonly paymentNote?: string | null;
  /** Магазин: реквизиты, сроки, анкета; как есть из CMS - читается через `shopSettings`. */
  readonly shop?: ShopSettingsInput | null;
  /**
   * Основная навигация в header.
   *
   * @deprecated TODO(remove-legacy-main-footer-nav): удалить после обновления всех 5 сайтов на 0.8.0+ и Menus.
   */
  readonly mainNav: readonly NavItem[];
  /**
   * Дополнительная навигация в footer (если отличается от main).
   *
   * @deprecated TODO(remove-legacy-main-footer-nav): удалить после обновления всех 5 сайтов на 0.8.0+ и Menus.
   */
  readonly footerNav?: readonly NavItem[];
  /** Назначение меню из коллекции `Menus` по слотам (расширение поверх legacy mainNav/footerNav). */
  readonly navigationSlots?: SiteNavigationSettings | undefined;
  /** Вычисленные слоты навигации для текущего маршрута (подмешивается сервером при отрисовке). */
  readonly navigation?: ResolvedSiteNavigation | undefined;
  /** Соцсети для footer. */
  readonly social?: readonly SocialLink[];
  /** Конфигурация темы (light/dark/auto + user-toggle). */
  readonly theme?: ThemeConfig;
  /** Поведение шапки: держится ли она наверху при прокрутке. */
  readonly header?: HeaderSettings;
  /** Подпись в нижней строке подвала. */
  readonly footer?: FooterSettings;
  /** Счётчики аналитики и рекламы (грузятся только после согласия по категории). */
  readonly analytics?: AnalyticsSettings;
  /** Шаг секции по вертикали - общий для всех блоков страницы. */
  readonly blockSpace?: BlockSpaceSettings;
  /** Фон страницы - картинка под всем содержимым. */
  readonly pageBackground?: PageBackgroundSettings;
  /** Конфигурация layout — какие панели в каких слотах. См. R11. */
  readonly layout?: SiteLayoutConfig;
  /** Настройки видео, которые нужны странице. */
  readonly video?: VideoSettings;
  /**
   * Значения переключателей на момент запроса страницы.
   *
   * @remarks
   * Не поле глобала: сайт подмешивает ответ `/api/toggles` к настройкам, чтобы
   * синхронная отрисовка блоков знала, какие модули выключены
   * ({@link isModuleEnabled}).
   */
  readonly toggles?: Readonly<Record<string, boolean>>;
}

/**
 * Фон страницы: картинка на всю ширину под всем содержимым сайта.
 *
 * @remarks
 * Пусто - страница залита цветом темы, как раньше. Своя картинка для тёмной
 * темы не обязательна: без неё в тёмной показывается та же.
 */
export interface PageBackgroundSettings {
  readonly image?: MediaRef | null;
  readonly imageDark?: MediaRef | null;
  /** Вуаль цвета темы поверх фото в светлой теме, 0-95 %. */
  readonly veil?: number | null;
  /** То же в тёмной теме. */
  readonly veilDark?: number | null;
}

/**
 * Поведение шапки сайта.
 *
 * @remarks
 * По умолчанию шапка уезжает вместе со страницей, а наверху остаётся одна
 * кнопка меню - она липкая сама по себе и от этой настройки не зависит.
 * Владелец включает липкость, когда меню должно быть под рукой всё время.
 */
export interface HeaderSettings {
  /** Шапка держится наверху при прокрутке. По умолчанию нет. */
  readonly sticky?: boolean;
}

/** Ключ системного флага показа нижней полоски движка в `feature-toggles`. */
export const FOOTER_ENGINE_CREDIT_KEY = 'footer.engineCredit';
/** Ключ системного флага показа списка авторов сайта в `feature-toggles`. */
export const FOOTER_CREDITS_KEY = 'footer.credits';
/** Ключ системного флага еженедельного ping инстанса в `feature-toggles`. */
export const INSTANCE_PING_KEY = 'telemetry.instancePing';
/** Ключ системного флага плавного прыжка по якорям страницы (включён по умолчанию). */
export const SMOOTH_JUMP_KEY = 'ui.smoothJump';
/** Ключ системного флага базовой клиентской телеметрии P1 (`true` по умолчанию, отключается в `feature-toggles`). */
export const TELEMETRY_ENABLED_KEY = 'telemetry.enabled';
/** Ключ системного флага опциональных сигналов P2 (scroll_depth, rage_click, longtask; `false` по умолчанию). */
export const TELEMETRY_EXTENDED_KEY = 'telemetry.extended';

/** Проверяет, включён ли плавный прыжок по якорям (`true` по умолчанию, отключается флагом `ui.smoothJump`). */
export function isSmoothJumpEnabled(toggles?: Readonly<Record<string, boolean>> | null): boolean {
  return toggles?.[SMOOTH_JUMP_KEY] !== false;
}

/** Проверяет, включена ли базовая клиентская телеметрия P1 (`true` по умолчанию). */
export function isTelemetryEnabled(toggles?: Readonly<Record<string, boolean>> | null): boolean {
  return toggles?.[TELEMETRY_ENABLED_KEY] !== false;
}

/** Проверяет, включены ли опциональные сигналы второго приоритета P2 (`false` по умолчанию). */
export function isTelemetryExtendedEnabled(
  toggles?: Readonly<Record<string, boolean>> | null,
): boolean {
  return toggles?.[TELEMETRY_EXTENDED_KEY] === true;
}

/** Одна запись об авторе сайта (дизайнер, студия, верстальщик и т.д.). */
export interface FooterCreditItem {
  /** Обычный текст перед ссылкой (напр. «Дизайн -» или «Разработка сайта -»). */
  readonly label?: string | null;
  /** Имя или название (только оно становится ссылкой). */
  readonly name?: string | null;
  /** Ссылка (`http://` или `https://`). */
  readonly url?: string | null;
}

/** Ключ системного флага показа cookie-баннера согласия в `feature-toggles`. */
export const COOKIE_BANNER_KEY = 'privacy.cookieBanner';

/** Категория счётчика или пикселя для проверки согласия пользователя. */
export type ConsentCategory = 'necessary' | 'analytics' | 'marketing';

/** Провайдер подключаемого счётчика аналитики или рекламы (включая безкуковые `umami` и `rybbit`). */
export type AnalyticsProvider =
  | 'yandex_metrika'
  | 'google_analytics'
  | 'vk_pixel'
  | 'umami'
  | 'rybbit';

/** Один подключаемый счётчик/пиксель из админки. */
export interface AnalyticsCounter {
  readonly provider: AnalyticsProvider;
  readonly counterId: string;
  readonly category?: Exclude<ConsentCategory, 'necessary'>;
  /** URL скрипта для self-hosted провайдеров (`umami`, `rybbit`). */
  readonly scriptUrl?: string | null;
}

/** Настройки подключаемых счётчиков (Яндекс.Метрика, GA4, VK Pixel). */
export interface AnalyticsSettings {
  readonly counters?: readonly AnalyticsCounter[] | null;
}

/**
 * Настройки нижней части подвала (как у Тильды: два раздельных уровня).
 *
 * @remarks
 * Включение и выключение обоих уровней живёт в `feature-toggles`
 * (`FOOTER_ENGINE_CREDIT_KEY` и `FOOTER_CREDITS_KEY`), чтобы менять их
 * без выкладки и перекрывать через Infisical. Здесь только список авторов.
 */
export interface FooterSettings {
  /** Список авторов сайта (дизайнер, студия и т.д.) справа от копирайта. */
  readonly credits?: readonly FooterCreditItem[] | null;
}

/**
 * Шаг секции по вертикали.
 *
 * @remarks
 * Одно значение на все блоки страницы: владелец подбирает воздух разом, а не
 * блок за блоком. Отдельному блоку он по-прежнему задаёт своё - «Вид блока»
 * перебивает общий шаг.
 *
 * Значений два: узкий экран и широкий. Пишутся как есть, любой мерой CSS -
 * «1rem», «24px», «2.5vh»; пусто означает взять то, что задано в коде.
 */
export interface BlockSpaceSettings {
  /** Шаг на узком экране. По умолчанию один шрифт. */
  readonly narrow?: string;
  /** Шаг на широком экране, от 768 точек. По умолчанию полтора шрифта. */
  readonly wide?: string;
}

export interface ContactsInfo {
  /** Телефон для clickable `tel:` ссылки. Хранить в E.164: `+7912xxxxxxx`. */
  readonly phone?: string;
  /** Email для `mailto:`. */
  readonly email?: string;
  /** Физический адрес одной строкой. */
  readonly address?: string;
  /** Часы работы одной строкой: «ПН-ВС 11:00–22:00». */
  readonly hours?: string;
  /** Карта (Yandex/Google) — embed URL или координаты. */
  readonly mapEmbedUrl?: string;
}

export interface SocialLink {
  /** Идентификатор соцсети (vk, telegram, instagram, ...). Используется для иконки. */
  readonly platform: string;
  /** Полный URL профиля. */
  readonly url: string;
  /** Альтернативная подпись (если иконки нет). */
  readonly label?: string;
}

/**
 * Настройки видео, видимые сайту.
 *
 * @remarks
 * Здесь только то, что влияет на показ. Длина кода и срок его жизни остаются
 * в CMS: они нужны при выдаче кода, а странице о них знать незачем.
 */
export interface VideoSettings {
  /** Что показывать вместо закрытой записи. */
  readonly denied?: VideoDeniedSettings;
}

/**
 * Заглушка вместо закрытой записи.
 *
 * @remarks
 * Зритель, которому запись не открыта, должен понимать, что делать дальше.
 * Владелец задаёт это сам: у одного сайта это код доступа, у другого подписка,
 * у третьего вход в учётную запись.
 */
export interface VideoDeniedSettings {
  readonly title?: string;
  readonly note?: string;
  readonly actionLabel?: string;
  readonly actionHref?: string;
  /** Текст на время, пока нарезка ещё идёт. */
  readonly notReadyTitle?: string;
}

/**
 * Меню сайта: пункты владельца плюс вход в каталог, когда магазин включён.
 *
 * @deprecated TODO(remove-legacy-main-footer-nav): удалить после обновления всех 5 сайтов на 0.8.0+ и Menus.
 *
 * @remarks
 * Пункт каталога появляется сам (docs/whg/43-shop.md, «На сайте»): владелец включил
 * модуль - покупатель видит, куда идти. Если владелец сам поставил пункт на `/shop`,
 * второй не добавляется. Подпись - из настроек магазина.
 */
export function siteNav(settings: Pick<SiteSettings, 'mainNav' | 'toggles' | 'shop'>): NavItem[] {
  const nav = [...(settings.mainNav ?? [])];
  if (!isModuleEnabled(settings.toggles ?? {}, 'shop')) return nav;
  if (nav.some((item) => item.href.replace(/\/+$/, '') === CATALOG_HREF)) return nav;
  return [...nav, { href: CATALOG_HREF, label: shopSettings(settings.shop).menuTitle }];
}
