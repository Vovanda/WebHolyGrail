import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Авторизация внутреннего транспорта телеметрии `client -> cms` (ADR-009).
 *
 * @remarks
 * Приоритет: явный `WHG_TELEMETRY_INGEST_KEY`; если не задан (R10 для
 * существующих инстансов и локального QA-стенда), выводится детерминированный
 * HMAC-SHA256 от `PAYLOAD_SECRET`. Без обоих секретов приём закрыт (`403`).
 */

export const TELEMETRY_INGEST_HEADER = 'x-whg-telemetry-key';

const HMAC_LABEL = 'whg-telemetry-ingest-v1';

export function resolveTelemetryIngestKey(
  env: Readonly<Record<string, string | undefined>> = process.env,
): string | null {
  const explicit = env['WHG_TELEMETRY_INGEST_KEY']?.trim();
  if (explicit) return explicit;
  const secret = env['PAYLOAD_SECRET']?.trim();
  if (!secret) return null;
  return createHmac('sha256', secret).update(HMAC_LABEL).digest('hex');
}

function sha256Digest(value: string): Buffer {
  return createHash('sha256').update(value, 'utf8').digest();
}

export function verifyTelemetryIngestKey(
  provided: string | null | undefined,
  env: Readonly<Record<string, string | undefined>> = process.env,
): boolean {
  if (!provided || !provided.trim()) return false;
  const expected = resolveTelemetryIngestKey(env);
  if (!expected) return false;
  return timingSafeEqual(sha256Digest(provided.trim()), sha256Digest(expected));
}
