"use client";

/*
 * Account screen pieces shared by the three apps: a profile head, grouped rows like a phone's settings
 * screen, and an "add to home screen" row that only shows when the app isn't installed yet.
 */

import { useEffect, useRef, useState, type ComponentType, type ReactNode } from "react";
import { Camera, ChevronRight, Download, Share, SquarePlus } from "lucide-react";
import { Avatar } from "./avatar";
import { Button } from "./button";
import { Dialog } from "./dialog";
import { cn } from "../lib/cn";

export function ProfileHead({ id, name, photo, meta, onPhoto, uploading }: { id: string; name: string; photo?: string | null; meta?: ReactNode; onPhoto?: (f: File) => void; uploading?: boolean }) {
  const file = useRef<HTMLInputElement>(null);
  return (
    <div className="flex items-center gap-4 pb-6 pt-4 lg:pt-6">
      <button
        type="button"
        onClick={() => file.current?.click()}
        disabled={!onPhoto || uploading}
        aria-label="Change your photo"
        className="relative shrink-0 rounded-full focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        <Avatar seed={id} name={name} photo={photo ?? undefined} size={72} className={cn(uploading && "opacity-50")} />
        {onPhoto ? (
          <span className="absolute -bottom-0.5 -right-0.5 grid size-7 place-items-center rounded-full border border-line bg-card text-ink shadow-subtle">
            <Camera className="size-3.5" />
          </span>
        ) : null}
      </button>
      {onPhoto ? (
        <input
          ref={file}
          type="file"
          accept="image/*"
          className="sr-only"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) onPhoto(f);
          }}
        />
      ) : null}
      <div className="min-w-0">
        <h1 className="truncate font-display text-[24px] font-medium leading-[1.15] tracking-[-0.03em] text-ink sm:text-[28px]">{name}</h1>
        {meta ? <p className="mt-1 truncate text-[15px] text-ink-muted">{uploading ? "Uploading photo…" : meta}</p> : null}
      </div>
    </div>
  );
}

export function Group({ title, footer, children, className }: { title?: ReactNode; footer?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={className}>
      {title ? <h2 className="mb-2 px-1 text-[13px] font-medium text-ink-muted">{title}</h2> : null}
      <div className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-card">{children}</div>
      {footer ? <div className="mt-2 px-1 text-[13px] text-ink-muted">{footer}</div> : null}
    </section>
  );
}

type LinkComp = ComponentType<{ href: string; className?: string; children?: ReactNode }>;

/** One row in a Group: a label and value, a switch, or a button that opens something. */
export function Item({
  icon,
  label,
  value,
  onClick,
  href,
  linkAs,
  tone,
  control,
}: {
  icon?: ReactNode;
  label: ReactNode;
  value?: ReactNode;
  onClick?: () => void;
  href?: string;
  linkAs?: LinkComp;
  tone?: "bad";
  /** A control on the right (a switch); the row itself isn't clickable then. */
  control?: ReactNode;
}) {
  const action = Boolean(onClick || href);
  const body = (
    <>
      {icon ? <span className={cn("grid size-5 shrink-0 place-items-center text-ink-muted [&>svg]:size-[18px]", tone === "bad" && "text-bad")}>{icon}</span> : null}
      <span className={cn("min-w-0 flex-1 text-[15px] text-ink", tone === "bad" && "text-bad")}>{label}</span>
      {value != null ? <span className="min-w-0 max-w-[60%] truncate text-right text-[15px] text-ink-muted tabular">{value}</span> : null}
      {control}
      {action && tone !== "bad" ? <ChevronRight className="size-4 shrink-0 text-ink-muted" /> : null}
    </>
  );
  const cls = "flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left";
  if (href && linkAs) {
    const L = linkAs;
    return (
      <L href={href} className={cn(cls, "transition-colors hover:bg-raised/60")}>
        {body}
      </L>
    );
  }
  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={cn(cls, "transition-colors hover:bg-raised/60 focus-visible:bg-raised/60 focus-visible:outline-none")}>
        {body}
      </button>
    );
  }
  return <div className={cls}>{body}</div>;
}

/** "Add to home screen", shown only in a browser tab (hidden once the app runs from the home screen). */
export function InstallItem({ appName, icon }: { appName: string; icon?: ReactNode }) {
  const [installed, setInstalled] = useState(true);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
    setInstalled(standalone);
  }, []);
  if (installed) return null;
  return (
    <>
      <Item icon={icon ?? <Download />} label="Add to home screen" onClick={() => setOpen(true)} />
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        size="sm"
        title="Add to home screen"
        footer={
          <Button variant="ink" size="sm" onClick={() => setOpen(false)}>
            Done
          </Button>
        }
      >
        <ol className="flex flex-col gap-3 text-[15px]">
          {[
            { icon: <Share className="size-4" />, text: "Tap Share in Safari, or the menu in Chrome" },
            { icon: <SquarePlus className="size-4" />, text: "Choose “Add to Home Screen”" },
            { icon: <Download className="size-4" />, text: `Open ${appName} from your home screen` },
          ].map((s) => (
            <li key={s.text} className="flex items-center gap-3">
              <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-raised">{s.icon}</span>
              {s.text}
            </li>
          ))}
        </ol>
      </Dialog>
    </>
  );
}
