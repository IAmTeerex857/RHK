"use client";

/*
 * Sign-in for every app (docs/PLAN.md §2): email + password, then the 6-digit code emailed at
 * every sign-in. Also: the office-only "forgot password" page, the set-password page that the
 * office's invite and reset links open, and the change-password dialog for signed-in people.
 * The server actions are passed in by each app (from @rhk/data/auth-actions).
 */

import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, Check, Eye, EyeOff, KeyRound, Lock, LogOut, Mail, Phone, ShieldAlert, ShieldCheck, TimerOff } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Button } from "../components/button";
import { CodeInput } from "../components/controls";
import { Dialog } from "../components/dialog";
import { Field } from "../components/field";
import { LogoMark } from "../components/logo-mark";
import { toast } from "../components/toast";
import { APP_URLS, OFFICE_PHONE, type AppName } from "../lib/apps";
import { cn } from "../lib/cn";
import { useQuery } from "../lib/use-query";

/* ------------------------------------------------------------------ actions (implemented on the server) */

export type AuthResult =
  | { ok: true; email?: string }
  | { ok: false; kind: "bad" | "locked" | "wrong-app" | "inactive" | "wrong" | "expired" | "throttled" | "error"; message: string; app?: "admin" | "driver" | "parents" };

export type SignInActions = {
  password: (email: string, password: string) => Promise<AuthResult>;
  code: (code: string) => Promise<AuthResult>;
  resend: () => Promise<AuthResult>;
};

const APP_NAME = { admin: "Office", driver: "Driver", parents: "Parents" } as const;

/* ------------------------------------------------------------------ helpers */

const fade = {
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -8 },
  transition: { duration: 0.18, ease: [0.22, 1, 0.36, 1] as const },
};

const helpFooter = (
  <>
    Accounts are created by the Rush Hour Kids office. Need help? Call{" "}
    <a href={OFFICE_PHONE.href} className="font-medium text-ink-soft underline-offset-4 hover:underline">
      {OFFICE_PHONE.label}
    </a>
    .
  </>
);

/** Full-screen frame for sign-in and first-time setup: logo and dot grid. */
export function AuthFrame({ app, children, footer, width = 400 }: { app: string; children: ReactNode; footer?: ReactNode; width?: number }) {
  return (
    <div className="relative flex min-h-dvh flex-col bg-canvas">
      <div className="dot-grid pointer-events-none absolute inset-0 [mask-image:radial-gradient(ellipse_at_top,black,transparent_70%)] opacity-70" aria-hidden />
      <header className="relative flex h-16 items-center px-5 sm:px-8">
        <span className="flex items-center gap-2.5">
          <LogoMark className="size-8" />
          <span className="font-display text-[15px] font-medium tracking-[-0.02em]">
            Rush Hour Kids <span className="font-normal text-ink-muted">{app}</span>
          </span>
        </span>
      </header>
      <main className="relative flex flex-1 items-start justify-center px-5 pb-16 pt-[8vh] sm:items-center sm:pt-0">
        <div className="w-full" style={{ maxWidth: width }}>
          {children}
        </div>
      </main>
      {footer ? <footer className="relative px-5 pb-6 text-center text-[13px] text-ink-muted">{footer}</footer> : null}
    </div>
  );
}

/** Icon tile + title + body, the top of every auth state. */
function Head({ icon, title, children, tone = "default" }: { icon?: ReactNode; title: ReactNode; children?: ReactNode; tone?: "default" | "bad" }) {
  return (
    <>
      {icon ? (
        <span
          className={cn(
            "mb-5 grid size-12 place-items-center rounded-2xl border shadow-subtle [&_svg]:size-5",
            tone === "bad" ? "border-[color-mix(in_oklab,var(--color-bad)_18%,transparent)] bg-coral-soft text-bad" : "border-line bg-card text-ink",
          )}
        >
          {icon}
        </span>
      ) : null}
      <h1 className="font-display text-[28px] font-medium tracking-[-0.035em]">{title}</h1>
      {children ? <p className="mt-2 text-[15px] text-ink-muted">{children}</p> : null}
    </>
  );
}

