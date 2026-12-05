"use server";

/*
 * Address → coordinates for maps and arrival times. Uses Google Geocoding when GOOGLE_MAPS_SERVER_KEY is
 * set, otherwise the free US Census geocoder (US street addresses, no key).
 */

import { requireSession } from "./server";

export async function geocode(address: string): Promise<{ lat: number; lng: number } | null> {
  const q = address.trim();
  if (q.length < 6) return null;
  const key = process.env.GOOGLE_MAPS_SERVER_KEY;
  try {
    if (key) {
      const r = await fetch(`https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(q)}&region=us&key=${key}`, { cache: "no-store" });
      const j = await r.json();
      const loc = j?.results?.[0]?.geometry?.location;
      if (loc) return { lat: loc.lat, lng: loc.lng };
    }
    const r = await fetch(`https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?address=${encodeURIComponent(q)}&benchmark=Public_AR_Current&format=json`, { cache: "no-store" });
    const j = await r.json();
    const m = j?.result?.addressMatches?.[0]?.coordinates;
    return m ? { lat: m.y, lng: m.x } : null;
  } catch {
    return null;
  }
}

const TABLES = { families: ["address", "city"], schools: ["address", "city"], satellite_stops: ["address"], route_stops: ["address"] } as const;

/** Look up and store coordinates for a saved row's address. Returns whether it was placed. */
export async function locate(table: keyof typeof TABLES, id: string): Promise<{ ok: boolean; placed: boolean }> {
  const { sb } = await requireSession(["owner", "staff"]);
  const cols = TABLES[table];
  const { data } = await sb.from(table).select(cols.join(",")).eq("id", id).maybeSingle();
  if (!data) return { ok: false, placed: false };
  const row = data as unknown as Record<string, string>;
  const address = cols.map((c) => row[c]).filter(Boolean).join(", ") + (cols.length === 1 || !row.city ? "" : ", GA");
  const hit = await geocode(address);
  await sb.from(table).update({ lat: hit?.lat ?? null, lng: hit?.lng ?? null }).eq("id", id);
  return { ok: true, placed: Boolean(hit) };
}
