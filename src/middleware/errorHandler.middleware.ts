import { NextFunction, Request, Response } from 'express';
import { AppError } from '../utils/AppError';
import { logger } from '../utils/logger';
import { sendError } from '../utils/apiResponse';

export const notFoundHandler = (req: Request, res: Response): void => {
  sendError(res, 404, { code: 'NOT_FOUND', message: `Route not found: ${req.method} ${req.path}` });
};

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export const errorHandler = (err: unknown, req: Request, res: Response, _next: NextFunction): void => {
  if (err instanceof AppError) {
    logger.warn({ err }, err.message);
    sendError(res, err.status, { code: err.code, message: err.message, details: err.details ?? null });
    return;
  }

  logger.error({ err }, 'Unhandled error');
  sendError(res, 500, { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred.' });
};
