"use client";

import { useAdminText } from "@/lib/i18n/screens/use-admin-text";
import { useEffect, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { logoUrl } from "@/lib/brand";
import { useBrand } from "@/lib/i18n/client";

/**
 * Écran de lancement — l'ouverture « comme une application ».
 *
 * Constat de départ : à l'ouverture du site, on voyait une page blanche le
 * temps du premier rendu, puis le contenu apparaissait d'un coup. Sous Windows,
 * ouvrir un programme donne immédiatement un signe : une fenêtre, un logo, une
 * barre. C'est ce signe qui manquait.
 *
 * Ce que fait ce composant, dans cet ordre :
 *  1. le panneau de lancement est **dans le HTML servi** (rendu serveur), donc
 *     visible dès le premier octet, avant même l'hydratation ;
 *  2. il ne s'affiche **qu'une fois par session** : le revoir à chaque page
 *     serait une punition, pas une ouverture ;
 *  3. une fois la session marquée, le panneau sort du DOM et le site est
 *     immédiatement interactif ;
 *  4. l'animation CSS le retire d'elle-même au bout de deux secondes — sans
 *     JavaScript, l'écran ne peut pas rester bloqué devant le site.
 *
 * Accessibilité : `aria-hidden` (le contenu réel est déjà dans la page),
 * `prefers-reduced-motion` supprime le mouvement, et le panneau n'intercepte
 * aucun clic (`pointer-events: none`).
 */

/** Marqueur de session : le lancement ne se rejoue pas à chaque page. */
const SEEN_KEY = "mb-launched";

/**
 * État « déjà lancé cette session ».
 *
 * Lu par `useSyncExternalStore` plutôt que par un `useState` posé dans un
 * effet : le rendu serveur renvoie toujours `false` (donc le panneau est dans
 * le HTML), et le client se resynchronise juste après l'hydratation. C'est la
 * façon prévue par React de lire une donnée qui n'existe que dans le
 * navigateur, sans décalage d'hydratation.
 */
function useAlreadyLaunched(): boolean {
  const subscribe = (onChange: () => void) => {
    // `sessionStorage` ne change que par notre fait : on écoute l'événement
    // `storage` d'un onglet voisin au cas où deux onglets s'ouvrent ensemble.
    window.addEventListener("storage", onChange);
    return () => window.removeEventListener("storage", onChange);
  };

  const getSnapshot = () => {
    try {
      return window.sessionStorage.getItem(SEEN_KEY) === "1";
    } catch {
      return false;
    }
  };

  // Côté serveur, personne n'a encore ouvert l'application.
  return useSyncExternalStore(subscribe, getSnapshot, () => false);
}

export function LaunchScreen() {
  const text = useAdminText();
  const brand = useBrand();
  const alreadyLaunched = useAlreadyLaunched();
  const pathname = usePathname();

  useEffect(() => {
    const mark = () => {
      try {
        window.sessionStorage.setItem(SEEN_KEY, "1");
      } catch {
        /* navigation privée stricte : le lancement se rejouera, sans casse */
      }
    };

    // Assez longtemps pour que la fenêtre se voie, assez court pour ne pas
    // retarder la lecture de la page.
    const timer = window.setTimeout(mark, 1100);
    return () => window.clearTimeout(timer);
  }, []);

  // Le panneau n'existe que sur la page d'accueil : sur une page interne, il
  // ne doit jamais réapparaître.
  if (alreadyLaunched || pathname !== "/") return null;

  return (
    <div className="launch-screen" aria-hidden>
      <div className="launch-screen__window">
        <div className="launch-screen__bar">
          <span className="launch-screen__dot launch-screen__dot--green" />
          <span className="launch-screen__dot launch-screen__dot--amber" />
          <span className="launch-screen__dot" />
          <span className="launch-screen__title">{brand.name}</span>
        </div>
        <div className="launch-screen__body">
          {/* Logo local : aucun appel réseau de plus pour l'ouverture. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={logoUrl(brand) ?? "/brand/marque.svg"}
            alt=""
            width={64}
            height={64}
            className="launch-screen__logo"
          />
          <p className="launch-screen__welcome">{text("comm/bienvenue")}</p>
          <p className="launch-screen__sub">{text("comm/de-l-afrique-au-reste-du-monde")}</p>
          <div className="launch-screen__track">
            <span className="launch-screen__fill" />
          </div>
        </div>
      </div>
    </div>
  );
}
