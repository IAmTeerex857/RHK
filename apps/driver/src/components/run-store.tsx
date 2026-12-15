"use client";

/*
 * The driver's run for right now, read from the database (today's runs for this driver) and changed
 * through the run_* database functions. Every tap is saved and reaches the office and parents live.
 * While a run is on the road the phone's location is sent every ~10 seconds and the screen is kept awake.
 */

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { fmtTime, type Child, type Route, type RouteStop, type Run, type Van } from "@rhk/data";
import { useData } from "@rhk/data/context";
import { rpc } from "@rhk/data/actions";
import { toast } from "@rhk/ui/components/toast";

export type ChildState = "waiting" | "on" | "off" | "absent" | "held";
export type ChildRec = { state: ChildState; at?: string; by?: string };
export type Phase = "none" | "pre" | "live" | "closing" | "closed";
export type LogEntry = { at: string; text: string; tone?: "good" | "warn" | "bad" | "info" };

type Action =
  | { type: "clockIn" }
  | { type: "pretrip"; items: Record<string, boolean>; passed: boolean; odo: number | null; fuel: number | null; notes: string }
  | { type: "start" }
  | { type: "arrive" }
  | { type: "board"; id: string }
  | { type: "absent"; id: string }
  | { type: "handOff"; id: string; by: string }
  | { type: "hold"; id: string }
  | { type: "undo"; id: string }
  | { type: "depart" }
  | { type: "late"; minutes: number; reason: string }
  | { type: "clockOut"; odo: number | null };

export const stopName = (s: RouteStop) => s.label;

/** Children handled at a stop: picked up at school, dropped at homes and satellite stops (or the reverse in the morning). */
export const kidsAt = (stop: RouteStop, riding: Set<string>) => stop.childIds.filter((id) => riding.has(id));

/** Is this stop a pickup? Afternoon: the school. Morning: every stop except the school. */
export const isPickup = (route: Route, stop: RouteStop) => (route.slot === "pm" ? stop.kind === "school" : stop.kind !== "school");

/** A run for today, picked in this order: on the road, clocked in, next to start, last finished. */
function pickRun(runs: Run[], routeOf: (id: string) => Route | undefined) {
  const order = (r: Run) => (routeOf(r.routeId)?.slot === "am" ? 0 : 1);
  const sorted = [...runs].sort((a, b) => order(a) - order(b));
  return (
    sorted.find((r) => r.status === "running") ??
    sorted.find((r) => r.status === "not_started" && r.clockIn) ??
    sorted.find((r) => r.status === "not_started") ??
    [...sorted].reverse().find((r) => r.status === "done")
  );
}

type Store = {
  run?: Run;
  route?: Route;
  van?: Van;
  runs: Run[];
  phase: Phase;
  current: number;
  stop?: RouteStop;
  stopIndex: number;
  arrivedAt?: number;
  stopsDone: Record<string, string>;
  kids: Record<string, ChildRec>;
  riding: Set<string>;
  onBoard: string[];
  log: LogEntry[];
  late?: { minutes: number; reason: string };
  odoStart?: number | null;
  fuel?: number | null;
  progress: number;
  pending: boolean;
  dispatch: (a: Action) => Promise<boolean>;
  child: (id: string) => Child | undefined;
};

const Ctx = createContext<Store | null>(null);

