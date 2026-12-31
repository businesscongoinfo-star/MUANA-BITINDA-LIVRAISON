import type { NextFunction, Request, Response } from 'express';

/**
 * En-têtes de sécurité de l'API.
 *
 * Posés par une fonction plutôt qu'une bibliothèque : l'API ne rend aucune page,
 * quatre lignes suffisent. Pas de `default-src 'none'` : elle sert des PDF, que
 * certains navigateurs refuseraient d'afficher.
 */
export function securityHeaders(_: Request, response: Response, next: NextFunction): void {
  response.removeHeader('X-Powered-By');
  response.setHeader('Strict-Transport-Security', 'max-age=31536000');
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Referrer-Policy', 'no-referrer');
  response.setHeader('Content-Security-Policy', "frame-ancestors 'none'");
  next();
}
