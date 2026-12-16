import { Router } from 'express';
import { pool } from '../db/pool.js';

export const healthRouter = Router();

/** Reports whether the API is up and can reach the database. */
healthRouter.get('/', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', database: 'ok' });
  } catch {
    res.status(503).json({ status: 'degraded', database: 'unreachable' });
  }
});
