"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight, Check, CheckCircle2, Clock3, GraduationCap, PlayCircle, X } from "lucide-react";
import { plural, type Course } from "@rhk/data";
import { rpc } from "@rhk/data/actions";
import { useAction, useData } from "@rhk/data/context";
import { Badge } from "@rhk/ui/components/badge";
import { EmptyState } from "@rhk/ui/components/blocks";
import { Button } from "@rhk/ui/components/button";
import { Card, CardHeader } from "@rhk/ui/components/card";
import { Ring } from "@rhk/ui/components/charts";
import { toast } from "@rhk/ui/components/toast";
import { Crumb, PageHeader } from "@rhk/ui/shell/app-shell";
import { cn } from "@rhk/ui/lib/cn";

/** Drivers only see courses the owner has approved. Drafts stay in the office. */
function useCourses() {
  const d = useData();
  const live = d.courses.filter((c) => c.status === "approved").sort((a, b) => a.position - b.position);
  const isDone = (c: Course) => c.completedBy.includes(d.me.id);
  return { live, isDone };
}

export function TrainingView() {
  const { live, isDone } = useCourses();
  const required = live.filter((c) => c.required);
  const doneRequired = required.filter(isDone).length;
  const allDone = required.length > 0 && doneRequired === required.length;

  if (live.length === 0) {
    return (
      <>
        <PageHeader title="Training" description="Short courses from the office." />
        <Card>
          <EmptyState icon={<GraduationCap />} title="No courses yet" body="When the office adds a course, it shows up here." />
        </Card>
      </>
    );
  }

  return (
    <>
      <PageHeader title="Training" description="Short courses from the office. You can't start a route until the check-on course is done." />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Card className="flex items-center gap-5 lg:col-span-4">
          <Ring value={required.length ? doneRequired / required.length : 1} size={84} stroke={7} tone={allDone ? "good" : "warn"}>
            <span className="font-display text-[20px] font-medium tabular">
              {doneRequired}/{required.length}
            </span>
          </Ring>
          <div>
            <p className="text-[16px] font-medium">{allDone ? "All required done" : "Keep going"}</p>
            <p className="mt-0.5 text-[14px] text-ink-muted">{allDone ? "The office adds new courses as needed." : `${plural(required.length - doneRequired, "required course")} left.`}</p>
          </div>
        </Card>
        <Card flush className="lg:col-span-8">
          <ul>
            {live.map((c) => (
              <li key={c.id} className="border-b border-line last:border-0">
                <Link href={`/training/${c.id}`} className="flex items-center gap-3.5 px-5 py-4 transition-colors hover:bg-raised/60">
                  {isDone(c) ? <CheckCircle2 className="size-6 shrink-0 text-good" /> : <PlayCircle className="size-6 shrink-0 text-ink" />}
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-medium">{c.title}</span>
                    <span className="mt-0.5 flex items-center gap-1.5 text-[13px] text-ink-muted">
                      <Clock3 className="size-3.5" /> {c.minutes} min · {plural(c.lessons.length, "lesson")}
                      {c.required ? " · required" : ""}
                    </span>
                  </span>
                  {isDone(c) ? <Badge tone="good">Done</Badge> : <Badge tone="warn">To do</Badge>}
                  <ArrowRight className="size-4 text-ink-muted" />
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}

export function CourseView({ id }: { id: string }) {
  const { live, isDone } = useCourses();
  const c = live.find((x) => x.id === id);
  const [pick, setPick] = useState<number | null>(null);
  const [open, setOpen] = useState(0);
  const { run, pending } = useAction();

  if (!c) {
    return (
      <Card className="mx-auto mt-10 max-w-md">
        <EmptyState
          icon={<GraduationCap />}
          title="Course not found"
          body="It may have been taken down by the office."
          action={
            <Button variant="ink" size="sm" href="/training" linkAs={Link}>
              All courses
            </Button>
          }
        />
      </Card>
    );
  }

  const done = isDone(c);
  const passed = !c.quiz || pick === c.quiz.answer;
  const finish = () =>
    run(async () => {
      const r = await rpc("complete_course", { p_course: c.id });
      toast(r.ok ? `${c.title} done` : "That didn't save", { body: r.ok ? "The office can see it." : r.message, tone: r.ok ? "good" : "bad" });
    });

  return (
    <>
      <Crumb>{c.title}</Crumb>
      <PageHeader
        eyebrow={
          <span className="flex items-center gap-2">
            <Badge tone={done ? "good" : "warn"}>{done ? "Done" : "To do"}</Badge>
            <span className="text-[13px] text-ink-muted">
              {c.minutes} min · {plural(c.lessons.length, "lesson")}
            </span>
          </span>
        }
        title={c.title}
        description={c.summary}
      />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader title="Lessons" icon={<GraduationCap className="size-4" />} />
          <ol className="mt-4 flex flex-col">
            {c.lessons.map((l, n) => (
              <li key={l.title} className="border-b border-line last:border-0">
                <button type="button" aria-expanded={open === n} onClick={() => setOpen(open === n ? -1 : n)} className="flex w-full items-center gap-3 py-3.5 text-left">
                  <span className={cn("grid size-7 shrink-0 place-items-center rounded-full font-mono text-[12px]", done ? "bg-mint-soft text-good" : open === n ? "bg-ink text-cream" : "bg-raised text-ink-soft")}>
                    {done ? <Check className="size-3.5 stroke-[3]" /> : n + 1}
                  </span>
                  <span className="flex-1 text-[15px] font-medium">{l.title}</span>
                </button>
                {open === n && l.body ? <p className="pb-4 pl-10 text-[15px] leading-relaxed text-ink-soft">{l.body}</p> : null}
              </li>
            ))}
          </ol>
        </Card>
        <Card className="lg:col-span-5">
          {c.quiz ? (
            <>
              <CardHeader title="Quick check" subtitle={done ? "You've passed this one" : "Answer it to finish the course"} />
              <p className="mt-4 text-[15px] font-medium">{c.quiz.q}</p>
              <ul className="mt-4 flex flex-col gap-2">
                {c.quiz.options.map((o, n) => {
                  const chosen = pick === n;
                  const right = n === c.quiz!.answer;
                  return (
                    <li key={o}>
                      <button
                        type="button"
                        disabled={pick !== null && passed}
                        onClick={() => setPick(n)}
                        className={cn(
                          "flex w-full items-start gap-3 rounded-2xl border p-3.5 text-left text-[14px] transition-colors",
                          pick === null && "border-line hover:border-line-strong",
                          pick !== null && chosen && right && "border-[color-mix(in_oklab,var(--color-good)_45%,transparent)] bg-mint-soft",
                          pick !== null && chosen && !right && "border-[color-mix(in_oklab,var(--color-bad)_40%,transparent)] bg-coral-soft",
                          pick !== null && !chosen && "border-line hover:border-line-strong",
                        )}
                      >
                        <span className="grid size-5 shrink-0 place-items-center">
                          {chosen && right ? <Check className="size-4 stroke-[3] text-good" /> : chosen ? <X className="size-4 stroke-[3] text-bad" /> : <span className="size-4 rounded-full border border-line-strong" />}
                        </span>
                        {o}
                      </button>
                    </li>
                  );
                })}
              </ul>
              {pick !== null ? (
                <p className="mt-4 rounded-2xl bg-raised p-4 text-[14px] text-ink-soft">
                  <span className="font-medium text-ink">{passed ? "Right. " : "Not quite. Try again. "}</span>
                  {passed ? c.quiz.why : null}
                </p>
              ) : null}
            </>
          ) : (
            <CardHeader title="Finish the course" subtitle="Read every lesson, then mark it done." />
          )}
          {done ? (
            <p className="mt-5 flex items-center gap-2 text-[14px] text-good">
              <CheckCircle2 className="size-4" /> Done. The office can see it.
            </p>
          ) : (
            <Button variant="ink" size="md" className="mt-5 w-full" disabled={!passed || pending} onClick={() => void finish()}>
              {pending ? "Saving…" : "Mark course done"}
            </Button>
          )}
        </Card>
      </div>
    </>
  );
}
