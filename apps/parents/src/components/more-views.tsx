"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CalendarDays, Check, Clock3, KeyRound, LogOut, Mail, MapPin, MessagesSquare, Phone, Siren, Ticket, UserCheck, X } from "lucide-react";
import { fmtClock, fmtDate, fmtDayLong, fmtPhone, fmtTime, fmtWhen, joinNames, type Program } from "@rhk/data";
import { rpc, upsert } from "@rhk/data/actions";
import { changePassword, signOut } from "@rhk/data/auth-actions";
import { browserClient, uploadPhoto } from "@rhk/data/browser";
import { useAction } from "@rhk/data/context";
import { Avatar } from "@rhk/ui/components/avatar";
import { Badge } from "@rhk/ui/components/badge";
import { EmptyState } from "@rhk/ui/components/blocks";
import { Group, InstallItem, Item, ProfileHead } from "@rhk/ui/components/account";
import { Card } from "@rhk/ui/components/card";
import { Composer, Thread, type ChatMessage } from "@rhk/ui/components/chat";
import { Switch } from "@rhk/ui/components/controls";
import { Tabs } from "@rhk/ui/components/segmented";
import { toast } from "@rhk/ui/components/toast";
import { PageHeader } from "@rhk/ui/shell/app-shell";
import { ChangePasswordDialog } from "@rhk/ui/shell/auth";
import { useFamily, type HistoryRow } from "./family";
import { handOffNote } from "./ride-status";

/* ------------------------------------------------------------------ messages */

