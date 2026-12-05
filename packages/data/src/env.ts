/* Environment, read once. NEXT_PUBLIC_* values are inlined at build time. */

export type AppKey = "admin" | "driver" | "parents";
export type Role = "owner" | "staff" | "driver" | "parent";

export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
export const SUPABASE_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "";

/** Which portal this build is. Set in each app's next.config.ts. */
export const APP = (process.env.NEXT_PUBLIC_RHK_APP ?? "parents") as AppKey;

export const APP_ROLES: Record<AppKey, Role[]> = {
  admin: ["owner", "staff"],
  driver: ["driver"],
  parents: ["parent"],
};

export const ROLE_APP: Record<Role, AppKey> = { owner: "admin", staff: "admin", driver: "driver", parent: "parents" };

export const APP_URL: Record<AppKey, string> = {
  admin: process.env.NEXT_PUBLIC_ADMIN_URL ?? "https://rhk-admin.vercel.app",
  driver: process.env.NEXT_PUBLIC_DRIVER_URL ?? "https://rhk-driver.vercel.app",
  parents: process.env.NEXT_PUBLIC_PARENTS_URL ?? "https://rhk-parents.vercel.app",
};

export const APP_LABEL: Record<AppKey, "Office" | "Driver" | "Parents"> = { admin: "Office", driver: "Driver", parents: "Parents" };

/** Separate cookies per portal, so the three apps never share a session (localhost shares cookies across ports). */
export const COOKIE_NAME = `sb-rhk-${APP}`;
export const VERIFIED_COOKIE = `rhk-${APP}-v`;
