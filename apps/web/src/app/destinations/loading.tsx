import { PageSkeleton } from "@/components/ui/page-skeleton";
import { currentDictionary } from "@/lib/i18n/server";

/** Chargement : squelette dès le premier octet, dans la langue du visiteur. */
export default async function Loading() {
  const { t } = await currentDictionary();
  return <PageSkeleton label={t.common.loading} />;
}
