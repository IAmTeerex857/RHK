import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { APP, APP_ROLES, COOKIE_NAME, ROLE_APP, SUPABASE_KEY, SUPABASE_URL, VERIFIED_COOKIE, type Role } from "./env";

const OPEN = ["/sign-in", "/forgot-password", "/set-password", "/fee/", "/api/cron/", "/api/public/", "/manifest.webmanifest", "/icon", "/apple-icon", "/offline"];

/**
 * Runs before every page: refreshes the session cookie and sends anyone who isn't fully signed in
 * (password + emailed code, right role for this app) to the sign-in page.
 */
export async function rhkProxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const sb = createServerClient(SUPABASE_URL, SUPABASE_KEY, {
    cookieOptions: { name: COOKIE_NAME },
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        for (const { name, value } of list) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of list) response.cookies.set(name, value, options);
      },
    },
  });

  const { data } = await sb.auth.getClaims();
  const claims = data?.claims as Record<string, unknown> | undefined;
  const path = request.nextUrl.pathname;
  const open = OPEN.some((p) => path === p || path.startsWith(p));
  const role = (claims?.app_role as Role | null) ?? null;
  const codeOk = claims?.code_ok === true;
  const allowed = role ? APP_ROLES[APP].includes(role) : false;

  const go = (to: string, params: Record<string, string> = {}) => {
    const url = request.nextUrl.clone();
    url.pathname = to;
    url.search = "";
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    const r = NextResponse.redirect(url);
    for (const c of response.cookies.getAll()) r.cookies.set(c);
    return r;
  };

  if (open) {
    // A fully signed-in person on the sign-in page goes home.
    if (path === "/sign-in" && claims && codeOk && allowed) return go("/");
    return response;
  }

  if (!claims) return go("/sign-in", path === "/" ? {} : { next: path });

  if (!codeOk) {
    // A session that had passed the code step but ran past its time box: sign out fully.
    if (request.cookies.get(VERIFIED_COOKIE)) {
      await sb.auth.signOut({ scope: "local" });
      const r = go("/sign-in", { reason: "session-ended" });
      r.cookies.delete(VERIFIED_COOKIE);
      return r;
    }
    return go("/sign-in", { step: "code" });
  }

  if (!allowed) return go("/sign-in", { reason: "wrong-app", role: role ? ROLE_APP[role] : "" });
  return response;
}

export const proxyConfig = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|txt|webmanifest)$).*)"],
};
