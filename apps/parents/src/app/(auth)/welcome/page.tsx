import type { Metadata } from "next";
import { DataProvider } from "@rhk/data/context";
import { loadSnapshot } from "@rhk/data/snapshot";
import { FamilyProvider } from "@/components/family";
import { WelcomeView } from "@/components/welcome-view";

export const metadata: Metadata = { title: "Welcome" };

export default async function Page() {
  const snapshot = await loadSnapshot(["families", "children", "schools"]);
  return (
    <DataProvider snapshot={snapshot}>
      <FamilyProvider progress={[]} history={[]}>
        <WelcomeView />
      </FamilyProvider>
    </DataProvider>
  );
}
