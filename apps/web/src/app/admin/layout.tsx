import { DemoBanner, SiteFooter, SiteHeader } from "@/components/site-chrome";
import { AdminNav } from "./admin-nav";

export const instant = false;

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <>
      <SiteHeader active="admin" />
      <DemoBanner scope="Les actions restent actives pendant la session." />

      <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6 lg:flex-row lg:gap-8 lg:py-8">
        <AdminNav />
        <main className="min-w-0 flex-1">{children}</main>
      </div>

      <SiteFooter />
    </>
  );
}
