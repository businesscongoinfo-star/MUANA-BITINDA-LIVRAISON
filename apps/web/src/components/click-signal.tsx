"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

/**
 * Signal de clic — un retour visible, partout, à chaque interaction.
 *
 * Le site n'avait aucun retour immédiat : sur une connexion lente, un clic sur
 * « Services » ou sur « Envoyer » ne produisait rien pendant une seconde, et
 * l'utilisateur cliquait une deuxième fois. Ce composant ajoute deux signaux,
 * choisis pour être vus sans jamais gêner :
 *
 * 1. **Une onde** au point exact du clic (couleur de la marque). Elle confirme
 *    « j'ai bien reçu le clic » avant même que la page réagisse.
 * 2. **Une barre de progression** en haut de l'écran dès qu'un lien interne ou
 *    un formulaire lance un chargement, jusqu'à l'arrivée de la page suivante.
 *
 * Trois contraintes tenues :
 *  - **rien n'est bloquant** : les éléments créés sont en `pointer-events:none`
 *    et `aria-hidden`, ils ne peuvent ni décaler la mise en page ni voler un
 *    clic ;
 *  - **pas de rendu React par clic** : tout se fait en DOM direct, sinon un
 *    clic sur une liste de 200 colis relancerait 200 rendus ;
 *  - **mouvement réduit respecté** : si le système demande moins d'animations,
 *    l'onde disparaît et seule la barre reste (l'information, pas le décor).
 */

/** Éléments qui méritent un signal : ce sur quoi on peut vraiment agir. */
const INTERACTIVE = [
  "a[href]",
  "button",
  "input",
  "select",
  "textarea",
  "summary",
  "[role='button']",
  "[role='tab']",
  "[role='menuitem']",
].join(",");

/** Un clic sur ces éléments ne déclenche ni onde ni barre. */
const IGNORE = "[data-no-signal], [disabled], [aria-disabled='true']";

export function ClickSignal() {
  const pathname = usePathname();

  // L'arrivée sur une nouvelle page termine le chargement.
  useEffect(() => {
    const bar = document.getElementById("click-signal-bar");
    if (!bar) return;
    bar.style.width = "100%";
    const timer = window.setTimeout(() => {
      bar.style.opacity = "0";
      bar.style.width = "0%";
    }, 220);
    return () => window.clearTimeout(timer);
  }, [pathname]);

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");

    const ripple = (x: number, y: number) => {
      if (reduced.matches) return;
      const layer = document.getElementById("click-signal-layer");
      if (!layer) return;

      const dot = document.createElement("span");
      dot.className = "click-signal-ripple";
      dot.style.left = `${x}px`;
      dot.style.top = `${y}px`;
      layer.appendChild(dot);
      // L'onde se retire d'elle-même : aucune fuite de nœuds après des
      // centaines de clics dans une journée de travail.
      window.setTimeout(() => dot.remove(), 620);
    };

    /** Démarre la barre ; sans nouvelle page, elle s'arrête d'elle-même. */
    let barTimer: number | undefined;
    const startBar = () => {
      const bar = document.getElementById("click-signal-bar");
      if (!bar) return;
      window.clearTimeout(barTimer);
      bar.style.transition = "none";
      bar.style.opacity = "1";
      bar.style.width = "8%";
      // Double rAF : sans cela le navigateur fusionne les deux largeurs et
      // l'animation ne part pas.
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          bar.style.transition = "width 6s cubic-bezier(0.1, 0.7, 0.3, 1)";
          bar.style.width = "85%";
        });
      });
      // Filet de sécurité : un lien `target=_blank` ou un téléchargement ne
      // change pas de page, la barre ne doit pas rester bloquée à 85 %.
      barTimer = window.setTimeout(() => {
        bar.style.opacity = "0";
        bar.style.width = "0%";
      }, 4000);
    };

    /** Vrai si le lien mène ailleurs que sur la page affichée. */
    const goesElsewhere = (link: HTMLAnchorElement) => {
      const raw = link.getAttribute("href") ?? "";
      if (!raw || raw.startsWith("#")) return false;
      const target = new URL(link.href, window.location.href);
      const here = window.location;
      // Le fragment est ignoré : une ancre (`/#services`) fait défiler la page
      // courante, elle ne la recharge pas — la barre n'aurait rien à montrer.
      return !(
        target.pathname === here.pathname && target.search === here.search
      );
    };

    /**
     * Un seul endroit décide du signal.
     *
     * Il est branché sur `pointerdown` et non sur `click` : l'appui doit se
     * voir tout de suite, pas au relâchement. Et il ignore les liens qui
     * ramènent à la page courante — sinon la barre restait bloquée à 85 %
     * pendant quatre secondes après un clic sur le lien de la page où l'on
     * est déjà.
     */
    const signal = (event: PointerEvent | MouseEvent) => {
      const target = event.target as Element | null;
      if (!target?.closest) return;
      if (target.closest(IGNORE)) return;

      // Un clic tactile peut viser le texte d'un bouton, pas son cadre :
      // l'onde part tout de même du doigt.
      const x = "clientX" in event ? event.clientX : 0;
      const y = "clientY" in event ? event.clientY : 0;

      const link = target.closest("a[href]") as HTMLAnchorElement | null;
      if (link) {
        ripple(x, y);
        const sameTab = link.target !== "_blank" && !link.hasAttribute("download");
        const internal = (link.getAttribute("href") ?? "").startsWith("/");
        if (sameTab && internal && goesElsewhere(link)) startBar();
        return;
      }

      const control = target.closest(INTERACTIVE);
      if (!control) return;
      ripple(x, y);

      // Un bouton de soumission lance un envoi : la barre le montre.
      const submit =
        control instanceof HTMLButtonElement && control.type === "submit"
          ? control
          : control.querySelector?.("button[type='submit']");
      if (submit && !(submit as HTMLButtonElement).formTarget) startBar();
    };

    const onPointerDown = (event: PointerEvent) => {
      if (event.pointerType === "mouse" && event.button !== 0) return;
      signal(event);
    };

    // Clavier : `pointerdown` n'existe pas, seul `click` avec detail = 0.
    const onClick = (event: MouseEvent) => {
      if (event.detail === 0) signal(event);
    };

    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("click", onClick, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("click", onClick, true);
      window.clearTimeout(barTimer);
    };
  }, []);

  return (
    <>
      <div id="click-signal-bar" className="click-signal-bar" aria-hidden />
      <div id="click-signal-layer" className="click-signal-layer" aria-hidden />
    </>
  );
}
