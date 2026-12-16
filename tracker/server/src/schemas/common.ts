import { z } from 'zod';

/**
 * True unless the text contains a control character (U+0000–U+001F, U+007F–U+009F), such
 * as NUL, tab or a line break. Names, titles and searches are one line of visible text.
 *
 * - NUL cannot be stored in Postgres at all: it would fail in the database as a 500.
 * - The others are invisible junk in a name, and JSON writes each one as a 6-character
 *   escape, so a long name made of them would not fit in a list cursor (see schemas/clients.ts).
 */
export function hasNoControlCharacters(value: string): boolean {
  return !/\p{Cc}/u.test(value);
}

/** A required piece of text, such as a name or a title: trimmed, not empty, not too long. */
export function requiredText(label: string, maxLength: number) {
  return z
    .string({
      error: (issue) => (issue.input === undefined ? `${label} is required` : `${label} must be text`),
    })
    .trim()
    .min(1, `${label} cannot be empty`)
    .max(maxLength, `${label} must be ${maxLength} characters or fewer`)
    .refine(hasNoControlCharacters, `${label} contains a character that is not allowed`);
}