/** Quiet note above a form ("You're signed out."). */
function Note({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <p className="mb-6 flex items-start gap-2.5 rounded-xl border border-line bg-card px-3.5 py-3 text-[14px] text-ink-soft shadow-subtle [&_svg]:mt-0.5 [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-ink-muted">
      {icon}
      <span>{children}</span>
    </p>
  );
}

function PasswordField({ label, value, onChange, autoComplete, error }: { label: string; value: string; onChange: (v: string) => void; autoComplete: string; error?: string }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Field
        label={label}
        type={show ? "text" : "password"}
        autoComplete={autoComplete}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        icon={<Lock className="size-[17px]" />}
        error={error}
        className="[&_input]:pr-12"
      />
      <button
        type="button"
        onClick={() => setShow((s) => !s)}
        aria-label={show ? "Hide password" : "Show password"}
        className="absolute right-2.5 top-[9px] grid size-9 place-items-center rounded-lg text-ink-muted hover:bg-raised hover:text-ink"
      >
        {show ? <EyeOff className="size-[17px]" /> : <Eye className="size-[17px]" />}
      </button>
    </div>
  );
}

/* ------------------------------------------------------------------ sign in */

/**
 * Go into the app once signed in. A full page load asks the server for the data once; a router
 * navigation from here asks twice. Only paths on this site are followed.
 */
function enter(next: string | null, home: string) {
  const to = new URL(next?.startsWith("/") ? next : home, window.location.origin);
  window.location.replace(to.origin === window.location.origin ? to.href : home);
}

type Step = "password" | "code" | "locked" | "wrong-app";

