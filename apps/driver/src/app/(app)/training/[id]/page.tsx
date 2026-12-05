import type { Metadata } from "next";
import { CourseView } from "@/components/training-view";

export const metadata: Metadata = { title: "Training" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <CourseView id={id} />;
}
