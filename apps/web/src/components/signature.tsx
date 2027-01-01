"use client";

import { useRef, useState } from "react";
import { useAdminText } from "@/lib/i18n/screens/use-admin-text";

const WIDTH = 999;
const HEIGHT = 400;
/** L'API refuse au-delà de 16 000 caractères ; on s'arrête avant. */
const MAX_LENGTH = 15_500;
/** Écart minimal entre deux points : le tracé reste fidèle et léger. */
const STEP = 5;

type Point = { x: number; y: number };

const signatureStroke = {
  fill: "none",
  stroke: "#111827",
  strokeWidth: 6,
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;

/** Cadre de signature au doigt, au stylet ou à la souris. Rend un tracé SVG. */
export function SignaturePad({
  value,
  onChange,
}: {
  value: string;
  onChange: (path: string) => void;
}) {
  const text = useAdminText();
  const last = useRef<Point | null>(null);
  const path = useRef(value);
  const [drawing, setDrawing] = useState(value);

  const at = (event: React.PointerEvent<SVGSVGElement>): Point => {
    const box = event.currentTarget.getBoundingClientRect();
    const clamp = (ratio: number, max: number) =>
      Math.round(Math.min(1, Math.max(0, ratio)) * max);
    return {
      x: clamp((event.clientX - box.left) / box.width, WIDTH),
      y: clamp((event.clientY - box.top) / box.height, HEIGHT),
    };
  };
  const draw = (command: string) => {
    path.current += command;
    setDrawing(path.current);
  };

  const start = (event: React.PointerEvent<SVGSVGElement>) => {
    // Une paume posée à côté du doigt ne doit pas commencer un second trait.
    if (!event.isPrimary || event.button !== 0 || path.current.length > MAX_LENGTH) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const point = at(event);
    last.current = point;
    // Un point seul (le « i ») est un trait d'une unité.
    draw(`M${point.x} ${point.y}L${point.x + (point.x < WIDTH ? 1 : -1)} ${point.y}`);
  };
  const move = (event: React.PointerEvent<SVGSVGElement>) => {
    if (!event.isPrimary || !last.current || path.current.length > MAX_LENGTH) return;
    const point = at(event);
    if (Math.hypot(point.x - last.current.x, point.y - last.current.y) < STEP) return;
    last.current = point;
    draw(`L${point.x} ${point.y}`);
  };
  const end = () => {
    if (!last.current) return;
    last.current = null;
    onChange(path.current);
  };

  return (
    <div>
      <div className="relative">
        <svg
          role="img"
          aria-label={text("proof/signature")}
          data-signature
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          onPointerDown={start}
          onPointerMove={move}
          onPointerUp={end}
          onPointerCancel={end}
          className="block w-full cursor-crosshair touch-none select-none rounded-lg border border-line bg-white"
        >
          <path d={`M60 ${HEIGHT - 90}H${WIDTH - 60}`} stroke="#9ca3af" strokeWidth={2} />
          <path d={drawing} {...signatureStroke} />
        </svg>
        {!drawing && (
          <p className="pointer-events-none absolute inset-x-0 bottom-2 text-center text-[13px] text-gray-600">
            {text("proof/signer")}
          </p>
        )}
      </div>
      <button
        type="button"
        disabled={!drawing}
        onClick={() => {
          path.current = "";
          setDrawing("");
          onChange("");
        }}
        className="mt-1 min-h-8 text-sm text-muted underline underline-offset-2 hover:text-foreground disabled:opacity-50"
      >
        {text("proof/effacer")}
      </button>
    </div>
  );
}
