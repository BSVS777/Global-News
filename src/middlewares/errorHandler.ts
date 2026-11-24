import type { ErrorRequestHandler, Request } from 'express';
import { AppError } from '../errors/AppError';

/** API clients (any /api path or an explicit JSON preference) get JSON; browsers get the HTML view. */
function wantsJson(req: Request): boolean {
  return req.path.startsWith('/api') || req.accepts(['html', 'json']) === 'json';
}

/** body-parser failures (malformed JSON, payload too large) carry a 4xx status and a string type. */
function isBodyParserError(err: unknown): err is { status: number; type: string } {
  if (typeof err !== 'object' || err === null) return false;
  const candidate = err as { status?: unknown; type?: unknown };
  return (
    typeof candidate.status === 'number' &&
    candidate.status >= 400 &&
    candidate.status < 500 &&
    typeof candidate.type === 'string'
  );
}

function toAppError(err: unknown): AppError {
  if (err instanceof AppError) return err;
  if (isBodyParserError(err)) return new AppError(err.status, 'Invalid request body');
  // Unknown failures are logged in full but never exposed to the client.
  console.error(err);
  return new AppError(500, 'Internal server error');
}

export const errorHandler: ErrorRequestHandler = (err: unknown, req, res, next) => {
  if (res.headersSent) {
    next(err);
    return;
  }

  const appError = toAppError(err);
  res.status(appError.status);

  if (wantsJson(req)) {
    res.json({
      error: {
        status: appError.status,
        message: appError.message,
        ...(appError.details ? { details: appError.details } : {}),
      },
    });
    return;
  }

  res.render('error', { status: appError.status, message: appError.message });
};
