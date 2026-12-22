'use client';

import { useState } from 'react';

import { RKN_LINKS } from './rkn-status';

interface CopyBlock {
  readonly label: string;
  readonly value: string;
}

const COPY_BLOCKS: readonly CopyBlock[] = [
  {
    label: 'Цель обработки ПДн',
    value:
      'Обработка заявок клиентов, поступивших через сайт; связь с клиентом для консультации, расчёта стоимости, подготовки, заключения и исполнения гражданско-правового договора.',
  },
  {
    label: 'Правовое основание',
    value:
      'Согласие субъекта персональных данных (п. 1 ч. 1 ст. 6 152-ФЗ); заключение и исполнение договора (п. 5 ч. 1 ст. 6 152-ФЗ).',
  },
  {
    label: 'Действия с ПДн',
    value:
      'Сбор, запись, систематизация, накопление, хранение, уточнение (обновление, изменение), использование, удаление, уничтожение.',
  },
  {
    label: 'Меры защиты (ст. 18.1 и 19 152-ФЗ)',
    value:
      'Доступ к персональным данным имеет только оператор по паролю (с двухфакторной аутентификацией); передача данных по защищённому соединению HTTPS; шифрование базы данных и хранение на сервере на территории РФ.',
  },
  {
    label: 'ЦОД Timeweb Cloud (ru-3 / MSK-1) - адрес',
    value: '117545, г. Москва, ул. Подольских Курсантов, д. 15Б, стр. 1',
  },
  {
    label: 'ЦОД Timeweb Cloud - организация',
    value:
      'ООО «ТАЙМВЭБ.КЛАУД», ИНН 7810945525, КПП 168301001, ОГРН 1227800052215, юр. адрес: 420500, Республика Татарстан, Верхнеуслонский р-н, г. Иннополис, ул. Университетская, д. 7, оф. 605',
  },
];

function CopyRow({ label, value }: CopyBlock) {
  const [copied, setCopied] = useState(false);

  const onCopy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '.35rem',
        padding: '.65rem .75rem',
        border: '1px solid var(--theme-elevation-200, #e5e7eb)',
        borderRadius: '.375rem',
        background: 'var(--theme-elevation-0, #fff)',
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '.5rem',
        }}
      >
        <strong style={{ fontSize: '.85rem' }}>{label}</strong>
        <button
          type="button"
          onClick={onCopy}
          style={{
            cursor: 'pointer',
            padding: '.2rem .55rem',
            fontSize: '.78rem',
            borderRadius: '.25rem',
            border: '1px solid var(--theme-elevation-300, #d1d5db)',
            background: 'var(--theme-elevation-50, #f9fafb)',
            color: 'var(--theme-elevation-800, #1f2937)',
          }}
        >
          {copied ? 'Скопировано' : 'Скопировать'}
        </button>
      </div>
      <div style={{ fontSize: '.82rem', opacity: 0.9, lineHeight: 1.45 }}>{value}</div>
    </div>
  );
}

/**
 * Инструкция и готовые поля для подачи уведомления оператора ПДн в Роскомнадзор.
 *
 * @remarks
 * Показывается внутри `SiteSettings -> Данные -> Обработка персональных данных`.
 */
export function RknGuideField() {
  return (
    <details
      style={{
        marginTop: '.75rem',
        border: '1px solid var(--theme-elevation-200, #e5e7eb)',
        borderRadius: '.375rem',
        padding: '.75rem 1rem',
        background: 'var(--theme-elevation-50, #f9fafb)',
      }}
    >
      <summary style={{ cursor: 'pointer', fontWeight: 600, fontSize: '.9rem' }}>
        Инструкция: что собрать, куда зайти и что вбивать в форму Роскомнадзора
      </summary>

      <div
        style={{
          marginTop: '.85rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '.85rem',
          fontSize: '.85rem',
          lineHeight: 1.5,
        }}
      >
        <div>
          <strong>1. Прямые ссылки РКН:</strong>
          <ul style={{ margin: '.35rem 0 0 1.2rem', padding: 0 }}>
            <li>
              <a href={RKN_LINKS.esiaForm} target="_blank" rel="noopener noreferrer">
                Вход и подача через Госуслуги (ЕСИА)
              </a>{' '}
              - без УКЭП и без бумажной копии
            </li>
            <li>
              <a href={RKN_LINKS.form} target="_blank" rel="noopener noreferrer">
                Форма уведомления (без ЕСИА)
              </a>
            </li>
            <li>
              <a href={RKN_LINKS.statusCheck} target="_blank" rel="noopener noreferrer">
                Проверка статуса заявки
              </a>{' '}
              (по номеру и ключу проверки)
            </li>
          </ul>
        </div>

        <div>
          <strong>2. Что собрать заранее и где посмотреть:</strong>
          <ul style={{ margin: '.35rem 0 0 1.2rem', padding: 0 }}>
            <li>
              <strong>Данные оператора:</strong> ФИО, ИНН, адрес регистрации и контакты - у
              владельца сайта (для самозанятого выбирается тип <em>«Физическое лицо»</em>).
            </li>
            <li>
              <strong>Реальные поля форм сайта:</strong> проверьте, какие данные реально просят ваши
              формы (обычно имя, телефон, email, текст заявки) - лишние категории в РКН не
              отмечайте.
            </li>
            <li>
              <strong>ЦОД и хостинг:</strong> запросите у хостинг-провайдера (или возьмите из
              договора/поддержки) адрес дата-центра в РФ, ИНН, КПП, ОГРН и юр. адрес компании. Если
              хостинг Timeweb Cloud (регион ru-3 / MSK-1) - готовые значения ниже.
            </li>
            <li>
              <strong>Важная деталь живой формы:</strong> блок «Контакт №1» (ГИС/МИС) по умолчанию
              открывается пустым - если вы его не используете, удалите кнопкой «удалить», иначе
              форма не отправится.
            </li>
          </ul>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '.5rem' }}>
          <strong>3. Готовые тексты для копирования:</strong>
          {COPY_BLOCKS.map((block) => (
            <CopyRow key={block.label} label={block.label} value={block.value} />
          ))}
        </div>

        <div style={{ opacity: 0.85 }}>
          <strong>Трансграничная передача:</strong> выберите <em>«Нет»</em> (если не отправляете
          заявки за границу). <strong>Способ обработки:</strong> смешанная, без передачи по
          внутренней сети, с передачей по сети Интернет.
        </div>
      </div>
    </details>
  );
}
