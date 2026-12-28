/*
 * App email, sent through Resend from the business domain. Replies go to the office email saved in
 * admin settings. Server-only.
 */

import { serviceClient } from "./server";

const API = "https://api.resend.com/emails";
const FROM = "Rush Hour Kids <hello@rushhourkidstransportation.com>";
const OFFICE_PHONE = "(404) 427-6780";
const OFFICE_TEL = "tel:+14044276780";
const ADDRESS = "3379 GA-5 Ste h, Douglasville, GA 30135";
const LOGO = `${process.env.NEXT_PUBLIC_PARENTS_URL ?? "https://rhk-parents.vercel.app"}/email-logo.png`;

export type Email = { to: string | string[]; subject: string; text: string; html: string; replyTo?: string };

let office: { email: string; until: number } | null = null;

/** The office email from settings, kept for a minute so a batch of bills doesn't ask each time. */
async function officeEmail(): Promise<string> {
  if (office && office.until > Date.now()) return office.email;
  try {
    const { data } = await serviceClient().from("settings").select("office_email").eq("id", 1).single();
    office = { email: String(data?.office_email ?? "").trim(), until: Date.now() + 60_000 };
    return office.email;
  } catch {
    return ""; // Still send: a missing reply address must not stop a sign-in code.
  }
}

async function deliver(mail: Email) {
  const key = process.env.RESEND_API_KEY;
  if (!key) throw new Error("Email is not set up (RESEND_API_KEY missing).");
  const replyTo = mail.replyTo || (await officeEmail());
  const body = JSON.stringify({
    from: FROM,
    to: Array.isArray(mail.to) ? mail.to : [mail.to],
    subject: mail.subject,
    text: mail.text,
    html: mail.html,
    ...(replyTo ? { reply_to: replyTo } : {}),
  });
  // Resend limits sends per second: bills and announcements go out in a loop, so wait and try again.
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(API, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body,
      cache: "no-store",
    });
    if (res.ok) return;
    const why = (await res.text()).slice(0, 200);
    if (res.status !== 429 || attempt === 4 || why.includes("quota")) throw new Error(`Email failed (${res.status}): ${why}`);
    await new Promise((r) => setTimeout(r, 1000 * Math.min(5, Number(res.headers.get("retry-after")) || attempt)));
  }
}

export async function sendEmail(mail: Email) {
  await deliver(mail);
}

/* ------------------------------------------------------------------ layout */
/*
 * The brand in email: white card on the warm grey canvas, ink type, the yellow Road R, and a strip of
 * road with the dashed yellow centre line across the top of the card. Tables and inline styles only,
 * so Gmail, Outlook and Apple Mail all draw it the same. Light only.
 */

const C = {
  canvas: "#f3f3f1",
  card: "#ffffff",
  raised: "#f5f5f3",
  line: "#e6e5e9",
  ink: "#1d1a2f",
  soft: "#4a4660",
  muted: "#6b6780",
  bus: "#ffc629",
  dash: "#ffe38a",
  good: "#12a150",
  bad: "#e0453a",
};
const SANS = "-apple-system,BlinkMacSystemFont,'Segoe UI',Inter,Helvetica,Arial,sans-serif";
const MONO = "'SF Mono',Menlo,Consolas,'Courier New',monospace";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

type Tone = "neutral" | "good" | "bad";

