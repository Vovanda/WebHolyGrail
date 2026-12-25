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
      <section
        className="whg-compliance whg-compliance--info"
        aria-label="Статус уведомления в Роскомнадзор"
      >
        <div className="whg-compliance__row">
          <span className="whg-compliance__dot" aria-hidden="true" />
          <strong className="whg-compliance__title">
            Уведомление в Роскомнадзор подано - на рассмотрении
          </strong>
          {(number || key) && (
            <span className="whg-compliance__meta">
              {number && `№ ${number}`}
              {number && key && ' · '}
              {key && `ключ ${key}`}
            </span>
          )}
          <span className="whg-compliance__links">
            <a href={RKN_LINKS.statusCheck} target="_blank" rel="noopener noreferrer">
              Проверить статус ↗
            </a>
            <a href="/admin/globals/site-settings">Настройки сайта → Данные</a>
          </span>
        </div>
        <details className="whg-compliance__details">
          <summary className="whg-compliance__toggle">Что делать после регистрации</summary>
          <div className="whg-compliance__body">
            <p>
              Проверить статус можно на{' '}
              <a href={RKN_LINKS.statusCheck} target="_blank" rel="noopener noreferrer">
                сайте Роскомнадзора
              </a>
              . Когда придёт номер записи в реестре операторов, впишите его в{' '}
              <a href="/admin/globals/site-settings">Настройки сайта → Данные</a> и переведите
              статус в «В реестре (номер получен)».
            </p>
          </div>
        </details>
      </section>
    );
  }

  return (
    <section
      className="whg-compliance whg-compliance--warning"
      aria-label="Статус уведомления в Роскомнадзор"
    >
      <div className="whg-compliance__row">
        <span className="whg-compliance__dot" aria-hidden="true" />
        <strong className="whg-compliance__title">Уведомление в Роскомнадзор не подано</strong>
        <span className="whg-compliance__links">
          <a href={RKN_LINKS.esiaForm} target="_blank" rel="noopener noreferrer">
            Подать через ЕСИА ↗
          </a>
          <a href="/admin/globals/site-settings">Настройки сайта → Данные</a>
        </span>
      </div>
      <details className="whg-compliance__details">
        <summary className="whg-compliance__toggle">
          Подробнее: почему это нужно и что уже сделано
        </summary>
        <div className="whg-compliance__body">
          <p>
            На сайте есть форма, которая собирает имя и контакт, - значит владелец сайта считается
            оператором персональных данных и обязан подать уведомление. Это бесплатно и делается
            через{' '}
            <a href={RKN_LINKS.esiaForm} target="_blank" rel="noopener noreferrer">
              Госуслуги (ЕСИА) на сайте РКН
            </a>{' '}
            примерно за полчаса.
          </p>
          <p>
            Пошаговая инструкция, какие данные собрать и готовые тексты для копирования находятся в{' '}
            <a href="/admin/globals/site-settings">Настройки сайта → Данные</a>. Сразу после
            отправки переведите статус в «Подано, на рассмотрении» и сохраните номер и ключ
            проверки.
          </p>
          <p>
            Со стороны шаблона подготовлены согласие в формах и страница политики; размещение
            сервера в РФ и шифрование базы проверьте в настройках своего хостинга и окружения.
          </p>
        </div>
      </details>
    </section>
  );
}
