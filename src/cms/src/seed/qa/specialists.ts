import type { Payload } from 'payload';

import { QA_SLUGS } from './constants.js';
import { upsertByKey } from './helpers.js';
import type { QaMediaSet } from './media.js';

export interface QaSpecialistsResult {
  created: number;
  omskCityId: number | string;
}

/** Наполняет каталог специалистов: 2 города и 2 специалиста (активный и занятый). */
export async function seedQaSpecialists(
  payload: Payload,
  media: QaMediaSet,
): Promise<QaSpecialistsResult> {
  let created = 0;

  const omsk = await upsertByKey(payload, 'cities', 'slug', QA_SLUGS.cities.omsk, {
    name: 'Омск',
    slug: QA_SLUGS.cities.omsk,
    order: 10,
  });
  if (omsk.created) created += 1;

  const nsk = await upsertByKey(payload, 'cities', 'slug', QA_SLUGS.cities.novosibirsk, {
    name: 'Новосибирск',
    slug: QA_SLUGS.cities.novosibirsk,
    order: 20,
  });
  if (nsk.created) created += 1;

  const anna = await upsertByKey(payload, 'specialists', 'slug', QA_SLUGS.specialists.anna, {
    fullName: 'Анна Соколова',
    nickname: 'qa-anna',
    slug: QA_SLUGS.specialists.anna,
    photo: media.site1Id,
    headline: 'QA-инженер и наставник по автоматизации',
    city: omsk.id,
    disciplines: [{ title: 'Автотесты' }, { title: 'Нагрузочное тестирование' }],
    bio: 'Тестовый профиль специалиста, открытого для новых заявок.',
    credentials: [{ title: 'Опыт 8 лет', note: 'Playwright, Bruno, k6' }],
    facts: [{ text: 'Показывается в витрине «свободны сейчас».' }],
    acceptingClients: true,
    contacts: {
      email: 'qa-anna@example.com',
      telegram: 'https://t.me/qa_example_anna',
    },
    locations: [{ title: 'Центр QA', address: 'г. Омск, ул. Тестовая, 1' }],
    rating: 4.9,
    ratingPublic: true,
  });
  if (anna.created) created += 1;

  const dmitry = await upsertByKey(payload, 'specialists', 'slug', QA_SLUGS.specialists.dmitry, {
    fullName: 'Дмитрий Волков',
    nickname: 'qa-dmitry',
    slug: QA_SLUGS.specialists.dmitry,
    photo: media.site3Id,
    headline: 'Архитектор инфраструктуры',
    city: nsk.id,
    disciplines: [{ title: 'Docker и Nginx' }, { title: 'Наблюдаемость' }],
    bio: 'Тестовый профиль занятого специалиста (acceptingClients=false).',
    acceptingClients: false,
    contacts: { email: 'qa-dmitry@example.com' },
    rating: 4.7,
    ratingPublic: false,
  });
  if (dmitry.created) created += 1;

  return { created, omskCityId: omsk.id };
}
