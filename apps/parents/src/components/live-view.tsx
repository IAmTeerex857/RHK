"use client";

import Link from "next/link";
import { Bus, HeartPulse, MessageSquare, ShieldCheck } from "lucide-react";
import { ago, fmtDateYear, fmtTime, joinNames, routeTone } from "@rhk/data";
import { useVanPositions } from "@rhk/data/context";
import { Avatar } from "@rhk/ui/components/avatar";
import { Badge } from "@rhk/ui/components/badge";
import { EmptyState } from "@rhk/ui/components/blocks";
import { Card, CardHeader } from "@rhk/ui/components/card";
import { GeoMap } from "@rhk/ui/components/geo-map";
import { Tabs } from "@rhk/ui/components/segmented";
import { PageHeader } from "@rhk/ui/shell/app-shell";
import { useState } from "react";
import { useFamily, type Ride } from "./family";
import { childState, receivedBy, rideStatus, stopsLabel } from "./ride-status";

export function LiveView() {
  const { rides, activeRide } = useFamily();
  const [pick, setPick] = useState<string | undefined>(activeRide?.run.id);
  const ride = rides.find((r) => r.run.id === pick) ?? activeRide;

  if (!ride) {
    return (
      <>
        <PageHeader title="Live ride" />
        <Card>
          <EmptyState icon={<Bus />} title="No rides today" body="On school days you can follow the van here from the moment the driver starts the route." />
        </Card>
      </>
    );
  }

  return (
    <>
      {rides.length > 1 ? (
        <Tabs
          className="mb-2 mt-4 lg:mt-6"
          value={ride.run.id}
          onChange={setPick}
          options={rides.map((r) => ({ value: r.run.id, label: r.route.slot === "am" ? "Morning" : "Afternoon" }))}
        />
      ) : null}
      <RideDetail ride={ride} />
    </>
  );
}

