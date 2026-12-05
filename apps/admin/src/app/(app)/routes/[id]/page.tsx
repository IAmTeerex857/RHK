import type { Metadata } from "next";
import { RouteDetail } from "@/components/routes/route-detail";

export const metadata: Metadata = { title: "Route" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <RouteDetail id={id} />;
}
