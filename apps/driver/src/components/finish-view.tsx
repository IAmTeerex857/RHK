"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight, Check, Clock3, PackageSearch, UserRoundCheck } from "lucide-react";
import { fmtTime, hoursBetween } from "@rhk/data";
import { useData } from "@rhk/data/context";
import { Avatar } from "@rhk/ui/components/avatar";
import { SlideToConfirm } from "@rhk/ui/components/blocks";
import { Button } from "@rhk/ui/components/button";
import { Checkbox, Field } from "@rhk/ui/components/field";
import { cn } from "@rhk/ui/lib/cn";
import { useRun } from "./run-store";

/** Seat rows seen from above: the bench beside the driver, then rows of three to the back. */
function seatRows(capacity: number) {
  const riders = Math.max(2, capacity || 14);
  const rows = [2];
  let left = riders - 2;
  while (left > 0) {
    rows.push(Math.min(3, left));
    left -= 3;
  }
  return rows;
}

export function FinishView() {
  const run = useRun();
  const d = useData();
  const rows = seatRows(run.van?.capacity ?? 14);
  const [seen, setSeen] = useState<boolean[]>(() => rows.map(() => false));
  const [under, setUnder] = useState(false);
  const [odo, setOdo] = useState("");
  const [odoError, setOdoError] = useState<string>();
  const [closedId, setClosedId] = useState<string>();
  const held = Object.entries(run.kids)
    .filter(([, k]) => k.state === "held")
    .map(([id]) => run.child(id))
    .filter((c): c is NonNullable<typeof c> => Boolean(c));
  const stillOn = Object.entries(run.kids)
    .filter(([, k]) => k.state === "on")
    .map(([id]) => run.child(id)?.first ?? "A child");

  /* Once a run closes, the next run of the day takes over the store; keep showing this run's summary. */
  if (closedId) return <Summary runId={closedId} />;

  if (run.phase === "none") {
    return (
      <Centered title="No route to close" body="You have no run today, so there's nothing to close.">
        <Back href="/" label="Back to today" />
      </Centered>
    );
  }

  if (run.phase === "pre" || run.phase === "live") {
    return (
      <Centered eyebrow={run.route?.name} title="Finish the stops first" body="The empty-van check opens after the last stop.">
        <Back href="/route" label="Back to the route" />
      </Centered>
    );
  }

  if (run.phase === "closed" && run.run) return <Summary runId={run.run.id} />;

  const walked = seen.every(Boolean) && under;
  const odoValue = Number(odo.replace(/\D/g, ""));
  const ready = walked && held.length === 0 && stillOn.length === 0 && odoValue > 0;

  const close = () => {
    if (run.odoStart && odoValue < run.odoStart) {
      setOdoError(`That's lower than the start reading (${run.odoStart.toLocaleString()}).`);
      return false;
    }
    setOdoError(undefined);
    return true;
  };

  return (
    <div className="mx-auto max-w-2xl">
      <div className="pb-6 pt-4 lg:pt-6">
        <p className="mono-label text-ink-muted">
          Close the route{run.van ? ` · ${run.van.name}${run.van.plate ? ` ${run.van.plate}` : ""}` : ""}
        </p>
        <h1 className="mt-2 font-display text-[28px] font-medium leading-[1.1] tracking-[-0.035em] sm:text-[32px]">Walk the van, front to back</h1>
        <p className="mt-2 text-[15px] text-ink-muted">Tap each row as you check it. Look under every seat. The route can&apos;t close until every row is clear.</p>
      </div>

      {stillOn.length ? (
        <div className="mb-3 rounded-[20px] border border-[color-mix(in_oklab,var(--color-bad)_30%,transparent)] bg-coral-soft p-4 text-[15px]">
          <p className="font-medium">{stillOn.join(", ")} still checked on</p>
          <p className="mt-0.5 text-[14px] text-ink-soft">Go back to the route and check them off at their stop, or tell the office.</p>
          <Button variant="outline" size="sm" className="mt-3" href="/route" linkAs={Link}>
            Back to the route
          </Button>
        </div>
      ) : null}

      {held.map((c) => (
        <HeldCard key={c.id} id={c.id} first={c.first} photo={c.photo} />
      ))}

      <section className="rounded-[22px] border border-line bg-card p-5 sm:p-6">
        <div className="mx-auto max-w-[300px] rounded-[34px] border-2 border-line-strong bg-sunken p-4 pt-6">
          <div className="mb-4 flex items-center justify-between px-1 text-[11px] text-ink-muted">
            <span className="mono-label">Front</span>
            <span className="grid size-9 place-items-center rounded-full border border-line-strong font-mono text-[11px]">DRV</span>
          </div>
          <div className="flex flex-col gap-2.5">
            {rows.map((n, r) => (
              <button
                key={r}
                type="button"
                aria-pressed={seen[r]}
                aria-label={`Row ${r + 1}${seen[r] ? ", checked" : ""}`}
                onClick={() => setSeen((s) => s.map((v, i) => (i === r ? !v : v)))}
                className={cn(
                  "flex items-center gap-2 rounded-2xl border p-2 transition-colors",
                  seen[r] ? "border-[color-mix(in_oklab,var(--color-good)_40%,transparent)] bg-mint-soft" : "border-line bg-card hover:border-line-strong",
                )}
              >
                <span className="w-9 shrink-0 text-left font-mono text-[11px] text-ink-muted">R{r + 1}</span>
                <span className={cn("flex flex-1 gap-1.5", r === 0 && "justify-end")}>
                  {Array.from({ length: n }, (_, i) => (
                    <span key={i} className={cn("grid h-10 flex-1 place-items-center rounded-lg transition-colors", n < 3 && "max-w-[56px]", seen[r] ? "bg-good text-white" : "bg-raised")}>
                      {seen[r] ? <Check className="size-4 stroke-[3]" /> : null}
                    </span>
                  ))}
                </span>
              </button>
            ))}
          </div>
          <p className="mono-label mt-4 text-center text-ink-muted">Back doors</p>
        </div>

        <div className="mt-6 flex flex-col gap-4 border-t border-line pt-5">
          <Checkbox checked={under} onChange={setUnder} label="Under every seat and the back area" description="Small children fall asleep and slide down. Look, don't just glance." />
          <div className="flex items-start gap-3 rounded-2xl bg-raised p-4 text-[14px] text-ink-soft">
            <PackageSearch className="mt-0.5 size-4 shrink-0" />
            Found a backpack or a coat? Leave it on the front seat and tell the office. They let the family know.
          </div>
        </div>
      </section>

      <section className={cn("mt-3 rounded-[22px] border border-line bg-card p-5 sm:p-6", !walked && "opacity-60")}>
        <h2 className="text-[16px] font-medium">Odometer at the end</h2>
        <p className="mt-0.5 text-[14px] text-ink-muted">
          {run.odoStart ? `Started at ${run.odoStart.toLocaleString()}.` : "No start reading was taken."}
          {run.route?.miles ? ` About ${run.route.miles} miles for this route.` : ""}
        </p>
        <Field
          className="mt-4"
          label="Odometer"
          inputMode="numeric"
          disabled={!walked}
          value={odo}
          error={odoError}
          onChange={(e) => {
            setOdoError(undefined);
            setOdo(e.target.value.replace(/[^\d,]/g, ""));
          }}
        />
      </section>

      <div className="sticky bottom-[96px] mt-5 lg:bottom-6">
        {ready ? (
          <SlideToConfirm
            label="Slide to clock out"
            doneLabel="Clocked out"
            tone="brand"
            onConfirm={() => {
              if (!close() || !run.run) return;
              const id = run.run.id;
              setTimeout(async () => {
                if (await run.dispatch({ type: "clockOut", odo: odoValue })) setClosedId(id);
              }, 450);
            }}
          />
        ) : (
          <div className="flex h-16 items-center justify-center rounded-full border border-dashed border-line-strong bg-card/80 px-4 text-center text-[15px] text-ink-muted backdrop-blur">
            {stillOn.length
              ? "Check every child off first"
              : held.length
                ? `Tell us who took ${held[0].first} first`
                : !walked
                  ? `${seen.filter(Boolean).length} of ${rows.length} rows checked`
                  : "Add the odometer reading"}
          </div>
        )}
      </div>
      <p className="mt-3 text-center text-[13px] text-ink-muted">
        Problem with the van? Call the office at{" "}
        <a href={`tel:${d.settings.officePhone}`} className="underline underline-offset-2">
          {d.settings.officePhone}
        </a>
      </p>
    </div>
  );
}

