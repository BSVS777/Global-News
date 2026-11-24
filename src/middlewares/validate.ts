import type { RequestHandler } from 'express';
import type { ZodType } from 'zod';
import { BadRequestError } from '../errors/AppError';

type Source = 'body' | 'query' | 'params';

/**
 * Validates a request part with a Zod schema.
 * The parsed value replaces `req.body`; query and params are read-only in
 * Express 5, so their parsed values are exposed on `res.locals.validated[source]`.
 */
export function validate(schema: ZodType, source: Source = 'body'): RequestHandler {
  return (req, res, next) => {
    const result = schema.safeParse(req[source]);
    if (!result.success) {
      const details = result.error.issues.map((issue) => ({
        path: issue.path.map(String).join('.'),
        message: issue.message,
      }));
      next(new BadRequestError('Validation failed', details));
      return;
    }

    if (source === 'body') {
      req.body = result.data;
    } else {
      const validated = (res.locals.validated ?? {}) as Record<string, unknown>;
      validated[source] = result.data;
      res.locals.validated = validated;
    }
    next();
  };
}
