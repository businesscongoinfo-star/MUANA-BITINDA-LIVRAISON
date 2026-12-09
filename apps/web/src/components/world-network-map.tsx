import type { Dictionary } from "@/lib/i18n";
import {
  projectGlobe,
  viewRectangle,
  type NetworkMapModel,
} from "@/lib/network-map-data";
import { IconPin } from "@/components/icons";

/**
 * Carte du réseau : vraie géographie, vraies agences.
 *
 * Le dessin est en SVG **côté serveur** : aucun JavaScript n'est nécessaire
 * pour voir la carte, et rien ne dépend d'une tuile distante ou d'une clé
 * d'API. Les épingles portent un `<title>` (infobulle native) et un libellé
 * lisible par les lecteurs d'écran ; la légende sous la carte reprend les mêmes
 * informations en texte, pour qui ne peut pas lire un dessin.
 *
 * Ce qui n'est **pas** fait, volontairement : aucun tracé de couloir. Relier
 * Lagos à Brazzaville d'un trait courbe suggérerait un vol direct ou une route
 * dédiée, alors que l'acheminement réel dépend de chaque expédition.
 */
export function WorldNetworkMap({
  data,
  t,
}: {
  data: NetworkMapModel;
  t: Dictionary;
}) {
  const { shapes, points, view, globe } = data;
  if (points.length === 0 && data.unplaced.length === 0) return null;

  const frame = viewRectangle(view, globe.view);

  return (
    <figure className="m-0">
      <div className="relative overflow-hidden rounded-2xl border border-white/15 bg-[#08211a]">
        <svg
          viewBox={`0 0 100 ${view.height}`}
          className="block h-auto w-full"
          role="img"
          aria-label={t.destinations.mapLabel}
          preserveAspectRatio="xMidYMid meet"
        >
          <defs>
            <radialGradient id="map-sea" cx="50%" cy="40%" r="80%">
              <stop offset="0%" stopColor="#0f3428" />
              <stop offset="100%" stopColor="#071d16" />
            </radialGradient>
            <filter id="pin-glow" x="-80%" y="-80%" width="260%" height="260%">
              <feGaussianBlur stdDeviation="1.1" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          <rect width="100" height={view.height} fill="url(#map-sea)" />

          {/*
            Trois niveaux de lecture, du plus discret au plus fort :
            décor (monde), voisinage (pays proches), réseau (pays desservis).
            Sans cette hiérarchie, tout se ressemble et la carte ne dit rien.
          */}
          {shapes.map((shape) => {
            if (shape.network) return null;
            return (
              <path
                key={`decor-${shape.name}`}
                d={shape.path}
                fill={shape.context ? "#143d2e" : "#0e2f24"}
                stroke={shape.context ? "#1f5340" : "#163d2e"}
                strokeWidth="0.12"
              />
            );
          })}

          {shapes.map((shape) =>
            shape.network ? (
              <path
                key={`network-${shape.name}`}
                d={shape.path}
                fill="#2f8f68"
                stroke="#7adeae"
                strokeWidth="0.28"
              />
            ) : null,
          )}

          {/* Médaillon : planisphère de situation, cadre sur la région. */}
          <g opacity="0.9">
            <rect
              x="76.5"
              y="1.5"
              width="22"
              height={22 * (globe.view.height / 100) + 1.5}
              rx="1.6"
              fill="#06170f"
              stroke="#ffffff"
              strokeOpacity="0.14"
              strokeWidth="0.2"
            />
            <svg
              x="77.3"
              y="2.3"
              width="20.4"
              height={20.4 * (globe.view.height / 100)}
              viewBox={`0 0 100 ${globe.view.height}`}
              preserveAspectRatio="xMidYMid meet"
            >
              {globe.shapes.map((shape) => (
                <path
                  key={`globe-${shape.name}`}
                  d={shape.path}
                  fill={shape.network ? "#2f8f68" : "#1b4a39"}
                  stroke="#0a241b"
                  strokeWidth="0.25"
                />
              ))}
              <rect
                {...frame}
                fill="#f5c542"
                fillOpacity="0.16"
                stroke="#f5c542"
                strokeWidth="0.9"
              />
              {points.map((point) => {
                const spot = projectGlobe(point);
                return (
                  <circle
                    key={`globe-pin-${point.id}`}
                    cx={spot.x}
                    cy={spot.y}
                    r="1.5"
                    fill="#f5c542"
                  />
                );
              })}
            </svg>
            <text
              x="87.5"
              y={2.3 + 20.4 * (globe.view.height / 100) + 1.6}
              fontSize="1.5"
              textAnchor="middle"
              fill="#ffffff"
              fillOpacity="0.45"
            >
              {t.destinations.mapGlobe}
            </text>
          </g>

          {/* Épingles et libellés, rangés pour ne pas se recouvrir. */}
          {points.map((point) => (
            <g key={point.id}>
              <title>{`${point.label} — ${point.city}`}</title>
              <circle
                cx={point.x}
                cy={point.y}
                r="2.4"
                fill="#f5c542"
                opacity="0.22"
              />
              <circle
                cx={point.x}
                cy={point.y}
                r="1.05"
                fill="#f5c542"
                stroke="#08211a"
                strokeWidth="0.32"
                filter="url(#pin-glow)"
              />
              <text
                x={point.x + point.labelDx}
                y={point.y + point.labelDy}
                fontSize="2.2"
                fontWeight="600"
                textAnchor={point.anchor}
                fill="#ffffff"
                stroke="#071d16"
                strokeWidth="0.5"
                paintOrder="stroke"
              >
                {point.city}
              </text>
            </g>
          ))}

          <rect
            x="0.3"
            y="0.3"
            width="99.4"
            height={view.height - 0.6}
            fill="none"
            stroke="#ffffff"
            strokeOpacity="0.12"
            strokeWidth="0.2"
          />
          <text
            x="1.6"
            y={view.height - 1.4}
            fontSize="1.6"
            fill="#ffffff"
            fillOpacity="0.38"
          >
            {t.destinations.mapScale}
          </text>
        </svg>
      </div>

      <figcaption className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-white/70">
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2 rounded-full bg-[#f5c542]" aria-hidden />
          {t.destinations.mapLegendOffice}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2 rounded-sm bg-[#2f8f68]" aria-hidden />
          {t.destinations.mapLegendCountry}
        </span>
        <span className="tabular-nums text-white/50">
          {data.countries} {t.destinations.mapCountries} · {data.cities}{" "}
          {t.destinations.mapCities}
        </span>
      </figcaption>

      {/*
        Les villes publiées qui n'ont pas pu être placées sont **écrites**, pas
        devinées : mieux vaut une phrase incomplète qu'une épingle fausse.
      */}
      {(data.unplaced.length > 0 || data.offView.length > 0) && (
        <p className="mt-2 flex items-start gap-1.5 text-[11px] leading-relaxed text-white/55">
          <IconPin className="mt-0.5 size-3 shrink-0" />
          <span>
            {t.destinations.mapAlsoServed}{" "}
            {[...data.offView, ...data.unplaced]
              .map((office) => `${office.city} (${office.countryName})`)
              .join(", ")}
          </span>
        </p>
      )}
    </figure>
  );
}