function RideDetail({ ride }: { ride: Ride }) {
  const status = rideStatus(ride);
  const running = ride.run.status === "running";
  const pos = useVanPositions(running ? [ride.run.id] : [])[ride.run.id];
  const am = ride.route.slot === "am";
  const color = routeTone(ride.route);
  const stops = [ride.school, ride.stop].filter(Boolean) as NonNullable<Ride["stop"]>[];
  const ordered = am ? [...stops].reverse() : stops;
  const riding = ride.kids.filter((k) => childState(ride, k.id)?.state !== "absent");

  return (
    <>
      <PageHeader
        eyebrow={
          running ? (
            <Badge tone="info" dot>
              Live{pos ? ` · updated ${ago(pos.at)}` : ""}
            </Badge>
          ) : (
            <Badge tone={status.tone === "good" ? "good" : "neutral"}>{status.label}</Badge>
          )
        }
        title={running && !["Home", "At school"].includes(status.label) ? status.label : am ? "Morning ride" : "Afternoon ride"}
        description={status.detail}
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Card flush className="relative overflow-hidden lg:col-span-7">
          {/* Only the school, the van and our own stop. Other families' homes are never shown. */}
          <GeoMap
            className="h-[380px] lg:h-full lg:min-h-[520px]"
            color={color}
            path
            emptyText="The map shows once your stop has an address we can place."
            points={ordered.map((s) => ({
              id: s.id,
              lat: s.lat,
              lng: s.lng,
              label: s.kind === "school" ? "S" : "You",
              title: s.kind === "school" ? s.label : "Your stop",
              state: s.kind === "school" ? "school" : "next",
            }))}
            vans={pos && running ? [{ id: ride.run.id, lat: pos.lat, lng: pos.lng, label: ride.van?.name ?? "Van", tone: "data", color }] : []}
          />
          {running && ride.stopsBefore !== null && !["Home", "At school"].includes(status.label) ? (
            <div className="absolute inset-x-3 bottom-3 flex items-center gap-3 rounded-2xl border border-line bg-card/95 p-3 shadow-float backdrop-blur-md sm:inset-x-auto sm:left-3 sm:w-[360px]">
              <span className="grid size-11 shrink-0 place-items-center rounded-full bg-bus-400 font-mono text-[15px] font-medium text-[#1d1a2f] tabular">{ride.stopsBefore}</span>
              <div className="min-w-0 flex-1">
                <p className="text-[15px] font-medium">{stopsLabel(ride.stopsBefore)}</p>
                <p className="truncate text-[13px] text-ink-muted">{ride.stop?.address || ride.stop?.label}</p>
              </div>
            </div>
          ) : null}
        </Card>

        <div className="flex flex-col gap-4 lg:col-span-5">
          {ride.driver ? (
            <Card>
              <CardHeader title="Your driver" subtitle="Message the office if you need to reach them" />
              <div className="mt-4 flex items-center gap-3.5">
                <Avatar seed={ride.driver.id} name={ride.driver.name} photo={ride.driver.photo} size={56} status={running ? "online" : undefined} />
                <div className="min-w-0 flex-1">
                  <p className="text-[16px] font-medium">{ride.driver.name}</p>
                  <p className="text-[14px] text-ink-muted">
                    {[ride.van ? `${ride.van.name}${ride.van.plate ? ` · ${ride.van.plate}` : ""}` : null, ride.driver.since ? `driving with us since ${fmtDateYear(ride.driver.since)}` : null].filter(Boolean).join(" · ")}
                  </p>
                </div>
              </div>
              <div className="mt-4 flex gap-2">
                <Link href="/messages" className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-xl border border-line-strong bg-card text-[14px] font-medium transition-colors hover:bg-raised">
                  <MessageSquare className="size-4" /> Message the office
                </Link>
              </div>
            </Card>
          ) : null}

          <Card>
            <CardHeader title="Your children" subtitle={am ? "Checked on at your stop, checked off at school" : "Checked on at school, handed off at your stop"} />
            <ul className="mt-4 flex flex-col gap-3">
              {ride.kids.map((k) => {
                const c = childState(ride, k.id);
                return (
                  <li key={k.id} className="flex items-center gap-3">
                    <Avatar seed={k.id} name={k.first} photo={k.photo} size={40} />
                    <div className="min-w-0 flex-1">
                      <p className="text-[15px] font-medium">{k.first}</p>
                      <p className="flex items-center gap-1.5 truncate text-[13px] text-ink-muted">
                        {c?.state === "on" && c.onAt ? (
                          `On since ${fmtTime(c.onAt)}`
                        ) : c?.state === "off" ? (
                          `${am ? "At school" : "Home"} at ${fmtTime(c.at)}${!am && receivedBy(c.receivedBy) ? ` · ${receivedBy(c.receivedBy)}` : ""}`
                        ) : k.medical ? (
                          <>
                            <HeartPulse className="size-3.5 text-bad" /> Driver has the medical note
                          </>
                        ) : (
                          (c?.state === "absent" ? "Not riding today" : "Waiting for pickup")
                        )}
                      </p>
                    </div>
                    <ChildBadge state={c?.state ?? "waiting"} am={am} />
                  </li>
                );
              })}
            </ul>
            {!am && riding.length ? (
              <p className="mt-4 flex items-start gap-2.5 rounded-xl bg-raised p-3 text-[13px] text-ink-soft">
                <ShieldCheck className="mt-0.5 size-4 shrink-0" />
                {riding.every((k) => k.dropOffAlone)
                  ? "The office has OK'd drop-off with no adult home, so the driver drops them at your stop and moves on."
                  : `The driver hands ${riding.some((k) => k.dropOffAlone) ? joinNames(riding.filter((k) => !k.dropOffAlone).map((k) => k.first)) : riding.length > 1 ? "them" : riding[0].first} only to you or an approved adult. If no one's there, the office calls you.`}
              </p>
            ) : null}
          </Card>
        </div>
      </div>
    </>
  );
}

function ChildBadge({ state, am }: { state: string; am: boolean }) {
  if (state === "on")
    return (
      <Badge tone="good" dot>
        On board
      </Badge>
    );
  if (state === "off") return <Badge tone="good">{am ? "At school" : "Home"}</Badge>;
  if (state === "absent") return <Badge>Not riding</Badge>;
  if (state === "held")
    return (
      <Badge tone="bad" dot>
        With the driver
      </Badge>
    );
  return <Badge tone="neutral">Waiting</Badge>;
}
