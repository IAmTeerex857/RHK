"use client";

/*
 * The loaded snapshot, shared with every screen, plus lookups. Changes in the database
 * (a child checked on, a new message) refresh the page data through Supabase Realtime.
 */

import { createContext, useContext, useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { browserClient } from "./browser";
import type { Snapshot } from "./snapshot";
import type { ID } from "./types";

function index<T extends { id: ID }>(list: T[]) {
  const m = new Map(list.map((x) => [x.id, x]));
  return (id: ID | null | undefined) => (id ? m.get(id) : undefined);
}

function build(s: Snapshot) {
  const childrenByFamily = new Map<ID, Snapshot["children"]>();
  for (const c of s.children) childrenByFamily.set(c.familyId, [...(childrenByFamily.get(c.familyId) ?? []), c]);
  const todayRuns = s.runs.filter((r) => r.date === s.today);
  return {
    ...s,
    office: s.me.role === "owner" || s.me.role === "staff",
    owner: s.me.role === "owner",
    getChild: index(s.children),
    getFamily: index(s.families),
    getDriver: index(s.drivers),
    getVan: index(s.vans),
    getSchool: index(s.schools),
    getRoute: index(s.routes),
    getRun: index(s.runs),
    getSatellite: index(s.satellites),
    getApplication: index(s.applications),
    getInvoice: index(s.invoices),
    getIncident: index(s.incidents),
    getProgram: index(s.programs),
    getCourse: index(s.courses),
    getConversation: index(s.conversations),
    getStaff: index(s.staff),
    childrenOf: (familyId: ID) => childrenByFamily.get(familyId) ?? [],
    invoicesOf: (familyId: ID) => s.invoices.filter((i) => i.familyId === familyId),
    paymentsOf: (familyId: ID) => s.payments.filter((p) => p.familyId === familyId),
    /** Today's run of a route, if it runs today. */
    runToday: (routeId: ID | null | undefined) => (routeId ? todayRuns.find((r) => r.routeId === routeId) : undefined),
    todayRuns,
    routesFor: (driverId: ID) => s.routes.filter((r) => r.driverId === driverId),
    personName: (id: ID | null | undefined) =>
      (id && (s.drivers.find((d) => d.id === id)?.name ?? s.staff.find((p) => p.id === id)?.name ?? s.families.flatMap((f) => f.guardians).find((g) => g.id === id)?.name)) || "",
  };
}

export type Data = ReturnType<typeof build>;

const Ctx = createContext<Data | null>(null);

export function DataProvider({ snapshot, live = [], children }: { snapshot: Snapshot; live?: string[]; children: ReactNode }) {
  const data = useMemo(() => build(snapshot), [snapshot]);
  useLiveRefresh(live);
  return <Ctx.Provider value={data}>{children}</Ctx.Provider>;
}

export function useData(): Data {
  const d = useContext(Ctx);
  if (!d) throw new Error("useData outside DataProvider");
  return d;
}

/** Re-load page data when any of these tables change (debounced; skipped while the tab is hidden). */
export function useLiveRefresh(tables: string[]) {
  const router = useRouter();
  const [, start] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const key = tables.join(",");
  useEffect(() => {
    if (!key) return;
    const sb = browserClient();
    const refresh = () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        if (document.visibilityState === "visible") start(() => router.refresh());
      }, 600);
    };
    const channel = sb.channel(`rhk-live-${Math.random().toString(36).slice(2)}`);
    for (const t of key.split(",")) channel.on("postgres_changes", { event: "*", schema: "public", table: t }, refresh);
    channel.subscribe();
    const onShow = () => document.visibilityState === "visible" && start(() => router.refresh());
    document.addEventListener("visibilitychange", onShow);
    return () => {
      document.removeEventListener("visibilitychange", onShow);
      if (timer.current) clearTimeout(timer.current);
      sb.removeChannel(channel);
    };
  }, [key, router]);
}

/** Run a server action, then reload the page data. Returns the action's result. */
export function useAction() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const run = async <T,>(fn: () => Promise<T>): Promise<T> => {
    const out = await fn();
    start(() => router.refresh());
    return out;
  };
  return { run, pending };
}

/** Latest position per run: starts from the loaded data, then follows each GPS ping live. */
export function useVanPositions(runIds: string[]) {
  const d = useData();
  const key = runIds.join(",");
  const [pos, setPos] = useState<Record<string, { lat: number; lng: number; heading: number | null; at: string }>>({});
  useEffect(() => {
    const seed: Record<string, { lat: number; lng: number; heading: number | null; at: string }> = {};
    for (const id of key ? key.split(",") : []) {
      const r = d.getRun(id);
      if (r?.last) seed[id] = r.last;
    }
    setPos((p) => ({ ...seed, ...Object.fromEntries(Object.entries(p).filter(([k, v]) => key.includes(k) && (!seed[k] || v.at > seed[k].at))) }));
  }, [key, d]);
  useEffect(() => {
    if (!key) return;
    const ids = new Set(key.split(","));
    const sb = browserClient();
    const ch = sb
      .channel(`rhk-vans-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "van_locations" }, (payload) => {
        const row = payload.new as { run_id: string; lat: number; lng: number; heading: number | null; recorded_at: string };
        if (ids.has(row.run_id)) setPos((p) => ({ ...p, [row.run_id]: { lat: row.lat, lng: row.lng, heading: row.heading, at: row.recorded_at } }));
      })
      .subscribe();
    return () => {
      sb.removeChannel(ch);
    };
  }, [key]);
  return pos;
}
