import type { Metadata } from "next";
import { SetPassword } from "@rhk/ui/shell/auth";
import { setPasswordWithToken } from "@rhk/data/auth-actions";

export const metadata: Metadata = { title: "Set your password" };

export default async function Page({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  return <SetPassword app="Parents" token={token} action={setPasswordWithToken} home="/welcome" />;
}