/** Wraps a message: preheader, logo, road strip, eyebrow, title, body, footer. */
function frame(title: string, body: string, opts: { preheader?: string; eyebrow?: string; tone?: Tone } = {}) {
  const eyebrowColor = opts.tone === "bad" ? C.bad : opts.tone === "good" ? C.good : C.muted;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>${esc(title)}</title></head>
<body style="margin:0;padding:0;background:${C.canvas};-webkit-text-size-adjust:100%">
${opts.preheader ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${C.canvas}">${esc(opts.preheader)}&#8199;&#65279;&#847;&#8199;&#65279;&#847;&#8199;&#65279;&#847;</div>` : ""}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.canvas}"><tr><td align="center" style="padding:32px 16px 40px">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:540px">
    <tr><td style="padding:0 4px 18px">
      <table role="presentation" cellpadding="0" cellspacing="0"><tr>
        <td style="vertical-align:middle"><img src="${LOGO}" width="32" height="32" alt="" style="display:block;width:32px;height:32px;border-radius:9px;border:0"></td>
        <td style="vertical-align:middle;padding-left:10px;font-family:${SANS};font-size:15px;font-weight:600;letter-spacing:-0.01em;color:${C.ink}">Rush Hour Kids</td>
      </tr></table>
    </td></tr>
    <tr><td style="background:${C.card};border:1px solid ${C.line};border-radius:20px;overflow:hidden">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
        <tr><td style="background:${C.ink};padding:5px 0;font-size:0;line-height:0;border-radius:19px 19px 0 0"><div style="border-top:2px dashed ${C.dash};margin:0 28px;font-size:0;line-height:0">&nbsp;</div></td></tr>
        <tr><td style="padding:32px 32px 8px;font-family:${SANS}">
          ${opts.eyebrow ? `<p style="margin:0 0 8px;font-size:13px;font-weight:600;color:${eyebrowColor}">${esc(opts.eyebrow)}</p>` : ""}
          <h1 style="margin:0;font-size:26px;line-height:1.2;font-weight:600;letter-spacing:-0.025em;color:${C.ink}">${esc(title)}</h1>
        </td></tr>
        <tr><td style="padding:16px 32px 32px;font-family:${SANS};font-size:15px;line-height:1.6;color:${C.soft}">${body}</td></tr>
      </table>
    </td></tr>
    <tr><td style="padding:20px 4px 0;font-family:${SANS};font-size:12px;line-height:1.6;color:${C.muted}">
      Rush Hour Kids Transportation<br>${ADDRESS}<br><a href="${OFFICE_TEL}" style="color:${C.muted};text-decoration:underline">${OFFICE_PHONE}</a>
    </td></tr>
  </table>
</td></tr></table>
</body></html>`;
}

const p = (s: string) => `<p style="margin:0 0 14px">${s}</p>`;
const pre = (s: string) => `<p style="margin:0 0 14px;white-space:pre-wrap">${esc(s)}</p>`;
const muted = (s: string) => `<p style="margin:18px 0 0;font-size:13px;line-height:1.55;color:${C.muted}">${s}</p>`;
const callOffice = () => `Questions? Call the office at <a href="${OFFICE_TEL}" style="color:${C.ink};font-weight:600;text-decoration:none;white-space:nowrap">${OFFICE_PHONE}</a>.`;

const button = (href: string, label: string) =>
  `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:22px 0 6px"><tr><td style="background:${C.ink};border-radius:12px">
<a href="${esc(href)}" style="display:inline-block;padding:13px 22px;font-family:${SANS};font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:12px">${esc(label)} &rarr;</a>
</td></tr></table>`;

/** A raised panel holding the one figure that matters: an amount or a code. */
const figure = (value: string, caption?: string, mono = false) =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:6px 0 18px"><tr><td style="background:${C.raised};border-radius:14px;padding:20px 22px">
${caption ? `<p style="margin:0 0 4px;font-size:13px;color:${C.muted}">${esc(caption)}</p>` : ""}
<p style="margin:0;font-family:${mono ? MONO : SANS};font-size:${mono ? 34 : 32}px;line-height:1.15;font-weight:600;letter-spacing:${mono ? "0.16em" : "-0.03em"};color:${C.ink}">${esc(value)}</p>
</td></tr></table>`;

/** Label and value rows with hairlines, for receipts and payment details. */
const rows = (items: [string, string][]) =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 16px;font-size:14px;border-collapse:collapse">
${items
  .map(
    ([k, v], i) =>
      `<tr><td style="padding:10px 0;color:${C.muted};${i ? `border-top:1px solid ${C.line};` : ""}">${esc(k)}</td><td style="padding:10px 0;text-align:right;color:${C.ink};font-weight:500;${i ? `border-top:1px solid ${C.line};` : ""}">${esc(v)}</td></tr>`,
  )
  .join("")}
</table>`;

const payLines = (zelle: string, cashApp: string) =>
  [zelle ? ["Zelle", zelle] : null, cashApp ? ["Cash App", cashApp] : null].filter((x): x is [string, string] => x !== null);
const payText = (zelle: string, cashApp: string) => {
  const ways = [zelle ? `Zelle to ${zelle}` : null, cashApp ? `Cash App ${cashApp}` : null].filter(Boolean);
  return ways.length ? `Pay by ${ways.join(" or ")}` : "Call the office to pay";
};

/* ------------------------------------------------------------------ messages */

export function codeEmail(to: string, code: string, app: string): Email {
  const spaced = `${code.slice(0, 3)} ${code.slice(3)}`;
  return {
    to,
    subject: `${spaced} is your Rush Hour Kids code`,
    text: `Your sign-in code for the ${app} app is ${code}. It expires in 10 minutes.\n\nIf you didn't try to sign in, change your password and call the office at ${OFFICE_PHONE}.`,
    html: frame(
      "Your sign-in code",
      p(`Enter this code in the ${esc(app)} app to finish signing in.`) +
        figure(spaced, "Expires in 10 minutes", true) +
        muted(`If you didn't try to sign in, change your password and call the office at <a href="${OFFICE_TEL}" style="color:${C.muted};white-space:nowrap">${OFFICE_PHONE}</a>.`),
      { preheader: `Enter ${spaced} to finish signing in.`, eyebrow: `${app} app` },
    ),
  };
}

