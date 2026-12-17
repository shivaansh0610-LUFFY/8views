import { Router } from 'express';
import { agencyIdOf } from '../lib/requestContext.js';
import { parseInput } from '../lib/validation.js';
import { overdueQuerySchema } from '../schemas/overdue.js';
import * as overdueService from '../services/overdue.js';

export const overdueRouter = Router();

// GET /api/overdue?today=2026-12-17&limit=20&cursor=...  →  { today, totals, items, nextCursor }
overdueRouter.get('/', async (req, res) => {
  const query = parseInput(overdueQuerySchema, req.query);
  const page = await overdueService.getOverdue(agencyIdOf(req), query);
  res.json(page);
});
