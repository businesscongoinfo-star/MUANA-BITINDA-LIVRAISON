/**
 * Illustrations de la page publique.
 *
 * Tout est en SVG inline, aux couleurs de la marque (vert profond, émeraude,
 * ambre) : aucune image à télécharger, net sur tous les écrans, et le rendu
 * reste cohérent avec `marque.svg`. Chaque illustration est décorative
 * (`aria-hidden`) : le texte qui l'entoure porte le sens.
 */

const GREEN = "#0f766e";
const GREEN_DARK = "#115e59";
const EMERALD = "#10b981";
const AMBER = "#f59e0b";
const SKY = "#0ea5e9";

/** Carte du monde stylisée : les couloirs desservis relient les hubs. */
export function WorldRoutesIllustration({
  className = "",
}: {
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 640 400"
      className={className}
      role="img"
      aria-label="Carte illustrée des liaisons entre l’Asie, la Turquie, l’Afrique de l’Ouest et le Congo"
    >
      <defs>
        <linearGradient id="wr-ocean" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#ecfeff" />
          <stop offset="55%" stopColor="#eff6ff" />
          <stop offset="100%" stopColor="#ecfdf5" />
        </linearGradient>
        <linearGradient id="wr-route" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor={SKY} />
          <stop offset="50%" stopColor={EMERALD} />
          <stop offset="100%" stopColor={AMBER} />
        </linearGradient>
        <radialGradient id="wr-glow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor={EMERALD} stopOpacity="0.35" />
          <stop offset="100%" stopColor={EMERALD} stopOpacity="0" />
        </radialGradient>
      </defs>

      <rect width="640" height="400" rx="28" fill="url(#wr-ocean)" />

      {/* Fonds de carte très simplifiés : continents en aplats doux. */}
      <g fill="#dbeafe" opacity="0.85">
        {/* Amérique du Nord */}
        <path d="M40 96c26-18 62-22 88-10 20 9 30 26 22 42-8 17-4 30-16 44-12 13-34 12-48 2-16-11-30-12-40-28-9-15-16-38-6-50Z" />
        {/* Amérique du Sud */}
        <path d="M118 214c16-2 30 8 34 22 5 18-2 38-14 54-10 14-16 30-26 30-9 0-12-16-14-30-3-22-8-40 2-56 5-9 10-18 18-20Z" />
        {/* Europe */}
        <path d="M286 78c18-8 40-6 50 6 8 10 2 24-8 32-12 9-30 8-40 0-9-8-12-24-2-38Z" />
        {/* Afrique */}
        <path d="M286 168c26-10 56-4 74 12 14 12 16 32 10 50-7 22-22 40-40 52-12 8-28 6-36-6-10-14-10-34-16-52-6-20-14-46 8-56Z" />
        {/* Moyen-Orient / Asie centrale */}
        <path d="M352 106c24-12 54-8 72 8 14 12 8 30-6 40-16 11-38 10-52 0-12-8-26-38-14-48Z" />
        {/* Asie de l'Est */}
        <path d="M470 74c30-14 68-8 92 12 16 14 10 36-8 48-22 15-54 14-74 0-18-13-28-48-10-60Z" />
        {/* Océanie */}
        <path d="M520 236c18-6 38 0 44 14 5 12-6 24-20 28-16 4-32-6-32-20 0-10 2-18 8-22Z" />
      </g>

      {/* Couloirs : Chine → Congo, Turquie → Congo, Nigeria/Cameroun → Congo. */}
      <g fill="none" strokeLinecap="round">
        <path
          d="M528 128C470 158 400 176 330 214"
          stroke="url(#wr-route)"
          strokeWidth="3"
          strokeDasharray="9 7"
          className="dash-flow"
        />
        <path
          d="M320 122C318 156 320 180 326 206"
          stroke={EMERALD}
          strokeWidth="3"
          strokeDasharray="9 7"
          opacity="0.8"
          className="dash-flow"
        />
        <path
          d="M292 196C304 194 314 200 326 208"
          stroke={AMBER}
          strokeWidth="3"
          strokeDasharray="9 7"
          className="dash-flow"
        />
      </g>

      {/* Hub principal : Brazzaville / Pointe-Noire. */}
      <circle cx="326" cy="212" r="46" fill="url(#wr-glow)" />
      <circle cx="326" cy="212" r="8" fill={GREEN_DARK} />
      <circle cx="326" cy="212" r="15" fill="none" stroke={GREEN} strokeWidth="2" opacity="0.6" />

      {/* Escales */}
      {[
        { x: 528, y: 128, label: "Chine" },
        { x: 320, y: 118, label: "Turquie" },
        { x: 292, y: 196, label: "Nigeria" },
      ].map((stop) => (
        <g key={stop.label}>
          <circle cx={stop.x} cy={stop.y} r="6" fill="#ffffff" stroke={GREEN} strokeWidth="3" />
          <text
            x={stop.x}
            y={stop.y - 14}
            textAnchor="middle"
            fontSize="12"
            fontWeight="600"
            fill={GREEN_DARK}
          >
            {stop.label}
          </text>
        </g>
      ))}

      <g fontSize="12" fontWeight="700" fill={GREEN_DARK}>
        <text x="300" y="252">Congo</text>
      </g>
    </svg>
  );
}

