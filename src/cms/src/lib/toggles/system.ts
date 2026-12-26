import type { Payload } from 'payload';

import {
  COOKIE_BANNER_KEY,
  FOOTER_CREDITS_KEY,
  FOOTER_ENGINE_CREDIT_KEY,
  INSTANCE_PING_KEY,
  MODULES,
  SMOOTH_JUMP_KEY,
  moduleToggleKey,
} from 'contracts';

/**
 * Переключатели, которые знает сам движок.
 *
 * @remarks
 * Ветвление живёт в коде и приезжает обновлением всем сайтам, а сам
 * переключатель - запись в базе, и база у каждого сайта своя. Пока запись не
 * заведена, владелец видит поведение, но переключить его нечем: в списке
 * админки пусто. Так вышло с выбором плеера - на двух сайтах он был, на двух
 * других нет вовсе.
 *
 * Поэтому перечень лежит рядом с тем, кто эти признаки читает, и недостающие
 * заводятся при запуске. Значение уже заведённой записи не трогается: его
 * выбрал владелец.
 *
 * Добавляя сюда признак, пишите подпись словами: этот текст владелец увидит
 * в списке, и по нему решает, что переключает.
 */
export interface SystemToggle {
  readonly key: string;
  readonly title: string;
  readonly description: string;
  /** Группа в списке переключателей: по ней они собираются. */
  readonly group: string;
  /** Каким он должен быть у сайта, где о нём ещё не думали. */
  readonly enabled: boolean;
}

export const SYSTEM_TOGGLES: readonly SystemToggle[] = [
  {
    key: 'video.layout.vendor',
    title: 'Плеер: сторонний вид',
    group: 'Видео',
    description:
      'Выключен - запись играет в нашем плеере: панель, оглавление и код доступа собраны нами. Включён - берётся вид библиотеки. Переключается в любой момент, перекодировать записи не нужно.',
    enabled: false,
  },
  {
    key: FOOTER_ENGINE_CREDIT_KEY,
    title: 'Подвал: полоска «Работает на Web Holy Grail»',
    group: 'Подвал',
    description:
      'Включён - в самом низу страницы по центру показывается отдельная полоска со ссылкой на сайт Web Holy Grail. Выключен - полоска скрыта.',
    enabled: true,
  },
  {
    key: FOOTER_CREDITS_KEY,
    title: 'Подвал: авторы сайта',
    group: 'Подвал',
    description:
      'Включён - справа от копирайта показываются подписи авторов (дизайнер, студия и др.) из «Настройки сайта -> Оформление -> Подвал». По умолчанию выключен.',
    enabled: false,
  },
  {
    key: COOKIE_BANNER_KEY,
    title: 'Приватность: cookie-баннер согласия',
    group: 'Приватность',
    description:
      'Включён - показывает плашку согласия на cookie (Принять / Отклонить / Настроить). Также показывается автоматически, если на сайте подключён хотя бы один счётчик аналитики или рекламы.',
    enabled: false,
  },
  {
    key: SMOOTH_JUMP_KEY,
    title: 'Навигация: плавный прыжок по якорям',
    group: 'Оформление',
    description:
      'Включён - переходы по ссылкам-якорям на странице идут за фиксированное время (~0.6 с): близкие плавно скользят, дальние проходят через мягкую размытую полосу без долгой прокрутки (уважает reduced motion). Выключен - обычный переход браузера.',
    enabled: true,
  },
  {
    key: INSTANCE_PING_KEY,
    title: 'Обновления и предупреждения платформы',
    group: 'Платформа',
    description:
      'Получает важные предупреждения безопасности, исправления и новости релизов для вашей версии Web Holy Grail. Для проверки версии раз в неделю отправляется только домен сайта и номер версии (без личных данных и данных посетителей).',
    enabled: true,
  },
  /*
    Модули заводятся включёнными: сайт, где о модулях ещё не думали, уже
    пользуется ими, и выключить их обновлением значит забрать у владельца
    разделы (R10). Выключенными опциональные модули приходят только к новому
    сайту - их ставит стартовое наполнение.
  */
  ...MODULES.map(
    (m): SystemToggle => ({
      key: moduleToggleKey(m.key),
      title: `Модуль: ${m.title}`,
      group: 'Модули',
      description: `${m.description} Выключен - раздел скрыт в админке, его страницы и ручки не отвечают, блоки не ставятся; данные остаются.`,
      enabled: true,
    }),
  ),
];

/**
 * Заводит недостающие переключатели движка.
 *
 * @remarks
 * Возвращает, сколько записей появилось. Ошибку чтения списка не считаем
 * поводом что-то создавать: повторная попытка будет при следующем запуске,
 * а дубли пришлось бы разбирать руками.
 */
export async function adoptSystemToggles(payload: Payload): Promise<number> {
  const keys = SYSTEM_TOGGLES.map((t) => t.key);
  if (keys.length === 0) return 0;

  const known = await payload
    .find({
      collection: 'feature-toggles',
      depth: 0,
      limit: 500,
      where: { key: { in: keys } },
      overrideAccess: true,
    })
    .catch(() => null);

  if (!known) return 0;

  const present = new Set(known.docs.map((doc) => (doc as { key?: string }).key));
  let created = 0;

  for (const toggle of SYSTEM_TOGGLES) {
    if (present.has(toggle.key)) continue;

    const added = await payload
      .create({
        collection: 'feature-toggles',
        data: {
          title: toggle.title,
          key: toggle.key,
          group: toggle.group,
          description: toggle.description,
          production: toggle.enabled,
          staging: toggle.enabled,
          development: toggle.enabled,
        },
        overrideAccess: true,
      })
      .catch(() => null);

    if (added) created += 1;
  }

  return created;
}
