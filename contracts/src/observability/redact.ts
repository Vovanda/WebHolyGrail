/**
 * Обязательная маскировка секретов и ПДн на уровне форматтера (ADR-009).
 *
 * @remarks
 * Срабатывает до сериализации каждой JSON-записи: закрывает PEM-ключи,
 * пароли в URI, Bearer/Basic-заголовки, токены провайдеров, JWT, Telegram bot
 * токены, значения чувствительных ключей объектов и литеральные секреты из env.
 */

export const REDACTED_VALUE = '[REDACTED]';

// Линейная (без ReDoS) маскировка PEM-блоков.
const PEM_KEY_RE =
  /-----BEGIN [A-Z0-9 ]{1,40}PRIVATE KEY-----[^-]{0,8192}-----END [A-Z0-9 ]{1,40}PRIVATE KEY-----/g;
const URI_CRED_RE =
  /\b((?:https?|smtps?|postgres(?:ql)?|mysql|redis|amqps?|mongodb(?:\+srv)?):\/\/[^:\s/@]+):([^@\s/]+)@/gi;
const AUTH_SCHEME_RE = /\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{8,}/gi;
const COOKIE_LINE_RE = /\b(set-cookie|cookie)(\s*[:=]\s*)[^\r\n]+/gi;
const KV_SECRET_RE =
  /\b(api[_-]?key|access[_-]?key|secret[_-]?key|client[_-]?secret|payload[_-]?secret|encryption[_-]?key|master[_-]?key|token|secret|password|passwd|pwd|authorization)\b(\s*[:=]\s*)("[^"]*"|'[^']*'|[^\s,;&]+)/gi;
const PROVIDER_TOKEN_RE =
  /\b(?:sk-[A-Za-z0-9_-]{16,}|AIza[0-9A-Za-z_-]{20,}|gh[pousr]_[A-Za-z0-9]{20,}|re_[A-Za-z0-9_]{16,}|(?:bot)?\d{8,10}:[A-Za-z0-9_-]{30,})\b/g;
const JWT_RE = /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g;
const EMAIL_RE = /\b[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,128}\.[A-Za-z]{2,24}\b/g;
const CAPABILITY_PATH_RE = /(\/(?:order|i)\/)([A-Za-z0-9._~-]{6,})/gi;

const SENSITIVE_KEY_EXACT_RE =
  /^(pass(word|wd)?|pwd|secret|token|api[-_]?key|access[-_]?key|private[-_]?key|client[-_]?secret|authorization|cookie|set[-_]?cookie|session|jwt|dsn|email|e[-_]?mail|phone|tel|mobile|contact|csrf|signature|webhook)$/i;

const SENSITIVE_KEY_SUFFIX_RE =
  /(secret|token|password|passwd|pass|apikey|api_key|accesskey|access_key|privatekey|private_key|encryptionkey|encryption_key|masterkey|master_key|cookie|authorization|webhookurl|webhook_url|email|phone|mobile)$/i;

/** Проверяет, содержит ли имя поля секрет или ПДн, которые нельзя писать в лог. */
export function isSensitiveLogKey(key: string): boolean {
  const trimmed = key.trim();
  if (!trimmed) return false;
  return SENSITIVE_KEY_EXACT_RE.test(trimmed) || SENSITIVE_KEY_SUFFIX_RE.test(trimmed);
}

/** Очищает URL-путь от query string и bearer-токенов (`/order/<secret>`, `/i/<token>`). */
export function sanitizeLogRoute(route: string | undefined): string | undefined {
  if (!route) return undefined;
  const withoutQuery = route.split(/[?#]/)[0] ?? route;
  return withoutQuery.replace(CAPABILITY_PATH_RE, `$1${REDACTED_VALUE}`);
}

/** Очищает строку от известных паттернов секретов, ПДн, capability-путей и переданных литералов. */
export function scrubLogText(text: string, extraSecrets?: readonly string[]): string {
  if (!text) return text;
  let out = text
    .replace(PEM_KEY_RE, REDACTED_VALUE)
    .replace(URI_CRED_RE, `$1:${REDACTED_VALUE}@`)
    .replace(AUTH_SCHEME_RE, `$1 ${REDACTED_VALUE}`)
    .replace(COOKIE_LINE_RE, `$1$2${REDACTED_VALUE}`)
    .replace(KV_SECRET_RE, `$1$2${REDACTED_VALUE}`)
    .replace(PROVIDER_TOKEN_RE, REDACTED_VALUE)
    .replace(JWT_RE, REDACTED_VALUE)
    .replace(EMAIL_RE, REDACTED_VALUE)
    .replace(CAPABILITY_PATH_RE, `$1${REDACTED_VALUE}`);

  if (extraSecrets && extraSecrets.length > 0) {
    for (const secret of extraSecrets) {
      if (secret && secret.length >= 6 && out.includes(secret)) {
        out = out.split(secret).join(REDACTED_VALUE);
      }
    }
  }
  return out;
}

/** Рекурсивно очищает произвольное значение с защитой от циклических ссылок и глубины. */
export function scrubLogValue(
  value: unknown,
  extraSecrets?: readonly string[],
  maxDepth = 6,
): unknown {
  const seen = new WeakSet<object>();

  function walk(node: unknown, depth: number): unknown {
    if (node === null || node === undefined) return node;
    if (typeof node === 'string') return scrubLogText(node, extraSecrets);
    if (typeof node === 'number' || typeof node === 'boolean') return node;
    if (typeof node === 'bigint') return node.toString();
    if (typeof node !== 'object') return String(node);

    if (depth >= maxDepth) return '[MAX_DEPTH]';
    if (seen.has(node)) return '[CIRCULAR]';
    seen.add(node);

    if (node instanceof Date) return node.toISOString();
    if (node instanceof Error) {
      return {
        name: node.name,
        message: scrubLogText(node.message, extraSecrets),
        stack: node.stack ? scrubLogText(node.stack, extraSecrets) : undefined,
      };
    }

    if (Array.isArray(node)) {
      return node.slice(0, 50).map((item) => walk(item, depth + 1));
    }

    const result: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(node as Record<string, unknown>)) {
      if (val === undefined) continue;
      if (isSensitiveLogKey(key)) {
        result[key] = REDACTED_VALUE;
      } else {
        result[key] = walk(val, depth + 1);
      }
    }
    return result;
  }

  return walk(value, 0);
}

/** Собирает литеральные значения секретных env-переменных для дополнительной маскировки. */
export function collectEnvSecrets(
  env?: Readonly<Record<string, string | undefined>> | null,
): string[] {
  if (!env) return [];
  const secrets: string[] = [];
  for (const [key, value] of Object.entries(env)) {
    if (!value || value.length < 8) continue;
    if (isSensitiveLogKey(key)) {
      secrets.push(value);
    }
  }
  return secrets;
}
