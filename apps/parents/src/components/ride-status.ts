/* Plain-language status for a family's ride, shared by Home and Live. */

import { fmtClock, fmtTime, joinNames } from "@rhk/data";
import type { Ride } from "./family";

export type RideTone = "good" | "info" | "warn" | "bad" | "neutral";

export function childState(ride: Ride, childId: string) {
  return ride.run.children.find((c) => c.childId === childId);
}

/** Headline for a ride: what's happening, in the family's words. */
export function rideStatus(ride: Ride): { label: string; tone: RideTone; detail: string } {
  const names = joinNames(ride.kids.map((k) => k.first));
  const am = ride.route.slot === "am";
  const states = ride.kids.map((k) => childState(ride, k.id)?.state ?? "waiting");
  const allAbsent = states.every((s) => s === "absent");
  const delivered = states.every((s) => s === "off" || s === "absent");
  const onBoard = states.some((s) => s === "on" || s === "held");
  const held = states.some((s) => s === "held");
  const usual = ride.stop?.time ? fmtClock(ride.stop.time) : null;

  if (allAbsent) return { label: "Not riding", tone: "neutral", detail: `${names} ${ride.kids.length > 1 ? "aren't" : "isn't"} riding ${am ? "this morning" : "this afternoon"}.` };
  if (held) return { label: "The office is calling you", tone: "bad", detail: "No approved adult was there at drop-off, so the driver kept them on the van. The office will call you." };
  if (delivered) {
    const last = ride.run.children.filter((c) => ride.kids.some((k) => k.id === c.childId) && c.state === "off").sort((a, b) => (a.at ?? "").localeCompare(b.at ?? "")).at(-1);
    return {
      label: am ? "At school" : "Home",
      tone: "good",
      detail: am ? `Dropped at ${ride.school?.label ?? "school"} at ${fmtTime(last?.at)}.` : `Dropped off at ${fmtTime(last?.at)}${receivedBy(last?.receivedBy, false) ? ` with ${receivedBy(last?.receivedBy, false)}` : ""}.`,
    };
  }
  if (ride.run.status === "not_started") {
    return {
      label: am ? "Morning pickup" : "Afternoon ride",
      tone: "neutral",
      detail: am ? `The van usually reaches you around ${usual ?? "the usual time"}.` : `Pickup at ${ride.school?.label ?? "school"}${usual ? `, home around ${usual}` : ""}.`,
    };
  }
  if (onBoard) {
    const lateNote = ride.run.lateMinutes > 0 ? ` Running about ${ride.run.lateMinutes} minutes late.` : "";
    return { label: am ? "On the way to school" : "On the way home", tone: "info", detail: `${names} ${ride.kids.length > 1 ? "are" : "is"} on the van.${lateNote}` };
  }
  return {
    label: am ? "On the way to you" : "On the way to school",
    tone: "info",
    detail: `${am ? "The van is on its way to your stop." : "The van is heading to school for pickup."}${ride.run.lateMinutes > 0 ? ` Running about ${ride.run.lateMinutes} minutes late.` : ""}`,
  };
}

/** The driver's "no adult needed" drop-off, stored as "No adult needed (office OK)". */
const isAlone = (by: string | null | undefined) => by === "alone" || Boolean(by?.startsWith("No adult needed"));

/**
 * Who took the child at drop-off, as the driver recorded it: "Name · Relationship", "alone" when the
 * office OK'd drop-off with no adult (see isAlone), or "School" in the morning.
 */
export function receivedBy(by: string | null | undefined, full = true) {
  if (!by || by === "School") return null;
  if (isAlone(by)) return full ? "no adult needed" : null;
  return full ? by : by.split(" · ")[0].split(" ")[0];
}

/** One line for a drop-off: who received the children, or that no adult was needed. */
export function handOffNote(raw: (string | null | undefined)[]) {
  const names = [...new Set(raw.map((x) => receivedBy(x)).filter((x): x is string => Boolean(x) && x !== "no adult needed"))];
  const alone = raw.some((x) => isAlone(x));
  if (names.length) return `Received by ${joinNames(names)}`;
  return alone ? "Dropped off, no adult needed" : null;
}

export const stopsLabel = (n: number | null) => (n === null ? null : n === 0 ? "You're next" : n === 1 ? "1 stop before you" : `${n} stops before you`);
