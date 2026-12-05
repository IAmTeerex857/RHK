/* The contact form: shows up in the office app, and is emailed to the office when an address is set. */

import { contactEmail, sendEmail } from "@rhk/data/email";
import { clean, db, emailOk, fail, phoneOk } from "@/lib/backend";

export async function POST(request: Request) {
  let b: Record<string, unknown>;
  try {
    b = await request.json();
  } catch {
    return fail("We couldn't read the form. Try again.");
  }
  if (clean(b.company)) return Response.json({ ok: true }); // filled in by bots only

  const name = clean(b.name, 120);
  const email = clean(b.email).toLowerCase();
  const phone = clean(b.phone, 40);
  const topic = clean(b.topic, 60);
  const message = clean(b.message, 4000);
  if (!name || !message) return fail("Tell us your name and your question.");
  if (!(email && emailOk(email)) && !phoneOk(phone)) return fail("Give us a phone number or an email so we can reply.");

  try {
    const sb = db();
    const since = new Date(Date.now() - 600_000).toISOString();
    const { count } = await sb.from("notifications").select("id", { count: "exact", head: true }).like("title", "Website message%").gte("created_at", since);
    if ((count ?? 0) >= 60) return fail("Too many messages right now. Call the office instead.", 429);

    const { data: office } = await sb.from("profiles").select("id").in("role", ["owner", "staff"]).eq("active", true);
    const reply = [email, phone].filter(Boolean).join(" · ");
    await sb.from("notifications").insert(
      (office ?? []).map((p) => ({
        profile_id: p.id,
        title: `Website message from ${name}`,
        body: `${topic ? `${topic}: ` : ""}${message.slice(0, 400)}${reply ? ` (${reply})` : ""}`,
        tone: "info",
        href: "",
      })),
    );

    const { data: s } = await sb.from("settings").select("office_email").eq("id", 1).single();
    if (s?.office_email) {
      try {
        const mail = contactEmail(s.office_email, { name, email, phone }, topic ? `${topic}\n\n${message}` : message);
        await sendEmail(email ? mail : { ...mail, replyTo: undefined });
      } catch {
        // The office still sees it in the app.
      }
    }
    return Response.json({ ok: true });
  } catch {
    return fail("We couldn't send your message. Try again, or call the office.", 500);
  }
}
