import { LANGUAGES, type LangCode } from '../../shared/language';

export * from '../../shared/language';

/**
 * Label lookup that tolerates the synthetic `other` code (used for scripts the
 * platform recognises but does not name), which has no entry in LANGUAGES.
 */
export function langLabel(code: LangCode | string): string {
  const table = LANGUAGES as Record<string, { label: string } | undefined>;
  return table[code]?.label ?? String(code).toUpperCase();
}
