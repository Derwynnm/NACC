import type { ErrorRequestHandler, Request, RequestHandler, Response } from 'express';

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public upstreamStatus?: number) {
    super(message);
  }
}

export function sendError(res: Response, error: ApiError) {
  return res.status(error.status).json({
    success: false,
    error: error.message,
    code: error.code,
    requestId: res.locals.requestId,
  });
}

export const handleErrors: ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) return next(error);
  if (error instanceof ApiError) return sendError(res, error);
  if (error?.type === 'entity.parse.failed' || error?.type === 'entity.too.large') {
    return sendError(res, new ApiError(error.status, 'INVALID_BODY', 'Invalid request body'));
  }
  console.error(JSON.stringify({ event: 'request_failed', requestId: res.locals.requestId, code: 'INTERNAL_ERROR' }));
  return sendError(res, new ApiError(500, 'INTERNAL_ERROR', 'Internal server error'));
};

export function route(handler: (req: Request, res: Response) => Promise<unknown>): RequestHandler {
  return (req, res, next) => { Promise.resolve(handler(req, res)).catch(next); };
}

export function positiveId(value: unknown): number {
  const id = typeof value === 'number' || (typeof value === 'string' && /^\d+$/.test(value)) ? Number(value) : 0;
  if (!Number.isSafeInteger(id) || id <= 0) throw new ApiError(400, 'INVALID_ID', 'A positive ID is required');
  return id;
}

export function providerDisabled(provider: string) {
  return new ApiError(503, 'PROVIDER_DISABLED', `${provider} is not configured`);
}

export function invalidProviderResponse(provider: string) {
  return new ApiError(502, 'INVALID_PROVIDER_RESPONSE', `${provider} returned an invalid response`);
}