export function SignIn({
  app,
  audience,
  home = "/",
  session,
  actions,
  pendingEmail,
}: {
  app: AppName;
  audience: string;
  home?: string;
  /** How long a session lasts in this app ("12 hours", "30 days"), for the signed-out note. */
  session: string;
  actions: SignInActions;
  /** Set when a password was accepted but the code step isn't done (e.g. after a reload). */
  pendingEmail?: string;
}) {
  const q = useQuery();
  const reason = q.get("reason");
  const next = q.get("next");
  const roleParam = q.get("role") as keyof typeof APP_NAME | null;

  const [step, setStep] = useState<Step>(pendingEmail ? "code" : reason === "wrong-app" && roleParam ? "wrong-app" : "password");
  const [otherApp, setOtherApp] = useState<AppName>(roleParam && APP_NAME[roleParam] ? APP_NAME[roleParam] : app === "Parents" ? "Office" : "Parents");
  const [email, setEmail] = useState(pendingEmail ?? "");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [codeError, setCodeError] = useState<string | undefined>();
  const [wait, setWait] = useState(pendingEmail ? 0 : 0);

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const submitPassword = async (e: FormEvent) => {
    e.preventDefault();
    if (!email.includes("@")) return setError("Enter the email the office has on file.");
    if (!password) return setError("Enter your password.");
    setError(undefined);
    setBusy(true);
    try {
      const r = await actions.password(email, password);
      if (r.ok) {
        setStep("code");
        setWait(30);
        return;
      }
      if (r.kind === "locked") return setStep("locked");
      if (r.kind === "wrong-app" && r.app) {
        setOtherApp(APP_NAME[r.app]);
        return setStep("wrong-app");
      }
      setError(r.message);
    } catch {
      setError("Something went wrong. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const submitCode = async (value = code) => {
    if (value.length < 6 || busy) return;
    setBusy(true);
    try {
      const r = await actions.code(value);
      if (r.ok) {
        enter(next, home);
        return;
      }
      setCode("");
      setCodeError(r.message);
      setBusy(false);
    } catch {
      setCodeError("Something went wrong. Try again.");
      setBusy(false);
    }
  };

  const resend = async () => {
    setCodeError(undefined);
    const r = await actions.resend();
    if (r.ok) {
      setWait(30);
      toast("New code sent", { body: `Check ${email || r.email || "your email"}`, tone: "info" });
    } else if (r.kind === "expired") {
      setStep("password");
      setError(r.message);
    } else {
      setCodeError(r.message);
    }
  };

  return (
    <AuthFrame app={app} footer={helpFooter}>
      <AnimatePresence mode="wait" initial={false}>
        {step === "password" ? (
          <motion.div key="pw" {...fade}>
            {reason === "signed-out" ? <Note icon={<LogOut />}>You&apos;re signed out. Sign in again whenever you need to.</Note> : null}
            {reason === "session-ended" ? (
              <Note icon={<TimerOff />}>For your safety, this app signs you out after {session}. Sign in again to carry on.</Note>
            ) : null}
            <Head title="Sign in">{audience}</Head>
            <form onSubmit={submitPassword} className="mt-8 flex flex-col gap-3" noValidate>
              <Field label="Email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} icon={<Mail className="size-[17px]" />} required />
              <PasswordField label="Password" autoComplete="current-password" value={password} onChange={setPassword} error={error} />
              <Button type="submit" variant="ink" size="md" className="mt-2 w-full" disabled={busy} arrow={!busy}>
                {busy ? "Checking…" : "Continue"}
              </Button>
            </form>
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 text-[14px]">
              <Link href="/forgot-password" className="text-ink-muted underline-offset-4 hover:text-ink hover:underline">
                Forgot password?
              </Link>
              <span className="flex items-center gap-1.5 text-ink-muted">
                <ShieldCheck className="size-4" /> Code check every sign-in
              </span>
            </div>
          </motion.div>
        ) : step === "code" ? (
          <motion.div key="code" {...fade}>
            <button
              type="button"
              onClick={() => {
                setStep("password");
                setCode("");
                setCodeError(undefined);
              }}
              className="mb-6 inline-flex items-center gap-1.5 text-[14px] text-ink-muted hover:text-ink"
            >
              <ArrowLeft className="size-4" /> Back
            </button>
            <Head icon={<Mail />} title="Check your email">
              We sent a 6-digit code to <span className="font-medium text-ink">{email || "your email"}</span>. It expires in 10 minutes.
            </Head>
            <div className="mt-8">
              <CodeInput
                value={code}
                autoFocus
                error={Boolean(codeError)}
                onChange={(v) => {
                  setCode(v);
                  setCodeError(undefined);
                  if (v.length === 6) submitCode(v);
                }}
              />
              {codeError ? (
                <p role="alert" className="mt-3 text-[13px] font-medium text-bad">
                  {codeError}
                </p>
              ) : null}
            </div>
            <Button variant="ink" className="mt-5 w-full" disabled={code.length < 6 || busy} onClick={() => submitCode()}>
              {busy ? "Signing in…" : "Verify and sign in"}
            </Button>
            <p className="mt-5 text-center text-[14px] text-ink-muted">
              Didn&apos;t get it? Check spam, or{" "}
              {wait > 0 ? (
                <span className="tabular">send a new code in {wait}s</span>
              ) : (
                <button type="button" onClick={resend} className="font-medium text-ink underline-offset-4 hover:underline">
                  send a new code
                </button>
              )}
            </p>
          </motion.div>
        ) : step === "locked" ? (
          <motion.div key="locked" {...fade}>
            <Head icon={<ShieldAlert />} tone="bad" title="Sign-in is paused">
              There were too many tries for this account, so we&apos;ve paused sign-in for a few minutes to keep it safe. Wait a little, then try again, or call the office.
            </Head>
            <div className="mt-8 flex flex-col gap-2.5">
              <Button href={OFFICE_PHONE.href} variant="ink" className="w-full" icon={<Phone className="size-4" />}>
                Call {OFFICE_PHONE.label}
              </Button>
              <Button variant="outline" className="w-full" onClick={() => setStep("password")}>
                Back to sign in
              </Button>
            </div>
          </motion.div>
        ) : (
          <motion.div key="wrong" {...fade}>
            <Head icon={<KeyRound />} title={`This is a${otherApp === "Office" ? "n" : ""} ${otherApp.toLowerCase()} account`}>
              {email ? <span className="font-medium text-ink">{email}</span> : "This account"} signs in to the Rush Hour Kids {otherApp} app, not the {app} app.
            </Head>
            <div className="mt-8 flex flex-col gap-2.5">
              <Button href={`${APP_URLS[otherApp]}/sign-in`} variant="ink" className="w-full" arrow>
                Open the {otherApp} app
              </Button>
              <Button
                variant="outline"
                className="w-full"
                onClick={() => {
                  setStep("password");
                  setPassword("");
                }}
              >
                Use a different account
              </Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </AuthFrame>
  );
}

/* ------------------------------------------------------------------ forgot password (office only) */

export function ForgotPassword({ app }: { app: AppName }) {
  const office = app === "Office";
  return (
    <AuthFrame app={app} footer={helpFooter}>
      <Link href="/sign-in" className="mb-6 inline-flex items-center gap-1.5 text-[14px] text-ink-muted hover:text-ink">
        <ArrowLeft className="size-4" /> Back to sign in
      </Link>
      <Head icon={<KeyRound />} title="Forgot your password?">
        {office ? "For your safety, only an owner can reset an office password." : "For your safety, only the Rush Hour Kids office can reset a password."}
      </Head>
      <ol className="mt-8 flex flex-col gap-3">
        {(office
          ? ["Ask an owner to send you a reset link from Settings, Team", "Open the email and choose a new password", "Sign in with it, then enter the emailed code"]
          : ["Call the office and ask for a reset link", "Open the email and choose a new password", "Sign in with it, then enter the emailed code"]
        ).map((t, i) => (
          <li key={t} className="flex items-center gap-3 text-[15px]">
            <span className="grid size-7 shrink-0 place-items-center rounded-full border border-line bg-card font-mono text-[12px] text-ink-muted tabular">{i + 1}</span>
            {t}
          </li>
        ))}
      </ol>
      {!office ? (
        <Button href={OFFICE_PHONE.href} variant="ink" className="mt-8 w-full" icon={<Phone className="size-4" />}>
          Call {OFFICE_PHONE.label}
        </Button>
      ) : null}
    </AuthFrame>
  );
}

/* ------------------------------------------------------------------ set password (invite or reset link) */

function usePasswordChecks(pw: string) {
  return [
    { ok: pw.length >= 8, label: "8 or more characters" },
    { ok: /\d/.test(pw), label: "A number" },
    { ok: /[A-Z]/.test(pw), label: "An uppercase letter" },
  ];
}

function Checks({ checks }: { checks: { ok: boolean; label: string }[] }) {
  return (
    <ul className="mt-1 grid gap-1.5 text-[13px]">
      {checks.map((c) => (
        <li key={c.label} className={cn("flex items-center gap-2 transition-colors", c.ok ? "text-good" : "text-ink-muted")}>
          <span className={cn("grid size-4 place-items-center rounded-full border transition-colors", c.ok ? "border-transparent bg-mint-soft" : "border-line-strong")}>
            {c.ok ? <Check className="size-2.5 stroke-[3]" /> : null}
          </span>
          {c.label}
        </li>
      ))}
    </ul>
  );
}

export function SetPassword({
  app,
  token,
  action,
  home = "/",
}: {
  app: AppName;
  /** The one-time token from the emailed link. */
  token?: string;
  action: (token: string, password: string) => Promise<AuthResult>;
  home?: string;
}) {
  const q = useQuery();
  const reset = q.get("type") === "reset";
  const [pw, setPw] = useState("");
  const [again, setAgain] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [expired, setExpired] = useState(!token);
  const [elsewhere, setElsewhere] = useState<AppName | null>(null);
  const checks = usePasswordChecks(pw);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!checks.every((c) => c.ok)) return setError("Your password needs everything in the list.");
    if (pw !== again) return setError("The two passwords don't match.");
    if (!token) return setExpired(true);
    setError(undefined);
    setBusy(true);
    try {
      const r = await action(token, pw);
      if (r.ok) {
        enter(null, home);
        return;
      }
      if (r.kind === "expired") return setExpired(true);
      if (r.kind === "wrong-app" && r.app) return setElsewhere(APP_NAME[r.app]);
      setError(r.message);
    } catch {
      setError("Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  };

  if (elsewhere) {
    return (
      <AuthFrame app={app} footer={helpFooter}>
        <span className="mb-5 grid size-12 place-items-center rounded-2xl bg-mint-soft text-good">
          <Check className="size-5 stroke-[2.5]" />
        </span>
        <h1 className="font-display text-[28px] font-medium tracking-[-0.035em]">Password saved</h1>
        <p className="mt-2 text-[15px] text-ink-muted">Your account uses the Rush Hour Kids {elsewhere} app. Sign in there with your new password.</p>
        <Button href={`${APP_URLS[elsewhere]}/sign-in`} variant="ink" className="mt-8 w-full" arrow>
          Open the {elsewhere} app
        </Button>
      </AuthFrame>
    );
  }

  if (expired) {
    return (
      <AuthFrame app={app} footer={helpFooter}>
        <Head icon={<TimerOff />} title="This link has expired">
          Password links work once and only for a short time. Ask the office to send you a new one.
        </Head>
        <div className="mt-8 flex flex-col gap-2.5">
          <Button href={OFFICE_PHONE.href} variant="ink" className="w-full" icon={<Phone className="size-4" />}>
            Call {OFFICE_PHONE.label}
          </Button>
          <Button href="/sign-in" variant="outline" className="w-full">
            Back to sign in
          </Button>
        </div>
      </AuthFrame>
    );
  }

  return (
    <AuthFrame app={app} footer={helpFooter}>
      <Head title={reset ? "Choose a new password" : "Set your password"}>
        {reset
          ? "The office sent you this link. Your old password stops working once you save a new one."
          : "Choose a password for your Rush Hour Kids account. You'll also get a code by email each time you sign in."}
      </Head>
      <form onSubmit={submit} className="mt-8 flex flex-col gap-3" noValidate>
        <PasswordField label="New password" autoComplete="new-password" value={pw} onChange={setPw} />
        <PasswordField label="Type it again" autoComplete="new-password" value={again} onChange={setAgain} error={error} />
        <Checks checks={checks} />
        <Button type="submit" variant="ink" className="mt-3 w-full" disabled={busy} arrow={!busy}>
          {busy ? "Saving…" : "Save and sign in"}
        </Button>
      </form>
    </AuthFrame>
  );
}

/* ------------------------------------------------------------------ change password (signed in) */

export function ChangePasswordDialog({ open, onClose, onSave }: { open: boolean; onClose: () => void; onSave: (current: string, next: string) => Promise<AuthResult> }) {
  const [busy, setBusy] = useState(false);
  const [current, setCurrent] = useState("");
  const [pw, setPw] = useState("");
  const [again, setAgain] = useState("");
  const [error, setError] = useState<string | undefined>();
  const checks = usePasswordChecks(pw);
  const close = () => {
    setCurrent("");
    setPw("");
    setAgain("");
    setError(undefined);
    onClose();
  };
  const save = async () => {
    if (!current) return setError("Enter your current password first.");
    if (!checks.every((c) => c.ok)) return setError("Your new password needs everything in the list.");
    if (pw !== again) return setError("The two new passwords don't match.");
    setBusy(true);
    const r = await onSave(current, pw).catch(() => ({ ok: false as const, kind: "error" as const, message: "Something went wrong. Try again." }));
    setBusy(false);
    if (!r.ok) return setError(r.message);
    toast("Password changed", { body: "Use it the next time you sign in." });
    close();
  };
  return (
    <Dialog
      open={open}
      onClose={close}
      size="sm"
      icon={<KeyRound className="size-5" />}
      title="Change password"
      description="Forgot your current one? The office can send you a reset link."
      footer={
        <>
          <Button variant="soft" size="sm" onClick={close}>
            Cancel
          </Button>
          <Button variant="ink" size="sm" onClick={save} disabled={busy}>
            {busy ? "Saving…" : "Save password"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <PasswordField label="Current password" autoComplete="current-password" value={current} onChange={setCurrent} />
        <PasswordField label="New password" autoComplete="new-password" value={pw} onChange={setPw} />
        <PasswordField label="Type the new one again" autoComplete="new-password" value={again} onChange={setAgain} error={error} />
        <Checks checks={checks} />
      </div>
    </Dialog>
  );
}
