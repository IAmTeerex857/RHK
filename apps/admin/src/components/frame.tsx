"use client";

import {
  Banknote,
  Bus,
  CalendarClock,
  ChartColumn,
  FileText,
  History,
  LayoutGrid,
  Map,
  MessageSquare,
  Route as RouteIcon,
  Settings,
  ShieldAlert,
  Ticket,
  Truck,
  Users,
  UserRound,
  Megaphone,
  Receipt,
  Download,
  UserPlus,
} from "lucide-react";
import type { ReactNode } from "react";
import { useMemo } from "react";
import { useData } from "@rhk/data/context";
import { rpc } from "@rhk/data/actions";
import { signOut } from "@rhk/data/auth-actions";
import { ago } from "@rhk/data";
import { AppShell, type NavGroup, type NavItem } from "@rhk/ui/shell/app-shell";
import { routeColor } from "@rhk/ui/lib/route-color";

const today: NavItem = { href: "/", label: "Today", icon: LayoutGrid, key: "t", exact: true };
const live: NavItem = { href: "/live", label: "Live map", icon: Map, key: "l" };

export function AdminFrame({ children }: { children: ReactNode }) {
  const d = useData();
  const waiting = d.applications.filter((a) => a.status === "submitted" || a.status === "fee_paid").length;
  const pendingChanges = d.changeRequests.filter((c) => c.status === "pending").length + d.timeOff.filter((t) => t.status === "pending").length;
  const unread = d.conversations.reduce((s, c) => s + c.unread, 0);
  const openIncidents = d.incidents.filter((i) => i.status !== "closed").length;

  /* Today's runs, nested under Routes with their colour and status. */
  const liveRoutes: NavItem[] = useMemo(
    () =>
      d.todayRuns
        .map((run) => {
          const r = d.getRoute(run.routeId);
          if (!r) return null;
          const late = run.lateMinutes > 0;
          return {
            href: `/routes/${r.id}`,
            label: r.name,
            icon: RouteIcon,
            dot: routeColor(r.id),
            meta: run.status === "done" ? "done" : run.status === "not_started" ? "soon" : late ? `${run.lateMinutes}m late` : "on the road",
            metaTone: late ? "bad" : "muted",
          } satisfies NavItem;
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x))
        .sort((a, b) => a.label.localeCompare(b.label)),
    [d],
  );

  const messages: NavItem = { href: "/messages", label: "Messages", icon: MessageSquare, key: "m", count: unread, alert: true };
  const apps: NavItem = { href: "/applications", label: "Applications", icon: FileText, key: "a", count: waiting };

  const nav: NavGroup[] = [
    { items: [today, live, messages] },
    {
      label: "Operations",
      items: [
        apps,
        { href: "/families", label: "Families", icon: Users, key: "f" },
        { href: "/schedules", label: "Schedules", icon: CalendarClock, key: "s", count: pendingChanges },
        { href: "/routes", label: "Routes", icon: RouteIcon, key: "r", children: liveRoutes },
        { href: "/programs", label: "Trips & programs", icon: Ticket, key: "p" },
      ],
    },
    {
      label: "Team & fleet",
      items: [
        { href: "/drivers", label: "Drivers", icon: UserRound, key: "d" },
        { href: "/fleet", label: "Fleet", icon: Truck, key: "v" },
        { href: "/incidents", label: "Incidents", icon: ShieldAlert, key: "i", count: openIncidents, alert: true },
      ],
    },
    {
      label: d.owner ? "Business · owner" : "Business",
      items: d.owner
        ? [
            { href: "/billing", label: "Billing", icon: Banknote, key: "b" },
            { href: "/reports", label: "Reports", icon: ChartColumn, key: "o" },
          ]
        : [{ href: "/reports", label: "Reports", icon: ChartColumn, key: "o" }],
    },
    {
      label: "Workspace",
      items: [
        { href: "/history", label: "Change history", icon: History, key: "h" },
        { href: "/settings", label: "Settings", icon: Settings, key: "," },
      ],
    },
  ];

  return (
    <AppShell
      app="Office"
      nav={nav}
      user={{ name: d.me.name, role: d.me.role === "owner" ? "Owner" : "Staff", seed: d.me.id, email: d.me.email, photo: d.me.photo }}
      notices={d.notices.map((n) => ({ ...n, time: ago(n.at) }))}
      onReadNotices={() => void rpc("mark_notifications_read", {})}
      onSignOut={() => void signOut()}
      tabs={[today, live, apps, messages]}
      commands={[
        ...(d.owner ? [{ label: "Record a payment", href: "/billing", icon: Receipt }] : []),
        { label: "New announcement", href: "/messages?new=announcement", icon: Megaphone },
        { label: "Add a family", href: "/families?new=family", icon: UserPlus },
        { label: "Export driver hours (CSV)", href: "/drivers", icon: Download },
        ...d.routes.map((r) => ({ label: `Open ${r.name}`, href: `/routes/${r.id}`, icon: Bus, group: "Routes" })),
      ]}
    >
      {children}
    </AppShell>
  );
}
