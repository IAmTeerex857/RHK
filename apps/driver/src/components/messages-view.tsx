"use client";

import { useEffect, useState } from "react";
import { MessagesSquare, Phone } from "lucide-react";
import { fmtWhen } from "@rhk/data";
import { rpc } from "@rhk/data/actions";
import { useAction, useData } from "@rhk/data/context";
import { Badge } from "@rhk/ui/components/badge";
import { EmptyState } from "@rhk/ui/components/blocks";
import { Card } from "@rhk/ui/components/card";
import { Composer, Thread, type ChatMessage } from "@rhk/ui/components/chat";
import { Tabs } from "@rhk/ui/components/segmented";
import { toast } from "@rhk/ui/components/toast";
import { PageHeader } from "@rhk/ui/shell/app-shell";

const quick = ["On my way", "At school, waiting on dismissal", "Running about 10 minutes late", "All riders home"];

export function MessagesView() {
  const d = useData();
  const { run, pending } = useAction();
  const [tab, setTab] = useState<"office" | "news">("office");
  const conv = d.conversations.find((c) => c.driverId === d.me.id);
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
    mine: m.side === "driver",
    author: m.side === "driver" ? d.me.name : m.author,
    seed: m.side === "driver" ? d.me.id : m.author,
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
      <PageHeader title="Messages" description="You message the office. The office talks to families, so parents' numbers stay with them." />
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
              <EmptyState className="py-10" icon={<MessagesSquare />} title="No messages yet" body="Questions about a stop, a rider or your hours go here. The office sees them right away." />
            )}
          </div>
          <div className="border-t border-line p-3">
            <div className="scrollbar-none -mx-3 mb-2.5 flex gap-2 overflow-x-auto px-3">
              {quick.map((q) => (
                <button
                  key={q}
                  type="button"
                  disabled={pending}
                  onClick={() => send(q)}
                  className="h-8 shrink-0 rounded-full border border-line-strong bg-card px-3 text-[13px] text-ink-soft transition-colors hover:bg-raised hover:text-ink disabled:opacity-50"
                >
                  {q}
                </button>
              ))}
            </div>
            <Composer placeholder="Message the office…" allowImages={false} disabled={pending} onSend={send} />
          </div>
        </Card>
      ) : d.announcements.length === 0 ? (
        <Card>
          <EmptyState icon={<MessagesSquare />} title="No announcements" body="When the office sends news to drivers, it shows up here." />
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
