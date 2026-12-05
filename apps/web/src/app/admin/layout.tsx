import { DemoBanner, SiteFooter, SiteHeader } from "@/components/site-chrome";

export const instant = false;

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <>
      <SiteHeader active="admin" />
      <DemoBanner scope="Les actions restent actives pendant la session." />
      <main className="mx-auto w-full max-w-7xl flex-1 px-5 py-8">{children}</main>
      <SiteFooter />
    </>
  );
}
