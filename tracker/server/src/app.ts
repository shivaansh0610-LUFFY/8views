import cookieParser from 'cookie-parser';
import express from 'express';
import { errorHandler, notFoundHandler } from './middleware/errors.js';
import { requireAuth } from './middleware/requireAuth.js';
import { rejectCrossOriginWrites } from './middleware/sameOrigin.js';
import { authRouter } from './routes/auth.js';
import { clientsRouter } from './routes/clients.js';
import { healthRouter } from './routes/health.js';
import { overdueRouter } from './routes/overdue.js';
import { tasksRouter } from './routes/tasks.js';

/**
 * Builds the Express app without starting it, so tests can send requests to it directly.
 *
 * Layers, from the outside in:
 *   routes/     read the request, call a service, send the response (no business rules)
 *   services/   the business rules (validation, "can this task start?", tenant checks)
 *   repos/      SQL only; every query takes the agency id
 */
export function createApp() {
  const app = express();

  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());
  // Before every route, login included: another website cannot make a browser change data here.
  app.use(rejectCrossOriginWrites);

  // Open to everyone.
  app.use('/api/health', healthRouter);
  app.use('/api/auth', authRouter);

  // Everything else under /api needs a logged-in user. It is one line for all of them, so a
  // route added later is protected without anyone having to remember it.
  app.use('/api', requireAuth);
  app.use('/api/clients', clientsRouter);
  app.use('/api/tasks', tasksRouter);
  app.use('/api/overdue', overdueRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
