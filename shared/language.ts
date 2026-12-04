/**
 * VOICE MASTER AI — language engine
 *
 * Script-aware segmentation for mixed-language text (Telugu / English / Hindi /
 * Tamil / Kannada / Malayalam). This module is shared by the API server and the
 * browser UI so both sides agree on how a paragraph will be spoken.
 *
 * Hard rules enforced here:
 *  - The original characters are never rewritten. Concatenating the segments
 *    (after control tokens are stripped) reproduces the input exactly.
 *  - English words are never marked as Telugu and vice-versa.
 *  - Only explicit control tokens (`[[pause:400]]`, `[[em]]...[[/em]]`) are
 *    removed from the spoken text; the user's stored text is untouched.
 */

export type LangCode = 'te' | 'en' | 'hi' | 'ta' | 'kn' | 'ml';

export interface LanguageInfo {
  code: LangCode;
  label: string;
  nativeLabel: string;
  bcp47: string;
  sample: string;
}

export const LANGUAGES: Record<LangCode, LanguageInfo> = {
  te: { code: 'te', label: 'Telugu', nativeLabel: 'తెలుగు', bcp47: 'te-IN', sample: 'నమస్కారం' },
  en: { code: 'en', label: 'English', nativeLabel: 'English', bcp47: 'en-IN', sample: 'Hello' },
  hi: { code: 'hi', label: 'Hindi', nativeLabel: 'हिन्दी', bcp47: 'hi-IN', sample: 'नमस्ते' },
  ta: { code: 'ta', label: 'Tamil', nativeLabel: 'தமிழ்', bcp47: 'ta-IN', sample: 'வணக்கம்' },
  kn: { code: 'kn', label: 'Kannada', nativeLabel: 'ಕನ್ನಡ', bcp47: 'kn-IN', sample: 'ನಮಸ್ಕಾರ' },
  ml: { code: 'ml', label: 'Malayalam', nativeLabel: 'മലയാളം', bcp47: 'ml-IN', sample: 'നമസ്കാരം' },
};

export const LANGUAGE_ORDER: LangCode[] = ['te', 'en', 'hi', 'ta', 'kn', 'ml'];

const SCRIPT_RANGES: Array<{ code: LangCode; ranges: Array<[number, number]> }> = [
  { code: 'te', ranges: [[0x0c00, 0x0c7f]] },
  { code: 'hi', ranges: [[0x0900, 0x097f], [0x1cd0, 0x1cff], [0xa8e0, 0xa8ff]] },
  { code: 'ta', ranges: [[0x0b80, 0x0bff]] },
  { code: 'kn', ranges: [[0x0c80, 0x0cff]] },
  { code: 'ml', ranges: [[0x0d00, 0x0d7f]] },
  {
    code: 'en',
    ranges: [
      [0x0041, 0x005a],
      [0x0061, 0x007a],
      [0x00c0, 0x024f],
      [0x1e00, 0x1eff],
    ],
  },
];

/** Which script (and therefore language) a single character belongs to. */
export function scriptOf(ch: string): LangCode | null {
  const cp = ch.codePointAt(0);
  if (cp === undefined) return null;
  for (const entry of SCRIPT_RANGES) {
    for (const [from, to] of entry.ranges) {
      if (cp >= from && cp <= to) return entry.code;
    }
  }
  return null;
}

export const DEFAULT_CONTROL_PAUSE_MS = 420;

const CONTROL_RE = /\[\[\s*(pause(?:\s*[:=]\s*(\d{1,5}))?|\/em|em)\s*\]\]/gi;

export function stripControlTokens(text: string): string {
  return text.replace(CONTROL_RE, '');
}

export function hasControlTokens(text: string): boolean {
  return new RegExp(CONTROL_RE.source, 'i').test(text);
}

export interface Segment {
  /** Original characters for this run (never re-written). */
  text: string;
  lang: LangCode;
  /** Silence to insert after this run, from an explicit `[[pause]]` token. */
  pauseAfterMs?: number;
  /** True when the run sits inside `[[em]]...[[/em]]`. */
  emphasis?: boolean;
}

/**
 * Split text into language runs. `segments.map(s => s.text).join('')` equals
 * the input with control tokens removed.
 */
