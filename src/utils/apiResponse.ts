import { Response } from 'express';

export const sendSuccess = <T>(res: Response, data: T, status = 200): Response => {
  return res.status(status).json({ success: true, data });
};

export interface ApiErrorBody {
  code: string;
  message: string;
  details?: unknown;
}

export const sendError = (res: Response, status: number, error: ApiErrorBody): Response => {
  return res.status(status).json({ success: false, error });
};
