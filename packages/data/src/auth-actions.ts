"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@supabase/supabase-js";
import { hashCode, newCode, sessionIdOf } from "./codes";
import { codeEmail, sendEmail } from "./email";
import { APP, APP_LABEL, APP_ROLES, ROLE_APP, SUPABASE_KEY, SUPABASE_URL, VERIFIED_COOKIE, type AppKey, type Role } from "./env";
import { getSession, serverClient, serviceClient } from "./server";

export type AuthResult =
  | { ok: true; email?: string }
  | { ok: false; kind: "bad" | "locked" | "wrong-app" | "inactive" | "wrong" | "expired" | "throttled" | "error"; message: string; app?: AppKey };

const FAIL_WINDOW_MIN = 15;
const MAX_FAILS = 8;
const MAX_CODE_TRIES = 5;

const fail = (kind: Exclude<AuthResult, { ok: true }>["kind"], message: string, app?: AppKey): AuthResult => ({ ok: false, kind, message, app });

async function ip() {
  const h = await headers();
  return (h.get("x-forwarded-for") ?? "").split(",")[0].trim();
}

async function issueCode(userId: string, sessionId: string, email: string) {
  const svc = serviceClient();
  const code = newCode();
  await svc.from("auth_codes").update({ used_at: new Date().toISOString() }).eq("user_id", userId).is("used_at", null);
  const { error } = await svc.from("auth_codes").insert({ user_id: userId, session_id: sessionId, code_hash: hashCode(code, userId) });
  if (error) throw new Error(error.message);
  await sendEmail(codeEmail(email, code, APP_LABEL[APP]));
}

/** Step 1: email and password. On success a code is emailed and the session waits for it. */
export async function signInWithPassword(emailRaw: string, password: string): Promise<AuthResult> {
  const email = emailRaw.trim().toLowerCase();
  if (!email.includes("@") || !password) return fail("bad", "Enter your email and password.");
  const svc = serviceClient();
  const since = new Date(Date.now() - FAIL_WINDOW_MIN * 60_000).toISOString();
  const { count } = await svc.from("sign_in_attempts").select("id", { count: "exact", head: true }).ilike("email", email).eq("ok", false).gte("at", since);
  if ((count ?? 0) >= MAX_FAILS) return fail("locked", "Too many tries. Wait a few minutes, then try again.");

  const sb = await serverClient();
  const { data, error } = await sb.auth.signInWithPassword({ email, password });
  await svc.from("sign_in_attempts").insert({ email, ip: await ip(), ok: !error });
  if (error || !data.session) return fail("bad", "That email and password don't match. Check them and try again.");

  const { data: profile } = await svc.from("profiles").select("role, active").eq("id", data.user.id).single();
  if (!profile || !profile.active) {
    await sb.auth.signOut({ scope: "local" });
    return fail("inactive", "This account isn't active. Call the office.");
  }
  const role = profile.role as Role;
  if (!APP_ROLES[APP].includes(role)) {
    await sb.auth.signOut({ scope: "local" });
    return fail("wrong-app", "This account belongs to a different app.", ROLE_APP[role]);
  }

  try {
    await issueCode(data.user.id, sessionIdOf(data.session.access_token), email);
  } catch {
    return fail("error", "We couldn't send your code. Try again, or call the office.");
  }
  return { ok: true, email };
}

/** Step 2: the emailed code. Marks this session verified and refreshes the token so its claims say so. */
export async function verifySignInCode(codeRaw: string): Promise<AuthResult> {
  const code = codeRaw.replace(/\D/g, "");
  const sb = await serverClient();
  const s = await getSession(sb);
  if (!s) return fail("expired", "Your sign-in timed out. Start again.");
  const svc = serviceClient();
  const { data: row } = await svc
    .from("auth_codes")
    .select("id, code_hash, attempts, expires_at, used_at")
    .eq("user_id", s.userId)
    .eq("session_id", s.sessionId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!row || row.used_at) return fail("expired", "This code has expired. Send a new one below.");
  if (new Date(row.expires_at).getTime() < Date.now()) return fail("expired", "This code has expired. Send a new one below.");
  if (row.attempts >= MAX_CODE_TRIES) return fail("locked", "Too many wrong codes. Send a new one below.");
  if (hashCode(code, s.userId) !== row.code_hash) {
    await svc.from("auth_codes").update({ attempts: row.attempts + 1 }).eq("id", row.id);
    return fail("wrong", "That code isn't right. Check the latest email and try again.");
  }

  await svc.from("auth_codes").update({ used_at: new Date().toISOString() }).eq("id", row.id);
  await svc.from("verified_sessions").upsert({ session_id: s.sessionId, user_id: s.userId, verified_at: new Date().toISOString() });
  await svc.from("profiles").update({ last_active_at: new Date().toISOString() }).eq("id", s.userId);
  const { error } = await sb.auth.refreshSession();
  if (error) return fail("error", "Something went wrong. Sign in again.");
  (await cookies()).set(VERIFIED_COOKIE, "1", { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 31 });
  return { ok: true };
}

