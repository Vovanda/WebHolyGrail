import type { Payload } from 'payload';

import { RKN_LINKS, resolveRknStatus, type RknPersonalDataInput } from './rkn-status';

/**
 * Честный статус уведомления в Роскомнадзор на главной странице админки.
 *
 * @remarks
 * Показывает 3 состояния:
 * - `not_sent`: предупреждение со ссылкой на подачу через ЕСИА и раздел «Данные».
 * - `submitted`: спокойное уведомление «на рассмотрении» с номером/ключом проверки
 *   и прямой ссылкой на проверку статуса.
 * - `registered`: баннер скрыт.
 */
export async function ComplianceNotice({ payload }: { payload: Payload }) {
  const settings = (await payload
    .findGlobal({ slug: 'site-settings', depth: 0 })
    .catch(() => null)) as { personalData?: RknPersonalDataInput } | null;

  const personalData = settings?.personalData;
  const status = resolveRknStatus(personalData);

  if (status === 'registered') return null;

  if (status === 'submitted') {
    const number = personalData?.rknSubmissionNumber?.trim();
    const key = personalData?.rknSubmissionKey?.trim();

    return (
      <div
        style={{
          border: '1px solid var(--theme-success-500, #0284c7)',
          background: 'var(--theme-elevation-50, #f0f9ff)',
          color: 'var(--theme-elevation-800, #1a1515)',
          borderRadius: '.375rem',
          padding: '1rem 1.25rem',
          marginBottom: '1.5rem',
          lineHeight: 1.55,
        }}
      >
        <strong style={{ display: 'block', marginBottom: '.4rem' }}>
          Уведомление в Роскомнадзор подано - на рассмотрении
        </strong>
        {(number || key) && (
          <p style={{ margin: '0 0 .5rem' }}>
            {number && (
              <span>
                Номер проверки: <strong>{number}</strong>
              </span>
            )}
            {number && key && ' · '}
            {key && (
              <span>
                Ключ: <strong>{key}</strong>
              </span>
            )}
          </p>
        )}
        <p style={{ margin: '0 0 .5rem' }}>
          Проверить статус можно на{' '}
          <a href={RKN_LINKS.statusCheck} target="_blank" rel="noopener noreferrer">
            сайте Роскомнадзора
          </a>
          . Когда придёт номер записи в реестре операторов, впишите его в{' '}
          <a href="/admin/globals/site-settings">Настройки сайта → Данные</a> и переведите статус в
          «В реестре (номер получен)».
        </p>
      </div>
    );
  }

  return (
    <div
      style={{
        border: '1px solid var(--theme-warning-500, #d97706)',
        background: 'var(--theme-warning-50, #fffbeb)',
        color: 'var(--theme-elevation-800, #1a1515)',
        borderRadius: '.375rem',
        padding: '1rem 1.25rem',
        marginBottom: '1.5rem',
        lineHeight: 1.55,
      }}
    >
      <strong style={{ display: 'block', marginBottom: '.4rem' }}>
        Уведомление в Роскомнадзор не подано
      </strong>
      <p style={{ margin: '0 0 .6rem' }}>
        На сайте есть форма, которая собирает имя и контакт, - значит владелец сайта считается
        оператором персональных данных и обязан подать уведомление. Это бесплатно и делается через{' '}
        <a href={RKN_LINKS.esiaForm} target="_blank" rel="noopener noreferrer">
          Госуслуги (ЕСИА) на сайте РКН
        </a>{' '}
        примерно за полчаса.
      </p>
      <p style={{ margin: '0 0 .6rem' }}>
        Пошаговая инструкция, какие данные собрать и готовые тексты для копирования находятся в{' '}
        <a href="/admin/globals/site-settings">Настройки сайта → Данные</a>. Сразу после отправки
        переведите статус в «Подано, на рассмотрении» и сохраните номер и ключ проверки.
      </p>
      <p style={{ margin: 0, opacity: 0.85 }}>
        Техническая часть со стороны сайта уже сделана: согласие в форме, политика на отдельной
        странице, данные хранятся в России, база зашифрована.
      </p>
    </div>
  );
}
