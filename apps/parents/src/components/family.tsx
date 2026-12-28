"use client";

/*
 * The signed-in family: their children, today's rides and bills, built from the loaded data.
 * Parents only ever see their own stop, their own children, and the driver's name, photo and van.
 */

import { createContext, useContext, type ReactNode } from "react";
import { owed, type Child, type Driver, type Route, type RouteStop, type Run, type Van } from "@rhk/data";
import { useData } from "@rhk/data/context";

export type Progress = { run_id: string; stop_id: string; stops_before: number; stops_total: number; my_position: number };
export type HistoryRow = {
  date: string;
  slot: "am" | "pm";
  child_id: string;
  state: "waiting" | "on" | "off" | "absent" | "held";
  on_at: string | null;
  off_at: string | null;
  received_by: string;
  route_name: string;
};

const Extra = createContext<{ progress: Progress[]; history: HistoryRow[] }>({ progress: [], history: [] });

export function FamilyProvider({ progress, history, children }: { progress: Progress[]; history: HistoryRow[]; children: ReactNode }) {
  return <Extra.Provider value={{ progress, history }}>{children}</Extra.Provider>;
}

export type Ride = {
  run: Run;
  route: Route;
  driver?: Driver;
  van?: Van;
  kids: Child[];
  /** Our stop on this run: home or satellite stop (pickup in the morning, drop-off in the afternoon). */
  stop?: RouteStop;
  school?: RouteStop;
  /** Stops left before ours, or null once the van has no more reason to come to it. */
  stopsBefore: number | null;
  state: "waiting" | "on" | "off" | "absent" | "held" | "mixed";
};

export function useFamily() {
  const d = useData();
  const { progress, history } = useContext(Extra);
  const family = d.families.find((f) => f.guardians.some((g) => g.id === d.me.id)) ?? d.families[0];
  const kids = family ? d.childrenOf(family.id).filter((k) => k.status !== "ended") : [];
  const kidIds = new Set(kids.map((k) => k.id));
  const me = family?.guardians.find((g) => g.id === d.me.id);

  const rides: Ride[] = d.todayRuns
    .map((run): Ride | null => {
      const route = d.getRoute(run.routeId);
      if (!route) return null;
      const mine = run.children.filter((c) => kidIds.has(c.childId));
      if (!mine.length) return null;
      const stop = route.stops.find((s) => s.kind !== "school" && s.childIds.some((id) => kidIds.has(id)));
      const school = route.stops.find((s) => s.kind === "school" && s.childIds.some((id) => kidIds.has(id))) ?? route.stops.find((s) => s.kind === "school");
      const p = progress.find((x) => x.run_id === run.id && x.stop_id === stop?.id);
      const states = new Set(mine.map((c) => c.state));
      // The van still has to come to our stop: to pick someone up in the morning, or bring someone home.
      const coming = states.has("waiting") || (route.slot === "pm" && states.has("on"));
      return {
        run,
        route,
        driver: d.getDriver(run.driverId),
        van: d.getVan(route.vanId),
        kids: mine.map((c) => d.getChild(c.childId)).filter((c): c is Child => Boolean(c)),
        stop,
        school,
        stopsBefore: p && coming ? p.stops_before : null,
        state: states.size === 1 ? [...states][0] : "mixed",
      };
    })
    .filter((r): r is Ride => r !== null)
    .sort((a, b) => (a.route.slot === b.route.slot ? 0 : a.route.slot === "am" ? -1 : 1));

  /* The ride to show first: on the road now, else the next one today, else the last one. */
  const activeRide =
    rides.find((r) => r.run.status === "running" && r.run.children.some((c) => kidIds.has(c.childId) && (c.state === "on" || c.state === "held" || c.state === "waiting"))) ??
    rides.find((r) => r.run.status === "not_started") ??
    rides.at(-1);

  const bills = family ? d.invoicesOf(family.id) : [];
  const openBills = bills.filter((b) => b.status === "open" || b.status === "partial" || b.status === "overdue");
  const balance = openBills.reduce((n, b) => n + owed(b), 0);
  const conv = d.conversations.find((c) => c.familyId === family?.id);

  return { d, family, me, kids, rides, activeRide, bills, openBills, balance, conv, history };
}
