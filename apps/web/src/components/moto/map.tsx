"use client";

import "leaflet/dist/leaflet.css";
import type { LayerGroup, Map as LeafletMap, Marker, Polyline } from "leaflet";
import { useEffect, useRef, useState } from "react";
import type { Path, Point } from "@/lib/moto/types";

type Leaflet = typeof import("leaflet");
type Pin = Point | null | undefined;
export type FleetPin = Point & { id: string; name: string; busy: boolean; lost?: boolean };

const MOTO =
  '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="5.5" cy="16.5" r="3"/><circle cx="18.5" cy="16.5" r="3"/><path d="M8.5 16.5h5l3-6.5M14 7h2.2l2.3 9.5M4 10.5h6.5l3 6"/></svg>';
const html = {
  pickup: '<span class="moto-pin moto-pin--from"></span>',
  dropoff:
    '<svg class="moto-pin__drop" viewBox="0 0 30 40" width="30" height="40"><path d="M15 39C15 39 28 24 28 14A13 13 0 1 0 2 14c0 10 13 25 13 25Z" fill="#d23b32" stroke="#fff" stroke-width="2"/><circle cx="15" cy="14" r="5" fill="#fff"/></svg>',
  rider: `<span class="moto-pin__rider">${MOTO}</span>`,
};

const escape = (value: string) =>
  value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

/** Mène un repère à sa nouvelle place en moins de deux secondes ; rend de quoi l'arrêter. */
function glide(marker: Marker, to: Point, arrived?: () => void): () => void {
  const start = marker.getLatLng();
  const began = performance.now();
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let frame = 0;
  const step = (now: number) => {
    const part = still ? 1 : Math.min(1, (now - began) / 1800);
    const eased = part * (2 - part);
    marker.setLatLng([start.lat + (to.lat - start.lat) * eased, start.lng + (to.lng - start.lng) * eased]);
    if (part < 1) frame = requestAnimationFrame(step);
    else arrived?.();
  };
  frame = requestAnimationFrame(step);
  return () => cancelAnimationFrame(frame);
}

/**
 * Carte d'une course : départ, arrivée, trajet, et le motard qui avance.
 *
 * Leaflet se charge dans le navigateur seulement. Sans réseau de cartes, le
 * tracé et les repères restent visibles sur un fond uni.
 */
