"use client";

import type { ReactNode } from "react";
import { Bus, CalendarDays, CalendarX2, History, House, MessageSquare, Phone, Receipt, Settings, Ticket, UserPlus, Users } from "lucide-react";
import { ago } from "@rhk/data";
import { rpc } from "@rhk/data/actions";
import { signOut } from "@rhk/data/auth-actions";
import { AppShell, type NavGroup, type NavItem } from "@rhk/ui/shell/app-shell";
import { useFamily } from "./family";

const home: NavItem = { href: "/", label: "Home", icon: House, key: "h", exact: true };
const live: NavItem = { href: "/live", label: "Live ride", icon: Bus, key: "l" };
const schedule: NavItem = { href: "/schedule", label: "Schedule", icon: CalendarDays, key: "s" };

export function ParentFrame({ children }: { children: ReactNode }) {
  const { d, family, kids, openBills, conv, activeRide } = useFamily();
  const bills: NavItem = { href: "/bills", label: "Bills", icon: Receipt, key: "b", count: openBills.length || undefined, alert: openBills.some((b) => b.status === "overdue") };
  const messages: NavItem = { href: "/messages", label: "Messages", icon: MessageSquare, key: "m", count: conv?.unread || undefined };
  const nav: NavGroup[] = [
    { items: [home, live, messages] },
    {
      label: "Family",
      items: [
        { href: "/children", label: "Children", icon: Users, key: "c" },
        schedule,
        bills,
        { href: "/trips", label: "Trips & programs", icon: Ticket, key: "p" },
        { href: "/history", label: "Ride history", icon: History, key: "r" },
      ],
    },
    { label: "Account", items: [{ href: "/account", label: "Account", icon: Settings, key: "," }] },
  ];

  /* The ring on the live button fills as the van works through the stops before ours. */
  const ring =
    activeRide?.run.status === "running" && activeRide.stopsBefore !== null && activeRide.stop
      ? Math.max(0, Math.min(1, 1 - activeRide.stopsBefore / Math.max(1, activeRide.stop.position)))
      : undefined;

  return (
    <AppShell
      app="Parents"
      accountHref="/account"
      narrow
      nav={nav}
      user={{ name: d.me.name, role: family ? `${family.name} family` : "Parent", seed: d.me.id, email: d.me.email, photo: d.me.photo }}
      notices={d.notices.map((n) => ({ ...n, time: ago(n.at) }))}
      onReadNotices={() => void rpc("mark_notifications_read", {})}
      onSignOut={() => void signOut()}
      tabs={[home, schedule, bills, messages]}
      fab={{ href: "/live", label: "Live ride", icon: Bus, tone: "brand", ring }}
      commands={[
        { label: "Report an absence", href: "/schedule", icon: CalendarX2 },
        ...(kids[0] ? [{ label: "Add an approved adult", href: `/children/${kids[0].id}`, icon: UserPlus }] : []),
        { label: "Pay a bill", href: "/bills", icon: Receipt },
        { label: "Call the office", href: `tel:${d.settings.officePhone}`, icon: Phone },
      ]}
    >
      {children}
    </AppShell>
  );
}
