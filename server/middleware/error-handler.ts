/**
 * Centralized Error Handler Middleware
 * 
 * Provides consistent error handling across all routes.
 * Captures errors, logs them appropriately, and returns standardized error responses.
 */

import { Request, Response, NextFunction } from 'express';

export interface ApiError extends Error {
  statusCode?: number;
  code?: string;
  details?: any;
}

export class HttpError extends Error implements ApiError {
  statusCode: number;
  code?: string;
  details?: any;

  constructor(message: string, statusCode: number = 500, code?: string, details?: any) {
    super(message);
    this.name = 'HttpError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    
    // Maintain proper stack trace
    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, HttpError);
    }
  }
}

// Factory methods for common HTTP errors
export const errors = {
  badRequest: (message: string = 'Bad Request', details?: any) => 
    new HttpError(message, 400, 'BAD_REQUEST', details),
  
  unauthorized: (message: string = 'Unauthorized', details?: any) => 
    new HttpError(message, 401, 'UNAUTHORIZED', details),
  
  forbidden: (message: string = 'Forbidden', details?: any) => 
    new HttpError(message, 403, 'FORBIDDEN', details),
  
  notFound: (message: string = 'Resource not found', details?: any) => 
    new HttpError(message, 404, 'NOT_FOUND', details),
  
  conflict: (message: string = 'Resource conflict', details?: any) => 
    new HttpError(message, 409, 'CONFLICT', details),
  
  tooManyRequests: (message: string = 'Too many requests', details?: any) => 
    new HttpError(message, 429, 'TOO_MANY_REQUESTS', details),
  
  internal: (message: string = 'Internal server error', details?: any) => 
    new HttpError(message, 500, 'INTERNAL_ERROR', details),
  
  serviceUnavailable: (message: string = 'Service unavailable', details?: any) => 
    new HttpError(message, 503, 'SERVICE_UNAVAILABLE', details)
};

/**
 * Async handler wrapper that catches promise rejections
 * Use this to wrap async route handlers to avoid try-catch boilerplate
 */
export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<any>
) {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

/**
 * Main error handler middleware
 * Should be registered last among all middleware
 */
export function errorHandler(
  err: ApiError,
  req: Request,
  res: Response,
  _next: NextFunction
) {
  // Determine status code
  const statusCode = err.statusCode || 500;
  
  // Log error with appropriate level
  if (statusCode >= 500) {
    console.error(`[ERROR] ${statusCode} - ${err.message}`, {
      path: req.path,
      method: req.method,
      code: err.code,
      stack: err.stack
    });
  } else if (statusCode >= 400) {
    console.warn(`[CLIENT ERROR] ${statusCode} - ${err.message}`, {
      path: req.path,
      method: req.method,
      code: err.code
    });
  }
  
  // Build error response
  const errorResponse: any = {
    error: {
      message: err.message || 'An unexpected error occurred',
      code: err.code || 'UNKNOWN_ERROR',
      statusCode
    },
    timestamp: new Date().toISOString(),
    path: req.path
  };
  
  // Include details in development mode
  if (process.env.NODE_ENV === 'development') {
    errorResponse.error.details = err.details;
    errorResponse.error.stack = err.stack;
  }
  
  // Send response
  res.status(statusCode).json(errorResponse);
}

/**
 * 404 Not Found handler
 * Register this after all routes to catch unmatched paths
 */
export function notFoundHandler(req: Request, res: Response, _next: NextFunction) {
  const err = errors.notFound(`Cannot ${req.method} ${req.path}`);
  errorHandler(err, req, res, _next);
}

/**
 * Create an Express route handler with automatic error handling
 * This is a convenience wrapper that combines asyncHandler and errorHandler
 */
export function route(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<any>
) {
  return asyncHandler(fn);
}
