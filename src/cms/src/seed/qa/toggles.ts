import type { Payload } from 'payload';
import { MODULES, moduleToggleKey, SMOOTH_JUMP_KEY, TELEMETRY_ENABLED_KEY } from 'contracts';

interface QaToggleSpec {
  key: string;
  title: string;
  group: string;
  description: string;
}

function desiredQaToggles(): QaToggleSpec[] {
  const list: QaToggleSpec[] = MODULES.map((mod) => ({
    key: moduleToggleKey(mod.key),
    title: `Модуль: ${mod.title}`,
    group: 'Модули',
    description: mod.description,
  }));

  list.push(
    {
      key: SMOOTH_JUMP_KEY,
      title: 'Плавный прыжок по якорям',
      group: 'Интерфейс',
      description: 'Плавный переход к секциям и заголовкам с подсветкой цели.',
    },
    {
      key: TELEMETRY_ENABLED_KEY,
      title: 'Телеметрия клиента (ADR-009)',
      group: 'Наблюдаемость',
      description: 'Отправка Web Vitals и клиентских ошибок в /internal/telemetry.',
    },
    {
      key: 'video.layout.vendor',
      title: 'Слой плеера от библиотеки',
      group: 'Видео',
      description: 'Управление кадром рисует библиотека.',
    },
  );

  return list;
}

/**
 * Включает все модули и ключевые UI/наблюдаемые флаги для полного QA-прогона
 * без пропусков N/A. Повторный запуск идемпотентен.
 */
export async function seedQaToggles(
  payload: Payload,
): Promise<{ created: number; updated: number }> {
  let created = 0;
  let updated = 0;

  for (const spec of desiredQaToggles()) {
    const existing = await payload.find({
      collection: 'feature-toggles',
      where: { key: { equals: spec.key } },
      limit: 1,
      overrideAccess: true,
    });

    if (existing.docs.length === 0) {
      await payload.create({
        collection: 'feature-toggles',
        data: {
          ...spec,
          production: true,
          staging: true,
          development: true,
        },
        overrideAccess: true,
      });
      created += 1;
      continue;
    }

    const doc = existing.docs[0] as {
      id: number | string;
      production?: boolean;
      staging?: boolean;
      development?: boolean;
    };
    if (!doc.production || !doc.staging || !doc.development) {
      await payload.update({
        collection: 'feature-toggles',
        id: doc.id,
        data: { production: true, staging: true, development: true },
        overrideAccess: true,
      });
      updated += 1;
    }
  }

  return { created, updated };
}
