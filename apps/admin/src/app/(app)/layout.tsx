import { DataProvider } from "@rhk/data/context";
import { loadSnapshot } from "@rhk/data/snapshot";
import { AdminFrame } from "@/components/frame";

const LIVE = ["runs", "run_children", "run_stops", "absences", "incidents", "messages", "conversations", "notifications", "applications", "change_requests", "time_off", "payments", "invoices"];

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const snapshot = await loadSnapshot(
    [
      "staff", "drivers", "vans", "schools", "satellites", "families", "children", "routes", "runs", "applications", "invoices", "payments",
      "changeRequests", "absences", "incidents", "conversations", "announcements", "programs", "courses", "timeOff", "audit", "checks", "service",
    ],
    { prepareToday: true },
  );
  return (
    <DataProvider snapshot={snapshot} live={LIVE}>
      <AdminFrame>{children}</AdminFrame>
    </DataProvider>
  );
}
