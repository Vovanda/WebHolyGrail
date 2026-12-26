/**
 * Воспроизводимый нагрузочный профиль Grafana k6 для Web Holy Grail (ADR-009).
 *
 * Запуск локально или в CI:
 *   BASE_URL=http://localhost:3000 k6 run deploy/observability/k6-smoke.js
 */

import http from 'k6/http';
import { check, sleep } from 'k6';

const BASE_URL = (__ENV.BASE_URL || 'http://127.0.0.1:3000').replace(/\/+$/, '');

export const options = {
  scenarios: {
    browse: {
      executor: 'ramping-vus',
      startVUs: 2,
      stages: [
        { duration: '20s', target: 10 },
        { duration: '40s', target: 20 },
        { duration: '15s', target: 0 },
      ],
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<800', 'p(99)<1500'],
  },
};

export default function () {
  const health = http.get(`${BASE_URL}/api/health`);
  check(health, {
    'health 200': (r) => r.status === 200,
    'health has sha': (r) => Boolean(r.json('sha')),
    'health has x-request-id': (r) =>
      Boolean(r.headers['X-Request-Id'] || r.headers['x-request-id']),
  });

  const home = http.get(`${BASE_URL}/`);
  check(home, { 'home 200': (r) => r.status === 200 });

  const shop = http.get(`${BASE_URL}/shop`);
  check(shop, { 'shop 200 or 404': (r) => r.status === 200 || r.status === 404 });

  const telemetry = http.post(
    `${BASE_URL}/internal/telemetry`,
    JSON.stringify({
      events: [
        {
          level: 'info',
          module: 'k6',
          event: 'k6_probe',
          message: 'k6 smoke event',
          route: '/',
        },
      ],
    }),
    { headers: { 'Content-Type': 'application/json', Origin: BASE_URL } },
  );
  check(telemetry, { 'telemetry 202 or 429': (r) => r.status === 202 || r.status === 429 });

  sleep(0.5);
}
