import type { Metadata } from "next";
import { SignIn } from "@rhk/ui/shell/auth";
import { pendingSignIn, resendSignInCode, signInWithPassword, verifySignInCode } from "@rhk/data/auth-actions";

export const metadata: Metadata = { title: "Sign in" };

export default async function Page() {
  const pending = await pendingSignIn();
  return (
    <SignIn
      session="30 days"
      app="Parents"
      audience="For Rush Hour Kids families. Use the email the office has on file."
      pendingEmail={pending?.email}
      actions={{ password: signInWithPassword, code: verifySignInCode, resend: resendSignInCode }}
    />
  );
}
