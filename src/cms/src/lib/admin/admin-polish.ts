import type { Block, CollectionConfig, Field, GlobalConfig, Tab } from 'payload';

import { findBlockTitleField } from '../../admin/components/smart-row-label';

export const SMART_ROW_LABEL_PATH = '/admin/components/SmartRowLabel#SmartRowLabel';
export const SMART_BLOCK_LABEL_PATH = '/admin/components/SmartBlockLabel#SmartBlockLabel';
export const COLLAPSIBLE_ARRAY_FIELD_PATH =
  '/admin/components/CollapsibleArrayField#CollapsibleArrayField';
export const COMPACT_UPLOAD_MANY_FIELD_PATH =
  '/admin/components/CompactUploadManyField#CompactUploadManyField';
export const COMPACT_CODE_FIELD_PATH = '/admin/components/CompactCodeField#CompactCodeField';
export const COMPACT_RICHTEXT_FIELD_PATH =
  '/admin/components/CompactRichTextField#CompactRichTextField';
export const FIELD_HELP_DESCRIPTION_PATH =
  '/admin/components/FieldHelpDescription#FieldHelpDescription';

function hasStaticDescription(field: Field): boolean {
  const admin = (field as { admin?: { description?: unknown } }).admin;
  const desc = admin?.description;
  if (typeof desc === 'string') return desc.trim().length > 0;
  if (desc && typeof desc === 'object' && !Array.isArray(desc)) {
    return Object.values(desc as Record<string, unknown>).some(
      (v) => typeof v === 'string' && v.trim().length > 0,
    );
  }
  return false;
}

/**
 * Подменяет штатный текстовый `.field-description` на кнопку `?` с поповером
 * (`FieldHelpDescription`), не трогая поля без описания, поля с явным
 * `components.Description` и поля со своим кастомным виджетом `components.Field`.
 */
function withHelpDescription(field: Field, hadCustomField: boolean): Field {
  if (hadCustomField) return field;
  if (field.type === 'ui' || field.type === 'row' || field.type === 'tabs') return field;
  if (!hasStaticDescription(field)) return field;

  const admin = (field as { admin?: { components?: Record<string, unknown> } }).admin ?? {};
  const components = admin.components ?? {};
  if (components['Description']) return field;

  return {
    ...field,
    admin: {
      ...admin,
      components: {
        ...components,
        Description: FIELD_HELP_DESCRIPTION_PATH,
      },
    },
  } as Field;
}

/**
 * Рекурсивно добавляет умные подписи строк (`SmartRowLabel`), живые шапки блоков
 * (`SmartBlockLabel`), сворачиваемые обёртки и перенос подсказок под кнопку `?`
 * (`FieldHelpDescription`), не перезаписывая явно заданные компоненты.
 */
export function withSmartAdminFields(fields: Field[], depth = 0): Field[] {
  return fields.map((field): Field => {
    const hadCustomField = Boolean(
      (field as { admin?: { components?: { Field?: unknown } } }).admin?.components?.Field,
    );

    switch (field.type) {
      case 'array': {
        const admin = field.admin ?? {};
        const components = admin.components ?? {};
        const nextComponents = {
          ...components,
          ...(components.RowLabel ? {} : { RowLabel: SMART_ROW_LABEL_PATH }),
          ...(depth > 0 && !components.Field ? { Field: COLLAPSIBLE_ARRAY_FIELD_PATH } : {}),
        };
        return withHelpDescription(
          {
            ...field,
            fields: withSmartAdminFields(field.fields, depth + 1),
            admin: {
              ...admin,
              components: nextComponents,
            },
          } as Field,
          hadCustomField,
        );
      }
      case 'blocks': {
        return withHelpDescription(
          {
            ...field,
            blocks: field.blocks.map((block: Block): Block => {
              const admin = block.admin ?? {};
              const components = admin.components ?? {};
              const singular = block.labels?.singular;
              const titleField = findBlockTitleField(
                block.fields as readonly Record<string, unknown>[],
              );
              const clientProps: Record<string, unknown> = {};
              if (singular !== undefined) clientProps['blockLabel'] = singular;
              if (titleField !== null) clientProps['titleField'] = titleField;
              const smartLabel =
                Object.keys(clientProps).length > 0
                  ? { path: SMART_BLOCK_LABEL_PATH, clientProps }
                  : SMART_BLOCK_LABEL_PATH;
              return {
                ...block,
                fields: withSmartAdminFields(block.fields, depth + 1),
                admin: {
                  ...admin,
                  components: {
                    ...components,
                    ...(components.Label ? {} : { Label: smartLabel }),
                  },
                },
              };
            }),
          } as Field,
          hadCustomField,
        );
      }
      case 'upload': {
        if (!field.hasMany) return withHelpDescription(field, hadCustomField);
        const admin = field.admin ?? {};
        const components = admin.components ?? {};
        if (components.Field) return withHelpDescription(field, hadCustomField);
        return withHelpDescription(
          {
            ...field,
            admin: {
              ...admin,
              components: {
                ...components,
                Field: COMPACT_UPLOAD_MANY_FIELD_PATH,
              },
            },
          } as Field,
          hadCustomField,
        );
      }
      case 'code': {
        const admin = field.admin ?? {};
        const components = admin.components ?? {};
        if (components.Field) return withHelpDescription(field, hadCustomField);
        return withHelpDescription(
          {
            ...field,
            admin: {
              ...admin,
              components: {
                ...components,
                Field: COMPACT_CODE_FIELD_PATH,
              },
            },
          } as Field,
          hadCustomField,
        );
      }
      case 'richText': {
        // Верхнеуровневый richText (например, тело статьи) не сворачиваем.
        if (depth <= 0) return withHelpDescription(field, hadCustomField);
        const admin = field.admin ?? {};
        const components = admin.components ?? {};
        if (components.Field) return withHelpDescription(field, hadCustomField);
        return withHelpDescription(
          {
            ...field,
            admin: {
              ...admin,
              components: {
                ...components,
                Field: COMPACT_RICHTEXT_FIELD_PATH,
              },
            },
          } as Field,
          hadCustomField,
        );
      }
      case 'collapsible':
      case 'group': {
        return withHelpDescription(
          {
            ...field,
            fields: withSmartAdminFields(field.fields, depth + 1),
          } as Field,
          hadCustomField,
        );
      }
      case 'row': {
        return {
          ...field,
          fields: withSmartAdminFields(field.fields, depth),
        };
      }
      case 'tabs': {
        return {
          ...field,
          tabs: field.tabs.map(
            (tab: Tab): Tab => ({
              ...tab,
              fields: withSmartAdminFields(tab.fields, depth + 1),
            }),
          ),
        };
      }
      default:
        return withHelpDescription(field, hadCustomField);
    }
  });
}

/** Применяет умные подписи/обёртки полей и скрывает техническую вкладку API. */
export function withAdminPolish(collection: CollectionConfig): CollectionConfig {
  return {
    ...collection,
    admin: {
      ...(collection.admin ?? {}),
      hideAPIURL: collection.admin?.hideAPIURL ?? true,
    },
    fields: withSmartAdminFields(collection.fields, 0),
  };
}

/** Применяет умные подписи/обёртки полей и скрывает техническую вкладку API у глобала. */
export function withAdminPolishGlobal(global: GlobalConfig): GlobalConfig {
  return {
    ...global,
    admin: {
      ...(global.admin ?? {}),
      hideAPIURL: global.admin?.hideAPIURL ?? true,
    },
    fields: withSmartAdminFields(global.fields, 0),
  };
}
