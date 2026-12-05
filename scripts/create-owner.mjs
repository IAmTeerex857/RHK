// Creates the first owner account (there is no screen for that: owners invite everyone else).
// Usage: node scripts/create-owner.mjs "Full Name" email@example.com
// Reads NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY from the environment; prints a set-password link
// for the admin app, which you open (or email) to choose the password.
import { createRequire } from "node:module";
const require = createRequire(new URL("../packages/data/package.json", import.meta.url));
const { createClient } = require("@supabase/supabase-js");

const [name, emailRaw] = process.argv.slice(2);
const email = (emailRaw ?? "").trim().toLowerCase();
if (!name || !email.includes("@")) {
  console.error('Usage: node scripts/create-owner.mjs "Full Name" email@example.com');
  process.exit(1);
}
const adminUrl = process.env.NEXT_PUBLIC_ADMIN_URL ?? "https://rhk-admin.vercel.app";
const svc = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });

let { data: existing } = await svc.from("profiles").select("id, role").ilike("email", email).maybeSingle();
let id = existing?.id;
if (!id) {
  const { data, error } = await svc.auth.admin.createUser({ email, email_confirm: true, user_metadata: { name } });
  if (error) throw error;
  id = data.user.id;
  const { error: pe } = await svc.from("profiles").insert({ id, role: "owner", name, email });
  if (pe) throw pe;
  console.log(`Created owner ${name} <${email}>`);
} else if (existing.role !== "owner") {
  console.error(`${email} already has a ${existing.role} account.`);
  process.exit(1);
}
const { data: link, error } = await svc.auth.admin.generateLink({ type: "recovery", email });
if (error) throw error;
console.log(`Set-password link: ${adminUrl}/set-password?token=${encodeURIComponent(link.properties.hashed_token)}`);
