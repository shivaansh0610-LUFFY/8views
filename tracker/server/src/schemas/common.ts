import { z } from 'zod';

/**
 * Postgres text cannot hold the NUL character (\u0000). Text containing it would fail
 * inside the database and come back as a 500, so it is rejected up front as bad input.
 */
export function hasNoNulCharacter(value: string): boolean {
  return !value.includes('\u0000');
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
    .refine(hasNoNulCharacter, `${label} contains a character that is not allowed`);
}
