/**
 * Sonde de diagnostic (Vercel).
 *
 * Cette fonction est volontairement autonome : aucun import NestJS, aucun
 * paquet applicatif. Elle répond même si le bundle principal échoue, ce qui
 * permet de distinguer un incident de plateforme d'une erreur applicative :
 *
 *   GET https://muana-bitinda-livraison-api.vercel.app/api/health
 */
export default function handler(req, res) {
  res.status(200).json({
    ok: true,
    runtime: process.version,
    region: process.env.VERCEL_REGION ?? null,
    commit: process.env.VERCEL_GIT_COMMIT_SHA ?? null,
    time: new Date().toISOString(),
  });
}
