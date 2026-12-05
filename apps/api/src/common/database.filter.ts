import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';

/** Erreurs de connexion remontées par `pg` / l'adaptateur Prisma. */
const CONNECTION_CODES = new Set([
  'ECONNREFUSED',
  'ENOTFOUND',
  'ETIMEDOUT',
  'EHOSTUNREACH',
  'P1001',
  'P1002',
  'P1003',
  'P1010',
  'P1017',
]);

function isConnectionError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;

  const candidate = error as { code?: string; message?: string; cause?: unknown };
  if (candidate.code && CONNECTION_CODES.has(candidate.code)) return true;
  if (candidate.message && /connect|connection|ECONNREFUSED/i.test(candidate.message)) {
    return true;
  }
  return isConnectionError(candidate.cause);
}

/**
 * Transforme une base injoignable en 503 lisible au lieu d'un 500 opaque.
 */
@Catch()
export class DatabaseExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('DatabaseExceptionFilter');

  catch(exception: unknown, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse<Response>();

    // Les erreurs HTTP volontaires (404, 400, 409, 503 applicatif…) passent
    // telles quelles : seules les erreurs inattendues sont traduites.
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse();
      response
        .status(status)
        .json(
          typeof body === 'string'
            ? { statusCode: status, message: body }
            : body,
        );
      return;
    }

    if (isConnectionError(exception)) {
      this.logger.error('Base de données injoignable');
      response.status(HttpStatus.SERVICE_UNAVAILABLE).json({
        statusCode: HttpStatus.SERVICE_UNAVAILABLE,
        error: 'Service Unavailable',
        message:
          'La base de données est injoignable. Vérifiez DATABASE_URL et que la migration a été appliquée.',
      });
      return;
    }

    this.logger.error(
      exception instanceof Error ? exception.message : String(exception),
    );
    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'Internal Server Error',
      message: 'Une erreur inattendue est survenue.',
    });
  }
}