export function RideMap({
  label,
  center,
  pickup,
  dropoff,
  path = [],
  trail = [],
  rider,
  fleet = [],
  focus,
  roam = false,
  onPick,
  onMove,
  className = "h-80",
}: {
  /** Ce que montre la carte, pour qui ne la voit pas. */
  label: string;
  center?: Pin;
  pickup?: Pin;
  dropoff?: Pin;
  path?: Path;
  trail?: Path;
  rider?: Pin;
  fleet?: FleetPin[];
  /** Motard à retrouver ; `n` change à chaque demande, même pour le même. */
  focus?: { id: string; n: number } | null;
  /** La carte est l'écran : elle se déplace au doigt, même sur téléphone. */
  roam?: boolean;
  /** Un toucher sur la carte place l'adresse en cours de saisie. */
  onPick?: (point: Point) => void;
  /** Un repère déplacé corrige son adresse. */
  onMove?: (which: "pickup" | "dropoff", point: Point) => void;
  className?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const view = useRef<{ L: Leaflet; map: LeafletMap; layer: LayerGroup; rider: Marker | null; fleet: Map<string, { marker: Marker; look: string; stop: () => void }>; fitted: string } | null>(null);
  const [ready, setReady] = useState(false);
  const handlers = useRef({ onPick, onMove, roam });
  useEffect(() => {
    handlers.current = { onPick, onMove, roam };
  });

  useEffect(() => {
    let left = false;
    let watch: ResizeObserver | null = null;
    void import("leaflet").then((module) => {
      const L = (module as unknown as { default?: Leaflet }).default ?? module;
      if (left || !box.current) return;
      const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
      const map = L.map(box.current, {
        zoomControl: false,
        scrollWheelZoom: false,
        // Sur téléphone, le pouce fait défiler la page ; la carte à remplir, elle, se déplace.
        dragging: !L.Browser.mobile || handlers.current.roam || Boolean(handlers.current.onPick),
        zoomAnimation: !still,
        fadeAnimation: !still,
      }).setView([-4.2634, 15.2429], 12);
      L.control.zoom({ position: "bottomright" }).addTo(map);
      map.attributionControl.setPrefix(false);
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      }).addTo(map);
      map.on("click", (event) => handlers.current.onPick?.({ lat: event.latlng.lat, lng: event.latlng.lng }));
      view.current = { L, map, layer: L.layerGroup().addTo(map), rider: null, fleet: new Map(), fitted: "" };
      watch = new ResizeObserver(() => map.invalidateSize({ animate: false }));
      watch.observe(box.current);
      setReady(true);
    });
    return () => {
      left = true;
      watch?.disconnect();
      view.current?.fleet.forEach((pin) => pin.stop());
      view.current?.map.remove();
      view.current = null;
    };
  }, []);

  // Une seule chaîne dit si le décor a changé : les tableaux sont neufs à chaque relevé.
  const drawing = JSON.stringify([pickup, dropoff, path, trail]);
  const crew = JSON.stringify(fleet);
  const middle = center ? `${center.lat},${center.lng}` : "";

  useEffect(() => {
    const current = view.current;
    if (!ready || !current) return;
    const { L, map, layer } = current;
    const [from, to, line, done] = JSON.parse(drawing) as [Pin, Pin, Path, Path];
    const riders = JSON.parse(crew) as FleetPin[];
    layer.clearLayers();

    const add = (shape: Polyline) => shape.addTo(layer);
    if (line.length > 1) {
      add(L.polyline(line, { color: "#fff", weight: 9, opacity: 0.9, interactive: false }));
      add(L.polyline(line, { color: "#0f9d58", weight: 5, interactive: false }));
    }
    if (done.length > 1) add(L.polyline(done, { color: "#0a4f35", weight: 5, interactive: false }));

    const pin = (which: "pickup" | "dropoff", point: Pin) => {
      if (!point) return;
      const marker = L.marker([point.lat, point.lng], {
        icon: L.divIcon({
          className: "",
          html: html[which],
          iconSize: which === "pickup" ? [24, 24] : [30, 40],
          iconAnchor: which === "pickup" ? [12, 12] : [15, 39],
        }),
        draggable: Boolean(handlers.current.onMove),
        keyboard: false,
        interactive: Boolean(handlers.current.onMove),
      }).addTo(layer);
      marker.on("dragend", () => {
        const { lat, lng } = marker.getLatLng();
        handlers.current.onMove?.(which, { lat, lng });
      });
    };
    pin("pickup", from);
    pin("dropoff", to);
    // Recadrage quand les adresses changent, pas à chaque mètre parcouru.
    const key = JSON.stringify([from, to, line.length > 1, riders.map((item) => item.id).sort(), middle]);
    if (current.fitted === key) return;
    current.fitted = key;
    const points: [number, number][] = [
      ...[from, to].flatMap((point) => (point ? [[point.lat, point.lng] as [number, number]] : [])),
      ...line,
      ...riders.map((item) => [item.lat, item.lng] as [number, number]),
    ];
    if (points.length > 1) map.fitBounds(points, { padding: [44, 44], maxZoom: 16 });
    else if (points.length === 1) map.setView(points[0], Math.max(map.getZoom(), 14));
    else if (middle) map.setView(middle.split(",").map(Number) as [number, number], 12);
  }, [ready, drawing, crew, middle]);

  // L'équipe : chaque motard garde son repère et glisse jusqu'au relevé suivant.
  useEffect(() => {
    const current = view.current;
    if (!ready || !current) return;
    const { L, map, fleet: pins } = current;
    const riders = JSON.parse(crew) as FleetPin[];
    for (const [id, pin] of pins) {
      if (riders.some((item) => item.id === id)) continue;
      pin.stop();
      pin.marker.remove();
      pins.delete(id);
    }
    for (const item of riders) {
      const look = `${item.name}|${item.busy}|${item.lost}`;
      const icon = () =>
        L.divIcon({
          className: "",
          html: `<span class="moto-pin__rider ${item.lost ? "moto-pin__rider--lost" : item.busy ? "" : "moto-pin__rider--free"}">${MOTO}</span><span class="moto-pin__name">${escape(item.name)}</span>`,
          iconSize: [44, 44],
          iconAnchor: [22, 22],
        });
      const known = pins.get(item.id);
      if (!known) {
        const marker = L.marker([item.lat, item.lng], { icon: icon(), keyboard: false, interactive: false }).addTo(map);
        pins.set(item.id, { marker, look, stop: () => undefined });
        continue;
      }
      if (known.look !== look) {
        known.marker.setIcon(icon());
        known.look = look;
      }
      known.stop();
      known.stop = glide(known.marker, item);
    }
  }, [ready, crew]);

  const wanted = focus?.id;
  const asked = focus?.n;
  useEffect(() => {
    const pin = wanted ? view.current?.fleet.get(wanted) : undefined;
    if (ready && pin) view.current?.map.setView(pin.marker.getLatLng(), Math.max(view.current.map.getZoom(), 16));
  }, [ready, wanted, asked]);

  // Le motard glisse d'un relevé au suivant au lieu de sauter.
  const lat = rider?.lat;
  const lng = rider?.lng;
  useEffect(() => {
    const current = view.current;
    if (!ready || !current) return;
    const { L, map } = current;
    if (lat === undefined || lng === undefined) {
      current.rider?.remove();
      current.rider = null;
      return;
    }
    if (!current.rider) {
      current.rider = L.marker([lat, lng], {
        icon: L.divIcon({ className: "", html: html.rider, iconSize: [44, 44], iconAnchor: [22, 22] }),
        keyboard: false,
        interactive: false,
        zIndexOffset: 1000,
      }).addTo(map);
      if (!map.getBounds().contains([lat, lng])) map.fitBounds(map.getBounds().extend([lat, lng]), { padding: [44, 44] });
      return;
    }
    return glide(current.rider, { lat, lng }, () => {
      if (!map.getBounds().contains([lat, lng])) map.panTo([lat, lng]);
    });
  }, [ready, lat, lng]);

  return (
    <div
      ref={box}
      role="region"
      aria-label={label}
      className={`moto-map relative z-0 w-full overflow-hidden bg-surface-2 ${className}`}
    />
  );
}