/** A fresh code for the session waiting at the code step. */
export async function resendSignInCode(): Promise<AuthResult> {
  const sb = await serverClient();
  const s = await getSession(sb);
  if (!s) return fail("expired", "Your sign-in timed out. Start again.");
  const svc = serviceClient();
  const { data: last } = await svc.from("auth_codes").select("created_at").eq("user_id", s.userId).order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (last && Date.now() - new Date(last.created_at).getTime() < 25_000) return fail("throttled", "Wait a few seconds before sending another code.");
  try {
    await issueCode(s.userId, s.sessionId, s.email);
  } catch {
    return fail("error", "We couldn't send your code. Try again, or call the office.");
  }
  return { ok: true, email: s.email };
}

/** Who is waiting at the code step (for the sign-in page after a reload). */
export async function pendingSignIn(): Promise<{ email: string } | null> {
  const s = await getSession();
  return s && !s.codeOk ? { email: s.email } : null;
}

export async function signOut(reason: "signed-out" | "session-ended" = "signed-out") {
  const sb = await serverClient();
  await sb.auth.signOut({ scope: "local" });
  (await cookies()).delete(VERIFIED_COOKIE);
  redirect(`/sign-in?reason=${reason}`);
}

/** From the emailed link: set a password, then the person is signed in (the link proves the email). */
export async function setPasswordWithToken(tokenHash: string, password: string): Promise<AuthResult> {
  if (password.length < 8) return fail("bad", "Use at least 8 characters.");
  const sb = await serverClient();
  const { data, error } = await sb.auth.verifyOtp({ type: "recovery", token_hash: tokenHash });
  if (error || !data.session || !data.user) return fail("expired", "This link has expired or was already used. Ask the office for a new one.");
  const svc = serviceClient();
  const { data: profile } = await svc.from("profiles").select("role, active").eq("id", data.user.id).single();
  if (!profile?.active) {
    await sb.auth.signOut({ scope: "local" });
    return fail("inactive", "This account isn't active. Call the office.");
  }
  const { error: upd } = await sb.auth.updateUser({ password });
  if (upd) return fail("bad", upd.message.includes("different") ? "Choose a password you haven't used before." : "That password can't be used. Try a longer one.");
  await svc.from("verified_sessions").upsert({ session_id: sessionIdOf(data.session.access_token), user_id: data.user.id });
  await svc.from("profiles").update({ password_set_at: new Date().toISOString(), last_active_at: new Date().toISOString() }).eq("id", data.user.id);
  await sb.auth.refreshSession();
  (await cookies()).set(VERIFIED_COOKIE, "1", { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 31 });
  const role = profile.role as Role;
  return APP_ROLES[APP].includes(role) ? { ok: true } : fail("wrong-app", "Your account is set up. It belongs to a different app.", ROLE_APP[role]);
}

/** While signed in: current password, then a new one. */
export async function changePassword(current: string, next: string): Promise<AuthResult> {
  if (next.length < 8) return fail("bad", "Use at least 8 characters.");
  const sb = await serverClient();
  const s = await getSession(sb);
  if (!s?.codeOk) return fail("expired", "Please sign in again.");
  // Check the current password on a throwaway client so this session isn't replaced.
  const probe = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error: bad } = await probe.auth.signInWithPassword({ email: s.email, password: current });
  if (bad) return fail("wrong", "Your current password isn't right.");
  await probe.auth.signOut({ scope: "local" });
  const { error } = await sb.auth.updateUser({ password: next });
  if (error) return fail("bad", error.message.includes("different") ? "Choose a password you haven't used before." : "That password can't be used. Try a longer one.");
  return { ok: true };
}