export function RunProvider({ children }: { children: ReactNode }) {
  const d = useData();
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [, start] = useTransition();
  const runs = d.todayRuns.filter((r) => r.driverId === d.me.id);
  const run = pickRun(runs, d.getRoute);
  const route = d.getRoute(run?.routeId);
  const van = d.getVan(route?.vanId);

  const value = useMemo<Store>(() => {
    const stops = route?.stops ?? [];
    const doneMap = Object.fromEntries((run?.stops ?? []).filter((s) => s.doneAt).map((s) => [s.stopId, fmtTime(s.doneAt)]));
    const current = stops.findIndex((s) => !doneMap[s.id]);
    const idx = current === -1 ? stops.length : current;
    const stop = stops[idx];
    const arrived = stop ? run?.stops.find((s) => s.stopId === stop.id)?.arrivedAt : null;
    const kids: Record<string, ChildRec> = Object.fromEntries((run?.children ?? []).map((c) => [c.childId, { state: c.state, at: c.at ? fmtTime(c.at) : undefined, by: c.receivedBy || undefined }]));
    const riding = new Set((run?.children ?? []).map((c) => c.childId));
    const onBoard = Object.entries(kids)
      .filter(([, k]) => k.state === "on" || k.state === "held")
      .map(([id]) => id);
    const lastCheck = d.checks.find((c) => c.runId === run?.id);
    const phase: Phase = !run ? "none" : run.status === "not_started" ? "pre" : run.status === "done" ? "closed" : idx >= stops.length ? "closing" : "live";
    const log: LogEntry[] = [...(run?.events ?? [])].reverse().map((e) => ({ at: fmtTime(e.at), text: e.text, tone: e.tone as LogEntry["tone"] }));

    const call = async (name: string, args: Record<string, unknown>) => {
      const r = await rpc(name, args);
      if (!r.ok) toast("That didn't save", { body: r.message, tone: "bad" });
      return r.ok;
    };

    const dispatch = async (a: Action): Promise<boolean> => {
      if (!run) return false;
      setPending(true);
      let ok = true;
      try {
        switch (a.type) {
          case "clockIn": {
            const pos = await position();
            ok = await call("run_clock_in", { p_run: run.id, p_lat: pos?.lat ?? null, p_lng: pos?.lng ?? null });
            break;
          }
          case "pretrip":
            ok = await call("run_pretrip", { p_run: run.id, p_items: a.items, p_passed: a.passed, p_odometer: a.odo, p_fuel_level: a.fuel, p_notes: a.notes });
            break;
          case "start":
            ok = await call("run_start", { p_run: run.id });
            break;
          case "arrive":
            if (stop) ok = await call("run_arrive", { p_run: run.id, p_stop: stop.id });
            break;
          case "board":
            ok = await call("run_child", { p_run: run.id, p_child: a.id, p_state: "on" });
            break;
          case "absent":
            ok = await call("run_child", { p_run: run.id, p_child: a.id, p_state: "absent" });
            break;
          case "handOff":
            ok = await call("run_child", { p_run: run.id, p_child: a.id, p_state: "off", p_by: a.by });
            break;
          case "hold":
            ok = await call("run_child", { p_run: run.id, p_child: a.id, p_state: "held" });
            break;
          case "undo": {
            const back = stop && route && isPickup(route, stop) ? "waiting" : "on";
            ok = await call("run_child", { p_run: run.id, p_child: a.id, p_state: back });
            break;
          }
          case "depart":
            if (stop) ok = await call("run_depart", { p_run: run.id, p_stop: stop.id });
            break;
          case "late":
            ok = await call("run_late", { p_run: run.id, p_minutes: a.minutes, p_note: a.reason });
            break;
          case "clockOut":
            ok = await call("run_finish", { p_run: run.id, p_rows: {}, p_end_miles: a.odo });
            break;
        }
      } finally {
        setPending(false);
        start(() => router.refresh());
      }
      return ok;
    };

    return {
      run,
      route,
      van,
      runs,
      phase,
      current: idx,
      stop,
      stopIndex: idx,
      arrivedAt: arrived ? new Date(arrived).getTime() : undefined,
      stopsDone: doneMap,
      kids,
      riding,
      onBoard,
      log,
      late: run && run.lateMinutes > 0 ? { minutes: run.lateMinutes, reason: run.lateNote } : undefined,
      odoStart: run?.startMiles ?? lastCheck?.odometer ?? null,
      fuel: lastCheck?.fuelLevel ?? van?.fuelLevel ?? null,
      progress: stops.length ? Object.keys(doneMap).length / stops.length : 0,
      pending,
      dispatch,
      child: d.getChild,
    };
  }, [run, route, van, runs, d, pending, router]);

  return (
    <Ctx.Provider value={value}>
      <LocationSender runId={value.phase === "live" || value.phase === "closing" ? run?.id : undefined} />
      {children}
    </Ctx.Provider>
  );
}

