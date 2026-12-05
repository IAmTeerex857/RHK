"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@rhk/ui/lib/use-query";
import { ArrowLeft, Megaphone, MessageSquare, Send } from "lucide-react";
import { ago, fmtWhen, primaryGuardian, type Conversation } from "@rhk/data";
import { useData } from "@rhk/data/context";
import { rpc } from "@rhk/data/actions";
import { sendAnnouncement } from "@rhk/data/office-actions";
import { Avatar } from "@rhk/ui/components/avatar";
import { Badge, CountPill } from "@rhk/ui/components/badge";
import { EmptyState } from "@rhk/ui/components/blocks";
import { Button } from "@rhk/ui/components/button";
import { Card } from "@rhk/ui/components/card";
import { Composer, Thread, type ChatMessage } from "@rhk/ui/components/chat";
import { SearchField, Select } from "@rhk/ui/components/controls";
import { Dialog } from "@rhk/ui/components/dialog";
import { Field, TextArea } from "@rhk/ui/components/field";
import { Tabs } from "@rhk/ui/components/segmented";
import { toast } from "@rhk/ui/components/toast";
import { PageHeader } from "@rhk/ui/shell/app-shell";
import { cn } from "@rhk/ui/lib/cn";

type Target = { key: string; kind: "family" | "driver"; id: string; name: string; seed: string; photo?: string; conv?: Conversation };

