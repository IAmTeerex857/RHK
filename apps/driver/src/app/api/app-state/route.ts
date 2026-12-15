/*
 * The driver app posts here with navigator.sendBeacon when it goes to the background during a run.
 * A beacon is the one request a phone still sends while a page is being hidden or closed.
 */

import { serverClient } from "@rhk/data/server";

export async function POST(req: Request) {
  const b = (await req.json().catch(() => null)) as { run?: string; open?: boolean; reason?: string } | null;
  if (!b?.run || !/^[0-9a-f-]{36}$/i.test(b.run)) return new Response(null, { status: 400 });
  const sb = await serverClient();
  await sb.rpc("run_app_state", { p_run: b.run, p_open: Boolean(b.open), p_reason: b.reason === "directions" ? "directions" : null });
  return new Response(null, { status: 204 });
}
