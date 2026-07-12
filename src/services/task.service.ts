import { Task, TaskStatus } from '@prisma/client';
import { prisma } from '../config/database';
import { AppError } from '../utils/AppError';
import { canTransitionTask } from '../models/task.model';

export interface CreateTaskInput {
  clientId: string;
  title: string;
  description: string;
  priceAmount: number;
  priceAsset: 'USDC' | 'XLM';
}

export interface ListTasksFilter {
  status?: TaskStatus;
  clientId?: string;
  freelancerId?: string;
}

class TaskService {
  async createTask(input: CreateTaskInput): Promise<Task> {
    return prisma.task.create({
      data: {
        clientId: input.clientId,
        title: input.title,
        description: input.description,
        priceAmount: input.priceAmount,
        priceAsset: input.priceAsset,
        status: TaskStatus.draft,
      },
    });
  }

  async getTaskById(id: string): Promise<Task> {
    const task = await prisma.task.findUnique({ where: { id } });
    if (!task) throw new AppError(404, 'TASK_NOT_FOUND', `Task ${id} was not found.`);
    return task;
  }

  async listTasks(filter: ListTasksFilter): Promise<Task[]> {
    return prisma.task.findMany({
      where: {
        status: filter.status,
        clientId: filter.clientId,
        freelancerId: filter.freelancerId,
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async updateTask(id: string, requesterId: string, data: Partial<CreateTaskInput>): Promise<Task> {
    const task = await this.getTaskById(id);

    if (task.clientId !== requesterId) {
      throw new AppError(403, 'FORBIDDEN', 'Only the task owner can update this task.');
    }

    if (task.status !== TaskStatus.draft && task.status !== TaskStatus.open) {
      throw new AppError(409, 'TASK_NOT_EDITABLE', 'Task can only be edited while draft or open.');
    }

    return prisma.task.update({ where: { id }, data });
  }

  async cancelTask(id: string, requesterId: string): Promise<Task> {
    const task = await this.getTaskById(id);

    if (task.clientId !== requesterId) {
      throw new AppError(403, 'FORBIDDEN', 'Only the task owner can cancel this task.');
    }

    return this.transitionTask(task, TaskStatus.cancelled);
  }

  async applyToTask(id: string, freelancerId: string): Promise<Task> {
    const task = await this.getTaskById(id);

    if (task.status !== TaskStatus.open) {
      throw new AppError(409, 'TASK_NOT_OPEN', 'Task is not currently open for applications.');
    }

    // There is no Application model yet -- persisting who applied to a task
    // is out of scope for this scaffold. Previously this silently discarded
    // freelancerId and returned the task unchanged with a 200, which reads
    // to an API consumer as "your application was recorded" when nothing
    // was actually stored. Fail loudly instead of lying about the outcome
    // until applications are actually modeled and persisted.
    void freelancerId;
    throw new AppError(
      501,
      'NOT_IMPLEMENTED',
      'Applying to a task is not yet implemented; use assignTask directly.',
    );
  }

  async assignTask(id: string, clientId: string, freelancerId: string): Promise<Task> {
    const task = await this.getTaskById(id);

    if (task.clientId !== clientId) {
      throw new AppError(403, 'FORBIDDEN', 'Only the task owner can assign this task.');
    }

    const updated = await this.transitionTask(task, TaskStatus.assigned);
    return prisma.task.update({ where: { id: updated.id }, data: { freelancerId } });
  }

  async submitTask(id: string, freelancerId: string): Promise<Task> {
    const task = await this.getTaskById(id);

    if (task.freelancerId !== freelancerId) {
      throw new AppError(403, 'FORBIDDEN', 'Only the assigned freelancer can submit this task.');
    }

    return this.transitionTask(task, TaskStatus.submitted);
  }

  private async transitionTask(task: Task, to: TaskStatus): Promise<Task> {
    if (!canTransitionTask(task.status, to)) {
      throw new AppError(
        409,
        'INVALID_TASK_TRANSITION',
        `Cannot transition task from ${task.status} to ${to}.`,
      );
    }

    return prisma.task.update({ where: { id: task.id }, data: { status: to } });
  }
}

export const taskService = new TaskService();
