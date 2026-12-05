import { DataProvider } from "@rhk/data/context";
import { loadSnapshot } from "@rhk/data/snapshot";
import { DriverFrame } from "@/components/frame";

const LIVE = ["runs", "run_children", "run_stops", "run_events", "messages", "conversations", "notifications", "absences", "incidents"];

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const snapshot = await loadSnapshot(
    ["drivers", "vans", "schools", "satellites", "children", "routes", "runs", "conversations", "announcements", "courses", "timeOff", "incidents", "checks", "absences"],
    { prepareToday: true },
  );
  return (
    <DataProvider snapshot={snapshot} live={LIVE}>
      <DriverFrame>{children}</DriverFrame>
    </DataProvider>
  );
}
