import type { Payload } from 'payload';

import { QA_ACCESS_CODE } from './constants.js';
import { upsertByKey } from './helpers.js';
import type { QaMediaSet } from './media.js';

export interface QaAccessResult {
  created: number;
  playlistId: number | string;
  accessId: number | string;
  code: string;
}

/** Создаёт плейлист, доступ и многоразовый код `QA2027` для проверки 403 -> redeem -> 200. */
export async function seedQaAccess(
  payload: Payload,
  adminUserId: number | string,
  media: QaMediaSet,
): Promise<QaAccessResult> {
  let created = 0;

  const playlistTitle = 'QA Подборка видео';
  const playlist = await upsertByKey(payload, 'playlists', 'title', playlistTitle, {
    title: playlistTitle,
    description: 'Тестовый плейлист с закрытым и открытым видео.',
    cover: media.site1Id,
    author: Number(adminUserId),
    visibility: 'published',
    items: [{ video: media.privateVideoId }, { video: media.publicVideoId }],
  });
  if (playlist.created) created += 1;

  const accessTitle = 'QA Доступ к закрытому курсу';
  const access = await upsertByKey(payload, 'media-accesses', 'title', accessTitle, {
    title: accessTitle,
    playlists: [playlist.id],
    videos: [media.privateVideoId],
    note: 'Создано seed:qa для автотестов выдачи ключей HLS.',
  });
  if (access.created) created += 1;

  const code = await upsertByKey(
    payload,
    'media-access-codes',
    'code',
    QA_ACCESS_CODE,
    {
      code: QA_ACCESS_CODE,
      access: access.id,
      label: 'QA тестовый многоразовый код',
      revoked: false,
      usedCount: 0,
      maxUses: 100,
      expiresAt: '2035-01-01T00:00:00.000Z',
      grantDays: 30,
    },
    // Сбрасываем счётчик и отзыв при повторном seed:qa после прогона мутирующих тестов.
    { force: true },
  );
  if (code.created) created += 1;

  return {
    created,
    playlistId: playlist.id,
    accessId: access.id,
    code: QA_ACCESS_CODE,
  };
}
