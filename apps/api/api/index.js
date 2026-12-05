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

  const instance = await bootstrap;
  return instance(req, res);
}
