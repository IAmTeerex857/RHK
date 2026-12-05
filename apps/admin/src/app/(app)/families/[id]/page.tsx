import type { Metadata } from "next";
import { FamilyDetail } from "@/components/families/family-detail";

export const metadata: Metadata = { title: "Family" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <FamilyDetail id={id} />;
}