/** Conteneur prêt à embarquer, grue et palette : le quotidien du dépôt. */
export function CargoIllustration({ className = "" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 360 240"
      className={className}
      role="img"
      aria-label="Illustration d’un conteneur et d’une palette prêts à être embarqués"
    >
      <defs>
        <linearGradient id="cg-box" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#14b8a6" />
          <stop offset="100%" stopColor={GREEN_DARK} />
        </linearGradient>
        <linearGradient id="cg-ground" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#d1fae5" stopOpacity="0" />
          <stop offset="50%" stopColor="#a7f3d0" />
          <stop offset="100%" stopColor="#d1fae5" stopOpacity="0" />
        </linearGradient>
      </defs>

      <ellipse cx="180" cy="204" rx="150" ry="14" fill="url(#cg-ground)" />

      {/* Conteneur */}
      <g>
        <rect x="96" y="96" width="168" height="86" rx="8" fill="url(#cg-box)" />
        <rect x="96" y="96" width="168" height="14" rx="7" fill="#0d9488" />
        {Array.from({ length: 7 }).map((_, index) => (
          <rect
            key={index}
            x={112 + index * 22}
            y={118}
            width="8"
            height="56"
            rx="3"
            fill="#0b5f57"
            opacity="0.5"
          />
        ))}
        <rect x="96" y="182" width="168" height="6" rx="3" fill="#0b5f57" opacity="0.6" />
      </g>

      {/* Palette + cartons */}
      <g>
        <rect x="24" y="160" width="56" height="8" rx="3" fill={AMBER} opacity="0.85" />
        <rect x="28" y="168" width="8" height="12" rx="2" fill="#d97706" />
        <rect x="68" y="168" width="8" height="12" rx="2" fill="#d97706" />
        <rect x="30" y="126" width="44" height="34" rx="4" fill="#fde68a" stroke="#f59e0b" strokeWidth="2" />
        <path d="M30 138h44" stroke="#f59e0b" strokeWidth="2" />
      </g>

      {/* Colis livré à droite */}
      <g>
        <rect x="288" y="140" width="48" height="42" rx="5" fill="#ffffff" stroke={GREEN} strokeWidth="2" />
        <path d="M288 154h48" stroke={GREEN} strokeWidth="2" />
        <path d="M300 128l6 12h-12l6-12Z" fill={EMERALD} />
        <circle cx="312" cy="168" r="5" fill={EMERALD} opacity="0.5" />
      </g>

      {/* Flèche de circulation */}
      <path
        d="M92 118c-16-26 6-56 36-52"
        fill="none"
        stroke={EMERALD}
        strokeWidth="3"
        strokeLinecap="round"
        strokeDasharray="7 6"
        className="dash-flow"
      />
      <path d="M124 60l12 6-10 9" fill="none" stroke={EMERALD} strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

/** Avion-cargo : le fret aérien, pour les envois express intercontinentaux. */
export function AirFreightIllustration({ className = "" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 360 200"
      className={className}
      role="img"
      aria-label="Illustration d’un avion-cargo et de nuages, pour le fret aérien"
    >
      <defs>
        <linearGradient id="af-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#eff6ff" />
          <stop offset="100%" stopColor="#ecfeff" />
        </linearGradient>
      </defs>

      <rect width="360" height="200" rx="24" fill="url(#af-sky)" />

      {/* Nuages */}
      <g fill="#ffffff" opacity="0.95">
        <ellipse cx="70" cy="150" rx="34" ry="12" />
        <ellipse cx="92" cy="144" rx="20" ry="12" />
        <ellipse cx="286" cy="58" rx="30" ry="11" />
        <ellipse cx="306" cy="52" rx="18" ry="10" />
      </g>

      {/* Trajectoire */}
      <path
        d="M24 160C110 150 150 96 236 88"
        fill="none"
        stroke={EMERALD}
        strokeWidth="3"
        strokeDasharray="8 7"
        strokeLinecap="round"
        className="dash-flow"
      />

      {/* Avion */}
      <g transform="translate(196 66) rotate(-8)">
        <path
          d="M0 16c0-6 8-10 20-12l56-8 24 6 26-16 10 4-12 18 14 6-6 8-22-2-18 12-40 6C24 42 0 30 0 16Z"
          fill={GREEN}
        />
        <path d="M96 8l26-16 10 4-12 18Z" fill={GREEN_DARK} />
        <circle cx="40" cy="20" r="3.2" fill="#d1fae5" />
        <circle cx="56" cy="18" r="3.2" fill="#d1fae5" />
        <circle cx="72" cy="16" r="3.2" fill="#d1fae5" />
        <path d="M8 18c-6 2-10 6-10 10 8 2 16 0 22-4Z" fill={AMBER} />
      </g>

      {/* Colis ambré en vol */}
      <g transform="translate(250 128)">
        <rect width="26" height="22" rx="3" fill="#fde68a" stroke={AMBER} strokeWidth="2" />
        <path d="M0 8h26" stroke={AMBER} strokeWidth="2" />
      </g>
    </svg>
  );
}
