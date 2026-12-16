import { z } from 'zod';

export const CLIENT_STATUSES = ['active', 'paused'] as const;
export type ClientStatus = (typeof CLIENT_STATUSES)[number];

const MAX_NAME_LENGTH = 200;
const MAX_SEARCH_LENGTH = 100;

const clientName = z
  .string({ error: (issue) => (issue.input === undefined ? 'Name is required' : 'Name must be text') })
  .trim()
  .min(1, 'Name cannot be empty')
  .max(MAX_NAME_LENGTH, `Name must be ${MAX_NAME_LENGTH} characters or fewer`);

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

export const listClientsQuerySchema = z.object({
  search: z
    .string({ error: 'Search must be a single piece of text' })
    .trim()
    .max(MAX_SEARCH_LENGTH, `Search must be ${MAX_SEARCH_LENGTH} characters or fewer`)
    .optional(),
});

export type CreateClientInput = z.output<typeof createClientSchema>;
export type UpdateClientInput = z.output<typeof updateClientSchema>;
