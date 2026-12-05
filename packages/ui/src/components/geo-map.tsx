"use client";

/*
 * A map of real places (lat/lng). With NEXT_PUBLIC_GOOGLE_MAPS_KEY set it is a Google map; without it,
 * the stops are projected onto the drawn RouteMap so positions and order are still true to life.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { MapPinOff } from "lucide-react";
import { RouteMap, type MapStop } from "./blocks";
import { cn } from "../lib/cn";

declare const process: { env: Record<string, string | undefined> };
const KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_KEY;
const MAP_ID = process.env.NEXT_PUBLIC_GOOGLE_MAP_ID;

export type GeoPoint = { id: string; lat: number | null; lng: number | null; label: string; state: MapStop["state"]; title?: string };
export type GeoVan = { id: string; lat: number; lng: number; label: string; tone: "good" | "warn" | "bad" | "data"; color?: string };

type Props = {
  points: GeoPoint[];
  vans?: GeoVan[];
  /** Draw a line through the points in order. */
  path?: boolean;
  color?: string;
  labels?: boolean;
  className?: string;
  /** Shown when nothing has coordinates yet. */
  emptyText?: string;
};

export function GeoMap(props: Props) {
  const placed = props.points.filter((p) => p.lat != null && p.lng != null);
  if (!placed.length && !props.vans?.length) {
    return (
      <div className={cn("grid place-items-center bg-[#eef0ec] p-6 text-center", props.className)}>
        <div>
          <MapPinOff className="mx-auto size-6 text-ink-muted" />
          <p className="mt-2 max-w-xs text-[14px] text-ink-muted">{props.emptyText ?? "The map appears once stops have addresses we can place."}</p>
        </div>
      </div>
    );
  }
  return KEY ? <GoogleGeoMap {...props} /> : <DrawnGeoMap {...props} />;
}

/* ------------------------------------------------------------------ drawn (no key) */

function DrawnGeoMap({ points, vans = [], path, color, labels, className }: Props) {
  const { stops, vanMarks, line } = useMemo(() => {
    const all = [...points.filter((p) => p.lat != null && p.lng != null).map((p) => ({ lat: p.lat!, lng: p.lng! })), ...vans];
    const lats = all.map((p) => p.lat);
    const lngs = all.map((p) => p.lng);
    const [minLat, maxLat, minLng, maxLng] = [Math.min(...lats), Math.max(...lats), Math.min(...lngs), Math.max(...lngs)];
    const span = Math.max(maxLat - minLat, (maxLng - minLng) * 0.83, 0.004);
    const cLat = (minLat + maxLat) / 2;
    const cLng = (minLng + maxLng) / 2;
    const xy = (lat: number, lng: number) => ({ x: 50 + (((lng - cLng) * 0.83) / span) * 76, y: 50 - ((lat - cLat) / span) * 76 });
    const stops: MapStop[] = points.filter((p) => p.lat != null && p.lng != null).map((p) => ({ id: p.id, label: p.label, state: p.state, ...xy(p.lat!, p.lng!) }));
    return {
      stops,
      vanMarks: vans.map((v) => ({ id: v.id, label: v.label, tone: v.tone, color: v.color, ...xy(v.lat, v.lng) })),
      line: path ? stops.map((s) => ({ x: s.x, y: s.y })) : [],
    };
  }, [points, vans, path]);
  const single = vanMarks.length === 1 ? vanMarks[0] : undefined;
  return (
    <RouteMap
      className={className}
      stops={stops}
      path={line}
      color={color}
      labels={labels}
      van={single ? { x: single.x, y: single.y, label: single.label } : undefined}
      vans={vanMarks.length > 1 ? vanMarks : undefined}
    />
  );
}

/* ------------------------------------------------------------------ Google */

type G = any; // eslint-disable-line @typescript-eslint/no-explicit-any
let loader: Promise<G> | null = null;

