"use client";

import Link from "next/link";
import { useState } from "react";
import { BadgeCheck, Bus, KeyRound, LogOut, Mail, MessagesSquare, Phone } from "lucide-react";
import { fmtDateYear, fmtPhone } from "@rhk/data";
import { rpc } from "@rhk/data/actions";
import { signOut, changePassword } from "@rhk/data/auth-actions";
import { uploadPhoto } from "@rhk/data/browser";
import { useAction, useData } from "@rhk/data/context";
import { Group, InstallItem, Item, ProfileHead } from "@rhk/ui/components/account";
import { Button } from "@rhk/ui/components/button";
import { Dialog } from "@rhk/ui/components/dialog";
import { Field } from "@rhk/ui/components/field";
import { toast } from "@rhk/ui/components/toast";
import { ChangePasswordDialog } from "@rhk/ui/shell/auth";

const digits = (s: string) => s.replace(/\D/g, "");

export function AccountView() {
  const d = useData();
  const me = d.getDriver(d.me.id);
  const van = d.getVan(me?.vanId);
  const [phoneOpen, setPhoneOpen] = useState(false);
  const [phone, setPhone] = useState(d.me.phone);
  const [phoneError, setPhoneError] = useState<string | undefined>();
  const [pwOpen, setPwOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const { run, pending } = useAction();

  const savePhone = () => {
    if (digits(phone).length !== 10) return setPhoneError("Enter a 10-digit US phone number.");
    setPhoneError(undefined);
    void run(async () => {
      const r = await rpc("set_my_phone", { p_phone: phone.trim() });
      if (r.ok) setPhoneOpen(false);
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
    <div className="max-w-[640px]">
      <ProfileHead id={d.me.id} name={d.me.name} photo={d.me.photo} meta={me?.since ? `Driver since ${fmtDateYear(me.since)}` : "Driver"} onPhoto={(f) => void savePhoto(f)} uploading={uploading} />

      <div className="flex flex-col gap-6">
        <Group title="Details">
          <Item
            icon={<Phone />}
            label="Phone"
            value={d.me.phone ? fmtPhone(d.me.phone) : "Add"}
            onClick={() => {
              setPhone(d.me.phone);
              setPhoneError(undefined);
              setPhoneOpen(true);
            }}
          />
          <Item icon={<Mail />} label="Email" value={d.me.email} />
          <Item icon={<Bus />} label="Van" value={van ? `${van.name}${van.plate ? ` · ${van.plate}` : ""}` : "None set"} />
          <Item icon={<BadgeCheck />} label="License expires" value={me?.licenseExpires ? fmtDateYear(me.licenseExpires) : "Not on file"} />
        </Group>

        <Group>
          <InstallItem appName="Rush Hour Kids Driver" />
          <Item icon={<MessagesSquare />} label="Message the office" href="/messages" linkAs={Link} />
          <Item icon={<KeyRound />} label="Change password" onClick={() => setPwOpen(true)} />
          <Item icon={<LogOut />} label="Sign out" tone="bad" onClick={() => void signOut()} />
        </Group>
      </div>

      <Dialog
        open={phoneOpen}
        onClose={() => setPhoneOpen(false)}
        size="sm"
        title="Your phone number"
        description="The office calls this number about your runs. Families never see it."
        footer={
          <>
            <Button variant="soft" size="sm" onClick={() => setPhoneOpen(false)}>
              Cancel
            </Button>
            <Button variant="ink" size="sm" disabled={digits(phone) === digits(d.me.phone) || pending} onClick={savePhone}>
              Save
            </Button>
          </>
        }
      >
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
        />
      </Dialog>
      <ChangePasswordDialog open={pwOpen} onClose={() => setPwOpen(false)} onSave={changePassword} />
    </div>
  );
}