export function segmentText(input: string): Segment[] {
  const segments: Segment[] = [];
  let emphasis = false;
  let pendingNeutral = '';

  const appendNeutral = (text: string) => {
    if (!text) return;
    const last = segments[segments.length - 1];
    if (!last) {
      pendingNeutral += text;
      return;
    }
    if (last.pauseAfterMs) segments.push({ text, lang: last.lang, emphasis });
    else last.text += text;
  };

  const pushLetters = (text: string, lang: LangCode) => {
    if (!text) return;
    const last = segments[segments.length - 1];
    const prefix = pendingNeutral;
    pendingNeutral = '';
    if (last && !last.pauseAfterMs && last.lang === lang && Boolean(last.emphasis) === emphasis) {
      last.text += prefix + text;
    } else {
      segments.push({ text: prefix + text, lang, emphasis });
    }
  };

  const addPause = (ms: number) => {
    const last = segments[segments.length - 1];
    if (!last) return;
    last.pauseAfterMs = (last.pauseAfterMs ?? 0) + ms;
  };

  const handlePlain = (plain: string) => {
    if (!plain) return;
    let buffer = '';
    let bufferLang: LangCode | null = null;

    const flush = () => {
      if (!buffer) return;
      if (bufferLang) pushLetters(buffer, bufferLang);
      else appendNeutral(buffer);
      buffer = '';
      bufferLang = null;
    };

    for (const ch of Array.from(plain)) {
      const script = scriptOf(ch);
      if (script) {
        if (bufferLang !== script) flush();
        buffer += ch;
        bufferLang = script;
      } else if (/[\s\p{P}\p{S}\p{N}]/u.test(ch)) {
        if (bufferLang) flush();
        buffer += ch;
        bufferLang = null;
      } else {
        flush();
        buffer += ch;
        bufferLang = null;
      }
    }
    flush();
  };

  let lastIndex = 0;
  CONTROL_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = CONTROL_RE.exec(input)) !== null) {
    handlePlain(input.slice(lastIndex, match.index));
    lastIndex = match.index + match[0].length;
    const token = (match[1] ?? '').toLowerCase();
    if (token === 'em') emphasis = true;
    else if (token === '/em') emphasis = false;
    else addPause(match[2] ? Number(match[2]) : DEFAULT_CONTROL_PAUSE_MS);
  }
  handlePlain(input.slice(lastIndex));

  return segments.filter((s) => s.text.length > 0);
}

export interface LanguageStat {
  code: LangCode;
  label: string;
  nativeLabel: string;
  chars: number;
  percent: number;
  words: number;
}

export interface DetectionResult {
  segments: Segment[];
  stats: LanguageStat[];
  dominant: LangCode | null;
  isMixed: boolean;
  languages: LangCode[];
}

export function detectLanguages(text: string): DetectionResult {
  const segments = segmentText(text);
  const chars = new Map<LangCode, number>();
  const words = new Map<LangCode, number>();

  for (const seg of segments) {
    const letters = seg.text.match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
    chars.set(seg.lang, (chars.get(seg.lang) ?? 0) + letters.join('').length);
    words.set(seg.lang, (words.get(seg.lang) ?? 0) + letters.length);
  }

  const total = Array.from(chars.values()).reduce((a, b) => a + b, 0) || 1;
  const stats: LanguageStat[] = LANGUAGE_ORDER.filter((code) => (chars.get(code) ?? 0) > 0).map(
    (code) => ({
      code,
      label: LANGUAGES[code].label,
      nativeLabel: LANGUAGES[code].nativeLabel,
      chars: chars.get(code) ?? 0,
      words: words.get(code) ?? 0,
      percent: Math.round(((chars.get(code) ?? 0) / total) * 100),
    }),
  );

  const dominant = stats.length ? [...stats].sort((a, b) => b.chars - a.chars)[0].code : null;

  return {
    segments,
    stats,
    dominant,
    isMixed: stats.length > 1,
    languages: stats.map((s) => s.code),
  };
}

export interface SentenceSpan {
  text: string;
  start: number;
  end: number;
}

const SENTENCE_BREAK_RE = /[.!?।॥…]+["'”’)\]]*\s+/gu;

/** Sentence spans that keep every original character (trailing spaces included). */
export function splitSentenceSpans(text: string): SentenceSpan[] {
  const spans: SentenceSpan[] = [];
  let start = 0;
  SENTENCE_BREAK_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = SENTENCE_BREAK_RE.exec(text)) !== null) {
    const end = match.index + match[0].length;
    spans.push({ text: text.slice(start, end), start, end });
    start = end;
  }
  if (start < text.length) spans.push({ text: text.slice(start), start, end: text.length });
  return spans.filter((span) => span.text.trim().length > 0);
}

