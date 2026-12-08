import Link from "next/link";
import { Suspense } from "react";
import { Logo } from "@/components/logo";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { LoginForm } from "./login-form";

export const metadata = { title: "Connexion" };

export default function LoginPage() {
  return (
    <>
      <SiteHeader />

      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-10 sm:px-6 sm:py-14">
        <div className="rounded-2xl border border-line bg-surface p-6 shadow-sm sm:p-8">
          <div className="flex items-center gap-3">
            <Logo size="md" priority />
            <div>
              <h1 className="text-lg font-semibold tracking-tight">
                Espace administration
              </h1>
              <p className="text-xs text-muted">
                NATAPHIL GLOBAL LOGISTICS — Brazzaville &amp; Pointe-Noire
              </p>
            </div>
          </div>

          <p className="mt-5 text-sm leading-relaxed text-muted">
            Connectez-vous avec votre adresse professionnelle pour gérer les
            expéditions, les clients et l&apos;équipe.
          </p>

          <Suspense fallback={<p className="mt-6 text-sm text-muted">Chargement…</p>}>
            <LoginForm />
          </Suspense>
        </div>

        <p className="mt-5 text-center text-xs text-muted">
          Le suivi public reste accessible sans compte ·{" "}
          <Link href="/suivi" className="font-medium text-brand hover:underline">
            suivre un colis
          </Link>
        </p>
      </main>

      <SiteFooter />
    </>
  );
}