export function useRun() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useRun must be used inside <RunProvider>");
  return v;
}

/* ---------------------------------------------------------------- location + wake lock */

function position(): Promise<{ lat: number; lng: number } | null> {
  return new Promise((resolve) => {
    if (!("geolocation" in navigator)) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 30000 },
    );
  });
}

let directionsAt = 0;
/** Call when the driver opens directions in another app, so the office alert says so. */
export function markDirections() {
  directionsAt = Date.now();
}

/** While a run is live: send the phone's position every ~10 s, keep the screen on, and tell the office if the app is left. */
function LocationSender({ runId }: { runId?: string }) {
  const last = useRef(0);
  const [denied, setDenied] = useState(false);
  const send = useCallback(
    (p: GeolocationPosition) => {
      if (!runId) return;
      const now = Date.now();
      if (now - last.current < 10_000) return;
      last.current = now;
      void rpc("run_location", {
        p_run: runId,
        p_lat: p.coords.latitude,
        p_lng: p.coords.longitude,
        p_heading: p.coords.heading ?? null,
        p_speed: p.coords.speed ?? null,
        p_accuracy: p.coords.accuracy ?? null,
      });
    },
    [runId],
  );

  useEffect(() => {
    if (!runId || !("geolocation" in navigator)) return;
    const id = navigator.geolocation.watchPosition(send, (e) => e.code === e.PERMISSION_DENIED && setDenied(true), { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 });
    let lock: { release: () => Promise<void> } | null = null;
    const wake = async () => {
      try {
        lock = await (navigator as unknown as { wakeLock?: { request: (t: string) => Promise<{ release: () => Promise<void> }> } }).wakeLock?.request("screen") ?? null;
      } catch {
        lock = null;
      }
    };
    void wake();
    // The office is alerted if the app stays in the background (closed, another app, phone locked).
    // A beacon still gets out while the page is being hidden; a normal request may not.
    const left = () => {
      const reason = Date.now() - directionsAt < 10_000 ? "directions" : "";
      navigator.sendBeacon?.("/api/app-state", new Blob([JSON.stringify({ run: runId, open: false, reason })], { type: "application/json" }));
    };
    const back = () => void rpc("run_app_state", { p_run: runId, p_open: true });
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void wake();
        back();
      } else left();
    };
    back();
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", left);
    return () => {
      navigator.geolocation.clearWatch(id);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", left);
      void lock?.release();
    };
  }, [runId, send]);

  if (!runId || !denied) return null;
  return (
    <div role="alert" className="fixed inset-x-3 top-3 z-50 rounded-2xl border border-[color-mix(in_oklab,var(--color-bad)_30%,transparent)] bg-coral-soft px-4 py-3 text-[14px] text-ink shadow-float">
      <span className="font-medium">Location is off.</span> Parents and the office can&apos;t see the van. Turn on location for this app in your phone&apos;s settings.
    </div>
  );
}

/** Seconds left on the wait at the current stop (null before arrival). */
export function useWait(arrivedAt?: number, limit = 300) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!arrivedAt) return;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [arrivedAt]);
  if (!arrivedAt) return null;
  const elapsed = Math.max(0, Math.floor((now - arrivedAt) / 1000));
  return Math.max(0, limit - elapsed);
}

export const mmss = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;

/** Is every child at this stop dealt with? */
export function stopResolved(s: Store, stop: RouteStop) {
  if (!s.route) return true;
  const pickup = isPickup(s.route, stop);
  return kidsAt(stop, s.riding).every((id) => {
    const k = s.kids[id]?.state;
    return pickup ? k === "on" || k === "absent" : k === "off" || k === "held" || k === "absent";
  });
}
