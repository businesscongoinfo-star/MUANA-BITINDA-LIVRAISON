import type { CSSProperties } from "react";
import { IconPackage } from "@/components/icons";

/**
 * Photo d'un article, qui remplit son cadre (parent en `relative`).
 *
 * Fond CSS plutôt qu'une balise `img` : une adresse morte échoue en silence et
 * laisse voir le colis dessiné dessous, au lieu de l'icône « image cassée ».
 */
export function ProductImage({
  src,
  label,
  fit = "cover",
  iconClass = "size-9",
}: {
  src: string | undefined;
  /** Texte alternatif ; vide quand le nom est écrit à côté. */
  label?: string;
  fit?: "cover" | "contain";
  iconClass?: string;
}) {
  const style: CSSProperties | undefined = src
    ? { backgroundImage: `url("${src.replace(/["\\\n]/g, encodeURIComponent)}")` }
    : undefined;
  return (
    <>
      <span aria-hidden className="absolute inset-0 grid place-items-center text-muted/45">
        <IconPackage className={iconClass} />
      </span>
      {src && (
        <span
          {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
          className={`absolute inset-0 bg-center bg-no-repeat ${
            fit === "contain" ? "bg-contain" : "bg-cover"
          }`}
          style={style}
        />
      )}
    </>
  );
}
