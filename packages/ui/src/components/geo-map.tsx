"use client";

/*
 * A map of real places (lat/lng): MapLibre with OpenFreeMap street tiles (no account or key). If the
 * browser can't draw it (no WebGL), the stops are projected onto the drawn RouteMap instead, so
 * positions and order are still true to life.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { MapPinOff } from "lucide-react";
import { RouteMap, type MapStop } from "./blocks";
import type { GeoJSONSource, Map as MlMap, Marker as MlMarker } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { cn } from "../lib/cn";

const STYLE = "https://tiles.openfreemap.org/styles/positron";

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
  return <StreetMap {...props} />;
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

/* ------------------------------------------------------------------ street map */

type Lib = typeof import("maplibre-gl");
let lib: Promise<Lib> | null = null;

function loadLib(): Promise<Lib> {
  lib ??= import("maplibre-gl").then((m) => {
    // The library can't find its worker next to a bundled chunk, so the build ships the file with the app.
    m.setWorkerUrl(new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url).href);
    return m;
  });
  return lib;
}

const fill = { school: "#1c1c1a", done: "#2f9e6b", next: "", todo: "#ffffff" } as Record<string, string>;
const vanFill = { good: "#2f9e6b", warn: "#d98a00", bad: "#d64545", data: "#3b6fd6" } as const;

/** The map draws lines in WebGL, which can't read CSS variables: turn var(--x) into its value. */
function cssColor(c: string) {
  const m = c.match(/^var\((--[^),\s]+)/);
  if (!m) return c;
  return getComputedStyle(document.documentElement).getPropertyValue(m[1]).trim() || "#3b6fd6";
}

function stopEl(p: GeoPoint, color: string, named: boolean) {
  const el = document.createElement("div");
  const dark = p.state === "school" || p.state === "done" || p.state === "next";
  el.title = p.title ?? p.label;
  el.textContent = p.label;
  Object.assign(el.style, {
    width: "24px",
    height: "24px",
    borderRadius: "999px",
    display: "grid",
    placeItems: "center",
    font: "600 11px/1 var(--font-sans, system-ui)",
    color: dark ? "#ffffff" : "#1c1c1a",
    background: p.state === "next" ? color : (fill[p.state] ?? "#ffffff"),
    border: "1.5px solid #1c1c1a",
    boxShadow: "0 1px 2px rgb(0 0 0 / 0.2)",
  });
  if (named && p.title) {
    const name = document.createElement("span");
    name.textContent = p.title;
    Object.assign(name.style, {
      position: "absolute",
      left: "calc(100% + 6px)",
      top: "50%",
      transform: "translateY(-50%)",
      padding: "4px 7px",
      borderRadius: "7px",
      font: "500 12px/1.2 var(--font-sans, system-ui)",
      whiteSpace: "nowrap",
      color: "#1c1c1a",
      background: "#ffffff",
      boxShadow: "0 1px 3px rgb(0 0 0 / 0.2)",
    });
    el.append(name);
  }
  return el;
}

function vanEl(v: GeoVan) {
  const el = document.createElement("div");
  el.title = v.label;
  el.textContent = v.label.replace(/^Van\s*/i, "V");
  Object.assign(el.style, {
    width: "30px",
    height: "30px",
    borderRadius: "999px",
    display: "grid",
    placeItems: "center",
    font: "700 11px/1 var(--font-sans, system-ui)",
    color: "#ffffff",
    background: v.color ?? vanFill[v.tone],
    border: "2.5px solid #ffffff",
    boxShadow: "0 2px 6px rgb(0 0 0 / 0.25)",
    transition: "transform 0.2s",
  });
  return el;
}

function StreetMap({ points, vans = [], path, color = "#3b6fd6", labels = false, className }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<MlMap | null>(null);
  const m = useRef<Lib | null>(null);
  const stopMarks = useRef<MlMarker[]>([]);
  const vanMarks = useRef(new globalThis.Map<string, MlMarker>());
  const fitted = useRef(false);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let ro: ResizeObserver | null = null;
    loadLib()
      .then((maplibre) => {
        if (cancelled || !el.current || map.current) return;
        m.current = maplibre;
        const mp = new maplibre.Map({
          container: el.current,
          style: STYLE,
          center: [-84.75, 33.75],
          zoom: 11,
          attributionControl: { compact: true },
          cooperativeGestures: true,
          dragRotate: false,
          pitchWithRotate: false,
          touchPitch: false,
        });
        mp.touchZoomRotate.disableRotation();
        mp.addControl(new maplibre.NavigationControl({ showCompass: false }), "top-right");
        mp.on("load", () => {
          mp.addSource("route", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
          mp.addLayer({ id: "route", type: "line", source: "route", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": cssColor(color), "line-width": 4, "line-opacity": 0.9 } });
          setReady(true);
        });
        map.current = mp;
        // The box can change size after the map starts (grid layout, sidebar, rotation): keep the canvas filling it.
        ro = new ResizeObserver(() => mp.resize());
        ro.observe(el.current);
      })
      .catch(() => setFailed(true));
    return () => {
      cancelled = true;
      ro?.disconnect();
      map.current?.remove();
      map.current = null;
      vanMarks.current.clear();
      stopMarks.current = [];
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const mp = map.current;
    const maplibre = m.current;
    if (!ready || !mp || !maplibre) return;
    const placed = points.filter((p) => p.lat != null && p.lng != null);

    for (const mk of stopMarks.current) mk.remove();
    stopMarks.current = placed.map((p) => new maplibre.Marker({ element: stopEl(p, color, labels) }).setLngLat([p.lng!, p.lat!]).addTo(mp));

    const seen = new Set<string>();
    for (const v of vans) {
      seen.add(v.id);
      const old = vanMarks.current.get(v.id);
      if (old) {
        old.setLngLat([v.lng, v.lat]);
        const e = old.getElement();
        e.style.background = v.color ?? vanFill[v.tone];
      } else {
        vanMarks.current.set(v.id, new maplibre.Marker({ element: vanEl(v) }).setLngLat([v.lng, v.lat]).addTo(mp));
      }
    }
    for (const [id, mk] of vanMarks.current) {
      if (!seen.has(id)) {
        mk.remove();
        vanMarks.current.delete(id);
      }
    }

    (mp.getSource("route") as GeoJSONSource | undefined)?.setData({
      type: "FeatureCollection",
      features: path && placed.length > 1 ? [{ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: placed.map((p) => [p.lng!, p.lat!]) } }] : [],
    });
    if (mp.getLayer("route")) mp.setPaintProperty("route", "line-color", cssColor(color));

    const all = [...placed.map((p) => [p.lng!, p.lat!] as [number, number]), ...vans.map((v) => [v.lng, v.lat] as [number, number])];
    if (!fitted.current && all.length) {
      if (all.length === 1) mp.jumpTo({ center: all[0], zoom: 14 });
      else {
        const b = new maplibre.LngLatBounds(all[0], all[0]);
        for (const c of all) b.extend(c);
        mp.fitBounds(b, { padding: 48, maxZoom: 15, duration: 0 });
      }
      fitted.current = true;
    }
  }, [ready, points, vans, path, color, labels]);

  if (failed) return <DrawnGeoMap points={points} vans={vans} path={path} color={color} labels={labels} className={className} />;
  // MapLibre's stylesheet sets position: relative on its own box, which beats Tailwind's classes. The
  // outer box takes the caller's size and position; the inline style keeps the map filling it.
  return (
    <div className={cn("relative overflow-hidden bg-[#eef0ec]", className)}>
      <div ref={el} style={{ position: "absolute", inset: 0 }} />
    </div>
  );
}
