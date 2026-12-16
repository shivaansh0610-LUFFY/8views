import express from 'express';
import { actAsDemoAgency } from './middleware/demoAgency.js';
import { errorHandler, notFoundHandler } from './middleware/errors.js';
import { clientsRouter } from './routes/clients.js';
import { healthRouter } from './routes/health.js';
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

  app.use('/api/health', healthRouter);
  app.use('/api/clients', actAsDemoAgency, clientsRouter);
  app.use('/api/tasks', actAsDemoAgency, tasksRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