export function MessagesView() {
  const d = useData();
  const query = useQuery();
  const [tab, setTab] = useState<"inbox" | "announcements">(query.get("new") === "announcement" ? "announcements" : "inbox");
  const [picked, setPicked] = useState<string | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [announce, setAnnounce] = useState(query.get("new") === "announcement");
  const [q, setQ] = useState("");
  const [sending, setSending] = useState(false);
  const [an, setAn] = useState({ audience: "everyone:", title: "", body: "" });
  const [busy, setBusy] = useState(false);

  /* Conversations that exist, plus anyone the office can start one with. */
  const targets: Target[] = useMemo(() => {
    const out: Target[] = d.conversations.map((c) => {
      const f = d.getFamily(c.familyId);
      const drv = d.getDriver(c.driverId);
      return {
        key: c.id,
        kind: c.familyId ? "family" : "driver",
        id: (c.familyId ?? c.driverId)!,
        name: f ? `${f.name} family` : drv?.name ?? c.name,
        seed: primaryGuardian(f)?.id ?? drv?.id ?? c.id,
        photo: primaryGuardian(f)?.photo ?? drv?.photo,
        conv: c,
      };
    });
    const has = new Set(out.map((t) => t.id));
    const fam = query.get("family");
    const drv = query.get("driver");
    if (fam && !has.has(fam) && d.getFamily(fam)) out.unshift({ key: `f-${fam}`, kind: "family", id: fam, name: `${d.getFamily(fam)!.name} family`, seed: primaryGuardian(d.getFamily(fam))?.id ?? fam });
    if (drv && !has.has(drv) && d.getDriver(drv)) out.unshift({ key: `d-${drv}`, kind: "driver", id: drv, name: d.getDriver(drv)!.name, seed: drv, photo: d.getDriver(drv)!.photo });
    return out;
  }, [d, query]);

  const wanted = query.get("c") ?? targets.find((t) => t.id === query.get("family") || t.id === query.get("driver"))?.key;
  const selKey = picked ?? wanted ?? targets[0]?.key;
  const sel = targets.find((t) => t.key === selKey);
  const shown = targets.filter((t) => !q || `${t.name} ${t.conv?.messages.map((m) => m.body).join(" ") ?? ""}`.toLowerCase().includes(q.toLowerCase()));

  useEffect(() => {
    if (sel?.conv?.unread) void rpc("mark_conversation_read", { p_conversation: sel.conv.id });
  }, [sel?.conv?.id, sel?.conv?.unread]);

  const chat: ChatMessage[] = (sel?.conv?.messages ?? []).map((m) => ({ id: m.id, mine: m.side === "office", author: m.author, seed: m.side === "office" ? d.me.id : sel!.seed, body: m.body, at: fmtWhen(m.at) }));

  const send = async (body: string) => {
    if (!sel || !body.trim()) return;
    setSending(true);
    const r = await rpc("send_message", sel.conv ? { p_body: body, p_conversation: sel.conv.id } : sel.kind === "family" ? { p_body: body, p_family: sel.id } : { p_body: body, p_driver: sel.id });
    setSending(false);
    if (!r.ok) toast("Not sent", { body: r.message, tone: "bad" });
  };

  /* Audience options and how many families or drivers each reaches. */
  const activeFamilies = d.families.filter((f) => f.status === "active");
  const famWith = (pred: (cIds: string[]) => boolean) => activeFamilies.filter((f) => pred(d.childrenOf(f.id).filter((c) => c.status === "active").map((c) => c.id))).length;
  const areas = [...new Set(activeFamilies.map((f) => f.area).filter(Boolean))];
  const [kind, value] = an.audience.split(":");
  const label =
    kind === "everyone"
      ? "Everyone"
      : kind === "drivers"
        ? "Drivers"
        : kind === "school"
          ? d.getSchool(value)?.name ?? "School"
          : kind === "route"
            ? d.getRoute(value)?.name ?? "Route"
            : value;

  return (
    <>
      <PageHeader
        title="Messages"
        description="Parents and drivers message the office. Announcements go to everyone, a school, an area, a route or the drivers."
        actions={
          <Button variant="ink" size="sm" icon={<Megaphone className="size-4" />} onClick={() => setAnnounce(true)}>
            New announcement
          </Button>
        }
      />
      <Tabs
        className="mb-4"
        value={tab}
        onChange={setTab}
        options={[
          { value: "inbox", label: "Inbox", count: d.conversations.reduce((n, c) => n + c.unread, 0) },
          { value: "announcements", label: "Announcements", count: d.announcements.length },
        ]}
      />
      {tab === "inbox" ? (
        targets.length ? (
          <Card flush className="grid h-[calc(100dvh-390px)] min-h-[420px] grid-cols-1 overflow-hidden lg:h-[calc(100dvh-280px)] lg:min-h-[520px] lg:grid-cols-[340px_1fr]">
            <div className={cn("flex min-h-0 flex-col border-line lg:border-r", mobileOpen && "max-lg:hidden")}>
              <div className="border-b border-line p-3">
                <SearchField size="sm" placeholder="Search messages" value={q} onChange={setQ} />
              </div>
              <ul className="min-h-0 flex-1 overflow-y-auto p-1.5">
                {shown.map((t) => {
                  const last = t.conv?.messages[t.conv.messages.length - 1];
                  const unread = t.conv?.unread ?? 0;
                  return (
                    <li key={t.key}>
                      <button
                        type="button"
                        onClick={() => {
                          setPicked(t.key);
                          setMobileOpen(true);
                        }}
                        className={cn("flex w-full items-start gap-3 rounded-xl p-3 text-left transition-colors", selKey === t.key ? "bg-raised" : "hover:bg-raised/60")}
                      >
                        <Avatar seed={t.seed} name={t.name} photo={t.photo} size={38} />
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center justify-between gap-2">
                            <span className="truncate text-[14px] font-medium">{t.name}</span>
                            <span className="shrink-0 text-[12px] text-ink-muted">{t.conv ? ago(t.conv.updatedAt) : "New"}</span>
                          </span>
                          <span className="mt-0.5 flex items-center gap-2">
                            <Badge tone={t.kind === "driver" ? "lilac" : "neutral"} className="h-5 px-1.5 text-[11px]">
                              {t.kind === "driver" ? "Driver" : "Parent"}
                            </Badge>
                          </span>
                          <span className="mt-1 flex items-center justify-between gap-2">
                            <span className={cn("line-clamp-1 text-[13px]", unread ? "text-ink" : "text-ink-muted")}>{last ? `${last.side === "office" ? "You: " : ""}${last.body}` : "No messages yet"}</span>
                            {unread ? <CountPill tone="alert">{unread}</CountPill> : null}
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
            <div className={cn("flex min-h-0 flex-col", !mobileOpen && "max-lg:hidden")}>
              {sel ? (
                <>
                  <div className="flex items-center gap-3 border-b border-line px-4 py-3">
                    <button type="button" onClick={() => setMobileOpen(false)} aria-label="Back to inbox" className="grid size-8 place-items-center rounded-lg hover:bg-raised lg:hidden">
                      <ArrowLeft className="size-4" />
                    </button>
                    <Avatar seed={sel.seed} name={sel.name} photo={sel.photo} size={34} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[14px] font-medium">{sel.name}</p>
                      <p className="truncate text-[13px] text-ink-muted">{sel.kind === "driver" ? "Driver" : "Parents on the account see this"}</p>
                    </div>
                    <Button variant="outline" size="xs" href={sel.kind === "family" ? `/families/${sel.id}` : `/drivers/${sel.id}`} linkAs={Link}>
                      {sel.kind === "family" ? "Open family" : "Open driver"}
                    </Button>
                  </div>
                  <div className="min-h-0 flex-1 overflow-y-auto bg-canvas/50 px-4 py-5">
                    {chat.length ? <Thread messages={chat} /> : <EmptyState icon={<MessageSquare />} title="No messages yet" body="Write the first one below." />}
                  </div>
                  <div className="border-t border-line p-3">
                    <Composer allowImages={false} disabled={sending} placeholder={`Message ${sel.name.split(" ")[0]}…`} onSend={(body) => send(body)} />
                  </div>
                </>
              ) : null}
            </div>
          </Card>
        ) : (
          <Card>
            <EmptyState icon={<MessageSquare />} title="No messages yet" body="When a parent or driver writes to the office, it shows up here. Start one from a family's or driver's page." />
          </Card>
        )
      ) : d.announcements.length ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          {d.announcements.map((a) => (
            <Card key={a.id} className="flex flex-col">
              <div className="flex items-center justify-between">
                <Badge tone="info">{a.audience}</Badge>
                <span className="text-[13px] text-ink-muted">{fmtWhen(a.sentAt)}</span>
              </div>
              <h3 className="mt-4 font-display text-[18px] font-medium tracking-[-0.02em]">{a.title}</h3>
              <p className="mt-2 whitespace-pre-wrap text-[14px] text-ink-soft">{a.body}</p>
              <div className="mt-auto pt-5">
                <div className="mb-2 flex justify-between text-[13px] text-ink-muted">
                  <span>Opened in the app</span>
                  <span className="font-mono tabular">
                    {a.opened}/{a.reach}
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-raised">
                  <div className="h-full rounded-full bg-data-500" style={{ width: `${a.reach ? (a.opened / a.reach) * 100 : 0}%` }} />
                </div>
                <p className="mt-3 text-[13px] text-ink-muted">Sent by {a.sentBy || "the office"} · in the app and by email</p>
              </div>
            </Card>
          ))}
        </div>
      ) : (
        <Card>
          <EmptyState
            icon={<Megaphone />}
            title="No announcements yet"
            body="Tell everyone, a school, an area, a route or the drivers. It shows in their app and goes by email."
            action={
              <Button variant="ink" size="sm" icon={<Megaphone className="size-4" />} onClick={() => setAnnounce(true)}>
                New announcement
              </Button>
            }
          />
        </Card>
      )}

      <Dialog
        open={announce}
        onClose={() => setAnnounce(false)}
        icon={<Megaphone className="size-5" />}
        title="New announcement"
        description="Shows in the app for everyone in the audience, and goes to them by email."
        footer={
          <>
            <Button variant="soft" size="sm" onClick={() => setAnnounce(false)}>
              Cancel
            </Button>
            <Button
              variant="ink"
              size="sm"
              icon={<Send className="size-4" />}
              disabled={busy || !an.title.trim() || !an.body.trim()}
              onClick={async () => {
                setBusy(true);
                const r = await sendAnnouncement(an.title, an.body, kind, value ?? "", label);
                setBusy(false);
                if (!r.ok) return toast("Not sent", { body: r.message, tone: "bad" });
                setAnnounce(false);
                setTab("announcements");
                setAn({ audience: "everyone:", title: "", body: "" });
                toast("Announcement sent", { body: `${r.data?.reach ?? 0} ${r.data?.reach === 1 ? "person" : "people"}` });
              }}
            >
              {busy ? "Sending…" : "Send"}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <Select label="Audience" value={an.audience} onChange={(e) => setAn((x) => ({ ...x, audience: e.target.value }))}>
            <option value="everyone:">
              Everyone · {activeFamilies.length} families, {d.drivers.filter((x) => x.active).length} drivers
            </option>
            <option value="drivers:">Drivers only · {d.drivers.filter((x) => x.active).length}</option>
            {d.schools.length ? (
              <optgroup label="School">
                {d.schools.map((s) => (
                  <option key={s.id} value={`school:${s.id}`}>
                    {s.name} · {famWith((ids) => ids.some((c) => d.getChild(c)?.schoolId === s.id))} families
                  </option>
                ))}
              </optgroup>
            ) : null}
            {d.routes.length ? (
              <optgroup label="Route">
                {d.routes.map((r) => (
                  <option key={r.id} value={`route:${r.id}`}>
                    {r.name}
                  </option>
                ))}
              </optgroup>
            ) : null}
            {areas.length ? (
              <optgroup label="Area">
                {areas.map((a) => (
                  <option key={a} value={`area:${a}`}>
                    {a} · {activeFamilies.filter((f) => f.area === a).length} families
                  </option>
                ))}
              </optgroup>
            ) : null}
          </Select>
          <Field label="Title" value={an.title} onChange={(e) => setAn((x) => ({ ...x, title: e.target.value }))} />
          <TextArea label="Message" rows={5} value={an.body} onChange={(e) => setAn((x) => ({ ...x, body: e.target.value }))} />
        </div>
      </Dialog>
    </>
  );
}
