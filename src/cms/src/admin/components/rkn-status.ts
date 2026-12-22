export type RknNotificationStatus = 'not_sent' | 'submitted' | 'registered';

export interface RknPersonalDataInput {
  readonly rknStatus?: string | null;
  readonly rknNotified?: boolean | null;
  readonly rknRegistryNumber?: string | null;
  readonly rknSubmissionNumber?: string | null;
  readonly rknSubmissionKey?: string | null;
}

export const RKN_LINKS = {
  esiaForm: 'https://esia2.rkn.gov.ru/auth/pdform',
  form: 'https://pd.rkn.gov.ru/operators-registry/notification/form/',
  statusCheck: 'https://pd.rkn.gov.ru/operators-registry/notification_check/',
} as const;

/**
 * Определяет честный статус уведомления в Роскомнадзор.
 *
 * @remarks
 * Приоритет: явный `rknStatus` (`submitted` / `registered` / `not_sent`).
 * Если указан `rknRegistryNumber`, считается `registered`.
 * Для обратной совместимости: если `rknStatus` не задан (или `not_sent`),
 * а старая галочка `rknNotified === true`, считается `registered`.
 */
export function resolveRknStatus(data?: RknPersonalDataInput | null): RknNotificationStatus {
  if (!data) return 'not_sent';
  if (data.rknRegistryNumber?.trim()) return 'registered';
  if (data.rknStatus === 'registered') return 'registered';
  if (data.rknStatus === 'submitted') return 'submitted';
  if (data.rknNotified === true) return 'registered';
  return 'not_sent';
}
