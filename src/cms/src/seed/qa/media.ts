import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Payload } from 'payload';

import { masterKey, wrapSecret } from '../../lib/video/key-vault.js';
import { QA_VIDEO_SECRET_PLAIN } from './constants.js';
import { buildMinimalMp4, buildMinimalPdf } from './helpers.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const ASSETS_DIR = resolve(__dirname, '../whg-landing/assets');

export interface QaMediaSet {
  logoId: number;
  heroId: number;
  site1Id: number;
  site2Id: number;
  site3Id: number;
  site4Id: number;
  pdfId: number;
  privateVideoId: number;
  publicVideoId: number;
  created: number;
}

async function ensureLocalImage(
  payload: Payload,
  relPath: string,
  alt: string,
  caption: string,
): Promise<{ id: number; created: boolean }> {
  // Ищем по alt: Media перекодирует растровые файлы в .webp и меняет расширение.
  const existing = await payload.find({
    collection: 'media',
    where: { alt: { equals: alt } },
    limit: 1,
    overrideAccess: true,
  });

  if (existing.docs.length > 0) {
    return { id: Number(existing.docs[0]!.id), created: false };
  }

  const filePath = resolve(ASSETS_DIR, relPath);
  const created = await payload.create({
    collection: 'media',
    data: { alt, caption },
    filePath,
    overrideAccess: true,
  });
  return { id: Number(created.id), created: true };
}

async function ensurePdf(
  payload: Payload,
  alt: string,
  caption: string,
): Promise<{ id: number; created: boolean }> {
  const existing = await payload.find({
    collection: 'media',
    where: { alt: { equals: alt } },
    limit: 1,
    overrideAccess: true,
  });

  if (existing.docs.length > 0) {
    return { id: Number(existing.docs[0]!.id), created: false };
  }

  const pdfBuffer = buildMinimalPdf('Web Holy Grail QA Spec');
  const created = await payload.create({
    collection: 'media',
    data: { alt, caption },
    file: {
      data: pdfBuffer,
      name: 'qa-spec.pdf',
      mimetype: 'application/pdf',
      size: pdfBuffer.length,
    },
    overrideAccess: true,
  });
  return { id: Number(created.id), created: true };
}

async function ensureVideo(
  payload: Payload,
  input: {
    caption: string;
    description: string;
    filename: string;
    access: 'public' | 'private';
    uploadedBy: number | string;
  },
): Promise<{ id: number; created: boolean }> {
  const existing = await payload.find({
    collection: 'media',
    where: { caption: { equals: input.caption } },
    limit: 1,
    overrideAccess: true,
  });

  const wrappedSecret = wrapSecret(Buffer.from(QA_VIDEO_SECRET_PLAIN, 'utf8'), masterKey());

  if (existing.docs.length > 0) {
    const doc = existing.docs[0]!;
    // Восстанавливаем ожидаемый доступ и готовый секрет потока после мутирующих тестов.
    await payload.update({
      collection: 'media',
      id: doc.id,
      data: {
        access: input.access,
        visibility: 'published',
        hls: {
          status: 'ready',
          secret: wrappedSecret,
          cryptoPeriod: 0,
          durationSeconds: 12,
        },
      },
      context: { skipHlsQueue: true },
      overrideAccess: true,
    });
    return { id: Number(doc.id), created: false };
  }

  const mp4Buffer = buildMinimalMp4();

  const created = await payload.create({
    collection: 'media',
    data: {
      caption: input.caption,
      description: input.description,
      access: input.access,
      visibility: 'published',
      uploadedBy: Number(input.uploadedBy),
      hls: {
        status: 'ready',
        secret: wrappedSecret,
        cryptoPeriod: 0,
        durationSeconds: 12,
      },
    },
    file: {
      data: mp4Buffer,
      name: input.filename,
      mimetype: 'video/mp4',
      size: mp4Buffer.length,
    },
    // Без S3/ffmpeg очередь нарезки не запускаем: ключ готов для проверки API-доступа.
    context: { skipHlsQueue: true },
    overrideAccess: true,
  });
  return { id: Number(created.id), created: true };
}

/** Загружает QA-медиа (SVG, фото, PDF, открытое и закрытое видео) без зависимости от MinIO. */
export async function seedQaMedia(
  payload: Payload,
  adminUserId: number | string,
): Promise<QaMediaSet> {
  const logo = await ensureLocalImage(
    payload,
    'whg-logo.svg',
    'QA Logo Web Holy Grail',
    'Логотип QA-стенда',
  );
  const hero = await ensureLocalImage(
    payload,
    'whg-hero.svg',
    'QA Hero Illustration',
    'Обложка главной страницы QA',
  );
  const site1 = await ensureLocalImage(
    payload,
    'sites/veo55-screenshot.jpeg',
    'QA Site Preview 1',
    'Пример сайта 1 (питомник)',
  );
  const site2 = await ensureLocalImage(
    payload,
    'sites/sng74-screenshot.jpeg',
    'QA Site Preview 2',
    'Пример сайта 2 (инженерия)',
  );
  const site3 = await ensureLocalImage(
    payload,
    'sites/fitness-mafia-screenshot.jpeg',
    'QA Site Preview 3',
    'Пример сайта 3 (каталог)',
  );
  const site4 = await ensureLocalImage(
    payload,
    'sites/sawking-tech-screenshot.jpeg',
    'QA Site Preview 4',
    'Пример сайта 4 (студия)',
  );
  const pdf = await ensurePdf(payload, 'QA Document PDF', 'Техническая спецификация QA (PDF)');
  const privateVideo = await ensureVideo(payload, {
    caption: 'QA Закрытый видеоурок',
    description: 'Тестовая закрытая запись для проверки 403/redeem/200 без MinIO.',
    filename: 'qa-private-lesson.mp4',
    access: 'private',
    uploadedBy: adminUserId,
  });
  const publicVideo = await ensureVideo(payload, {
    caption: 'QA Открытый обзор',
    description: 'Тестовая открытая запись на канале QA.',
    filename: 'qa-public-overview.mp4',
    access: 'public',
    uploadedBy: adminUserId,
  });

  const created = [logo, hero, site1, site2, site3, site4, pdf, privateVideo, publicVideo].filter(
    (item) => item.created,
  ).length;

  return {
    logoId: logo.id,
    heroId: hero.id,
    site1Id: site1.id,
    site2Id: site2.id,
    site3Id: site3.id,
    site4Id: site4.id,
    pdfId: pdf.id,
    privateVideoId: privateVideo.id,
    publicVideoId: publicVideo.id,
    created,
  };
}
