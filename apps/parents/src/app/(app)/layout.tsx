import { DataProvider } from "@rhk/data/context";
import { serverClient } from "@rhk/data/server";
import { loadSnapshot } from "@rhk/data/snapshot";
import { FamilyProvider, type HistoryRow, type Progress } from "@/components/family";
import { ParentFrame } from "@/components/frame";

const LIVE = ["runs", "run_children", "run_stops", "messages", "conversations", "notifications", "absences", "change_requests", "invoices", "payments", "approved_adults", "children"];

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const sb = await serverClient();
  const [snapshot, progress, history] = await Promise.all([
    loadSnapshot([
      "drivers", "vans", "schools", "families", "children", "routes", "runs", "invoices", "payments",
      "changeRequests", "absences", "conversations", "announcements", "programs",
    ]),
    sb.rpc("my_ride_progress"),
    sb.rpc("my_ride_history"),
  ]);
  return (
    <DataProvider snapshot={snapshot} live={LIVE}>
      <FamilyProvider progress={(progress.data ?? []) as Progress[]} history={(history.data ?? []) as HistoryRow[]}>
        <ParentFrame>{children}</ParentFrame>
      </FamilyProvider>
    </DataProvider>
  );
}
