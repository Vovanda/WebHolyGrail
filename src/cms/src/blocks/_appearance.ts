import { APPEARANCE_WARNING } from 'contracts';
import type { Block, Field } from 'payload';

import { VISIBILITY_FIELDS } from './_visibility';

const ANCHOR_RE = /^[a-zA-Z][a-zA-Z0-9_-]*$/;

function hasFieldNamed(fields: readonly Field[], targetName: string): boolean {
  for (const field of fields) {
    if ('name' in field && field.name === targetName) return true;
    if (
      'fields' in field &&
      Array.isArray(field.fields) &&
      hasFieldNamed(field.fields, targetName)
    ) {
      return true;
    }
    if ('tabs' in field && Array.isArray(field.tabs)) {
      for (const tab of field.tabs) {
        if (hasFieldNamed(tab.fields, targetName)) return true;
      }
    }
  }
  return false;
}

/**
 * Явный HTML-якорь секции (`id`) для ссылок вида `/#features` и бокового оглавления.
 *
 * @remarks
 * Живёт отдельно от `blockName`: владелец может называть блок в редакторе
 * по-русски, а в `anchor` задать стабильный латинский ID.
 */
export function anchorField(): Field {
  return {
    name: 'anchor',
    label: 'Якорь секции (ID)',
    type: 'text',
    admin: {
      placeholder: 'например: features, stack, pricing',
      description:
        'Латинский ID секции для ссылок вида /#features и панели «На этой странице». Пусто — авто-якорь по заголовку.',
    },
    validate: (value: unknown) => {
      if (value === null || value === undefined || value === '') return true;
      if (typeof value !== 'string') return 'Ожидается строка.';
      const trimmed = value.trim();
      if (!trimmed) return true;
      return ANCHOR_RE.test(trimmed)
        ? true
        : 'Только латиница, цифры, дефис и подчёркивание; должно начинаться с буквы.';
    },
  };
}

/**
 * Свой стиль блока - одним полем.
 *
 * @remarks
 * Владелец пишет обычный CSS: отступы, скругление любого угла, правила для
 * того, что лежит внутри. Ограничение ровно одно - написанное действует на сам
 * блок и на его содержимое, до остальной страницы не достаёт.
 *
 * Полей нарочно одно, а не пять: подобрать 40 точек сверху и 20 снизу проще
 * записью, чем выбором из чужих слов, а один угол - тем более.
 *
 * Поле объявлено здесь один раз и вешается на блок помощником: скопированное
 * в каждый блок, оно рано или поздно разъезжается.
 */
export function appearanceFields(blockType: string): Field[] {
  return [
    {
      name: 'appearanceCss',
      label: 'Свой стиль (CSS)',
      type: 'textarea',
      admin: {
        description: APPEARANCE_WARNING,
        // Части блока едут полю данными, а не текстом: из них рисуется список
        // с копированием селектора - иначе владелец не знает, до чего внутри
        // может дотянуться.
        // Полю нужен вид блока: по нему оно спрашивает у сервера, из чего блок
        // состоит. Список частей читается из кода компонентов, а не отсюда.
        custom: { blockType },
        // Своё поле: свёрнуто по умолчанию, с переключателем «код или поля».
        // Стиль бывает объёмным, и держать его развёрнутым в каждом блоке
        // незачем.
        components: {
          Field: '/admin/components/AppearanceField',
        },
      },
    },
  ];
}

/**
 * Вид блока: где показывать и как выглядит - одной свёрнутой секцией.
 *
 * @remarks
 * Раньше видимость и стиль лежали в конце каждого блока россыпью и повторялись
 * у всех подряд, занимая место в редакторе. Теперь они убраны под общий
 * заголовок, свёрнутый по умолчанию: открывают их редко, а мешали постоянно.
 *
 * Имена полей в базе от этого не меняются - секция только вид.
 */
function blockViewSection(blockType: string, includeAnchor: boolean): Field {
  return {
    type: 'collapsible',
    label: 'Вид блока',
    admin: { initCollapsed: true },
    fields: [
      ...(includeAnchor ? [anchorField()] : []),
      ...VISIBILITY_FIELDS,
      ...appearanceFields(blockType),
    ],
  };
}

/** Помощник: вернёт копию блока с секцией вида в конце. */
export function withAppearance(block: Block): Block {
  const includeAnchor = !hasFieldNamed(block.fields, 'anchor');
  return {
    ...block,
    fields: [...block.fields, blockViewSection(block.slug, includeAnchor)],
  };
}
