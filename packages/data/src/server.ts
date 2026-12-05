import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { APP, COOKIE_NAME, SUPABASE_KEY, SUPABASE_URL, type Role } from "./env";

/** Supabase as the signed-in person. Row-level security applies. */
export async function serverClient(): Promise<SupabaseClient> {
  const store = await cookies();
  return createServerClient(SUPABASE_URL, SUPABASE_KEY, {
    cookieOptions: { name: COOKIE_NAME },
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          for (const { name, value, options } of list) store.set(name, value, options);
        } catch {
          // Called from a Server Component: the proxy refreshes the session instead.
        }
      },
    },
  });
}

/** Supabase with the secret key. Bypasses row-level security: server-only, after checking who is asking. */
export function serviceClient(): SupabaseClient {
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!secret) throw new Error("SUPABASE_SECRET_KEY is not set");
  return createClient(SUPABASE_URL, secret, { auth: { persistSession: false, autoRefreshToken: false } });
}

export type Session = { userId: string; email: string; role: Role | null; codeOk: boolean; sessionId: string };

/** The verified claims of the current session, or null when signed out. */
export async function getSession(sb?: SupabaseClient): Promise<Session | null> {
  const client = sb ?? (await serverClient());
  const { data } = await client.auth.getClaims();
  const c = data?.claims as Record<string, unknown> | undefined;
  if (!c?.sub) return null;
  return {
    userId: String(c.sub),
    email: String(c.email ?? ""),
    role: (c.app_role as Role | null) ?? null,
    codeOk: c.code_ok === true,
    sessionId: String(c.session_id ?? ""),
  };
}

/** For server actions: the signed-in, code-verified person, or an error thrown. */
export async function requireSession(roles?: Role[]) {
  const sb = await serverClient();
  const s = await getSession(sb);
  if (!s || !s.codeOk || !s.role) throw new Error("Please sign in again.");
  if (roles && !roles.includes(s.role)) throw new Error("You don't have access to this.");
  return { sb, session: s, app: APP };
}
