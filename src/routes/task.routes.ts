import { Router } from 'express';
import { z } from 'zod';
import { TaskStatus, AssetType } from '@prisma/client';
import { asyncHandler } from '../utils/asyncHandler';
import { sendSuccess } from '../utils/apiResponse';
import { validate } from '../middleware/validate.middleware';
import { requireAuth, requireRole } from '../middleware/auth.middleware';
import { UserRole } from '../models/user.model';
import { taskService } from '../services/task.service';

const router = Router();

const createTaskSchema = z.object({
  title: z.string().min(3),
  description: z.string().min(10),
  priceAmount: z.number().positive(),
  priceAsset: z.nativeEnum(AssetType),
});

const updateTaskSchema = createTaskSchema.partial();

const listTasksQuerySchema = z.object({
  status: z.nativeEnum(TaskStatus).optional(),
  clientId: z.string().uuid().optional(),
  freelancerId: z.string().uuid().optional(),
});

const idParamSchema = z.object({ id: z.string().uuid() });

router.use(requireAuth);

router.post(
  '/',
  requireRole(UserRole.client),
  validate({ body: createTaskSchema }),
  asyncHandler(async (req, res) => {
    const task = await taskService.createTask({ ...req.body, clientId: req.user!.id });
    sendSuccess(res, task, 201);
  }),
);

router.get(
  '/',
  validate({ query: listTasksQuerySchema }),
  asyncHandler(async (req, res) => {
    const tasks = await taskService.listTasks(req.query as z.infer<typeof listTasksQuerySchema>);
    sendSuccess(res, tasks);
  }),
);

router.get(
  '/:id',
  validate({ params: idParamSchema }),
  asyncHandler<{ id: string }>(async (req, res) => {
    const task = await taskService.getTaskById(req.params.id);
    sendSuccess(res, task);
  }),
);

router.patch(
  '/:id',
  requireRole(UserRole.client),
  validate({ params: idParamSchema, body: updateTaskSchema }),
  asyncHandler<{ id: string }>(async (req, res) => {
    const task = await taskService.updateTask(req.params.id, req.user!.id, req.body);
    sendSuccess(res, task);
  }),
);

router.delete(
  '/:id',
  requireRole(UserRole.client),
  validate({ params: idParamSchema }),
  asyncHandler<{ id: string }>(async (req, res) => {
    const task = await taskService.cancelTask(req.params.id, req.user!.id);
    sendSuccess(res, task);
  }),
);

router.post(
  '/:id/apply',
  requireRole(UserRole.freelancer),
  validate({ params: idParamSchema }),
  asyncHandler<{ id: string }>(async (req, res) => {
    const task = await taskService.applyToTask(req.params.id, req.user!.id);
    sendSuccess(res, task);
  }),
);

router.post(
  '/:id/assign',
  requireRole(UserRole.client),
  validate({ params: idParamSchema, body: z.object({ freelancerId: z.string().uuid() }) }),
  asyncHandler<{ id: string }>(async (req, res) => {
    const task = await taskService.assignTask(req.params.id, req.user!.id, req.body.freelancerId);
    sendSuccess(res, task);
  }),
);

router.post(
  '/:id/submit',
  requireRole(UserRole.freelancer),
  validate({ params: idParamSchema }),
  asyncHandler<{ id: string }>(async (req, res) => {
    const task = await taskService.submitTask(req.params.id, req.user!.id);
    sendSuccess(res, task);
  }),
);

export default router;
