import { z } from 'zod';
import { isRealCalendarDate } from '../lib/dates.js';
import { cursorText, pageSize } from './common.js';

const todayMessage = 'Today must be a real date in YYYY-MM-DD format, for example 2026-12-31';

// GET /api/overdue?today=2026-12-17&limit=20&cursor=...
export const overdueQuerySchema = z.object({
  // The day the person looking at the list is in. Optional: without it, today in UTC.
  today: z.string({ error: todayMessage }).refine(isRealCalendarDate, todayMessage).optional(),
  limit: pageSize,
  cursor: cursorText,
});

export type OverdueQuery = z.output<typeof overdueQuerySchema>;
