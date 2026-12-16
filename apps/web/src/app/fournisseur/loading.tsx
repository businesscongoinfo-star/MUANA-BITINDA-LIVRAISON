import { PanelSkeleton } from "@/components/ui/page-skeleton";
import { currentDictionary } from "@/lib/i18n/server";

/** Chargement : squelette du contenu, le layout (en-tête + menu) reste visible. */
export default async function Loading() {
  const { t } = await currentDictionary();
  return <PanelSkeleton label={t.common.loading} />;
}
