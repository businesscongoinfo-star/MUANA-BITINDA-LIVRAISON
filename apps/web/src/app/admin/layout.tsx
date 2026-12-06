import { redirect } from "next/navigation";
import {
  DemoBannerGate,
  SiteFooter,
  SiteHeader,
} from "@/components/site-chrome";
import { decodeSessionUser } from "@/lib/firebase-session";
import { readSession } from "@/lib/server-api";
import { AdminNav } from "./admin-nav";

export const instant = false;

/**
 * Coquille de l'espace d'administration.
 *
 * Le proxy Next.js renvoie déjà les visiteurs sans cookie vers `/login` ; cette
 * seconde barrière couvre les jetons expirés entre deux requêtes et alimente
 * l'en-tête avec le nom du compte connecté.
 */
export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const session = await readSession();
  const user = decodeSessionUser(session.token);

  if (!user) redirect("/login?next=/admin");

  return (
    <>
      <SiteHeader active="admin" />
      <DemoBannerGate />

      <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6 lg:flex-row lg:gap-8 lg:py-8">
        <AdminNav email={user.email ?? null} name={user.name ?? null} />
        <main className="min-w-0 flex-1">{children}</main>
      </div>

      <SiteFooter />
    </>
  );
}
