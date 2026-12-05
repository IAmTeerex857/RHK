"use client";

import { useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { FileSpreadsheet, Plus, Upload, Users } from "lucide-react";
import { balanceOf, csvObjects, money, parseCsv, primaryGuardian } from "@rhk/data";
import { useData } from "@rhk/data/context";
import { save, upsert } from "@rhk/data/actions";
import { createFamily, importFamilies } from "@rhk/data/office-actions";
import { Avatar, AvatarStack } from "@rhk/ui/components/avatar";
import { Badge } from "@rhk/ui/components/badge";
import { EmptyState } from "@rhk/ui/components/blocks";
import { Button } from "@rhk/ui/components/button";
import { Card } from "@rhk/ui/components/card";
import { SearchField, Select, Switch } from "@rhk/ui/components/controls";
import { Dialog, Sheet } from "@rhk/ui/components/dialog";
import { Field } from "@rhk/ui/components/field";
import { Segmented } from "@rhk/ui/components/segmented";
import { DataTable, TableToolbar } from "@rhk/ui/components/table";
import { toast } from "@rhk/ui/components/toast";
import { downloadCsv } from "@rhk/ui/lib/download";
import { PageHeader } from "@rhk/ui/shell/app-shell";

const blank = { name: "", email: "", phone: "", address: "", city: "", first: "", last: "", school: "", service: "both", plan: "weekly", price: "", note: "", invite: true };

export function FamiliesView() {
  const d = useData();
  const router = useRouter();
  const params = useSearchParams();
  const { families, childrenOf, schools, invoices, owner } = d;
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<"all" | "balance" | "paused">("all");
  const [importOpen, setImportOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(params.get("new") === "family");
  const [busy, setBusy] = useState(false);
  const [invite, setInvite] = useState(true);
  const [file, setFile] = useState<{ name: string; size: number; rows: string[][] | null } | null>(null);
  const [nf, setNf] = useState(blank);
  const [addErr, setAddErr] = useState<string | undefined>();
  const balance = (id: string) => (owner ? balanceOf(id, invoices) : 0);
  const closeImport = () => {
    setImportOpen(false);
    setFile(null);
  };

  const create = async () => {
    if (!nf.name.trim() || !nf.first.trim() || !nf.last.trim()) return setAddErr("Add the parent's name and the child's first and last name.");
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(nf.email.trim())) return setAddErr("Enter the parent's email. The invite goes there.");
    if (owner && nf.price && !(Number(nf.price) >= 0)) return setAddErr("Enter the price as a number, like 95.");
    setAddErr(undefined);
    setBusy(true);
    const last = nf.name.trim().split(" ").slice(-1)[0];
    const fam = await createFamily({
      name: last,
      address: nf.address,
      city: nf.city,
      cadence: nf.plan as "weekly" | "monthly",
      guardian: { name: nf.name, email: nf.email, phone: nf.phone },
      invite: nf.invite,
    });
    if (!fam.ok || !fam.id) {
      setBusy(false);
      return setAddErr(fam.ok ? "Something went wrong." : fam.message);
    }
    const child = await save("children", {
      family_id: fam.id,
      first: nf.first.trim(),
      last: nf.last.trim(),
      school_id: nf.school || null,
      service: nf.service,
      status: "active",
    });
    if (child.ok && child.id && owner && nf.price) await upsert("child_prices", { child_id: child.id, price: Number(nf.price), note: nf.note.trim() }, "child_id");
    setBusy(false);
    setAddOpen(false);
    toast(`${last} family created`, { body: nf.invite ? `Set-password email sent to ${nf.email.trim()}` : "No email sent yet. Send the invite from the family page." });
    setNf(blank);
    router.push(`/families/${fam.id}`);
  };

  const runImport = async () => {
    if (!file?.rows) return;
    setBusy(true);
    const r = await importFamilies(csvObjects(file.rows), invite);
    setBusy(false);
    if (!r.ok) return toast("Import failed", { body: r.message, tone: "bad" });
    closeImport();
    const f = r.data!;
    toast(`${f.children} ${f.children === 1 ? "child" : "children"} imported`, {
      body: `${f.families} new ${f.families === 1 ? "family" : "families"}${f.failed.length ? ` · ${f.failed.length} rows skipped (row ${f.failed.map((x) => x.row).slice(0, 5).join(", ")})` : ""}`,
      tone: f.failed.length ? "bad" : undefined,
    });
    router.refresh();
  };

  const rows = useMemo(
    () =>
      families
        .filter((f) => (filter === "balance" ? balance(f.id) > 0 : filter === "paused" ? f.status === "paused" : true))
        .filter((f) => {
          if (!q) return true;
          const hay = `${f.name} ${f.guardians.map((g) => g.name).join(" ")} ${childrenOf(f.id).map((c) => c.first).join(" ")} ${f.city}`.toLowerCase();
          return hay.includes(q.toLowerCase());
        }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [q, filter, families, invoices],
  );
  const kids = families.reduce((n, f) => n + childrenOf(f.id).filter((c) => c.status === "active").length, 0);

  return (
    <>
      <PageHeader
        title="Families"
        description={families.length ? `${families.length} ${families.length === 1 ? "family" : "families"} · ${kids} ${kids === 1 ? "child" : "children"} riding · import your existing list to skip the application and fee.` : "Add families one by one, or import your existing list. Imported families skip the application and fee."}
        actions={
          <>
            <Button variant="outline" size="sm" icon={<Upload className="size-4" />} onClick={() => setImportOpen(true)}>
              Import spreadsheet
            </Button>
            <Button variant="ink" size="sm" icon={<Plus className="size-4" />} onClick={() => setAddOpen(true)}>
              Add family
            </Button>
          </>
        }
      />
      <Card flush>
        <TableToolbar
          left={
            <Segmented
              aria-label="Filter"
              value={filter}
              onChange={setFilter}
              options={[
                { value: "all", label: "All", count: families.length },
                ...(owner ? [{ value: "balance" as const, label: "Owe money", count: families.filter((f) => balance(f.id) > 0).length }] : []),
                { value: "paused", label: "Paused", count: families.filter((f) => f.status === "paused").length },
              ]}
            />
          }
          right={<SearchField placeholder="Search families, children, cities" value={q} onChange={setQ} size="sm" className="w-full sm:w-72" />}
        />
        <DataTable
          rows={rows}
          rowKey={(f) => f.id}
          href={(f) => `/families/${f.id}`}
          empty={
            families.length ? (
              <EmptyState icon={<Users />} title="No families found" body="Try another name, or clear the filter." />
            ) : (
              <EmptyState
                icon={<Users />}
                title="No families yet"
                body="Add a family, import your current list from a spreadsheet, or approve an application from the website."
                action={
                  <Button variant="ink" size="sm" icon={<Plus className="size-4" />} onClick={() => setAddOpen(true)}>
                    Add family
                  </Button>
                }
              />
            )
          }
          columns={[
            {
              key: "family",
              header: "Family",
              sort: (f) => f.name,
              cell: (f) => (
                <span className="flex items-center gap-3">
                  <Avatar seed={primaryGuardian(f)?.id ?? f.id} name={primaryGuardian(f)?.name ?? f.name} photo={primaryGuardian(f)?.photo} size={32} />
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{f.name}</span>
                    <span className="block truncate text-[13px] text-ink-muted">{f.guardians.map((g) => g.name.split(" ")[0]).join(" & ") || "No parent yet"}</span>
                  </span>
                </span>
              ),
            },
            {
              key: "children",
              header: "Children",
              cell: (f) => {
                const cs = childrenOf(f.id);
                return (
                  <span className="flex items-center gap-2.5">
                    {cs.length ? <AvatarStack size={26} people={cs.map((c) => ({ seed: c.id, name: c.first, photo: c.photo }))} /> : null}
                    <span className="truncate text-ink-soft">{cs.map((c) => c.first).join(", ") || "None yet"}</span>
                  </span>
                );
              },
              hideBelow: "sm",
            },
            { key: "area", header: "Area", sort: (f) => f.city, cell: (f) => <span className="text-ink-soft">{f.area || f.city || "Not set"}</span>, hideBelow: "lg" },
            { key: "plan", header: "Plan", sort: (f) => f.cadence, cell: (f) => <span className="capitalize text-ink-soft">{f.cadence}</span>, hideBelow: "md" },
            { key: "since", header: "Since", sort: (f) => f.joined, cell: (f) => <span className="text-ink-muted">{new Date(`${f.joined}T12:00:00`).toLocaleDateString("en-US", { month: "short", year: "numeric" })}</span>, hideBelow: "xl" },
            ...(owner
              ? [
                  {
                    key: "balance",
                    header: "Balance",
                    align: "right" as const,
                    sort: (f: (typeof rows)[number]) => balance(f.id),
                    cell: (f: (typeof rows)[number]) => <span className={`font-mono tabular ${balance(f.id) > 0 ? "text-ink" : "text-ink-muted"}`}>{money(balance(f.id))}</span>,
                  },
                ]
              : []),
            {
              key: "status",
              header: "Status",
              align: "right",
              cell: (f) =>
                f.status === "active" ? (
                  <Badge tone="good" dot>
                    Active
                  </Badge>
                ) : (
                  <Badge dot>{f.status === "paused" ? "Paused" : f.status === "ended" ? "Ended" : "Pending"}</Badge>
                ),
              hideBelow: "sm",
            },
          ]}
        />
      </Card>

      <Dialog
        open={importOpen}
        onClose={closeImport}
        icon={<FileSpreadsheet className="size-5" />}
        title="Import families"
        description="Existing families skip the application and the $25 fee."
        footer={
          <>
            <Button variant="soft" size="sm" onClick={closeImport}>
              Cancel
            </Button>
            <Button variant="ink" size="sm" disabled={busy || !file?.rows || file.rows.length < 2} onClick={runImport}>
              {busy ? "Importing…" : file?.rows ? `Import ${Math.max(0, file.rows.length - 1)} rows` : "Import"}
            </Button>
          </>
        }
      >
        {file ? (
          <div className="rounded-2xl border border-line">
            <div className="flex items-center gap-3 border-b border-line px-4 py-3">
              <FileSpreadsheet className="size-5 text-ink-muted" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[14px] font-medium">{file.name}</span>
                <span className="block text-[12px] text-ink-muted">
                  {(file.size / 1024).toFixed(1)} KB{file.rows ? ` · ${Math.max(0, file.rows.length - 1)} rows` : ""}
                </span>
              </span>
              <button type="button" onClick={() => setFile(null)} className="text-[13px] font-medium text-ink-muted hover:text-ink">
                Change
              </button>
            </div>
            {file.rows ? (
              file.rows.length > 1 ? (
                <div className="scrollbar-none overflow-x-auto">
                  <table className="w-full text-left text-[12px]">
                    <thead className="text-ink-muted">
                      <tr>
                        {file.rows[0].slice(0, 5).map((h, i) => (
                          <th key={i} className="whitespace-nowrap px-4 py-2 font-mono font-normal">
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {file.rows.slice(1, 6).map((r, i) => (
                        <tr key={i} className="border-t border-line">
                          {r.slice(0, 5).map((c, k) => (
                            <td key={k} className="whitespace-nowrap px-4 py-2">
                              {c}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {file.rows.length > 6 ? <p className="border-t border-line px-4 py-2 text-[12px] text-ink-muted">and {file.rows.length - 6} more rows</p> : null}
                </div>
              ) : (
                <p className="px-4 py-3 text-[13px] text-bad">This file has no rows under the headings.</p>
              )
            ) : (
              <p className="px-4 py-3 text-[13px] text-bad">This is an Excel file. In Excel, choose File, Save As, CSV, then pick that file here.</p>
            )}
          </div>
        ) : (
          <label className="flex cursor-pointer flex-col items-center rounded-2xl border border-dashed border-line-strong bg-raised/60 px-6 py-10 text-center transition-colors hover:bg-raised">
            <Upload className="size-6 text-ink-muted" />
            <span className="mt-3 text-[15px] font-medium">Choose a spreadsheet</span>
            <span className="mt-1 text-[13px] text-ink-muted">CSV · one row per child (save Excel files as CSV first)</span>
            <input
              type="file"
              accept=".csv,.xlsx"
              className="sr-only"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                const rows = f.name.toLowerCase().endsWith(".csv") ? parseCsv(await f.text()) : null;
                setFile({ name: f.name, size: f.size, rows });
                e.target.value = "";
              }}
            />
          </label>
        )}
        <div className="mt-4 rounded-xl border border-line p-4">
          <p className="text-[13px] font-medium">Columns we look for</p>
          <p className="mt-1.5 font-mono text-[12px] leading-relaxed text-ink-muted">
            parent_name, parent_email, parent_phone, address, child_first, child_last, age, grade, school, service (both | am | pm), days, plan (weekly | monthly){owner ? ", price, price_note" : ""}
          </p>
          <button
            type="button"
            onClick={() =>
              downloadCsv("rush-hour-kids-import-template.csv", [
                ["parent_name", "parent_email", "parent_phone", "address", "child_first", "child_last", "age", "grade", "school", "service", "days", "plan", "price"],
                ["Jane Parent", "jane@example.com", "(678) 555-0100", "123 Main St, Douglasville", "Sam", "Parent", "8", "3rd", schools[0]?.name ?? "School name", "both", "mon tue wed thu fri", "weekly", "95"],
              ])
            }
            className="mt-3 text-[13px] font-medium text-ink underline-offset-4 hover:underline"
          >
            Download a template
          </button>
        </div>
        <div className="mt-4">
          <Switch checked={invite} onChange={setInvite} label="Email each new parent a set-password link" description="Turn off to send invites later from each family's page." />
        </div>
      </Dialog>

      <Sheet
        open={addOpen}
        onClose={() => setAddOpen(false)}
        icon={<Plus className="size-5" />}
        title="Add a family"
        description="We'll email the parent a link to set their password."
        footer={
          <>
            <Button variant="soft" size="sm" onClick={() => setAddOpen(false)}>
              Cancel
            </Button>
            <Button variant="ink" size="sm" onClick={create} disabled={busy}>
              {busy ? "Creating…" : nf.invite ? "Create and invite" : "Create"}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <p className="text-[13px] font-medium text-ink-muted">Parent or guardian</p>
          <Field label="Full name" value={nf.name} onChange={(e) => setNf((x) => ({ ...x, name: e.target.value }))} />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Email" type="email" value={nf.email} onChange={(e) => setNf((x) => ({ ...x, email: e.target.value }))} />
            <Field label="Phone" type="tel" value={nf.phone} onChange={(e) => setNf((x) => ({ ...x, phone: e.target.value }))} />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[2fr_1fr]">
            <Field label="Street address" value={nf.address} onChange={(e) => setNf((x) => ({ ...x, address: e.target.value }))} />
            <Field label="City" value={nf.city} onChange={(e) => setNf((x) => ({ ...x, city: e.target.value }))} />
          </div>
          <p className="mt-3 text-[13px] font-medium text-ink-muted">First child</p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="First name" value={nf.first} onChange={(e) => setNf((x) => ({ ...x, first: e.target.value }))} />
            <Field label="Last name" value={nf.last} onChange={(e) => setNf((x) => ({ ...x, last: e.target.value }))} />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Select label="School" value={nf.school} onChange={(e) => setNf((x) => ({ ...x, school: e.target.value }))}>
              <option value="">{schools.length ? "Choose a school" : "Add schools under Routes first"}</option>
              {schools.map((sc) => (
                <option key={sc.id} value={sc.id}>
                  {sc.name}
                </option>
              ))}
            </Select>
            <Select label="Service" value={nf.service} onChange={(e) => setNf((x) => ({ ...x, service: e.target.value }))}>
              <option value="both">Before and after school</option>
              <option value="pm">After school only</option>
              <option value="am">Before school only</option>
            </Select>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Select label="Plan" value={nf.plan} onChange={(e) => setNf((x) => ({ ...x, plan: e.target.value }))}>
              <option value="weekly">Weekly · due Fridays</option>
              <option value="monthly">Monthly · due 2nd Friday</option>
            </Select>
            {owner ? <Field label={`Price per ${nf.plan === "weekly" ? "week" : "month"}`} inputMode="decimal" value={nf.price} onChange={(e) => setNf((x) => ({ ...x, price: e.target.value }))} /> : null}
          </div>
          {owner ? <Field label="Price note" hint="Optional. For example: sibling half off" value={nf.note} onChange={(e) => setNf((x) => ({ ...x, note: e.target.value }))} /> : <p className="text-[13px] text-ink-muted">An owner sets the price.</p>}
          <Switch checked={nf.invite} onChange={(v) => setNf((x) => ({ ...x, invite: v }))} label="Email the parent a set-password link now" />
          {addErr ? <p className="text-[13px] font-medium text-bad">{addErr}</p> : null}
        </div>
      </Sheet>
    </>
  );
}
