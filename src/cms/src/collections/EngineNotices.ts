import type { CollectionConfig } from 'payload';

import { editorsOnly, nobody } from '../lib/access/editors';

/**
 * Накопленные уведомления движка, пришедшие с еженедельным `instance-ping`.
 *
 * @remarks
 * Хранятся в админке, чтобы владелец сайта видел новости релизов и важные
 * предупреждения для своей версии движка. Дедупликация идёт по `noticeId`.
 */
export const EngineNotices: CollectionConfig = {
  slug: 'engine-notices',
  labels: { singular: 'Уведомление платформы', plural: 'Уведомления платформы' },
  admin: {
    group: 'Настройки',
    useAsTitle: 'title',
    defaultColumns: ['title', 'severity', 'targetVersion', 'read', 'receivedAt'],
    description:
      'Сообщения и предупреждения от Web Holy Grail для вашей версии платформы, накопленные через еженедельный ping.',
  },
  access: {
    read: editorsOnly,
    create: nobody,
    update: editorsOnly,
    delete: editorsOnly,
  },
  fields: [
    {
      name: 'noticeId',
      label: 'ID уведомления',
      type: 'text',
      required: true,
      unique: true,
      index: true,
      admin: { readOnly: true },
    },
    {
      name: 'title',
      label: 'Заголовок',
      type: 'text',
      required: true,
      admin: { readOnly: true },
    },
    {
      name: 'body',
      label: 'Текст',
      type: 'textarea',
      required: true,
      admin: { readOnly: true },
    },
    {
      name: 'severity',
      label: 'Важность',
      type: 'select',
      required: true,
      defaultValue: 'info',
      options: [
        { label: 'Информация', value: 'info' },
        { label: 'Предупреждение', value: 'warning' },
        { label: 'Критично', value: 'critical' },
      ],
      admin: { readOnly: true },
    },
    {
      name: 'targetVersion',
      label: 'Для версий',
      type: 'text',
      required: true,
      admin: { readOnly: true },
    },
    {
      name: 'url',
      label: 'Ссылка',
      type: 'text',
      admin: { readOnly: true },
    },
    {
      name: 'read',
      label: 'Прочитано',
      type: 'checkbox',
      defaultValue: false,
    },
    {
      name: 'receivedAt',
      label: 'Получено',
      type: 'date',
      admin: { readOnly: true },
    },
  ],
};
