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

// One URL per link, "task :taskId needs task :dependsOnTaskId". PUT makes the link exist and
// DELETE makes it not exist; repeating either changes nothing. Both answer with the task.
tasksRouter.put('/:taskId/dependencies/:dependsOnTaskId', async (req, res) => {
  const taskId = parseId(req.params.taskId, 'Task');
  const dependsOnTaskId = parseId(req.params.dependsOnTaskId, 'Task');
  const task = await tasksService.addDependency(agencyIdOf(req), taskId, dependsOnTaskId);
  res.json(task);
});

tasksRouter.delete('/:taskId/dependencies/:dependsOnTaskId', async (req, res) => {
  const taskId = parseId(req.params.taskId, 'Task');
  const dependsOnTaskId = parseId(req.params.dependsOnTaskId, 'Task');
  const task = await tasksService.removeDependency(agencyIdOf(req), taskId, dependsOnTaskId);
  res.json(task);
});
