"use client";

import { useState } from "react";
import { ProductImage } from "./product-image";

/** Photos d'un article : une grande, puis les vignettes. */
export function Gallery({
  photos,
  name,
  photoLabel,
}: {
  photos: string[];
  name: string;
  /** « Photo {count} de {name} » */
  photoLabel: string;
}) {
  const [index, setIndex] = useState(0);
  const label = (position: number) =>
    photoLabel.replace("{count}", String(position + 1)).replace("{name}", name);

  return (
    <div>
      <div className="relative aspect-square overflow-hidden rounded-2xl bg-surface-2">
        <ProductImage
          src={photos[index]}
          label={photos.length > 0 ? label(index) : undefined}
          fit="contain"
          iconClass="size-20"
        />
      </div>
      {photos.length > 1 && (
        <ul className="mt-3 grid grid-cols-5 gap-2 sm:grid-cols-6">
          {photos.map((photo, position) => (
            <li key={photo}>
              <button
                type="button"
                onClick={() => setIndex(position)}
                aria-label={label(position)}
                aria-pressed={position === index}
                className={`relative block aspect-square w-full overflow-hidden rounded-lg border-2 bg-surface-2 ${
                  position === index ? "border-foreground" : "border-transparent hover:border-line"
                }`}
              >
                <ProductImage src={photo} iconClass="size-5" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
