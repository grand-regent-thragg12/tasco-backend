import { NextFunction, Request, Response, ParamsDictionary } from 'express-serve-static-core';

type AsyncRouteHandler<P> = (
  req: Request<P>,
  res: Response,
  next: NextFunction,
) => Promise<unknown>;

/**
 * Generic over the route's params shape so handlers for routes validated by
 * `validate({ params: ... })` can be typed as e.g. `asyncHandler<{ id: string }>(...)`
 * instead of every `req.params.field` read being `string | undefined` under
 * noUncheckedIndexedAccess (Express types params as an index-signature record).
 */
export const asyncHandler = <P = ParamsDictionary>(handler: AsyncRouteHandler<P>) => {
  return (req: Request<P>, res: Response, next: NextFunction): void => {
    handler(req, res, next).catch(next);
  };
};