function loadGoogle(): Promise<G> {
  const w = window as unknown as { google?: { maps?: G }; __rhkMapsReady?: () => void };
  if (w.google?.maps?.importLibrary) return Promise.resolve(w.google.maps);
  loader ??= new Promise((resolve, reject) => {
    w.__rhkMapsReady = () => resolve(w.google!.maps);
    const s = document.createElement("script");
    s.src = `https://maps.googleapis.com/maps/api/js?key=${KEY}&v=weekly&loading=async&callback=__rhkMapsReady`;
    s.async = true;
    s.onerror = () => reject(new Error("Google Maps didn't load"));
    document.head.appendChild(s);
  });
  return loader;
}

const fill = { school: "#1c1c1a", done: "#2f9e6b", next: "", todo: "#ffffff" } as Record<string, string>;
const vanFill = { good: "#2f9e6b", warn: "#d98a00", bad: "#d64545", data: "#3b6fd6" } as const;

function GoogleGeoMap({ points, vans = [], path, color = "#3b6fd6", className }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<G>(null);
  const layers = useRef<G[]>([]);
  const fitted = useRef(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    loadGoogle()
      .then(async (maps) => {
        if (cancelled || !el.current || map.current) return;
        const { Map } = await maps.importLibrary("maps");
        map.current = new Map(el.current, {
          center: { lat: 33.75, lng: -84.75 },
          zoom: 11,
          disableDefaultUI: true,
          zoomControl: true,
          gestureHandling: "cooperative",
          clickableIcons: false,
          ...(MAP_ID ? { mapId: MAP_ID } : {}),
        });
        draw();
      })
      .catch(() => setFailed(true));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    draw();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [points, vans, path, color]);

  function draw() {
    const m = map.current;
    const g = (window as unknown as { google?: { maps: G } }).google?.maps;
    if (!m || !g) return;
    for (const l of layers.current) l.setMap(null);
    layers.current = [];
    const placed = points.filter((p) => p.lat != null && p.lng != null);
    const bounds = new g.LatLngBounds();
    placed.forEach((p) => {
      const pos = { lat: p.lat!, lng: p.lng! };
      bounds.extend(pos);
      layers.current.push(
        new g.Marker({
          map: m,
          position: pos,
          title: p.title ?? p.label,
          label: { text: p.label, color: p.state === "school" || p.state === "done" || p.state === "next" ? "#ffffff" : "#1c1c1a", fontSize: "11px", fontWeight: "600" },
          icon: { path: g.SymbolPath.CIRCLE, scale: 11, fillColor: p.state === "next" ? color : fill[p.state] ?? "#ffffff", fillOpacity: 1, strokeColor: "#1c1c1a", strokeWeight: 1 },
        }),
      );
    });
    if (path && placed.length > 1) {
      layers.current.push(new g.Polyline({ map: m, path: placed.map((p) => ({ lat: p.lat!, lng: p.lng! })), strokeColor: color, strokeOpacity: 0.9, strokeWeight: 4 }));
    }
    vans.forEach((v) => {
      bounds.extend({ lat: v.lat, lng: v.lng });
      layers.current.push(
        new g.Marker({
          map: m,
          position: { lat: v.lat, lng: v.lng },
          title: v.label,
          zIndex: 1000,
          label: { text: v.label.replace(/^Van\s*/i, "V"), color: "#ffffff", fontSize: "10px", fontWeight: "700" },
          icon: { path: g.SymbolPath.CIRCLE, scale: 13, fillColor: v.color ?? vanFill[v.tone], fillOpacity: 1, strokeColor: "#ffffff", strokeWeight: 2 },
        }),
      );
    });
    if (!fitted.current && !bounds.isEmpty()) {
      m.fitBounds(bounds, 48);
      if (placed.length + vans.length === 1) m.setZoom(14);
      fitted.current = true;
    }
  }

  if (failed) return <DrawnGeoMap points={points} vans={vans} path={path} color={color} className={className} />;
  return <div ref={el} className={cn("bg-[#eef0ec]", className)} />;
}
