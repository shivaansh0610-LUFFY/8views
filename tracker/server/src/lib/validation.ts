import type { z } from 'zod';
import { ValidationError } from './errors.js';

/**
 * Checks untrusted input (a request body or query) against a schema.
 * Returns the cleaned value (trimmed strings, defaults filled in) or throws a 400
 * that lists every problem, each with the field it belongs to.
 */
export function parseInput<Schema extends z.ZodType>(schema: Schema, input: unknown): z.output<Schema> {
  const result = schema.safeParse(input);
  if (result.success) return result.data;

  const problems = uniqueProblems(
    result.error.issues.map((issue) => ({
      field: issue.path.map(String).join('.') || null,
      message: issue.message,
    })),
  );
  throw new ValidationError(problems.map((problem) => problem.message).join('. '), problems);
}

type Problem = { field: string | null; message: string };

/** Several failed checks can share one message (e.g. a limit of -1.5); report it once. */
function uniqueProblems(problems: Problem[]): Problem[] {
  const seen = new Set<string>();
  return problems.filter((problem) => {
    const key = `${problem.field}\n${problem.message}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
