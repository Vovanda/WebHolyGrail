import type { Block, CollectionConfig, Field, GlobalConfig, Tab } from 'payload';

function withDefaultCollapsed<T extends Field>(field: T): T {
  const admin = (field as { admin?: Record<string, unknown> }).admin;
  if (admin && admin['initCollapsed'] !== undefined) {
    return field;
  }
  return {
    ...field,
    admin: {
      ...(admin ?? {}),
      initCollapsed: true,
    },
  };
}

/**
 * Рекурсивно проставляет `admin.initCollapsed = true` для всех `array`, `blocks`
 * и `collapsible`, где значение не задано явно (явное `false` сохраняется).
 */
export function collapseFieldsByDefault(fields: Field[]): Field[] {
  return fields.map((field) => {
    switch (field.type) {
      case 'array': {
        const next: Field = {
          ...field,
          fields: collapseFieldsByDefault(field.fields),
        };
        return withDefaultCollapsed(next);
      }
      case 'blocks': {
        const next: Field = {
          ...field,
          blocks: field.blocks.map(
            (block: Block): Block => ({
              ...block,
              fields: collapseFieldsByDefault(block.fields),
            }),
          ),
        };
        return withDefaultCollapsed(next);
      }
      case 'collapsible': {
        const next: Field = {
          ...field,
          fields: collapseFieldsByDefault(field.fields),
        };
        return withDefaultCollapsed(next);
      }
      case 'group':
      case 'row': {
        return {
          ...field,
          fields: collapseFieldsByDefault(field.fields),
        };
      }
      case 'tabs': {
        return {
          ...field,
          tabs: field.tabs.map(
            (tab: Tab): Tab => ({
              ...tab,
              fields: collapseFieldsByDefault(tab.fields),
            }),
          ),
        };
      }
      default:
        return field;
    }
  });
}

/** Оборачивает коллекцию так, чтобы массивы, блоки и секции открывались свёрнутыми. */
export function withInitCollapsed(collection: CollectionConfig): CollectionConfig {
  return {
    ...collection,
    fields: collapseFieldsByDefault(collection.fields),
  };
}

/** Оборачивает глобал так, чтобы массивы, блоки и секции открывались свёрнутыми. */
export function withInitCollapsedGlobal(global: GlobalConfig): GlobalConfig {
  return {
    ...global,
    fields: collapseFieldsByDefault(global.fields),
  };
}
