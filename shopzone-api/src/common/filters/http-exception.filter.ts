import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Request, Response } from 'express';

/**
 * Global exception filter returning a uniform JSON error payload without stack traces.
 */
@Catch()
export class GlobalHttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(GlobalHttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let message = 'An unexpected error occurred';
    let error = 'Internal Server Error';
    let fieldErrors: string[] | undefined;

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse();
      if (typeof body === 'string') {
        message = body;
      } else if (typeof body === 'object' && body !== null) {
        const resObj = body as Record<string, unknown>;
        error =
          typeof resObj.error === 'string' ? resObj.error : exception.name;
        if (Array.isArray(resObj.message)) {
          fieldErrors = resObj.message.map(String);
          message = fieldErrors[0] ?? 'Validation failed';
        } else if (typeof resObj.message === 'string') {
          message = resObj.message;
        } else {
          message = exception.message;
        }
      }
    } else if (
      exception instanceof Prisma.PrismaClientKnownRequestError &&
      exception.code === 'P2025'
    ) {
      // The row does not exist (or belongs to another store, which looks the same from outside).
      status = HttpStatus.NOT_FOUND;
      error = 'Not Found';
      message = 'The requested record was not found';
    } else if (
      exception instanceof Prisma.PrismaClientKnownRequestError &&
      exception.code === 'P2002'
    ) {
      status = HttpStatus.CONFLICT;
      error = 'Conflict';
      message = 'A record with the same unique value already exists';
    } else if (
      exception instanceof Prisma.PrismaClientKnownRequestError &&
      (exception.code === 'P2000' || exception.code === 'P2020')
    ) {
      // A value longer or larger than its column. DTOs normally catch this first with a clearer message.
      status = HttpStatus.BAD_REQUEST;
      error = 'Bad Request';
      message = 'One of the values is too long or too large';
    } else if (exception instanceof Error) {
      this.logger.error(
        `Unhandled error on ${request.method} ${request.url}: ${exception.message}`,
      );
    }

    response.status(status).json({
      timestamp: new Date().toISOString(),
      status,
      error,
      message,
      ...(fieldErrors ? { fieldErrors } : {}),
    });
  }
}
