"use client";

import { useMemo, useState } from "react";
import { Download, History } from "lucide-react";
import { fmtWhen, type AuditEntry } from "@rhk/data";
import { useData } from "@rhk/data/context";
import { Avatar } from "@rhk/ui/components/avatar";
import { Badge } from "@rhk/ui/components/badge";
import { EmptyState } from "@rhk/ui/components/blocks";
import { Button } from "@rhk/ui/components/button";
import { Card } from "@rhk/ui/components/card";
import { SearchField } from "@rhk/ui/components/controls";
import { Segmented } from "@rhk/ui/components/segmented";
import { DataTable, TableToolbar } from "@rhk/ui/components/table";
import { downloadCsv } from "@rhk/ui/lib/download";
import { toast } from "@rhk/ui/components/toast";
import { PageHeader } from "@rhk/ui/shell/app-shell";

const MONEY = ["payments", "invoices", "invoice_lines", "child_prices", "reminders_sent"];
const RIDES = ["runs", "absences", "vehicle_checks", "incidents", "time_off", "route_stops", "route_stop_children", "routes"];
const FAMILIES = ["families", "family_members", "children", "approved_adults", "applications", "change_requests", "programs", "program_children"];
const group = (e: AuditEntry) => (MONEY.includes(e.table ?? "") ? "money" : RIDES.includes(e.table ?? "") ? "rides" : FAMILIES.includes(e.table ?? "") ? "families" : "other");

export function HistoryView() {
  const d = useData();
  const [q, setQ] = useState("");
  const [g, setG] = useState<"all" | "rides" | "money" | "families">("all");
  const rows = useMemo(
    () => d.audit.filter((e) => (g === "all" ? true : group(e) === g)).filter((e) => !q || `${e.who} ${e.action} ${e.target} ${e.detail}`.toLowerCase().includes(q.toLowerCase())),
    [q, g, d.audit],
  );
  return (
    <>
      <PageHeader
        title="Change history"
        description="Every change to every record: who, what and when. Kept from day one. The latest 400 show here."
        actions={
          <Button
            variant="outline"
            size="sm"
            icon={<Download className="size-4" />}
            disabled={!rows.length}
            onClick={() => {
              downloadCsv("rush-hour-kids-change-history.csv", [["When", "Who", "Action", "Record", "Detail"], ...rows.map((e) => [e.at, e.who, e.action, e.target, e.detail])]);
              toast("Change history downloaded", { body: `${rows.length} changes` });
            }}
          >
            Export
          </Button>
        }
      />
      <Card flush>
        <TableToolbar
          left={
            <Segmented
              value={g}
              onChange={setG}
              options={[
                { value: "all", label: "All" },
                { value: "rides", label: "Rides" },
                ...(d.owner ? [{ value: "money" as const, label: "Money" }] : []),
                { value: "families", label: "Families" },
              ]}
            />
          }
          right={<SearchField size="sm" value={q} onChange={setQ} placeholder="Search people and records" className="w-full sm:w-72" />}
        />
        <DataTable
          dense
          rows={rows}
          rowKey={(e) => String(e.id)}
          empty={<EmptyState icon={<History />} title={d.audit.length ? "No changes match" : "No changes yet"} body={d.audit.length ? undefined : "Every add, change and removal shows up here."} />}
          columns={[
            { key: "at", header: "When", width: "130px", cell: (e) => <span className="font-mono text-[13px] text-ink-muted">{fmtWhen(e.at)}</span> },
            {
              key: "who",
              header: "Who",
              cell: (e) => (
                <span className="flex items-center gap-2.5">
                  <Avatar seed={e.who} name={e.who} size={24} />
                  <span className="whitespace-nowrap">{e.who}</span>
                </span>
              ),
            },
            { key: "action", header: "Action", cell: (e) => <Badge tone={group(e) === "money" ? "good" : group(e) === "rides" ? "info" : "neutral"}>{e.action}</Badge> },
            { key: "target", header: "Record", cell: (e) => <span className="font-medium">{e.target.length === 36 ? "" : e.target}</span>, hideBelow: "sm" },
            { key: "detail", header: "Change", cell: (e) => <span className="text-ink-soft">{e.detail}</span>, hideBelow: "md" },
          ]}
        />
      </Card>
    </>
  );
}
