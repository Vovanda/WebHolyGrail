/**
 * Чистое извлечение короткого текстового превью и числа слов из Lexical EditorState JSON
 * для компактной строки `CompactRichTextShell` внутри блоков.
 */
export interface LexicalPreviewSummary {
  readonly snippet: string;
  readonly words: number;
}

const MAX_SNIPPET_LEN = 72;

function collectTexts(node: unknown, out: string[]): void {
  if (!node || typeof node !== 'object') return;
  const rec = node as Record<string, unknown>;
  if (typeof rec['text'] === 'string') {
    const cleaned = rec['text'].replace(/\s+/g, ' ').trim();
    if (cleaned) out.push(cleaned);
  }
  if (Array.isArray(rec['children'])) {
    for (const child of rec['children']) {
      collectTexts(child, out);
    }
  }
}

export function summarizeLexicalPreview(value: unknown): LexicalPreviewSummary {
  if (!value || typeof value !== 'object') return { snippet: '', words: 0 };
  const root = (value as Record<string, unknown>)['root'];
  if (!root || typeof root !== 'object') return { snippet: '', words: 0 };

  const chunks: string[] = [];
  collectTexts(root, chunks);
  if (chunks.length === 0) return { snippet: '', words: 0 };

  const full = chunks.join(' ').replace(/\s+/g, ' ').trim();
  if (!full) return { snippet: '', words: 0 };

  const words = full.split(/\s+/).filter(Boolean).length;
  const snippet =
    full.length <= MAX_SNIPPET_LEN ? full : `${full.slice(0, MAX_SNIPPET_LEN - 1).trimEnd()}…`;

  return { snippet, words };
}