export function setPasswordEmail(to: string, name: string, link: string, app: string, kind: "invite" | "reset"): Email {
  const first = name.split(" ")[0] || "there";
  const invite = kind === "invite";
  return {
    to,
    subject: invite ? `Your Rush Hour Kids ${app} account` : "Reset your Rush Hour Kids password",
    text: `Hi ${first},\n\n${invite ? `The office made you an account in the Rush Hour Kids ${app} app. Set a password to get started:` : "The office sent you a link to set a new password:"}\n\n${link}\n\nThe link works once and expires in 24 hours. Questions? Call ${OFFICE_PHONE}.`,
    html: frame(
      invite ? `Welcome, ${first}` : "Set a new password",
      p(invite ? `The office made you an account in the Rush Hour Kids ${esc(app)} app. Set a password to get started.` : `Hi ${esc(first)}, the office sent you this link to set a new password.`) +
        button(link, invite ? "Set your password" : "Set a new password") +
        muted(`The link works once and expires in 24 hours. ${callOffice()}`),
      { preheader: invite ? "Set a password to get started." : "Use this link to set a new password.", eyebrow: `${app} app` },
    ),
  };
}

export function feeRequestEmail(to: string, name: string, children: string, link: string, amount: string): Email {
  const first = name.split(" ")[0] || "there";
  return {
    to,
    subject: "Your route is confirmed: pay the application fee",
    text: `Hi ${first},\n\nThere's room on a route for ${children}. To hold the spot, pay the ${amount} application fee by Zelle or Cash App. Everything you need is here:\n\n${link}\n\nThe fee is non-refundable once paid. Questions? Call ${OFFICE_PHONE}.`,
    html: frame(
      `There's a seat for ${children}`,
      p(`Hi ${esc(first)}, the office confirmed there's room on a route. To hold the spot, pay the application fee by Zelle or Cash App.`) +
        figure(amount, "Application fee") +
        button(link, "See how to pay") +
        muted(`The fee is non-refundable once paid. ${callOffice()}`),
      { preheader: `Pay the ${amount} application fee to hold the seat.`, eyebrow: "Route confirmed", tone: "good" },
    ),
  };
}

export function applicationReceivedEmail(to: string, name: string, child: string): Email {
  const first = name.split(" ")[0] || "there";
  return {
    to,
    subject: `We got ${child}'s application`,
    text: `Hi ${first},\n\nThanks for applying to Rush Hour Kids for ${child}. We'll call you to confirm there's room on a route, then email a link to pay the application fee. Submitting is free.\n\nQuestions? Call ${OFFICE_PHONE}.`,
    html: frame(
      `We got ${child}'s application`,
      p(`Hi ${esc(first)}, thanks for applying to Rush Hour Kids.`) +
        rows([
          ["Next", "We call you to confirm a route"],
          ["Then", "We email a link to pay the fee"],
          ["Submitting", "Free"],
        ]) +
        muted(callOffice()),
      { preheader: "We'll call you to confirm there's room on a route.", eyebrow: "Application received" },
    ),
  };
}