export function isSentenceFinal(text: string): boolean {
  return /[.!?।॥…]["'”’)\]]*\s*$/u.test(text);
}

export function isParagraphFinal(text: string): boolean {
  return /\n\s*\n\s*$/u.test(text);
}

export interface Chunk {
  index: number;
  segments: Segment[];
  text: string;
  chars: number;
  sentenceFinal: boolean;
}

/**
 * Pack segments into provider-safe chunks. Segments are never split unless a
 * single run exceeds the provider limit, and then only at sentence, word or
 * final-character boundaries — sentences are never reordered or dropped.
 */
export function chunkSegments(segments: Segment[], maxChars: number): Chunk[] {
  const max = Math.max(40, Math.floor(maxChars));

  const explode = (seg: Segment): Segment[] => {
    if (seg.text.length <= max) return [seg];
    const out: Segment[] = [];
    for (const span of splitSentenceSpans(seg.text)) {
      if (span.text.length <= max) {
        out.push({ ...seg, text: span.text, pauseAfterMs: undefined });
        continue;
      }
      const words = span.text.match(/\S+\s*/gu) ?? [span.text];
      let buffer = '';
      for (const word of words) {
        if (word.length > max) {
          if (buffer) {
            out.push({ ...seg, text: buffer, pauseAfterMs: undefined });
            buffer = '';
          }
          for (let i = 0; i < word.length; i += max) {
            out.push({ ...seg, text: word.slice(i, i + max), pauseAfterMs: undefined });
          }
          continue;
        }
        if (buffer.length + word.length > max && buffer) {
          out.push({ ...seg, text: buffer, pauseAfterMs: undefined });
          buffer = '';
        }
        buffer += word;
      }
      if (buffer) out.push({ ...seg, text: buffer, pauseAfterMs: undefined });
    }
    if (out.length) out[out.length - 1].pauseAfterMs = seg.pauseAfterMs;
    return out;
  };

  const pieces: Segment[] = [];
  for (const seg of segments) {
    for (const piece of explode(seg)) {
      if (piece.text.trim().length > 0) pieces.push(piece);
    }
  }

  const chunks: Chunk[] = [];
  let current: Segment[] = [];
  let length = 0;

  const flush = () => {
    if (!current.length) return;
    const text = current.map((s) => s.text).join('');
    chunks.push({
      index: chunks.length,
      segments: current,
      text,
      chars: length,
      sentenceFinal: isSentenceFinal(text),
    });
    current = [];
    length = 0;
  };

  for (const piece of pieces) {
    if (length + piece.text.length > max && current.length) flush();
    current.push(piece);
    length += piece.text.length;
  }
  flush();

  return chunks;
}

export interface TextStats {
  characters: number;
  charactersNoSpaces: number;
  words: number;
  sentences: number;
  paragraphs: number;
}

export function textStats(text: string): TextStats {
  const clean = stripControlTokens(text);
  const words = clean.match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
  const paragraphs = clean.split(/\n\s*\n/).filter((p) => p.trim().length > 0).length;
  return {
    characters: clean.length,
    charactersNoSpaces: clean.replace(/\s/gu, '').length,
    words: words.length,
    sentences: splitSentenceSpans(clean).length,
    paragraphs: clean.trim().length ? Math.max(1, paragraphs) : 0,
  };
}

/** Rough speaking-time estimate, used for progress hints only. */
export function estimateDurationSeconds(text: string, speed = 1): number {
  const stats = textStats(text);
  const base = stats.words / 2.6 + stats.sentences * 0.32;
  return Math.max(0.6, base / Math.max(0.25, speed));
}

export interface PronunciationEntry {
  written: string;
  spoken: string;
  caseSensitive?: boolean;
}

export interface PronunciationApplication {
  text: string;
  applied: Array<{ written: string; spoken: string; count: number }>;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Apply a pronunciation dictionary for synthesis only. The stored document text
 * is never modified — the caller receives the adjusted string separately.
 */
export function applyPronunciation(
  text: string,
  entries: PronunciationEntry[],
): PronunciationApplication {
  let output = text;
  const applied: PronunciationApplication['applied'] = [];
  const usable = entries
    .filter((entry) => entry.written.trim() && entry.spoken.trim())
    .sort((a, b) => b.written.length - a.written.length);

  for (const entry of usable) {
    const pattern = escapeRegExp(entry.written.trim());
    const flags = entry.caseSensitive ? 'gu' : 'giu';
    let regex: RegExp;
    try {
      regex = new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])${pattern}(?![\\p{L}\\p{M}\\p{N}])`, flags);
    } catch {
      regex = new RegExp(pattern, flags);
    }
    let count = 0;
    output = output.replace(regex, () => {
      count += 1;
      return entry.spoken;
    });
    if (count > 0) applied.push({ written: entry.written, spoken: entry.spoken, count });
  }

  return { text: output, applied };
}

export interface MixedLine {
  text: string;
  lang: LangCode;
  emphasis?: boolean;
}

/** Flatten segments into renderable lines for the editor's mixed-text preview. */
export function toMixedLines(segments: Segment[]): MixedLine[] {
  return segments.map((segment) => ({
    text: segment.text,
    lang: segment.lang,
    emphasis: segment.emphasis,
  }));
}
