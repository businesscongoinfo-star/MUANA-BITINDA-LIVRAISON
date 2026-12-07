import {
  BadGatewayException,
  BadRequestException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { createSign } from 'node:crypto';
import { readServiceAccount } from './credentials.js';

/**
 * Création de comptes Firebase Authentication par l'API REST Identity Toolkit.
 *
 * On n'utilise **pas** `firebase-admin/auth` : ce module dépend de `jwks-rsa`,
 * qui charge `jose` (ESM pur) avec `require()` — refusé par le runtime
 * serverless de Vercel (`ERR_REQUIRE_ESM`). C'est ce qui faisait échouer tout
 * le démarrage, et c'est pourquoi la vérification des jetons passe déjà par
 * `jose` directement.
 *
 * Ici, deux appels HTTP suffisent :
 *  1. un jeton OAuth grand public (scope `identitytoolkit`), signé en RS256 avec
 *     la clé privée du compte de service — aucune bibliothèque requise ;
 *  2. `accounts:signUp` sur l'API Identity Toolkit, avec ce jeton.
 */
@Injectable()
export class FirebaseAccountsService {
  private readonly logger = new Logger('FirebaseAccountsService');

  private readonly tokenUri = 'https://oauth2.googleapis.com/token';
  private readonly signUpUri =
    'https://identitytoolkit.googleapis.com/v1/accounts:signUp';
  private readonly signInUri =
    'https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword';
  private readonly updateUri =
    'https://identitytoolkit.googleapis.com/v1/accounts:update';

  /** Vrai si un compte peut être créé (clé de compte de service lisible). */
  get ready(): boolean {
    return readServiceAccount() !== null;
  }

  /**
   * Crée le compte Firebase et renvoie son `localId` (uid).
   *
   * @throws BadGatewayException `EMAIL_EXISTS` si l'adresse est déjà utilisée.
   */
  async createAccount(input: {
    email: string;
    password: string;
    displayName?: string;
  }): Promise<{ uid: string; created: boolean }> {
    const accessToken = await this.accessToken();
    const apiKey = await this.webApiKey(accessToken);

    const response = await fetch(`${this.signUpUri}?key=${apiKey}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        email: input.email,
        password: input.password,
        displayName: input.displayName,
        targetProjectId: this.projectId,
      }),
    });

    const body = (await response.json().catch(() => ({}))) as {
      localId?: string;
      email?: string;
      error?: { message?: string; code?: number };
    };

    if (response.ok && body.localId) {
      return { uid: body.localId, created: true };
    }

    const message = body.error?.message ?? `HTTP ${response.status}`;
    if (message.startsWith('EMAIL_EXISTS')) {
      return { uid: '', created: false };
    }

    this.logger.error(`Création du compte refusée : ${message}`);
    throw new BadGatewayException(
      message === 'WEAK_PASSWORD'
        ? 'Mot de passe trop faible : 8 caractères minimum.'
        : `Création du compte Firebase impossible (${message}).`,
    );
  }

  /**
   * Change le mot de passe d'un compte après vérification de l'ancien.
   *
   * Deux appels : `signInWithPassword` (preuve de possession de l'ancien mot de
   * passe) puis `accounts:update`. L'ancien mot de passe n'est jamais stocké.
   *
   * @throws BadRequestException si l'ancien mot de passe est faux.
   */
  async changePassword(input: {
    email: string;
    currentPassword: string;
    newPassword: string;
  }): Promise<void> {
    const accessToken = await this.accessToken();
    const apiKey = await this.webApiKey(accessToken);

    const check = await fetch(`${this.signInUri}?key=${apiKey}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: input.email,
        password: input.currentPassword,
        returnSecureToken: true,
      }),
    });

    const checked = (await check.json().catch(() => ({}))) as {
      idToken?: string;
      error?: { message?: string };
    };

    if (!check.ok || !checked.idToken) {
      const code = checked.error?.message ?? `HTTP ${check.status}`;
      throw new BadRequestException(
        code.startsWith('INVALID_LOGIN_CREDENTIALS') ||
          code.startsWith('INVALID_PASSWORD') ||
          code.startsWith('EMAIL_NOT_FOUND')
          ? 'Mot de passe actuel incorrect.'
          : `Vérification impossible (${code}).`,
      );
    }

    // Le jeton de connexion prouve l'identité : `accounts:update` l'accepte.
    const update = await fetch(`${this.updateUri}?key=${apiKey}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        idToken: checked.idToken,
        password: input.newPassword,
        returnSecureToken: true,
      }),
    });

    if (!update.ok) {
      const body = (await update.json().catch(() => ({}))) as {
        error?: { message?: string };
      };
      const code = body.error?.message ?? `HTTP ${update.status}`;
      throw new BadRequestException(
        code === 'WEAK_PASSWORD'
          ? 'Mot de passe trop faible : 8 caractères minimum.'
          : `Changement de mot de passe impossible (${code}).`,
      );
    }
  }

  private get projectId(): string {
    const credentials = readServiceAccount();
    if (!credentials) {
      throw new ServiceUnavailableException(
        'Firebase n’est pas configuré : la clé de compte de service est absente.',
      );
    }
    return credentials.project_id;
  }

  /** Jeton OAuth du compte de service, obtenu par assertion signée (JWT). */
  private async accessToken(): Promise<string> {
    const credentials = readServiceAccount();
    if (!credentials) {
      throw new ServiceUnavailableException(
        'Firebase n’est pas configuré : la clé de compte de service est absente.',
      );
    }

    const now = Math.floor(Date.now() / 1000);
    const header = {
      alg: 'RS256',
      typ: 'JWT',
      kid: process.env.FIREBASE_PRIVATE_KEY_ID,
    };
    const claims = {
      iss: credentials.client_email,
      scope:
        'https://www.googleapis.com/auth/identitytoolkit https://www.googleapis.com/auth/cloud-platform',
      aud: this.tokenUri,
      exp: now + 3600,
      iat: now,
    };

    const encode = (value: unknown) =>
      Buffer.from(JSON.stringify(value)).toString('base64url');
    const unsigned = `${encode(header)}.${encode(claims)}`;

    const signature = createSign('RSA-SHA256')
      .update(unsigned)
      .sign(credentials.private_key, 'base64url');

    const response = await fetch(this.tokenUri, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion: `${unsigned}.${signature}`,
      }),
    });

    const body = (await response.json().catch(() => ({}))) as {
      access_token?: string;
      error_description?: string;
    };

    if (!body.access_token) {
      this.logger.error(
        `Jeton OAuth refusé : ${body.error_description ?? response.status}`,
      );
      throw new BadGatewayException(
        'Le compte de service Firebase n’autorise pas la création de comptes (jeton OAuth refusé).',
      );
    }

    return body.access_token;
  }

  /**
   * Clé d'API publique du projet Firebase : nécessaire pour `accounts:signUp`.
   * Elle est lue sur le point d'accès de configuration du projet.
   */
  private async webApiKey(accessToken: string): Promise<string> {
    const response = await fetch(
      `https://firebase.googleapis.com/v1beta1/projects/${this.projectId}/webApps/-/config`,
      { headers: { authorization: `Bearer ${accessToken}` } },
    );

    const body = (await response.json().catch(() => ({}))) as {
      apiKey?: string;
    };

    if (body.apiKey) return body.apiKey;

    // Repli : la configuration du site l'expose publiquement (valeur publique).
    const fallback = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
    if (fallback) return fallback;

    throw new BadGatewayException(
      'Impossible de récupérer la clé d’API publique du projet Firebase.',
    );
  }

  /**
   * Diagnostic de connexion, sans secret et sans mot de passe.
   *
   * Deux vérifications : le compte existe-t-il dans Firebase Authentication, et
   * la clé d'API publique du projet est-elle acceptée par Identity Toolkit ?
   * Un `409` sur une connexion à mot de passe vide est la réponse attendue :
   * elle prouve que la clé est valide et que le contrôle des identifiants
   * fonctionne. `400 API_KEY_INVALID` ou `403` désigne un problème de clé.
   */
  async diagnose(email: string): Promise<{
    accountExists: boolean;
    accountDisabled: boolean;
    apiKeyAccepted: boolean;
    detail: string;
    token: boolean;
  }> {
    const accessToken = await this.accessToken();
    const apiKey = await this.webApiKey(accessToken);

    // Lecture administrative : aucun mot de passe, donc aucune tentative de
    // connexion (pas de compteur d'échecs, pas de verrouillage possible).
    const lookup = await fetch(
      `https://identitytoolkit.googleapis.com/v1/projects/${this.projectId}/accounts:lookup`,
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ email: [email] }),
      },
    );

    const found = (await lookup.json().catch(() => ({}))) as {
      users?: { localId?: string; disabled?: boolean }[];
      error?: { message?: string };
    };

    // La clé d'API publique est validée par un appel sans identifiants : Firebase
    // répond MISSING_PASSWORD quand la clé est bonne, API_KEY_INVALID sinon.
    const keyCheck = await fetch(`${this.signInUri}?key=${apiKey}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, returnSecureToken: true }),
    });
    const keyBody = (await keyCheck.json().catch(() => ({}))) as {
      error?: { message?: string };
    };
    const keyCode = keyBody.error?.message ?? '';

    const user = found.users?.[0];

    return {
      accountExists: Boolean(user?.localId),
      accountDisabled: Boolean(user?.disabled),
      apiKeyAccepted:
        keyCode.startsWith('MISSING_PASSWORD') ||
        keyCode.startsWith('INVALID_PASSWORD') ||
        keyCode.startsWith('EMAIL_NOT_FOUND') ||
        keyCode.startsWith('INVALID_LOGIN_CREDENTIALS'),
      detail: found.error?.message ?? (keyCode || `HTTP ${lookup.status}`),
      token: Boolean(accessToken),
    };
  }

}
