import { Router } from 'express';
import { parseId } from '../lib/ids.js';
import { agencyIdOf } from '../lib/requestContext.js';
import { parseInput } from '../lib/validation.js';
import { updateTaskSchema } from '../schemas/tasks.js';
import * as tasksService from '../services/tasks.js';

export const tasksRouter = Router();

tasksRouter.patch('/:taskId', async (req, res) => {
  const taskId = parseId(req.params.taskId, 'Task');
  const changes = parseInput(updateTaskSchema, req.body ?? {});
  const task = await tasksService.updateTask(agencyIdOf(req), taskId, changes);
  res.json(task);
});
