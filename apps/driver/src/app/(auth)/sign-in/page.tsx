import type { Metadata } from "next";
import { SignIn } from "@rhk/ui/shell/auth";
import { pendingSignIn, resendSignInCode, signInWithPassword, verifySignInCode } from "@rhk/data/auth-actions";

export const metadata: Metadata = { title: "Sign in" };

export default async function Page() {
  const pending = await pendingSignIn();
  return (
    <SignIn
      session="30 days"
      app="Driver"
      audience="For Rush Hour Kids drivers. The office sets up your account."
      pendingEmail={pending?.email}
      actions={{ password: signInWithPassword, code: verifySignInCode, resend: resendSignInCode }}
    />
  );
}
