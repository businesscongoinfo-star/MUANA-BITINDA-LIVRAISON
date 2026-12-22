import { getNewsletterAnnouncement, type NewsletterAnnouncement } from "@/lib/api";
import { currentDictionary } from "@/lib/i18n/server";
import { readSession } from "@/lib/server-api";
import { AnnouncementView } from "./announcement-view";

/**
 * Annonce publiée par l'administration (newsletter), affichée en haut du site
 * **aux utilisateurs connectés** seulement. Une panne de l'API ne doit jamais
 * casser une page : on renvoie rien et c'est tout.
 */
async function loadAnnouncement(): Promise<NewsletterAnnouncement | null> {
  try {
    const session = await readSession();
    if (!session.token) return null;
    const announcement = await getNewsletterAnnouncement();
    return announcement?.subject ? announcement : null;
  } catch {
    return null;
  }
}

export async function AnnouncementBanner() {
  const announcement = await loadAnnouncement();
  if (!announcement) return null;

  const { t } = await currentDictionary();
  return (
    <AnnouncementView
      announcement={announcement}
      label={t.layout.announcement}
      closeLabel={t.layout.announcementClose}
    />
  );
}