export function MessagesView() {
  const { d, conv } = useFamily();
  const { run, pending } = useAction();
  const [tab, setTab] = useState<"office" | "news">("office");
  const unreadNews = d.announcements.filter((a) => !a.read);

  useEffect(() => {
    if (tab === "office" && conv?.unread) void rpc("mark_conversation_read", { p_conversation: conv.id });
  }, [tab, conv?.id, conv?.unread]);
  useEffect(() => {
    if (tab !== "news") return;
    for (const a of unreadNews) void rpc("mark_announcement_read", { p_announcement: a.id });
  }, [tab, unreadNews.map((a) => a.id).join(",")]); // eslint-disable-line react-hooks/exhaustive-deps

  const thread: ChatMessage[] = (conv?.messages ?? []).map((m) => ({
    id: m.id,
    mine: m.mine,
    author: m.mine ? d.me.name : m.author,
    seed: m.mine ? d.me.id : m.author,
    body: m.body,
    at: fmtWhen(m.at),
  }));

  const send = (body: string) =>
    void run(async () => {
      const r = await rpc("send_message", conv ? { p_body: body, p_conversation: conv.id } : { p_body: body });
      if (!r.ok) toast("That didn't send", { body: r.message, tone: "bad" });
    });

  return (
    <>
      <PageHeader title="Messages" description="Message the office about rides, bills or anything else. Replies show up here." />
      <Tabs
        className="mb-4"
        value={tab}
        onChange={setTab}
        options={[
          { value: "office", label: "Office", count: conv?.unread || undefined },
          { value: "news", label: "Announcements", count: unreadNews.length || undefined },
        ]}
      />
      {tab === "office" ? (
        <Card flush className="flex h-[calc(100dvh-380px)] min-h-[420px] flex-col overflow-hidden lg:h-[calc(100dvh-300px)] lg:min-h-[480px]">
          <div className="flex items-center gap-3 border-b border-line px-4 py-3">
            <span className="grid size-[30px] shrink-0 place-items-center rounded-full bg-raised text-ink-soft">
              <MessagesSquare className="size-4" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[15px] font-medium">Rush Hour Kids office</p>
              <p className="truncate text-[13px] text-ink-muted">Answered during office hours. Call for anything urgent.</p>
            </div>
            <a
              href={`tel:${d.settings.officePhone}`}
              aria-label="Call the office"
              title="Call the office"
              className="grid size-8 shrink-0 place-items-center rounded-full border border-line bg-card text-ink shadow-subtle transition-colors hover:bg-raised"
            >
              <Phone className="size-4" />
            </a>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto bg-canvas/50 px-4 py-5">
            {thread.length ? (
              <Thread messages={thread} />
            ) : (
              <EmptyState className="py-10" icon={<MessagesSquare />} title="No messages yet" body="Ask about a ride, a bill or a change to your schedule. The office sees it right away." />
            )}
          </div>
          <div className="border-t border-line p-3">
            <Composer placeholder="Message the office…" allowImages={false} disabled={pending} onSend={send} />
          </div>
        </Card>
      ) : d.announcements.length === 0 ? (
        <Card>
          <EmptyState icon={<MessagesSquare />} title="No announcements" body="News from the office, like closings and schedule changes, shows up here." />
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {d.announcements.map((a) => (
            <Card key={a.id}>
              <div className="flex items-center justify-between gap-3">
                <Badge tone="info">{a.audience}</Badge>
                <span className="text-[13px] text-ink-muted">{fmtWhen(a.sentAt)}</span>
              </div>
              <h3 className="mt-4 font-display text-[18px] font-medium tracking-[-0.02em]">{a.title}</h3>
              <p className="mt-2 whitespace-pre-line text-[14px] text-ink-soft">{a.body}</p>
              {a.sentBy ? <p className="mt-4 text-[13px] text-ink-muted">From {a.sentBy}</p> : null}
            </Card>
          ))}
        </div>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ trips */

const programDates = (p: Program) => (p.startDate ? (p.endDate && p.endDate !== p.startDate ? `${fmtDate(p.startDate)} to ${fmtDate(p.endDate)}` : fmtDayLong(p.startDate)) : "Dates to follow");
const kindLabel = { field_trip: "Field trip", camp: "Camp", summer: "Summer" } as const;

export function TripsView() {
  const { d, kids } = useFamily();
  const mine = d.programs.filter((p) => p.childIds.some((id) => kids.some((k) => k.id === id)));
  const upcoming = mine.filter((p) => p.status !== "done" && (!p.endDate || p.endDate >= d.today));
  const past = mine.filter((p) => !upcoming.includes(p));

  return (
    <>
      <PageHeader title="Trips & programs" description="Field trips, camps and summer rides, set up by the office. Questions? Message the office." />
      {!mine.length ? (
        <Card>
          <EmptyState icon={<Ticket />} title="No trips yet" body="When the office adds your children to a trip or camp, it shows up here." />
        </Card>
      ) : null}
      {upcoming.length ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {upcoming.map((p) => (
            <Card key={p.id} className="flex flex-col">
              <div className="flex items-center justify-between">
                <Badge tone={p.kind === "field_trip" ? "lilac" : "info"}>{kindLabel[p.kind]}</Badge>
                <Badge tone={p.status === "confirmed" ? "good" : "neutral"} dot>
                  {p.status === "confirmed" ? "Confirmed" : "Planned"}
                </Badge>
              </div>
              <h3 className="mt-4 font-display text-[20px] font-medium tracking-[-0.03em]">{p.name}</h3>
              <div className="mt-3 flex flex-col gap-1.5 text-[14px] text-ink-soft">
                <span className="flex items-center gap-2">
                  <CalendarDays className="size-4 text-ink-muted" /> {programDates(p)}
                </span>
                {p.leave || p.back ? (
                  <span className="flex items-center gap-2">
                    <Clock3 className="size-4 text-ink-muted" /> {[p.leave ? `Leaves ${fmtClock(p.leave)}` : null, p.back ? `back by ${fmtClock(p.back)}` : null].filter(Boolean).join(", ")}
                  </span>
                ) : null}
                {p.place ? (
                  <span className="flex items-center gap-2">
                    <MapPin className="size-4 text-ink-muted" /> {p.place}
                  </span>
                ) : null}
              </div>
              {p.notes ? <p className="mt-4 whitespace-pre-line rounded-xl bg-raised p-3 text-[14px] text-ink-soft">{p.notes}</p> : null}
              <div className="mt-auto flex flex-wrap items-center gap-2 pt-5">
                {kids
                  .filter((k) => p.childIds.includes(k.id))
                  .map((k) => (
                    <span key={k.id} className="inline-flex items-center gap-2 rounded-full border border-line py-1 pl-1 pr-3 text-[13px] font-medium">
                      <Avatar seed={k.id} name={k.first} photo={k.photo} size={24} /> {k.first} is going
                    </span>
                  ))}
              </div>
            </Card>
          ))}
        </div>
      ) : mine.length ? (
        <Card>
          <EmptyState icon={<Ticket />} title="Nothing coming up" body="When the office adds your children to a trip or camp, it shows up here." />
        </Card>
      ) : null}
      {past.length ? (
        <>
          <p className="mb-3 mt-8 text-[13px] font-medium text-ink-muted">Past trips</p>
          <Card flush>
            <ul>
              {past.map((p) => (
                <li key={p.id} className="flex items-center gap-3 border-b border-line px-5 py-4 last:border-0">
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-medium">{p.name}</span>
                    <span className="block truncate text-[13px] text-ink-muted">{[programDates(p), p.place].filter(Boolean).join(" · ")}</span>
                  </span>
                  <span className="text-[13px] text-ink-muted">{joinNames(kids.filter((k) => p.childIds.includes(k.id)).map((k) => k.first))}</span>
                </li>
              ))}
            </ul>
          </Card>
        </>
      ) : null}
    </>
  );
}

/* ------------------------------------------------------------------ history */

type RideGroup = { key: string; slot: "am" | "pm"; rows: HistoryRow[] };

function groupHistory(rows: HistoryRow[]) {
  const days = new Map<string, Map<string, RideGroup>>();
  for (const r of rows) {
    const day = days.get(r.date) ?? new Map<string, RideGroup>();
    days.set(r.date, day);
    const g = day.get(r.slot) ?? { key: `${r.date}-${r.slot}`, slot: r.slot, rows: [] };
    g.rows.push(r);
    day.set(r.slot, g);
  }
  return [...days.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([date, slots]) => ({ date, rides: [...slots.values()].sort((a, b) => (a.slot === b.slot ? 0 : a.slot === "pm" ? -1 : 1)) }));
}

export function HistoryView() {
  const { d, history } = useFamily();
  const name = (id: string) => d.getChild(id)?.first ?? "Your child";
  const days = groupHistory(history);

  return (
    <>
      <PageHeader title="Ride history" description="Pickups and drop-offs from the last four months, with times and who received them at home." />
      {!days.length ? (
        <Card>
          <EmptyState icon={<Clock3 />} title="No rides yet" body="After the first ride, every pickup and drop-off shows up here." />
        </Card>
      ) : null}
      <div className="flex flex-col gap-6">
        {days.map((day) => (
          <section key={day.date}>
            <p className="mb-2.5 text-[13px] font-medium text-ink-muted">{day.date === d.today ? "Today" : fmtDayLong(day.date)}</p>
            <Card flush>
              <ul>
                {day.rides.map((g) => (
                  <HistoryItem key={g.key} group={g} name={name} />
                ))}
              </ul>
            </Card>
          </section>
        ))}
      </div>
    </>
  );
}

function HistoryItem({ group, name }: { group: RideGroup; name: (id: string) => string }) {
  const am = group.slot === "am";
  const rode = group.rows.filter((r) => r.state === "off");
  const absent = group.rows.filter((r) => r.state === "absent");
  const missed = group.rows.filter((r) => r.state !== "off" && r.state !== "absent");
  const first = rode.map((r) => r.on_at).filter(Boolean).sort()[0] ?? null;
  const last = rode.map((r) => r.off_at).filter(Boolean).sort().at(-1) ?? null;
  const takenBy = handOffNote(rode.map((r) => r.received_by));

  const notes = [
    rode.length ? (am ? `${joinNames(rode.map((r) => name(r.child_id)))} checked in at school` : takenBy ? takenBy : `${joinNames(rode.map((r) => name(r.child_id)))} dropped off`) : null,
    absent.length ? `${joinNames(absent.map((r) => name(r.child_id)))} absent` : null,
    missed.length ? `${joinNames(missed.map((r) => name(r.child_id)))} not picked up` : null,
  ].filter(Boolean);

  return (
    <li className="flex items-center gap-3.5 border-b border-line px-5 py-4 last:border-0">
      <span className={`grid size-9 shrink-0 place-items-center rounded-full ${rode.length ? "bg-mint-soft text-good" : "bg-raised text-ink-muted"}`}>
        {rode.length ? <Check className="size-4 stroke-[2.5]" /> : <X className="size-4" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-medium">
          {am ? "Morning" : "Afternoon"} · {rode.length ? (am ? "Home to school" : "School to home") : absent.length ? "Absent" : "No ride"}
        </span>
        <span className="block truncate text-[13px] text-ink-muted">{notes.join(" · ")}</span>
      </span>
      {rode.length && (first || last) ? (
        <span className="text-right font-mono text-[13px] tabular">
          <span className="block">{first ? fmtTime(first) : ""}</span>
          <span className="block text-ink-muted">{last ? fmtTime(last) : ""}</span>
        </span>
      ) : null}
    </li>
  );
}

/* ------------------------------------------------------------------ account */

const alertPrefs = [
  { key: "rides", label: "Pickups and drop-offs" },
  { key: "messages", label: "Replies from the office" },
  { key: "bills", label: "New bills" },
];

export function AccountView() {
  const { d, family, me } = useFamily();
  const { run } = useAction();
  const [pwOpen, setPwOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [prefs, setPrefs] = useState<Record<string, boolean>>({});

  useEffect(() => {
    void browserClient()
      .from("notification_prefs")
      .select("prefs")
      .eq("profile_id", d.me.id)
      .maybeSingle()
      .then(({ data }) => setPrefs((data?.prefs as Record<string, boolean>) ?? {}));
  }, [d.me.id]);

  const setPref = async (key: string, v: boolean) => {
    const next = { ...prefs, [key]: v };
    setPrefs(next);
    const r = await upsert("notification_prefs", { profile_id: d.me.id, prefs: next }, "profile_id");
    if (!r.ok) toast("Not saved", { body: r.message, tone: "bad" });
  };

  const savePhoto = async (f: File) => {
    setUploading(true);
    try {
      const path = await uploadPhoto("people", d.me.id, f);
      await run(async () => {
        const r = await rpc("set_my_photo", { p_path: path });
        toast(r.ok ? "Photo updated" : "That didn't save", { body: r.ok ? undefined : r.message, tone: r.ok ? "good" : "bad" });
      });
    } catch {
      toast("The photo didn't upload", { body: "Try again, or pick a smaller photo.", tone: "bad" });
    } finally {
      setUploading(false);
    }
  };

  const home = family ? [family.address, family.city].filter(Boolean).join(", ") : "";

  return (
    <div className="max-w-[640px]">
      <ProfileHead
        id={d.me.id}
        name={d.me.name}
        photo={d.me.photo}
        meta={family ? [`${family.name} family`, me?.relationship].filter(Boolean).join(" · ") : "Parent"}
        onPhoto={(f) => void savePhoto(f)}
        uploading={uploading}
      />

      <div className="flex flex-col gap-6">
        <Group
          title="Contact"
          footer={
            <Link href="/messages" className="font-medium text-ink underline-offset-2 hover:underline">
              Message the office to change these
            </Link>
          }
        >
          <Item icon={<Mail />} label="Email" value={d.me.email} />
          <Item icon={<Phone />} label="Phone" value={d.me.phone ? fmtPhone(d.me.phone) : "Not on file"} />
          {family ? <Item icon={<MapPin />} label="Home" value={home || "Not on file"} /> : null}
          {family?.emergency.name ? <Item icon={<Siren />} label="Emergency contact" value={family.emergency.name} /> : null}
        </Group>

        <Group title="Alerts" footer="Safety alerts, like a late van, always come through.">
          {alertPrefs.map((p) => (
            <Item key={p.key} label={p.label} control={<Switch checked={prefs[p.key] ?? true} onChange={(v) => void setPref(p.key, v)} />} />
          ))}
        </Group>

        <Group>
          <InstallItem appName="Rush Hour Kids" />
          <Item icon={<KeyRound />} label="Change password" onClick={() => setPwOpen(true)} />
          <Item icon={<UserCheck />} label="Run setup again" href="/welcome" linkAs={Link} />
          <Item icon={<LogOut />} label="Sign out" tone="bad" onClick={() => void signOut()} />
        </Group>
      </div>
      <ChangePasswordDialog open={pwOpen} onClose={() => setPwOpen(false)} onSave={changePassword} />
    </div>
  );
}
