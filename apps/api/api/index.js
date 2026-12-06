/**
 * Entrée serverless Vercel.
 * Le build (`npm run build`) place le code NestJS compilé dans ../dist.
 */
let bootstrap;

export default async function handler(req, res) {
  if (!bootstrap) {
    bootstrap = import('../dist/serverless.js').then(async (mod) => {
      const app = await mod.createApp();
      return app.getHttpAdapter().getInstance();
    });
  }

  try {
    const instance = await bootstrap;
    return instance(req, res);
  } catch (error) {
    // Diagnostic explicite : le démarrage à froid peut échouer (bundle,
    // configuration). On rend l'erreur lisible plutôt qu'un 500 opaque.
    bootstrap = undefined;
    const detail = error instanceof Error ? error : new Error(String(error));
    console.error('[bootstrap] démarrage impossible :', detail);

    if (!res.headersSent) {
      res.status(500).json({
        error: 'BOOTSTRAP_FAILED',
        message: detail.message,
        stack: String(detail.stack ?? '').split('\n').slice(0, 10),
        runtime: process.version,
      });
    }
  }
}
