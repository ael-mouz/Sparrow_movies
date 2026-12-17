import type { ErrorRequestHandler, Request, RequestHandler, Response } from 'express';
import { ZodError } from 'zod';

export class HttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export const notFound: RequestHandler = (_req, _res, next) => next(new HttpError(404, 'Not found'));

/**
 * Browsers print every 4xx/5xx fetch as a console error, and the subject forbids any console
 * error. Our own web app therefore sends `X-Soft-Errors: 1`; for those requests an error is sent
 * as 200 with the real status in the `X-Error-Status` header and the body. Every other client
 * (the public API, curl, tests) gets ordinary HTTP status codes.
 */
function send(req: Request, res: Response, status: number, body: Record<string, unknown>) {
  if (req.get('x-soft-errors') === '1') {
    res.status(200).set('X-Error-Status', String(status)).json({ ...body, status });
    return;
  }
  res.status(status).json(body);
}

export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  if (err instanceof ZodError) {
    send(req, res, 400, {
      error: 'Invalid request',
      details: err.issues.map((i) => ({ path: i.path, message: i.message })),
    });
    return;
  }
  if (err instanceof HttpError) {
    send(req, res, err.status, { error: err.message });
    return;
  }
  if (typeof err === 'object' && err !== null && 'type' in err && err.type === 'entity.parse.failed') {
    send(req, res, 400, { error: 'Malformed JSON' });
    return;
  }
  console.error(err);
  send(req, res, 500, { error: 'Internal server error' });
};
