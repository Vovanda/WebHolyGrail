/**
 * Точки расширения (порты) ядра Web Holy Grail для внешних модулей.
 *
 * @remarks
 * В MIT-шаблоне живут только интерфейсы и безопасные `no-op` реализации
 * (без ограничений, без шифрования, без биллинга). Коммерческие пакеты из
 * приватного `whg-modules` подключают свои реализации при сборке образа.
 */

export interface QuotaCheckResult {
  readonly allowed: boolean;
  readonly usedBytes: number;
  /** `null` означает отсутствие ограничения (дефолт MIT). */
  readonly limitBytes: number | null;
  readonly reason?: string;
}

export interface MediaUsageSummary {
  readonly usedBytes: number;
  readonly limitBytes: number | null;
}

/** Контроль квот (например, объём S3 для медиа по тарифу). */
export interface QuotaPort {
  checkMediaUpload(nextBytes: number): Promise<QuotaCheckResult>;
  getMediaUsage(): Promise<MediaUsageSummary>;
}

/** Проверка оплаченных модулей и числовых лимитов тарифа. */
export interface EntitlementPort {
  hasModule(moduleKey: string): boolean;
  /** `null` означает отсутствие ограничения (дефолт MIT). */
  getLimit(key: string): number | null;
}

/** Расширение конвейера обработки медиа (например, шифрование HLS в `whg-video-drm`). */
export interface MediaPipelinePort {
  readonly key: string;
  afterHlsBuild?(input: { readonly mediaId: string; readonly hlsPrefix: string }): Promise<void>;
}

/**
 * Дефолтная реализация квот для MIT-шаблона: без ограничений.
 */
export const NOOP_QUOTA_PORT: QuotaPort = {
  async checkMediaUpload() {
    return { allowed: true, usedBytes: 0, limitBytes: null };
  },
  async getMediaUsage() {
    return { usedBytes: 0, limitBytes: null };
  },
};

/**
 * Дефолтная реализация прав для MIT-шаблона: модули и лимиты не ограничены.
 */
export const NOOP_ENTITLEMENT_PORT: EntitlementPort = {
  hasModule() {
    return true;
  },
  getLimit() {
    return null;
  },
};

/**
 * Единая проверка лимита по байтам для реализаций `QuotaPort`.
 */
export function evaluateByteQuota(
  usedBytes: number,
  nextBytes: number,
  limitBytes: number | null,
): QuotaCheckResult {
  const safeUsed = Math.max(0, usedBytes);
  const safeNext = Math.max(0, nextBytes);
  if (limitBytes === null) {
    return { allowed: true, usedBytes: safeUsed, limitBytes: null };
  }
  const safeLimit = Math.max(0, limitBytes);
  if (safeUsed + safeNext > safeLimit) {
    return {
      allowed: false,
      usedBytes: safeUsed,
      limitBytes: safeLimit,
      reason: 'Превышена квота дискового пространства',
    };
  }
  return { allowed: true, usedBytes: safeUsed, limitBytes: safeLimit };
}
