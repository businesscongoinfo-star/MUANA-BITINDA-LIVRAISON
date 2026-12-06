import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';

/** Codes d'erreur réseau renvoyés par gRPC (client Firestore). */
const CONNECTION_CODES = new Set([
  14, // UNAVAILABLE
  4, // DEADLINE_EXCEEDED
  'ECONNREFUSED',
  'ENOTFOUND',
  'ETIMEDOUT',
  'EHOSTUNREACH',
  'app/invalid-credential',
  'auth/invalid-credential',
]);

function isConnectionError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;

  const candidate = error as { code?: string | number; message?: string; cause?: unknown };
  if (candidate.code !== undefined && CONNECTION_CODES.has(candidate.code)) return true;
  if (candidate.message && /unavailable|credential|permission denied/i.test(candidate.message)) {
    return true;
  }
  return isConnectionError(candidate.cause);
}

/**
 * Transforme une base injoignable (Firestore indisponible ou identifiants
 * refusés) en 503 lisible au lieu d'un 500 opaque.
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
          typeof body === 'string' ? { statusCode: status, message: body } : body,
        );
      return;
    }

    if (isConnectionError(exception)) {
      this.logger.error('Firestore injoignable ou identifiants refusés');
      response.status(HttpStatus.SERVICE_UNAVAILABLE).json({
        statusCode: HttpStatus.SERVICE_UNAVAILABLE,
        error: 'Service Unavailable',
        message:
          'La base Firebase est injoignable. Vérifiez FIREBASE_SERVICE_ACCOUNT et les droits du compte de service.',
      });
      return;
    }

    // Le message technique est **rendu au client** en plus du journal : sans
    // lui, un écran bloqué n'affichait que « une erreur inattendue est
    // survenue », impossible à diagnostiquer sans accès aux logs Vercel.
    const detail =
      exception instanceof Error ? exception.message : String(exception);
    const stack = exception instanceof Error ? exception.stack ?? '' : '';

    this.logger.error(`${detail}\n${stack.split('\n').slice(0, 6).join('\n')}`);

    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'Internal Server Error',
      message: `Une erreur interne est survenue : ${detail}`,
      // Uniquement le nom du fichier fautif, jamais une trace complète.
      where: stack
        .split('\n')
        .slice(1, 3)
        .map((line) => line.trim())
        .join(' · ')
        .slice(0, 300),
    });
  }
}
