import type { GlobalConfig } from 'payload';
import { BLOG_COLUMN_PX, BLOG_TEXT_PX, DEFAULT_PHONE_FORMAT, PHONE_FORMATS } from 'contracts';
import { editorsOnly } from '../lib/access/editors';
import { moduleOn } from '../lib/modules/enabled';
import { cmsLogger, resolveCmsRequestId } from '../lib/observability/cms-logger';

/**
 * SiteSettings — глобальные настройки сайта. Синглтон.
 *
 * @remarks
 * Инвариант (см. memo `HolyGrail/38`). Контакты, лого, навигация, реквизиты —
 * то что одинаково для всех страниц. Не делать ничего из этого Page-уровневым.
 *
 * Соответствие contracts: `SiteSettings` / `ContactsInfo` / `SocialLink`.
 */
/**
 * Дефолт имени сайта — нейтральный: схема generic и уезжает во все инстансы,
 * так что бренда движка тут быть не должно (#72). Реальное имя ставит
 * `seed:minimal` из `SITE_NAME`, дальше правится из админки.
 */
export const DEFAULT_SITE_NAME = 'Новый сайт';

/**
 * Пустая строка в поле-дате блокирует настройки целиком.
 *
 * @remarks
 * Payload прогоняет сохранённые даты через `new Date(...).toISOString()`. Пустая
 * строка даёт Invalid Date, и падает не только это поле, а всё сохранение
 * глобала — причём и в админке тоже. Значение при этом уже лежит в базе, так
 * что настройки перестают сохраняться навсегда, до правки в обход приложения.
 * Пустая дата — это отсутствие даты, поэтому приводим её к `null` на входе.
 */
const emptyDatesToNull = ({ data }: { data?: Record<string, unknown> }) => {
  const personalData = data?.['personalData'] as Record<string, unknown> | undefined;
  if (personalData && personalData['policyUpdatedAt'] === '') {
    personalData['policyUpdatedAt'] = null;
  }
  return data;
};

