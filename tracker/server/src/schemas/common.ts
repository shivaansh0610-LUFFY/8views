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

export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;
const pageSizeMessage = `Limit must be a whole number from 1 to ${MAX_PAGE_SIZE}`;

/** `limit` in a list's query string: how many rows one page holds. */
export const pageSize = z.coerce
  .number({ error: pageSizeMessage })
  .int(pageSizeMessage)
  .min(1, pageSizeMessage)
  .max(MAX_PAGE_SIZE, pageSizeMessage)
  .default(DEFAULT_PAGE_SIZE);

// The longest cursor we produce is under 900 characters, so anything longer is not one of ours.
// The longest part is a client's lower-cased name: at most 200 characters, each at most
// 3 bytes in UTF-8 once JSON-encoded, since names cannot contain control characters. With
// the other parts (ids, a count, a date) that is under 660 bytes, which base64 turns into
// under 880 characters.
const MAX_CURSOR_LENGTH = 1000;

/** `cursor` in a list's query string: the `nextCursor` of the previous page, passed back. */
export const cursorText = z
  .string({ error: 'Cursor must be a single piece of text' })
  .max(MAX_CURSOR_LENGTH, 'The cursor is invalid. Load the list again from the first page.')
  .optional();
