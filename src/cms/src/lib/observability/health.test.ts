import { describe, expect, it } from 'vitest';

import { collectCmsHealth } from './health';

describe('cms observability / collectCmsHealth', () => {
  it('возвращает ok когда sqlite и s3 отвечают в пределах таймаута, а mail выключен', async () => {
    const report = await collectCmsHealth({
      checkSqlite: async () => {},
      checkS3: async () => {},
      env: { S3_BUCKET: 'whg-media' },
      timeoutMs: 200,
    });

    expect(report.ok).toBe(true);
    expect(report.status).toBe('ok');
    expect(report.components['sqlite']?.status).toBe('ok');
    expect(report.components['s3']?.status).toBe('ok');
    expect(report.components['mail']?.status).toBe('disabled');
  });

  it('возвращает degraded при таймауте s3, сохраняя ok=true', async () => {
    const report = await collectCmsHealth({
      checkSqlite: async () => {},
      checkS3: () => new Promise(() => {}),
      env: { S3_BUCKET: 'whg-media' },
      timeoutMs: 40,
    });

    expect(report.ok).toBe(true);
    expect(report.status).toBe('degraded');
    expect(report.components['sqlite']?.status).toBe('ok');
    expect(report.components['s3']?.status).toBe('timeout');
  });

  it('возвращает down и ok=false при падении sqlite', async () => {
    const report = await collectCmsHealth({
      checkSqlite: async () => {
        throw new Error('SQLITE_BUSY');
      },
      env: {},
      timeoutMs: 200,
    });

    expect(report.ok).toBe(false);
    expect(report.status).toBe('down');
    expect(report.components['sqlite']?.status).toBe('down: SQLITE_BUSY');
  });
});