/** A child kept on the van because no approved adult was home. The office says where to take them. */
function HeldCard({ id, first, photo }: { id: string; first: string; photo?: string }) {
  const run = useRun();
  const [who, setWho] = useState("");
  return (
    <div className="mb-3 rounded-[20px] border border-[color-mix(in_oklab,var(--color-bad)_30%,transparent)] bg-coral-soft p-4">
      <div className="flex items-center gap-3">
        <Avatar seed={id} name={first} photo={photo} size={40} />
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-medium">{first} is still with you</p>
          <p className="text-[14px] text-ink-soft">The office has been told. Follow what they say, then write down who took {first}.</p>
        </div>
      </div>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-end">
        <Field label={`Who took ${first}?`} hint="Their name, and how they know the child" value={who} onChange={(e) => setWho(e.target.value)} className="sm:flex-1" />
        <Button
          variant="ink"
          size="md"
          icon={<UserRoundCheck className="size-4" />}
          disabled={who.trim().length < 2 || run.pending}
          onClick={() => void run.dispatch({ type: "handOff", id, by: who.trim() })}
        >
          Save
        </Button>
      </div>
    </div>
  );
}

function Summary({ runId }: { runId: string }) {
  const run = useRun();
  const d = useData();
  const r = d.getRun(runId);
  const route = d.getRoute(r?.routeId);
  const hours = r?.clockIn ? hoursBetween(r.clockIn, r.clockOut) : 0;
  const miles = r?.endMiles != null && r?.startMiles != null ? Math.max(0, r.endMiles - r.startMiles) : null;
  const delivered = (r?.children ?? []).filter((k) => k.state === "off").length;
  const next = run.runs.find((x) => x.status === "not_started");
  return (
    <div className="mx-auto max-w-md pt-10">
      <div className="rounded-[24px] bg-bus-card p-6 text-[#1d1a2f]">
        <span className="grid size-12 place-items-center rounded-full bg-[#1d1a2f] text-white">
          <Check className="size-6 stroke-[2.5]" />
        </span>
        <h1 className="mt-6 font-display text-[32px] font-medium leading-[1.02] tracking-[-0.045em]">Route closed. Nice work.</h1>
        <p className="mt-2 text-[15px] text-[#1d1a2f]/75">Every rider is accounted for and the van is empty.</p>
        <dl className="mt-6 grid grid-cols-3 gap-3 border-t border-[#1d1a2f]/15 pt-5">
          <div>
            <dt className="text-[13px] text-[#1d1a2f]/70">Hours</dt>
            <dd className="mt-1 font-display text-[24px] font-medium leading-none tracking-[-0.04em] tabular">{hours.toFixed(1)}</dd>
          </div>
          <div>
            <dt className="text-[13px] text-[#1d1a2f]/70">Miles</dt>
            <dd className="mt-1 font-display text-[24px] font-medium leading-none tracking-[-0.04em] tabular">{miles == null ? "–" : miles.toLocaleString()}</dd>
          </div>
          <div>
            <dt className="text-[13px] text-[#1d1a2f]/70">{route?.slot === "am" ? "At school" : "Riders home"}</dt>
            <dd className="mt-1 font-display text-[24px] font-medium leading-none tracking-[-0.04em] tabular">{delivered}</dd>
          </div>
        </dl>
      </div>
      {r?.clockIn ? (
        <p className="mt-4 flex items-center justify-center gap-2 text-[14px] text-ink-muted">
          <Clock3 className="size-4" /> {fmtTime(r.clockIn)} to {fmtTime(r.clockOut)} · sent to the office
        </p>
      ) : null}
      <div className="mt-6 flex justify-center gap-2">
        <Button variant="outline" size="md" href="/hours" linkAs={Link}>
          My hours
        </Button>
        <Button variant="ink" size="md" href={next ? "/start" : "/"} linkAs={Link}>
          {next ? "Start the next run" : "Done"}
        </Button>
      </div>
    </div>
  );
}

function Centered({ eyebrow, title, body, children }: { eyebrow?: string; title: string; body: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-md pt-16 text-center">
      {eyebrow ? <p className="mono-label text-ink-muted">{eyebrow}</p> : null}
      <h1 className="mt-3 font-display text-[28px] font-medium tracking-[-0.04em]">{title}</h1>
      <p className="mt-2 text-[15px] text-ink-muted">{body}</p>
      {children}
    </div>
  );
}

function Back({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} className="mt-6 inline-flex h-12 items-center gap-2 rounded-full bg-ink px-6 text-[15px] font-medium text-cream">
      {label} <ArrowRight className="size-4" />
    </Link>
  );
}
