import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

/**
 * Envoi d'une photo depuis le site lui-même.
 *
 * Pourquoi cette route existe : l'API NestJS n'a **aucun** stockage
 * fonctionnel (le projet Firebase n'a jamais eu de bucket) et son
 * redéploiement est bloqué par le quota journalier de Vercel. Le site, lui,
 * se déploie normalement. Cette route écrit donc la photo dans Supabase
 * Storage avec la clé de service, côté serveur uniquement — la clé ne part
 * jamais au navigateur.
 *
 * Ce n'est pas un contournement durable de l'API : c'est le même travail
 * (`shipments/<dossier>/<horodatage>-<aléa>.jpg`, types vérifiés sur les
 * octets, plafond 6 Mo) qui garantit qu'une photo choisie au guichet est
 * réellement enregistrée.
 */

const MAX_BYTES = 6 * 1024 * 1024;

/** Dossiers acceptés : ceux que l'API connaît, jamais un chemin du client. */
const FOLDERS = new Set([
  "shipments",
  "incidents",
  "deliveries",
  "containers",
  "customers",
  "shop",
  "quotes",
]);

const EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
};

/** Type réel, lu dans les premiers octets — jamais le type annoncé. */
function detectImageType(buffer: Uint8Array): string | null {
  if (buffer.length < 12) return null;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return "image/jpeg";
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47)
    return "image/png";
  const ascii = (start: number, end: number) =>
    String.fromCharCode(...buffer.slice(start, end));
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "image/webp";
  // HEIC/HEIF : boîte « ftyp » avec marque heic, heix, hevc, mif1…
  if (ascii(4, 8) === "ftyp") {
    const brand = ascii(8, 12).toLowerCase();
    if (/heic|heix|hevc|hevx|mif1|msf1/.test(brand)) return "image/heic";
  }
  return null;
}

function config() {
  const url = (process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(
    /\/+$/,
    "",
  );
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  const bucket = process.env.SUPABASE_STORAGE_BUCKET ?? "photos";
  return url && key ? { url, key, bucket } : null;
}

function explain(status: number, body: string): string {
  const detail = body.toLowerCase();
  if (/bucket.*not found|no such bucket/.test(detail)) {
    return "Le bucket de photos n’existe pas dans le stockage : prévenez l’administration (Supabase → Storage).";
  }
  if (status === 401 || status === 403) {
    return "Le serveur n’a pas le droit d’écrire dans le stockage : la clé SUPABASE_SERVICE_ROLE_KEY doit être vérifiée.";
  }
  if (status === 413) {
    return "Photo trop lourde pour le serveur (6 Mo maximum) : reprenez-la, ou choisissez-en une plus légère.";
  }
  return `Envoi de la photo refusé par le stockage (${status}). ${
    body.slice(0, 160) || "Réessayez ; si cela persiste, prévenez l’administration."
  }`;
}

/**
 * Essai **temporaire** : `GET /api/uploads/photo` envoie une image témoin de
 * 1×1 pixel vers le stockage et renvoie le résultat. But : prouver en
 * production, sans navigateur ni session, que l'écriture fonctionne. À retirer
 * dès la vérification faite.
 */
export async function GET() {
  const settings = config();
  if (!settings) {
    return NextResponse.json(
      {
        statusCode: 503,
        message:
          "Le stockage des photos n’est pas configuré sur ce serveur (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY).",
      },
      { status: 503 },
    );
  }
  // PNG 1×1 rouge, octets valides.
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
    "base64",
  );
  const path = `shipments/essai/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.png`;
  const target = `${settings.url}/storage/v1/object/${settings.bucket}/${path}`;
  try {
    const response = await fetch(target, {
      method: "POST",
      headers: {
        authorization: `Bearer ${settings.key}`,
        "content-type": "image/png",
        "x-upsert": "false",
      },
      body: new Uint8Array(png),
    });
    const detail = (await response.text().catch(() => "")).slice(0, 300);
    return NextResponse.json(
      {
        ok: response.ok,
        status: response.status,
        bucket: settings.bucket,
        path,
        detail,
      },
      { status: 200 },
    );
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        network: true,
        message: error instanceof Error ? error.message : String(error),
      },
      { status: 200 },
    );
  }
}

export async function POST(request: NextRequest) {
  const settings = config();
  if (!settings) {
    return NextResponse.json(
      {
        statusCode: 503,
        message:
          "Le stockage des photos n’est pas configuré sur ce serveur (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY).",
      },
      { status: 503 },
    );
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json(
      { statusCode: 400, message: "Aucun fichier reçu : choisissez une photo." },
      { status: 400 },
    );
  }

  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json(
      { statusCode: 400, message: "Aucun fichier reçu : choisissez une photo dans la galerie." },
      { status: 400 },
    );
  }
  if (file.size > MAX_BYTES) {
    return NextResponse.json(
      { statusCode: 413, message: "Photo trop lourde (6 Mo maximum) : reprenez-la." },
      { status: 413 },
    );
  }

  const folder = String(form.get("folder") ?? "shipments");
  if (!FOLDERS.has(folder)) {
    return NextResponse.json(
      { statusCode: 400, message: "Dossier de photo inconnu : rechargez la page et réessayez." },
      { status: 400 },
    );
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = detectImageType(bytes);
  if (!type) {
    return NextResponse.json(
      { statusCode: 400, message: "Format non accepté : envoyez une photo JPEG, PNG, WEBP ou HEIC." },
      { status: 400 },
    );
  }

  const rawEntity = String(form.get("entityId") ?? "draft");
  const entity = rawEntity.replace(/[^a-zA-Z0-9_-]/g, "") || "draft";
  const path = `${folder}/${entity}/${Date.now()}-${Math.random().toString(36).slice(2, 10)}.${
    EXTENSIONS[type] ?? "jpg"
  }`;

  let response: Response;
  try {
    response = await fetch(
      `${settings.url}/storage/v1/object/${settings.bucket}/${path
        .split("/")
        .map(encodeURIComponent)
        .join("/")}`,
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${settings.key}`,
          "content-type": type,
          "cache-control": "public, max-age=31536000",
          "x-upsert": "false",
        },
        body: bytes,
      },
    );
  } catch (error) {
    // Panne réseau (DNS, TLS, coupure) : sans ce filet, le navigateur recevait
    // un 500 sans corps et le formulaire n'affichait aucun message lisible.
    console.error(
      `[photo] stockage injoignable : ${error instanceof Error ? error.message : String(error)}`,
    );
    return NextResponse.json(
      {
        statusCode: 503,
        message:
          "Le stockage des photos n’a pas répondu (réseau). Réessayez dans un instant : la photo n’a pas été perdue.",
      },
      { status: 503 },
    );
  }

  if (!response.ok) {
    const body = await response.text().catch(() => "");
    console.error(`[photo] stockage refusé (${response.status}) : ${body.slice(0, 300)}`);
    return NextResponse.json(
      { statusCode: response.status, message: explain(response.status, body) },
      { status: response.status === 400 ? 502 : response.status },
    );
  }

  const url = `${settings.url}/storage/v1/object/public/${settings.bucket}/${path
    .split("/")
    .map(encodeURIComponent)
    .join("/")}`;

  return NextResponse.json({
    url,
    path,
    bucket: settings.bucket,
    contentType: type,
    size: bytes.length,
    // L'URL publique ne périme pas.
    expiresIn: null,
  });
}
