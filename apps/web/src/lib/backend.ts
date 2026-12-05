/*
 * The website's only link to the backend: two form handlers. Server-only. Uses the secret key, so
 * every value is checked and trimmed here before it is stored.
 */

import { createClient } from "@supabase/supabase-js";

export function db() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!url || !secret) throw new Error("The website isn't connected to the office yet.");
  return createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });
}

export const clean = (v: unknown, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : "");
export const emailOk = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);
export const phoneOk = (v: string) => v.replace(/\D/g, "").length >= 10;

export const fail = (message: string, status = 400) => Response.json({ ok: false, message }, { status });