export const SiteSettings: GlobalConfig = {
  slug: 'site-settings',
  label: 'Настройки сайта',
  admin: {
    group: 'Настройки',
  },
  hooks: {
    beforeValidate: [emptyDatesToNull],
    afterChange: [
      ({ doc, req }) => {
        cmsLogger
          .child({ module: 'audit', component: 'SiteSettings' })
          .info('settings_update', 'SiteSettings updated', {
            correlation_id: resolveCmsRequestId(req.headers),
            meta: { siteName: doc?.['siteName'] ?? '' },
          });
        return doc;
      },
    ],
  },
  fields: [
    {
      type: 'tabs',
      tabs: [
        {
          label: 'Сайт',
          description: 'Имя, логотип и контакты - то, что видно в шапке и подвале.',
          fields: [
            {
              name: 'siteName',
              label: 'Имя сайта',
              type: 'text',
              required: true,
              defaultValue: DEFAULT_SITE_NAME,
            },
            {
              name: 'logo',
              label: 'Логотип',
              type: 'upload',
              relationTo: 'media',
            },
            {
              name: 'contacts',
              label: 'Контакты',
              type: 'group',
              fields: [
                {
                  name: 'phone',
                  label: 'Телефон',
                  type: 'text',
                  admin: { description: 'Формат E.164: +7912xxxxxxx (для clickable tel:)' },
                },
                { name: 'email', label: 'Email', type: 'email' },
                { name: 'address', label: 'Адрес', type: 'text' },
                {
                  name: 'hours',
                  label: 'Часы работы',
                  type: 'text',
                  admin: { description: 'Например: ПН–ВС 11:00–22:00' },
                },
                {
                  name: 'mapEmbedUrl',
                  label: 'Карта (embed URL)',
                  type: 'text',
                  admin: { description: 'Yandex / Google Maps embed iframe src.' },
                },
              ],
            },
          ],
        },
        {
          label: 'Модули',
          description: 'Что есть у сайта: включите нужное, выключите лишнее.',
          fields: [
            {
              name: 'modulesBoard',
              type: 'ui',
              admin: { components: { Field: '/admin/components/ModulesBoard#ModulesBoard' } },
            },
          ],
        },
        {
          label: 'Меню',
          description: 'Где какое меню показывать на сайте и ссылки на соцсети.',
          fields: [
            {
              name: 'navigationSlots',
              label: 'Расположение меню',
              type: 'group',
              admin: {
                description: 'Каждую область можно заменить или скрыть на отдельной странице.',
              },
              fields: [
                {
                  type: 'row',
                  fields: [
                    {
                      name: 'headerMenu',
                      label: 'Шапка',
                      type: 'relationship',
                      relationTo: 'menus',
                      admin: { width: '50%' },
                    },
                    {
                      name: 'drawerMenu',
                      label: 'Выдвижное меню',
                      type: 'relationship',
                      relationTo: 'menus',
                      admin: {
                        width: '50%',
                        description: 'Открывается по кнопке меню вместе с контактами и соцсетями.',
                      },
                    },
                  ],
                },
                {
                  type: 'row',
                  fields: [
                    {
                      name: 'footerMenu',
                      label: 'Подвал',
                      type: 'relationship',
                      relationTo: 'menus',
                      admin: { width: '50%' },
                    },
                    {
                      name: 'sidebarMenu',
                      label: 'Боковая панель',
                      type: 'relationship',
                      relationTo: 'menus',
                      admin: {
                        width: '50%',
                        description:
                          'Постоянное меню рядом со страницей. Если пусто — панель собирается сама по настройкам ниже.',
                      },
                    },
                  ],
                },
                {
                  name: 'contextPanel',
                  label: 'Оглавление и навигация в боковой панели',
                  type: 'group',
                  admin: {
                    description:
                      'Что показывать в боковой панели, когда для страницы не выбрано своё меню.',
                  },
                  fields: [
                    {
                      type: 'row',
                      fields: [
                        {
                          name: 'side',
                          label: 'Сторона',
                          type: 'select',
                          defaultValue: 'left',
                          admin: { width: '25%' },
                          options: [
                            { label: 'Слева', value: 'left' },
                            { label: 'Справа', value: 'right' },
                          ],
                        },
                        {
                          name: 'articles',
                          label: 'Статьи',
                          type: 'select',
                          defaultValue: 'auto',
                          admin: { width: '25%' },
                          options: [
                            { label: 'Оглавление и серия', value: 'auto' },
                            { label: 'Только оглавление', value: 'headings' },
                            { label: 'Только серия', value: 'thread' },
                            { label: 'Не показывать', value: 'off' },
                          ],
                        },
                        {
                          name: 'threads',
                          label: 'Серии',
                          type: 'select',
                          defaultValue: 'auto',
                          admin: { width: '25%' },
                          options: [
                            { label: 'Список статей', value: 'auto' },
                            { label: 'Не показывать', value: 'off' },
                          ],
                        },
                        {
                          name: 'pages',
                          label: 'Страницы',
                          type: 'select',
                          defaultValue: 'auto',
                          admin: { width: '25%' },
                          options: [
                            { label: 'Якоря секций', value: 'auto' },
                            { label: 'Не показывать', value: 'off' },
                          ],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
            // @deprecated TODO(remove-legacy-main-footer-nav): удалить после обновления всех 5 сайтов на 0.8.0+ и Menus.
            {
              name: 'mainNav',
              label: 'Основное меню (header)',
              type: 'array',
              labels: { singular: 'Пункт', plural: 'Пункты' },
              admin: { hidden: true },
              fields: [
                { name: 'href', label: 'Ссылка', type: 'text', required: true },
                { name: 'label', label: 'Подпись', type: 'text', required: true },
                { name: 'external', label: 'Открывать в новой вкладке', type: 'checkbox' },
                {
                  name: 'children',
                  label: 'Подпункты',
                  type: 'array',
                  labels: { singular: 'Подпункт', plural: 'Подпункты' },
                  admin: {
                    description:
                      'Раскрываются под пунктом. Сам пункт остаётся ссылкой на раздел целиком.',
                  },
                  fields: [
                    { name: 'href', label: 'Ссылка', type: 'text', required: true },
                    { name: 'label', label: 'Подпись', type: 'text', required: true },
                    { name: 'external', label: 'Открывать в новой вкладке', type: 'checkbox' },
                  ],
                },
              ],
            },
            // @deprecated TODO(remove-legacy-main-footer-nav): удалить после обновления всех 5 сайтов на 0.8.0+ и Menus.
            {
              name: 'footerNav',
              label: 'Меню footer (если отличается)',
              type: 'array',
              labels: { singular: 'Пункт', plural: 'Пункты' },
              admin: { hidden: true },
              fields: [
                { name: 'href', label: 'Ссылка', type: 'text', required: true },
                { name: 'label', label: 'Подпись', type: 'text', required: true },
                { name: 'external', label: 'Открывать в новой вкладке', type: 'checkbox' },
              ],
            },
            {
              name: 'social',
              label: 'Соцсети',
              type: 'array',
              labels: { singular: 'Соцсеть', plural: 'Соцсети' },
              fields: [
                {
                  name: 'platform',
                  label: 'Платформа',
                  type: 'select',
                  required: true,
                  options: [
                    { label: 'ВКонтакте', value: 'vk' },
                    { label: 'Telegram', value: 'telegram' },
                    { label: 'WhatsApp', value: 'whatsapp' },
                    { label: 'Instagram', value: 'instagram' },
                    { label: 'YouTube', value: 'youtube' },
                    { label: 'X (Twitter)', value: 'x' },
                    { label: 'TikTok', value: 'tiktok' },
                    { label: 'Facebook', value: 'facebook' },
                    { label: 'Одноклассники', value: 'ok' },
                    { label: 'Дзен', value: 'dzen' },
                    { label: 'Rutube', value: 'rutube' },
                    { label: 'Pinterest', value: 'pinterest' },
                    { label: 'GitHub', value: 'github' },
                    { label: 'Другое', value: 'other' },
                  ],
                },
                { name: 'url', label: 'URL', type: 'text', required: true },
                { name: 'label', label: 'Подпись (если иконки нет)', type: 'text' },
              ],
            },
          ],
        },
        {
          label: 'Оформление',
          description: 'Тема, палитра, стиль админки и композиция панелей.',
          fields: [
            {
              name: 'adminStyle',
              type: 'ui',
              admin: {
                components: {
                  Field: '/admin/components/AdminStyleField#AdminStyleField',
                },
              },
            },
            {
              name: 'header',
              label: 'Шапка',
              type: 'group',
              fields: [
                {
                  name: 'sticky',
                  label: 'Шапка держится наверху при прокрутке',
                  type: 'checkbox',
                  defaultValue: false,
                  admin: {
                    description:
                      'Выключено — шапка уезжает вместе со страницей, наверху остаётся кнопка меню.',
                  },
                },
              ],
            },
            {
              name: 'footer',
              label: 'Подвал',
              type: 'group',
              admin: {
                description:
                  'Подписи авторов справа от копирайта (дизайнер, студия и т.д.). Включается и выключается в «Настройки -> Переключатели» (группа «Подвал»).',
              },
              fields: [
                {
                  name: 'credits',
                  label: 'Авторы сайта',
                  type: 'array',
                  labels: { singular: 'Автор', plural: 'Авторы' },
                  fields: [
                    {
                      name: 'label',
                      label: 'Подпись перед именем',
                      type: 'text',
                      admin: {
                        placeholder: 'Разработка сайта -',
                        description: 'Обычный текст любой длины (не ссылка). Пусто — без приписки.',
                      },
                    },
                    {
                      name: 'name',
                      label: 'Имя или название',
                      type: 'text',
                      admin: {
                        placeholder: 'SawKing Tech',
                        description: 'Только это слово или название станет ссылкой.',
                      },
                    },
                    {
                      name: 'url',
                      label: 'Ссылка',
                      type: 'text',
                      admin: {
                        placeholder: 'https://sawking.tech',
                      },
                    },
                  ],
                },
              ],
            },
            {
              name: 'blockSpace',
              label: 'Шаг секции',
              type: 'group',
              admin: {
                description:
                  'Воздух сверху и снизу у каждого блока страницы. Отдельному блоку задаётся своё в «Виде блока».',
              },
              fields: [
                {
                  name: 'narrow',
                  label: 'На узком экране',
                  type: 'text',
                  admin: {
                    placeholder: '1.5rem',
                    description: 'Любая мера CSS. Пусто — 1.5rem.',
                  },
                },
                {
                  name: 'wide',
                  label: 'На широком экране',
                  type: 'text',
                  admin: {
                    placeholder: '2rem',
                    description: 'От 768 точек ширины. Пусто — 2rem.',
                  },
                },
              ],
            },
            {
              name: 'pageBackground',
              label: 'Фон страницы',
              type: 'group',
              admin: {
                description:
                  'Картинка на всю ширину под всем содержимым сайта. Пусто - фон цветом темы.',
              },
              fields: [
                {
                  name: 'image',
                  label: 'Картинка',
                  type: 'upload',
                  relationTo: 'media',
                },
                {
                  name: 'imageDark',
                  label: 'Для тёмной темы',
                  type: 'upload',
                  relationTo: 'media',
                  admin: { description: 'Пусто - в тёмной теме та же картинка.' },
                },
                {
                  type: 'row',
                  fields: [
                    {
                      name: 'veil',
                      label: 'Вуаль в светлой теме, %',
                      type: 'number',
                      min: 0,
                      max: 95,
                      admin: {
                        description:
                          'Слой цвета фона темы поверх фото: больше - фото светлее и спокойнее.',
                      },
                    },
                    {
                      name: 'veilDark',
                      label: 'Вуаль в тёмной теме, %',
                      type: 'number',
                      min: 0,
                      max: 95,
                      admin: { description: 'Больше - фото темнее.' },
                    },
                  ],
                },
              ],
            },
            {
              name: 'theme',
              label: 'Тема',
              type: 'group',
              admin: {
                description:
                  'Светлая / тёмная / автоматическая. Меняется через CSS-переменные (см. tokens.css), компоненты не переписываются. ' +
                  'TODO (holygrail-themepalette): добавить поля для редактирования самой палитры (color-picker для --color-bg, --color-accent, --color-ink, etc) — чтобы админ менял брендинг без правки кода. См. roadmap-tokens-editor в reference/.',
              },
              fields: [
                {
                  name: 'mode',
                  label: 'Стартовый режим',
                  type: 'select',
                  required: true,
                  defaultValue: 'light',
                  options: [
                    { label: 'Светлая (всегда)', value: 'light' },
                    { label: 'Тёмная (всегда)', value: 'dark' },
                    { label: 'Автоматическая (по системе)', value: 'auto' },
                  ],
                },
                {
                  name: 'userToggle',
                  label: 'Показывать кнопку переключения юзеру',
                  type: 'checkbox',
                  defaultValue: true,
                  admin: {
                    description:
                      'Если включено — посетитель может сам переключить тему, выбор запоминается в браузере.',
                  },
                },
                {
                  name: 'palettePreset',
                  label: 'Готовая палитра (preset)',
                  type: 'select',
                  defaultValue: 'whg-default',
                  options: [
                    { label: 'Web Holy Grail (default)', value: 'whg-default' },
                    { label: 'Ink & Gold (чёрно-золотая)', value: 'ink-gold' },
                    { label: 'Linear', value: 'linear' },
                    { label: 'Vercel', value: 'vercel' },
                    { label: 'GitHub', value: 'github' },
                    { label: 'Stripe', value: 'stripe' },
                    { label: 'Custom (только из полей ниже)', value: 'custom' },
                  ],
                  admin: {
                    description:
                      'Выбор preset автоматически заполнит 16 hex-полей ниже значениями из плейлиста. Можешь дальше править вручную — это override поверх preset.',
                    components: {
                      Field: '/admin/components/PalettePresetField',
                    },
                  },
                },
                {
                  type: 'tabs',
                  tabs: [
                    {
                      label: '☀ Светлая',
                      fields: [
                        {
                          name: 'paletteLight',
                          type: 'group',
                          label: '',
                          admin: { description: '8 цветов. Пусто — preset из dropdown выше.' },
                          fields: [
                            {
                              type: 'row',
                              fields: [
                                {
                                  name: 'primary',
                                  label: 'Primary',
                                  type: 'text',
                                  admin: {
                                    placeholder: '#2563eb',
                                    width: '50%',
                                    components: { Field: '/admin/components/ColorField' },
                                  },
                                },
                                {
                                  name: 'primaryHover',
                                  label: 'Primary hover',
                                  type: 'text',
                                  admin: {
                                    placeholder: '#1d4ed8',
                                    width: '50%',
                                    components: { Field: '/admin/components/ColorField' },
                                  },
                                },
                              ],
                            },
                            {
                              type: 'row',
                              fields: [
                                {
                                  name: 'foreground',
                                  label: 'Foreground (текст)',
                                  type: 'text',
                                  admin: {
                                    placeholder: '#0a0a0a',
                                    width: '50%',
                                    components: { Field: '/admin/components/ColorField' },
                                  },
                                },
                                {
                                  name: 'foregroundMuted',
                                  label: 'Foreground muted',
                                  type: 'text',
                                  admin: {
                                    placeholder: '#737373',
                                    width: '50%',
                                    components: { Field: '/admin/components/ColorField' },
                                  },
                                },
                              ],
                            },
                            {
                              type: 'row',
                              fields: [
                                {
                                  name: 'background',
                                  label: 'Background',
                                  type: 'text',
                                  admin: {
                                    placeholder: '#ffffff',
                                    width: '50%',
                                    components: { Field: '/admin/components/ColorField' },
                                  },
                                },
                                {
                                  name: 'surface',
                                  label: 'Surface (карточки)',
                                  type: 'text',
                                  admin: {
                                    placeholder: '#f5f5f5',
                                    width: '50%',
                                    components: { Field: '/admin/components/ColorField' },
                                  },
                                },
                              ],
                            },
                            {
                              type: 'row',
                              fields: [
                                {
                                  name: 'success',
                                  label: 'Success (✓)',
                                  type: 'text',
                                  admin: {
                                    placeholder: '#16a34a',
                                    width: '50%',
                                    components: { Field: '/admin/components/ColorField' },
                                  },
                                },
                                {
                                  name: 'danger',
                                  label: 'Danger (✗)',
                                  type: 'text',
                                  admin: {
                                    placeholder: '#dc2626',
                                    width: '50%',
                                    components: { Field: '/admin/components/ColorField' },
                                  },
                                },
                              ],
                            },
                          ],
                        },
                      ],
                    },
                    {
                      label: '🌙 Тёмная',
                      fields: [
                        {
                          name: 'paletteDark',
                          type: 'group',
                          label: '',
                          admin: { description: '8 цветов для dark theme. Пусто — preset.' },
                          fields: [
                            {
                              type: 'row',
                              fields: [
                                {
                                  name: 'primary',
                                  label: 'Primary',
                                  type: 'text',
                                  admin: {
                                    placeholder: '#3b82f6',
                                    width: '50%',
                                    components: { Field: '/admin/components/ColorField' },
                                  },
                                },
                                {
                                  name: 'primaryHover',
                                  label: 'Primary hover',
                                  type: 'text',
                                  admin: {
                                    placeholder: '#60a5fa',
                                    width: '50%',
                                    components: { Field: '/admin/components/ColorField' },
                                  },
                                },
                              ],
                            },
                            {
                              type: 'row',
                              fields: [
                                {
                                  name: 'foreground',
                                  label: 'Foreground',
                                  type: 'text',
                                  admin: {
                                    placeholder: '#fafafa',
                                    width: '50%',
                                    components: { Field: '/admin/components/ColorField' },
                                  },
                                },
                                {
                                  name: 'foregroundMuted',
                                  label: 'Foreground muted',
                                  type: 'text',
                                  admin: {
                                    placeholder: '#a3a3a3',
                                    width: '50%',
                                    components: { Field: '/admin/components/ColorField' },
                                  },
                                },
                              ],
                            },
                            {
                              type: 'row',
                              fields: [
                                {
                                  name: 'background',
                                  label: 'Background',
                                  type: 'text',
                                  admin: {
                                    placeholder: '#0f0f0f',
                                    width: '50%',
                                    components: { Field: '/admin/components/ColorField' },
                                  },
                                },
                                {
                                  name: 'surface',
                                  label: 'Surface',
                                  type: 'text',
                                  admin: {
                                    placeholder: '#171717',
                                    width: '50%',
                                    components: { Field: '/admin/components/ColorField' },
                                  },
                                },
                              ],
                            },
                            {
                              type: 'row',
                              fields: [
                                {
                                  name: 'success',
                                  label: 'Success',
                                  type: 'text',
                                  admin: {
                                    placeholder: '#22c55e',
                                    width: '50%',
                                    components: { Field: '/admin/components/ColorField' },
                                  },
                                },
                                {
                                  name: 'danger',
                                  label: 'Danger',
                                  type: 'text',
                                  admin: {
                                    placeholder: '#ef4444',
                                    width: '50%',
                                    components: { Field: '/admin/components/ColorField' },
                                  },
                                },
                              ],
                            },
                          ],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
            {
              name: 'layout',
              label: 'Layout (композиция панелей)',
              type: 'json',
              admin: {
                description:
                  'JSON-конфигурация панелей по слотам. Пусто — используется дефолт из кода. ' +
                  'Чтобы скрыть блок — удалить из массива panels или поставить "visibility": "hidden". ' +
                  'Кнопка «Reset to default» копирует CLASSIC_SITE_LAYOUT в поле.',
                components: {
                  Field: '/admin/components/LayoutJsonField',
                },
              },
            },
          ],
        },
        {
          label: 'Видео',
          description: 'Плеер, качества и защита от выкачивания.',
          fields: [
            {
              name: 'video',
              label: 'Видео',
              type: 'group',
              admin: {
                description:
                  'Во сколько качеств резать загруженное видео. Меняется без разработчика; уже нарезанные видео не пересобираются.',
              },
              fields: [
                {
                  name: 'denied',
                  label: 'Вместо закрытой записи',
                  type: 'group',
                  admin: {
                    description:
                      'Что видит зритель, которому запись пока не открыта. Обложка остаётся на месте, поверх неё - текст и кнопка.',
                  },
                  fields: [
                    {
                      name: 'title',
                      label: 'Текст',
                      type: 'text',
                      defaultValue: 'Откроется по коду доступа',
                    },
                    {
                      name: 'note',
                      label: 'Пояснение под текстом',
                      type: 'text',
                      admin: { description: 'Необязательно. Например, где взять код.' },
                    },
                    {
                      name: 'actionLabel',
                      label: 'Надпись на кнопке',
                      type: 'text',
                      admin: { description: 'Пусто - кнопки не будет.' },
                    },
                    {
                      name: 'actionHref',
                      label: 'Куда ведёт кнопка',
                      type: 'text',
                      admin: { description: 'Адрес страницы с покупкой, входом или условиями.' },
                    },
                    {
                      name: 'notReadyTitle',
                      label: 'Пока видео готовится',
                      type: 'text',
                      defaultValue: 'Видео ещё готовится к показу',
                      admin: { description: 'Показывается, пока нарезка не закончилась.' },
                    },
                  ],
                },
                {
                  name: 'codeLength',
                  label: 'Длина кода доступа',
                  type: 'select',
                  defaultValue: '6',
                  options: [
                    { label: '6 символов', value: '6' },
                    { label: '8 символов', value: '8' },
                  ],
                  admin: {
                    description:
                      'Код вводят руками и диктуют по телефону. Шести хватает, пока код живёт минуты; для долгоживущих лучше восемь.',
                  },
                },
                {
                  name: 'codeTtlMinutes',
                  label: 'Сколько минут живёт код',
                  type: 'number',
                  defaultValue: 5,
                  min: 1,
                  max: 43200,
                  admin: {
                    description:
                      'Пять минут, как у одноразового пароля. Дольше ставят коду, который раздают многим.',
                  },
                },
                {
                  name: 'accessDays',
                  label: 'На сколько дней открывает доступ',
                  type: 'number',
                  defaultValue: 30,
                  min: 1,
                  admin: {
                    description:
                      'Срок самого доступа после ввода кода. Не путать со сроком кода: код живёт минуты, доступ — месяцами.',
                  },
                },
                {
                  name: 'purgeAfterDays',
                  label: 'Через сколько дней стирать удалённые видео',
                  type: 'number',
                  defaultValue: 30,
                  min: 1,
                  max: 365,
                  admin: {
                    description:
                      'Удалённый видео сразу пропадает с сайта, а файлы лежат ещё столько дней — на случай, если удалили по ошибке.',
                  },
                },
                {
                  name: 'qualities',
                  label: 'Качества',
                  type: 'select',
                  hasMany: true,
                  defaultValue: ['480', '720'],
                  options: [
                    { label: '360p — совсем слабый интернет', value: '360' },
                    { label: '480p', value: '480' },
                    { label: '720p (HD)', value: '720' },
                    { label: '1080p (Full HD)', value: '1080' },
                  ],
                  admin: {
                    description:
                      'Каждое качество — отдельный проход по видео при нарезке и место в хранилище. Ступени выше исходника не создаются.',
                  },
                },
                {
                  name: 'cryptoPeriod',
                  label: 'Сегментов под одним ключом',
                  type: 'number',
                  min: 0,
                  defaultValue: 15,
                  /*
                    От одного до четырёх нельзя, а ноль можно: ноль означает
                    «не делить вовсе», и ключ у записи один. Часть длится
                    четыре секунды, а запас ключей возвращается по одному
                    в двадцать: на более мелкой нарезке зритель просит ключи
                    быстрее, чем они восполняются, и упирается в предел посреди
                    просмотра - защита от выкачивания начинает бить по тому,
                    кого должна пускать.
                  */
                  validate: (value: unknown) => {
                    const number = Number(value ?? 0);
                    if (!Number.isFinite(number)) return true;
                    if (number > 0 && number < 5) {
                      return 'Меньше пяти частей под ключом зритель упрётся в запрет по частоте. Поставьте 5 и больше или 0 - вся запись под одним ключом.';
                    }
                    return true;
                  },
                  admin: {
                    description:
                      'Часть длится 4 секунды, поэтому 15 — это минута под одним ключом. Чем меньше число, тем меньше отдаёт утёкший ключ и тем чаще плеер ходит за новым. Меньше 5 нельзя: зритель начнёт упираться в запрет по частоте. Ноль — вся запись под одним ключом. Значение действует на записи, нарезанные после его изменения.',
                  },
                },
              ],
            },
          ],
        },
        {
          label: 'Блог',
          // Вкладка модуля видна, пока модуль включён (#114).
          admin: { condition: () => moduleOn('blog') },
          description: 'Как показывать статьи и обсуждения.',
          fields: [
            {
              name: 'blog',
              label: 'Блог',
              type: 'group',
              admin: {
                description:
                  'Глобальные настройки блога. Per-article override доступен через Article.displayOverrides.',
              },
              fields: [
                {
                  name: 'showAuthor',
                  label: 'Показывать автора',
                  type: 'checkbox',
                  defaultValue: true,
                },
                {
                  name: 'showDate',
                  label: 'Показывать дату публикации',
                  type: 'checkbox',
                  defaultValue: true,
                },
                {
                  name: 'showReadingTime',
                  label: 'Показывать время чтения',
                  type: 'checkbox',
                  defaultValue: true,
                },
                {
                  name: 'showTags',
                  label: 'Показывать теги',
                  type: 'checkbox',
                  defaultValue: true,
                },
                {
                  name: 'showInlineToc',
                  label: 'Показывать оглавление внутри текста статьи',
                  type: 'checkbox',
                  defaultValue: false,
                  admin: {
                    description:
                      'Выключено по умолчанию: на страницах статей уже работает боковая панель «Содержание», а встроенный блок в теле дублирует её и занимает первый экран. Включайте, если боковая панель отключена или нужно отдельное оглавление в начале длинного материала.',
                  },
                },
                {
                  name: 'postsPerPage',
                  label: 'Постов на странице',
                  type: 'number',
                  defaultValue: 10,
                  min: 1,
                  max: 100,
                },
                {
                  name: 'defaultSort',
                  label: 'Сортировка по умолчанию',
                  type: 'select',
                  options: [
                    { label: 'Сначала новые', value: 'newest' },
                    { label: 'Сначала старые', value: 'oldest' },
                  ],
                  defaultValue: 'newest',
                },
                {
                  name: 'columnWidth',
                  label: 'Ширина колонки блога',
                  type: 'radio',
                  defaultValue: 'page',
                  options: [
                    { label: `Как у страницы - ${BLOG_COLUMN_PX.page} px`, value: 'page' },
                    { label: `Средняя - ${BLOG_COLUMN_PX.medium} px`, value: 'medium' },
                    { label: `Для чтения - ${BLOG_COLUMN_PX.reading} px`, value: 'reading' },
                  ],
                  admin: {
                    description: `Текст статьи держит строку ${BLOG_TEXT_PX} px при любой колонке: слишком длинную строку трудно читать. Колонка задаёт, насколько шире текста встают галереи, видео и другие блоки.`,
                  },
                },
              ],
            },
          ],
        },
        {
          /*
            Настройки магазина - своей вкладкой: владелец ищет их по слову
            «Магазин», а не под контактами. Вкладка без имени: поля лежат там
            же, где лежали, миграция не нужна (docs/whg/43-shop.md).
          */
          label: 'Магазин',
          // Вкладка модуля видна, пока модуль включён (#114).
          admin: { condition: () => moduleOn('shop') },
          fields: [
            {
              // Пояснение над реквизитами у неоплаченного счёта; сами реквизиты - в shop ниже.
              name: 'paymentNote',
              label: 'Как оплатить счёт',
              type: 'textarea',
              admin: {
                description:
                  'Текст над реквизитами у счёта: что написать в назначении платежа, когда ждать подтверждения. Сами реквизиты, СБП и карта - в полях ниже.',
              },
            },
            {
              // Разбирается одной функцией shopSettings (contracts): пустое поле -
              // значение по умолчанию, сценарии и сайт читают одинаково.
              name: 'shop',
              label: false,
              type: 'group',
              fields: [
                {
                  type: 'collapsible',
                  label: 'Реквизиты получателя',
                  admin: { initCollapsed: true },
                  fields: [
                    {
                      name: 'payee',
                      label: false,
                      type: 'group',
                      admin: { description: 'Покупатель видит это у выставленного счёта.' },
                      fields: [
                        { name: 'name', label: 'Название или ФИО', type: 'text' },
                        {
                          type: 'row',
                          fields: [
                            { name: 'inn', label: 'ИНН', type: 'text', maxLength: 12 },
                            { name: 'bik', label: 'БИК', type: 'text', maxLength: 9 },
                          ],
                        },
                        {
                          type: 'row',
                          fields: [
                            {
                              name: 'account',
                              label: 'Расчётный счёт',
                              type: 'text',
                              maxLength: 20,
                            },
                            {
                              name: 'corrAccount',
                              label: 'Корр. счёт',
                              type: 'text',
                              maxLength: 20,
                            },
                          ],
                        },
                        { name: 'bank', label: 'Банк', type: 'text' },
                      ],
                    },
                  ],
                },
                {
                  type: 'collapsible',
                  label: 'СБП и карта',
                  admin: { initCollapsed: true },
                  fields: [
                    {
                      name: 'sbp',
                      label: 'СБП',
                      type: 'group',
                      fields: [
                        {
                          type: 'row',
                          fields: [
                            { name: 'phone', label: 'Телефон для перевода', type: 'text' },
                            { name: 'bank', label: 'Банк получателя', type: 'text' },
                          ],
                        },
                        {
                          name: 'recipient',
                          label: 'Получатель (имя и инициал)',
                          type: 'text',
                          maxLength: 80,
                          validate: (
                            value: unknown,
                            {
                              siblingData,
                              data,
                            }: {
                              siblingData?: Record<string, unknown>;
                              data?: Record<string, unknown>;
                            },
                          ) => {
                            const phone = String(siblingData?.['phone'] ?? '').trim();
                            if (!phone) return true;
                            const self = String(value ?? '').trim();
                            const shop = (data?.['shop'] ?? {}) as { payee?: { name?: string } };
                            if (self || String(shop.payee?.name ?? '').trim()) return true;
                            return 'Укажите имя и инициал получателя (например «Иван И.»), чтобы покупатель мог проверить перевод.';
                          },
                          admin: {
                            placeholder: 'Иван И.',
                            description:
                              'Покупатель сверит имя в банке перед переводом по номеру телефона.',
                          },
                        },
                      ],
                    },
                    {
                      type: 'row',
                      fields: [
                        {
                          name: 'card',
                          label: 'Номер карты для перевода',
                          type: 'text',
                          maxLength: 32,
                        },
                        {
                          name: 'cardRecipient',
                          label: 'Получатель на карту',
                          type: 'text',
                          maxLength: 80,
                          validate: (
                            value: unknown,
                            { siblingData }: { siblingData?: Record<string, unknown> },
                          ) => {
                            const card = String(siblingData?.['card'] ?? '').trim();
                            if (!card) return true;
                            const self = String(value ?? '').trim();
                            const sbp = (siblingData?.['sbp'] ?? {}) as { recipient?: string };
                            const payee = (siblingData?.['payee'] ?? {}) as { name?: string };
                            if (
                              self ||
                              String(sbp.recipient ?? '').trim() ||
                              String(payee.name ?? '').trim()
                            ) {
                              return true;
                            }
                            return 'Укажите имя и инициал держателя карты (например «Иван И.»), чтобы покупатель мог проверить перевод.';
                          },
                          admin: {
                            placeholder: 'Иван И.',
                            description: 'Покупатель сверит имя держателя карты перед переводом.',
                          },
                        },
                      ],
                    },
                  ],
                },
                {
                  type: 'row',
                  fields: [
                    {
                      name: 'orderHoldHours',
                      label: 'Ждать принятия заказа, часов',
                      type: 'number',
                      min: 1,
                      max: 720,
                      defaultValue: 72,
                      admin: { description: 'Непринятый заказ отменяется, остаток возвращается.' },
                    },
                    {
                      name: 'invoiceDueDays',
                      label: 'Срок оплаты счёта, дней',
                      type: 'number',
                      min: 0,
                      max: 90,
                      defaultValue: 3,
                      admin: { description: '0 - без срока.' },
                    },
                  ],
                },
                {
                  name: 'menuTitle',
                  label: 'Название витрины',
                  type: 'text',
                  defaultValue: 'Магазин',
                  maxLength: 40,
                  admin: {
                    description:
                      'Пункт меню, ведущий в каталог /shop; появляется сам, пока магазин включён.',
                  },
                },
                {
                  name: 'cartHref',
                  label: 'Страница корзины',
                  type: 'text',
                  defaultValue: '/cart',
                  admin: {
                    description:
                      'Адрес страницы, где стоит блок корзины. На неё ведёт значок корзины в шапке.',
                  },
                },
                {
                  name: 'checkout',
                  label: 'Что спрашивать при оформлении',
                  type: 'group',
                  fields: [
                    {
                      type: 'row',
                      fields: [
                        {
                          name: 'phone',
                          label: 'Телефон',
                          type: 'select',
                          defaultValue: 'optional',
                          options: [
                            { value: 'required', label: 'Обязательно' },
                            { value: 'optional', label: 'По желанию' },
                            { value: 'hidden', label: 'Не спрашивать' },
                          ],
                        },
                        {
                          name: 'email',
                          label: 'Почта',
                          type: 'select',
                          defaultValue: 'optional',
                          options: [
                            { value: 'required', label: 'Обязательно' },
                            { value: 'optional', label: 'По желанию' },
                            { value: 'hidden', label: 'Не спрашивать' },
                          ],
                        },
                      ],
                    },
                    {
                      name: 'phoneFormat',
                      label: 'Формат телефона',
                      type: 'select',
                      defaultValue: DEFAULT_PHONE_FORMAT,
                      options: Object.entries(PHONE_FORMATS).map(([value, format]) => ({
                        value,
                        label: `${format.title}, например ${format.example}`,
                      })),
                      admin: { description: 'По нему анкета проверяет номер и показывает пример.' },
                    },
                    {
                      name: 'comment',
                      label: 'Комментарий к заказу',
                      type: 'checkbox',
                      defaultValue: true,
                    },
                  ],
                },
              ],
            },
          ],
        },
        {
          label: 'Данные',
          // Оператор персональных данных нужен, когда сайт их собирает: формы и
          // заказы магазина. Без обоих модулей вкладке нечего настраивать.
          admin: { condition: () => moduleOn('forms') || moduleOn('shop') },
          description: 'Оператор персональных данных и текст политики.',
          fields: [
            {
              name: 'personalData',
              label: 'Обработка персональных данных',
              type: 'group',
              admin: {
                description:
                  'Реквизиты подставляются в текст политики вместо меток вида {{operatorName}}. Пока поле пустое, метка остаётся видимой, а над страницей висит пометка «черновик».',
              },
              fields: [
                {
                  name: 'operatorName',
                  label: 'Оператор — кто именно',
                  type: 'text',
                  admin: {
                    description: 'ФИО полностью, ИП или название организации — как в документах.',
                  },
                },
                { name: 'operatorInn', label: 'ИНН', type: 'text' },
                {
                  name: 'operatorAddress',
                  label: 'Адрес',
                  type: 'text',
                  admin: { description: 'Адрес, по которому оператор принимает обращения.' },
                },
                {
                  name: 'contactEmail',
                  label: 'Почта для обращений по данным',
                  type: 'email',
                  admin: {
                    description: 'Сюда пишут с просьбой удалить данные или отозвать согласие.',
                  },
                },
                {
                  name: 'rknStatus',
                  label: 'Статус уведомления в Роскомнадзор',
                  type: 'select',
                  defaultValue: 'not_sent',
                  options: [
                    { label: 'Не подано', value: 'not_sent' },
                    { label: 'Подано, на рассмотрении', value: 'submitted' },
                    { label: 'В реестре (номер получен)', value: 'registered' },
                  ],
                  admin: {
                    description:
                      'Подаётся бесплатно через Госуслуги (ЕСИА). Пока статус «Не подано» или «Подано, на рассмотрении», в админке показывается честная плашка.',
                  },
                },
                {
                  name: 'rknSubmissionNumber',
                  label: 'Номер проверки уведомления',
                  type: 'text',
                  admin: {
                    condition: (_data, siblingData) => siblingData?.rknStatus === 'submitted',
                    description:
                      'Приходит сразу после отправки формы на pd.rkn.gov.ru. Нужен для проверки статуса.',
                  },
                },
                {
                  name: 'rknSubmissionKey',
                  label: 'Ключ проверки уведомления',
                  type: 'text',
                  admin: {
                    condition: (_data, siblingData) => siblingData?.rknStatus === 'submitted',
                    description: 'Выдаётся вместе с номером проверки на странице отправки.',
                  },
                },
                {
                  name: 'rknRegistryNumber',
                  label: 'Номер записи в реестре операторов',
                  type: 'text',
                  admin: {
                    description:
                      'Приходит после подачи уведомления в Роскомнадзор через Госуслуги. Указывается в политике.',
                  },
                },
                {
                  name: 'rknNotified',
                  label: 'Уведомление в Роскомнадзор подано (устаревшее)',
                  type: 'checkbox',
                  defaultValue: false,
                  admin: {
                    hidden: true,
                    description:
                      'Сохранено для совместимости. Рекомендуется использовать статус «Статус уведомления в Роскомнадзор» выше.',
                  },
                },
                {
                  name: 'rknGuide',
                  type: 'ui',
                  admin: {
                    components: {
                      Field: '/admin/components/RknGuideField#RknGuideField',
                    },
                  },
                },
                {
                  name: 'policyUpdatedAt',
                  label: 'Дата последней редакции политики',
                  type: 'date',
                  admin: { date: { pickerAppearance: 'dayOnly', displayFormat: 'd MMMM yyyy' } },
                },
              ],
            },
            {
              name: 'analytics',
              label: 'Счётчики и метрики',
              type: 'group',
              admin: {
                description:
                  'Подключаются по ID без правки кода. Безкуковые (Umami, Rybbit) работают сразу без баннера по 152-ФЗ; остальные загружаются после согласия в cookie-баннере.',
              },
              fields: [
                {
                  name: 'counters',
                  label: 'Подключённые счётчики',
                  type: 'array',
                  labels: { singular: 'Счётчик', plural: 'Счётчики' },
                  fields: [
                    {
                      name: 'provider',
                      label: 'Сервис',
                      type: 'select',
                      required: true,
                      defaultValue: 'yandex_metrika',
                      options: [
                        { label: 'Яндекс.Метрика', value: 'yandex_metrika' },
                        { label: 'Google Analytics (GA4)', value: 'google_analytics' },
                        { label: 'VK Pixel', value: 'vk_pixel' },
                        { label: 'Umami (без cookie)', value: 'umami' },
                        { label: 'Rybbit (без cookie)', value: 'rybbit' },
                      ],
                    },
                    {
                      name: 'counterId',
                      label: 'ID счётчика',
                      type: 'text',
                      required: true,
                      admin: {
                        placeholder: '12345678 / G-XXXXXXXXXX / UUID сайта Umami',
                      },
                    },
                    {
                      name: 'scriptUrl',
                      label: 'URL скрипта (Umami / Rybbit)',
                      type: 'text',
                      admin: {
                        placeholder: 'https://stats.example.com/script.js',
                        description:
                          'Обязательно для self-hosted Umami и Rybbit (поддерживается https://).',
                        condition: (_, siblingData) =>
                          siblingData?.provider === 'umami' || siblingData?.provider === 'rybbit',
                      },
                    },
                    {
                      name: 'category',
                      label: 'Категория согласия',
                      type: 'select',
                      required: true,
                      defaultValue: 'analytics',
                      options: [
                        { label: 'Аналитика', value: 'analytics' },
                        { label: 'Маркетинг', value: 'marketing' },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    },
  ],
  access: {
    read: () => true, // публичные настройки сайта читаются всеми.
    update: editorsOnly,
  },
};
