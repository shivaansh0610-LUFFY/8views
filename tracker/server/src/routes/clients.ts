import { Router } from 'express';
import { parseId } from '../lib/ids.js';
import { agencyIdOf } from '../lib/requestContext.js';
import { parseInput } from '../lib/validation.js';
import {
  createClientSchema,
  listClientsQuerySchema,
  updateClientSchema,
} from '../schemas/clients.js';
import { createTaskSchema } from '../schemas/tasks.js';
import * as clientsService from '../services/clients.js';
import * as tasksService from '../services/tasks.js';

export const clientsRouter = Router();

// GET /api/clients?search=acme&limit=20&cursor=...  →  { items, nextCursor }
clientsRouter.get('/', async (req, res) => {
  const query = parseInput(listClientsQuerySchema, req.query);
  const page = await clientsService.listClients(agencyIdOf(req), query);
  res.json(page);
});

clientsRouter.post('/', async (req, res) => {
  // `?? {}`: a request with no JSON body should say "Name is required", not "expected object".
  const input = parseInput(createClientSchema, req.body ?? {});
  const client = await clientsService.createClient(agencyIdOf(req), input);
  res.status(201).json(client);
});

clientsRouter.get('/:clientId', async (req, res) => {
  const clientId = parseId(req.params.clientId, 'Client');
  const client = await clientsService.getClient(agencyIdOf(req), clientId);
  res.json(client);
});

clientsRouter.patch('/:clientId', async (req, res) => {
  const clientId = parseId(req.params.clientId, 'Client');
  const changes = parseInput(updateClientSchema, req.body ?? {});
  const client = await clientsService.updateClient(agencyIdOf(req), clientId, changes);
  res.json(client);
});

// Archiving is a state change, not a deletion, so it is not DELETE.
clientsRouter.post('/:clientId/archive', async (req, res) => {
  const clientId = parseId(req.params.clientId, 'Client');
  await clientsService.archiveClient(agencyIdOf(req), clientId);
  res.status(204).end();
});

clientsRouter.get('/:clientId/tasks', async (req, res) => {
  const clientId = parseId(req.params.clientId, 'Client');
  const items = await tasksService.listTasks(agencyIdOf(req), clientId);
  res.json({ items });
});

clientsRouter.post('/:clientId/tasks', async (req, res) => {
  const clientId = parseId(req.params.clientId, 'Client');
  const input = parseInput(createTaskSchema, req.body ?? {});
  const task = await tasksService.createTask(agencyIdOf(req), clientId, input);
  res.status(201).json(task);
});
