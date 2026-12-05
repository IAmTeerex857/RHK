"use client";

import { useRef, useState } from "react";
import { Camera, Download, KeyRound, Lock, LogOut, Phone, Share, ShieldCheck, Smartphone, SquarePlus } from "lucide-react";
import { fmtDateYear } from "@rhk/data";
import { rpc } from "@rhk/data/actions";
import { signOut, changePassword } from "@rhk/data/auth-actions";
import { uploadPhoto } from "@rhk/data/browser";
import { useAction, useData } from "@rhk/data/context";
import { Avatar } from "@rhk/ui/components/avatar";
import { Button } from "@rhk/ui/components/button";
import { Card, CardHeader, Row } from "@rhk/ui/components/card";
import { Field } from "@rhk/ui/components/field";
import { toast } from "@rhk/ui/components/toast";
import { PageHeader } from "@rhk/ui/shell/app-shell";
import { ChangePasswordDialog } from "@rhk/ui/shell/auth";

const digits = (s: string) => s.replace(/\D/g, "");

export function AccountView() {
  const d = useData();
  const me = d.getDriver(d.me.id);
  const van = d.getVan(me?.vanId);
  const [phone, setPhone] = useState(d.me.phone);
  const [phoneError, setPhoneError] = useState<string | undefined>();
  const [pwOpen, setPwOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const { run, pending } = useAction();
  const changed = digits(phone) !== digits(d.me.phone);

  const savePhone = () => {
    if (digits(phone).length !== 10) return setPhoneError("Enter a 10-digit US phone number.");
    setPhoneError(undefined);
    void run(async () => {
      const r = await rpc("set_my_phone", { p_phone: phone.trim() });
      toast(r.ok ? "Phone number updated" : "That didn't save", { body: r.ok ? "The office has been told." : r.message, tone: r.ok ? "good" : "bad" });
    });
  };

  const savePhoto = async (f: File) => {
    setUploading(true);
    try {
      const path = await uploadPhoto("people", d.me.id, f);
      await run(async () => {
        const r = await rpc("set_my_photo", { p_path: path });
        toast(r.ok ? "Photo updated" : "That didn't save", { body: r.ok ? undefined : r.message, tone: r.ok ? "good" : "bad" });
      });
    } catch {
      toast("The photo didn't upload", { body: "Try again, or pick a smaller photo.", tone: "bad" });
    } finally {
      setUploading(false);
    }
  };

  return (
    <>
      <PageHeader title="Account" description="Your details and sign-in." />
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        <div className="flex flex-col gap-4">
          <Card>
            <div className="flex items-center gap-3.5">
              <button
                type="button"
                onClick={() => file.current?.click()}
                disabled={uploading}
                aria-label="Change your photo"
                className="group relative shrink-0 rounded-full focus-visible:outline-2 focus-visible:outline-offset-2"
              >
                <Avatar seed={d.me.id} name={d.me.name} photo={d.me.photo} size={56} />
                <span className="absolute -bottom-0.5 -right-0.5 grid size-6 place-items-center rounded-full border border-line bg-card text-ink shadow-subtle">
                  <Camera className="size-3.5" />
                </span>
              </button>
              <input
                ref={file}
                type="file"
                accept="image/*"
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (f) void savePhoto(f);
                }}
              />
              <div className="min-w-0">
                <p className="text-[16px] font-medium">{d.me.name}</p>
                <p className="truncate text-[14px] text-ink-muted">{uploading ? "Uploading photo…" : me?.since ? `Driver since ${fmtDateYear(me.since)}` : "Driver"}</p>
              </div>
            </div>
            <div className="mt-4">
              <Row label="Email" value={<span className="block max-w-[220px] truncate">{d.me.email}</span>} />
              <Row label="Van" value={van ? `${van.name}${van.plate ? ` · ${van.plate}` : ""}` : "No set van"} />
              <Row label="License expires" value={me?.licenseExpires ? fmtDateYear(me.licenseExpires) : "Not on file"} />
            </div>
            <p className="mt-3 flex items-start gap-2 text-[13px] text-ink-muted">
              <Lock className="mt-0.5 size-3.5 shrink-0" />
              Name, email, van and license are kept by the office. Message them to change these.
            </p>
          </Card>
          <Card>
            <CardHeader title="Your phone number" icon={<Phone className="size-4" />} subtitle="The office calls this number about your runs. Families never see it." />
            <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-start">
              <Field
                label="Mobile number"
                type="tel"
                autoComplete="tel"
                inputMode="tel"
                value={phone}
                onChange={(e) => {
                  setPhone(e.target.value);
                  setPhoneError(undefined);
                }}
                error={phoneError}
                className="sm:flex-1"
              />
              <Button variant="ink" size="md" className="sm:mt-[5px]" disabled={!changed || pending} onClick={savePhone}>
                Save
              </Button>
            </div>
          </Card>
        </div>
        <div className="flex flex-col gap-4">
          <Card>
            <CardHeader title="Add the app to your home screen" icon={<Smartphone className="size-4" />} subtitle="So it opens full screen, like any other app." />
            <ol className="mt-4 flex flex-col gap-3 text-[14px]">
              {[
                { icon: <Share className="size-4" />, text: "Tap Share in Safari, or the menu in Chrome" },
                { icon: <SquarePlus className="size-4" />, text: "Choose “Add to Home Screen”" },
                { icon: <Download className="size-4" />, text: "Open Rush Hour Kids Driver from your home screen" },
              ].map((s) => (
                <li key={s.text} className="flex items-center gap-3">
                  <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-raised">{s.icon}</span>
                  {s.text}
                </li>
              ))}
            </ol>
          </Card>
          <Card>
            <CardHeader title="Sign-in" icon={<ShieldCheck className="size-4" />} />
            <div className="mt-3">
              <Row label="Method" value="Password + emailed code" />
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button variant="outline" size="sm" icon={<KeyRound className="size-4" />} onClick={() => setPwOpen(true)}>
                Change password
              </Button>
              <Button variant="ghost" size="sm" icon={<LogOut className="size-4" />} onClick={() => void signOut()}>
                Sign out
              </Button>
            </div>
          </Card>
        </div>
      </div>
      <ChangePasswordDialog open={pwOpen} onClose={() => setPwOpen(false)} onSave={changePassword} />
    </>
  );
}
