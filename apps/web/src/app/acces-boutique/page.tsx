import Link from "next/link";
import { ActivateForm } from "./activate-form";

// Page dépendante du navigateur (Firebase) : rendue à la requête.
export const instant = false;

export const metadata = { title: "Rejoindre une boutique — code d’accès" };

/**
 * Page publique d'activation d'un code d'équipe.
 *
 * Volontairement **hors connexion** : le collègue n'a pas encore de compte,
 * c'est le code qui prouve son invitation. Une page sobre, sans menu, sur le
 * modèle d'un écran de connexion — on y arrive depuis un message ou un appel.
 */
export default function VendorAccessPage() {
  return (
    <main className="mx-auto flex min-h-[80vh] w-full max-w-md flex-col justify-center px-4 py-10">
      <div className="mb-4 text-center">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-brand">
          Espace boutique
        </p>
        <h1 className="mt-1 text-xl font-semibold tracking-tight text-foreground">
          J’ai reçu un code d’accès
        </h1>
        <p className="mt-1 text-[12px] text-muted">
          Saisissez le code remis par le responsable de la boutique. Vous choisirez ensuite
          votre mot de passe : ce sera le vôtre, pas celui de la boutique.
        </p>
      </div>

      <ActivateForm />

      <p className="mt-4 text-center text-[11px] text-muted">
        Vous avez déjà un compte ?{" "}
        <Link
          href="/login?espace=client&next=/fournisseur"
          className="font-medium text-brand hover:underline"
        >
          Se connecter
        </Link>
      </p>
    </main>
  );
}
