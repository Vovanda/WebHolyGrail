/**
 * Политика доступа к потоку — единственное место, где решается «можно или нет».
 *
 * @remarks
 * Вынесено отдельным слоем не ради красоты: сюда придёт биллинг. Сейчас правило
 * простое — открытое видео смотрят все, закрытое только вошедшие. Когда
 * появятся подписки, меняется реализация этого интерфейса, а нарезка, эндпоинт
 * и плеер остаются нетронутыми.
 *
 * Инстанс шаблона может подставить свою реализацию — например, проверку оплаты
 * конкретного плейлиста — не трогая generic-код.
 */

/** Что известно о запрашивающем. */
export interface Viewer {
  /** `null` — не вошёл. */
  readonly userId: string | number | null;
  /**
   * Видео загружен этим зрителем.
   *
   * @remarks
   * Автор смотрит своё всегда: иначе перед публикацией нельзя убедиться, что
   * залит нужный файл, — закрытый видео не открылся бы даже тому, кто его
   * загрузил.
   *
   * Роль администратора площадки такого права не даёт: для чужой платной
   * подборки он посторонний, и молчаливый доступ ко всему превратил бы
   * управление сайтом в возможность выкачать чужое.
   */
  readonly ownsVideo?: boolean | undefined;
  /**
   * Опознание зрителя, не заводившего учётную запись.
   *
   * @remarks
   * Приходит из токена и служит тем же, чем учётная запись у вошедшего: по нему
   * находятся права. Промо-доступ по коду для того и существует, чтобы человек
   * не заводил учётную запись ради одной подборки.
   *
   * Права при этом лежат записями, а не в токене: иначе их нельзя отозвать.
   */
  readonly visitorMarker?: string | undefined;
}

/** Что известно о видео. */
export interface RequestedVideo {
  readonly id: string | number;
  readonly access: 'public' | 'private';
}

export type AccessDecision =
  | { readonly allowed: true }
  /**
   * Причина нужна не для текста на странице — его владелец пишет сам, — а
   * чтобы страница знала, что показать вместо плеера: у закрытого это поле
   * ввода кода.
   */
  | { readonly allowed: false; readonly reason: 'not-entitled' };

export interface AccessPolicy {
  decide(video: RequestedVideo, viewer: Viewer): Promise<AccessDecision>;
}

/**
 * Базовая политика: открытое смотрят все, закрытое - никто.
 *
 * Матрица решений (`[VIDEO-A*]`):
 * - `[VIDEO-A1]` `access === 'public'` -> `allowed: true` для любого зрителя;
 * - `[VIDEO-A2]` `access === 'private' && viewer.ownsVideo` -> `allowed: true` (автор);
 * - `[VIDEO-A3]` `access === 'private' && !viewer.ownsVideo` -> `allowed: false, reason: 'not-entitled'`.
 */
export const openOnlyPolicy: AccessPolicy = {
  async decide(video, viewer) {
    // [VIDEO-A1]
    if (video.access === 'public') return { allowed: true };
    // [VIDEO-A2] / [VIDEO-A3]
    return viewer.ownsVideo ? { allowed: true } : { allowed: false, reason: 'not-entitled' };
  },
};
