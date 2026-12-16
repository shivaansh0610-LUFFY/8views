/**
 * Escapes the LIKE wildcards % and _ (and the escape character \ itself), so a search for
 * "50%" matches the text "50%" instead of "50 followed by anything".
 */
export function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, (character) => `\\${character}`);
}
