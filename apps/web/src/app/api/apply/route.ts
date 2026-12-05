/* Saves an application for the office and emails the parent a receipt. Submitting is free. */

import { applicationReceivedEmail, sendEmail } from "@rhk/data/email";
import { clean, db, emailOk, fail, phoneOk } from "@/lib/backend";

const DAY = { Monday: "mon", Tuesday: "tue", Wednesday: "wed", Thursday: "thu", Friday: "fri" } as const;
const days = (v: unknown) => (Array.isArray(v) ? [...new Set(v.map((d) => DAY[d as keyof typeof DAY]).filter(Boolean))] : []);

export async function POST(request: Request) {
  let b: Record<string, Record<string, unknown>>;
  try {
    b = await request.json();
  } catch {
    return fail("We couldn't read the form. Try again.");
  }
  if (clean(b.trap?.company)) return Response.json({ ok: true, ref: "" }); // filled in by bots only

  const parent = b.parent ?? {};
  const child = b.child ?? {};
  const em = b.emergency ?? {};
  const sig = b.signature ?? {};
  const am = days(b.service?.before);
  const pm = days(b.service?.after);
  const a = {
    parent_name: clean(parent.name),
    parent_email: clean(parent.email).toLowerCase(),
    parent_phone: clean(parent.phone, 40),
    address: clean(parent.address, 300),
    child_name: clean(child.name),
    child_age: Number.parseInt(clean(child.age, 3), 10) || null,
    child_grade: clean(child.grade, 40),
    school_name: clean(child.school),
    school_address: clean(child.schoolAddress, 300),
    teacher: clean(child.teacher),
    start_date: /^\d{4}-\d{2}-\d{2}$/.test(clean(child.startDate, 10)) ? clean(child.startDate, 10) : null,
    am_days: am,
    pm_days: pm,
    emergency: { name: clean(em.name), phone: clean(em.phone, 40), email: clean(em.email).toLowerCase(), address: clean(em.address, 300) },
    medical: clean(em.medical, 2000),
    signature_image: typeof sig.image === "string" && sig.image.startsWith("data:image/") && sig.image.length < 400_000 ? sig.image : "",
    signature_name: clean(sig.typedName),
  };

  if (!am.length && !pm.length) return fail("Choose at least one day before or after school.");
  if (!a.parent_name || !emailOk(a.parent_email) || !phoneOk(a.parent_phone) || !a.address) return fail("Check your name, email, phone and address.");
  if (!a.child_name || !a.school_name) return fail("Check your child's name and school.");
  if (!a.emergency.name || !phoneOk(a.emergency.phone)) return fail("Check the emergency contact.");
  if (!a.signature_image || !a.signature_name) return fail("Please sign the application.");

  try {
    const sb = db();
    const since = new Date(Date.now() - 86_400_000).toISOString();
    const { count } = await sb.from("applications").select("id", { count: "exact", head: true }).eq("parent_email", a.parent_email).gte("submitted_at", since);
    if ((count ?? 0) >= 6) return fail("We've already had several applications from this email today. Call the office and they'll help.", 429);

    const { data: school } = await sb.from("schools").select("id").ilike("name", a.school_name).maybeSingle();
    const { data, error } = await sb.from("applications").insert({ ...a, school_id: school?.id ?? null }).select("ref").single();
    if (error || !data) return fail("We couldn't send your application. Try again, or call the office.", 500);

    try {
      await sendEmail(applicationReceivedEmail(a.parent_email, a.parent_name, a.child_name.split(" ")[0]));
    } catch {
      // The application is saved and the office has been told; a missed receipt email isn't worth failing over.
    }
    return Response.json({ ok: true, ref: data.ref });
  } catch {
    return fail("We couldn't send your application. Try again, or call the office.", 500);
  }
}