export function billEmail(to: string, name: string, label: string, total: string, due: string, link: string, zelle: string, cashApp: string, reminder?: "before" | "due" | "overdue"): Email {
  const first = name.split(" ")[0] || "there";
  const subject =
    reminder === "before" ? `Reminder: ${total} due ${due}` : reminder === "due" ? `Due today: ${total}` : reminder === "overdue" ? `Past due: ${total} for ${label}` : `Your bill for ${label}: ${total}`;
  const lead =
    reminder === "overdue" ? `this bill is past due. If you've already paid, thank you, and you can ignore this email.` : reminder === "due" ? "this bill is due today." : reminder === "before" ? `a reminder that this bill is due ${due}.` : "here's your bill.";
  const ways = payLines(zelle, cashApp);
  return {
    to,
    subject,
    text: `Hi ${first},\n\nBill for ${label}: ${total}, due ${due}.${reminder ? ` ${lead.charAt(0).toUpperCase()}${lead.slice(1)}` : ""}\n\n${payText(zelle, cashApp)}, and put your family name in the note.\n\nSee the bill: ${link}\n\nQuestions? Call ${OFFICE_PHONE}.`,
    html: frame(
      reminder === "overdue" ? "Your bill is past due" : reminder === "due" ? "Your bill is due today" : reminder ? "Payment reminder" : "Your bill is ready",
      p(`Hi ${esc(first)}, ${esc(lead)}`) +
        figure(total, reminder === "overdue" ? `Was due ${due}` : `Due ${due}`) +
        (ways.length ? p(`Pay by ${ways.length > 1 ? "either of these" : ways[0][0]}, and put your family name in the note.`) + rows(ways) : p("Call the office and they'll tell you how to pay.")) +
        button(link, "See the bill") +
        muted(callOffice()),
      { preheader: `${total} for ${label}, due ${due}.`, eyebrow: label, tone: reminder === "overdue" ? "bad" : "neutral" },
    ),
  };
}

export function contactEmail(to: string, from: { name: string; email: string; phone: string }, message: string): Email {
  return {
    to,
    replyTo: from.email,
    subject: `Website message from ${from.name}`,
    text: `${from.name} · ${from.email} · ${from.phone}\n\n${message}`,
    html: frame(
      `Message from ${from.name}`,
      rows([["Email", from.email], ...(from.phone ? ([["Phone", from.phone]] as [string, string][]) : [])]) + pre(message) + muted("Reply to this email to answer them."),
      { preheader: message.slice(0, 120), eyebrow: "Website contact form" },
    ),
  };
}

export function declineEmail(to: string, name: string, child: string, reason: string): Email {
  const first = name.split(" ")[0] || "there";
  return {
    to,
    subject: `About ${child}'s application`,
    text: `Hi ${first},\n\nThank you for applying to Rush Hour Kids for ${child}. We can't offer a seat right now.\n\n${reason}\n\nQuestions? Call ${OFFICE_PHONE}.`,
    html: frame(
      `About ${child}'s application`,
      p(`Hi ${esc(first)}, thank you for applying for ${esc(child)}. We can't offer a seat right now.`) + (reason.trim() ? pre(reason) : "") + muted(callOffice()),
      { preheader: "An update on your application.", eyebrow: "Application" },
    ),
  };
}

export function receiptEmail(to: string, name: string, amount: string, method: string, bill: string, label: string, owedAfter: string, business: string, address: string): Email {
  const first = name.split(" ")[0] || "there";
  return {
    to,
    subject: `Receipt: ${amount} received`,
    text: `Hi ${first},\n\nWe received ${amount} by ${method} for bill ${bill} (${label}). Still owed on this bill: ${owedAfter}.\n\n${business}\n${address}\n\nThank you.`,
    html: frame(
      "Payment received",
      p(`Hi ${esc(first)}, thank you. Here's your receipt.`) +
        figure(amount, `Paid by ${method}`) +
        rows([
          ["Bill", `${bill} · ${label}`],
          ["Still owed", owedAfter],
        ]) +
        muted(callOffice()),
      { preheader: `${amount} received by ${method}.`, eyebrow: "Receipt", tone: "good" },
    ),
  };
}

export function announcementEmail(to: string, name: string, title: string, body: string): Email {
  const first = name.split(" ")[0] || "there";
  return {
    to,
    subject: title,
    text: `Hi ${first},\n\n${body}\n\nRush Hour Kids · ${OFFICE_PHONE}`,
    html: frame(title, p(`Hi ${esc(first)},`) + pre(body) + muted(callOffice()), { preheader: body.slice(0, 120), eyebrow: "From the office" }),
  };
}
