import { z } from 'zod';
import { hasNoNulCharacter, requiredText } from './common.js';

export const CLIENT_STATUSES = ['active', 'paused'] as const;
export type ClientStatus = (typeof CLIENT_STATUSES)[number];

const MAX_NAME_LENGTH = 200;
const MAX_SEARCH_LENGTH = 100;
export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;
// A real cursor is well under this; anything longer is not one of ours.
const MAX_CURSOR_LENGTH = 1000;

const clientName = requiredText('Name', MAX_NAME_LENGTH);

const clientStatus = z.enum(CLIENT_STATUSES, { error: 'Status must be "active" or "paused"' });

// strictObject: an unknown field such as "stauts" is an error, not silently ignored.
export const createClientSchema = z.strictObject({
  name: clientName,
  status: clientStatus.default('active'),
});

export const updateClientSchema = z
  .strictObject({
    name: clientName.optional(),
    status: clientStatus.optional(),
  })
  .refine((changes) => changes.name !== undefined || changes.status !== undefined, {
    error: 'Send at least one field to change: name or status',
  });

const pageSizeMessage = `Limit must be a whole number from 1 to ${MAX_PAGE_SIZE}`;

// Query-string values always arrive as text (or an array, if a key is repeated).
export const listClientsQuerySchema = z.object({
  search: z
    .string({ error: 'Search must be a single piece of text' })
    .trim()
    .max(MAX_SEARCH_LENGTH, `Search must be ${MAX_SEARCH_LENGTH} characters or fewer`)
    .refine(hasNoNulCharacter, 'Search contains a character that is not allowed')
    .optional(),
  limit: z.coerce
    .number({ error: pageSizeMessage })
    .int(pageSizeMessage)
    .min(1, pageSizeMessage)
    .max(MAX_PAGE_SIZE, pageSizeMessage)
    .default(DEFAULT_PAGE_SIZE),
  cursor: z
    .string({ error: 'Cursor must be a single piece of text' })
    .max(MAX_CURSOR_LENGTH, 'The cursor is invalid. Load the list again from the first page.')
    .optional(),
});

export type CreateClientInput = z.output<typeof createClientSchema>;
export type UpdateClientInput = z.output<typeof updateClientSchema>;
export type ListClientsQuery = z.output<typeof listClientsQuerySchema>;
