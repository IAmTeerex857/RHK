import type { Metadata } from "next";
import { loadFeeApplication } from "@rhk/data/public-actions";
import { FeeView } from "@/components/fee-view";

export const metadata: Metadata = { title: "Application fee", robots: { index: false } };
export const dynamic = "force-dynamic";

/* The link the office emails once a route has room. `ref` is the application's private fee token. */
export default async function Page({ params }: { params: Promise<{ ref: string }> }) {
  const { ref } = await params;
  const app = await loadFeeApplication(ref);
  return <FeeView token={ref} app={app} />;
}
