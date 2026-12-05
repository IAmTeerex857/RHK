/* Office helpers shared by the admin screens (client-safe). */

import type { Family, Invoice, Route } from "./types";

/** What a family owes right now: open, part-paid and overdue bills. */
export function balanceOf(familyId: string, invoices: Invoice[]) {
  return invoices.filter((i) => i.familyId === familyId && (i.status === "open" || i.status === "partial" || i.status === "overdue")).reduce((s, i) => s + Math.max(0, i.total - i.paid), 0);
}

export const owed = (i: Invoice) => Math.max(0, i.total - i.paid);

/** Route colour token by route number (1 to 4 repeat). */
export const routeTone = (r: Pick<Route, "number"> | null | undefined) => `var(--color-route-${((((r?.number ?? 1) - 1) % 4) + 4) % 4 + 1})`;

export const primaryGuardian = (f: Family | undefined) => f?.guardians.find((g) => g.isPrimary) ?? f?.guardians[0];
