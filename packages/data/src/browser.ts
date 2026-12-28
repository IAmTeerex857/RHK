"use client";

import { createBrowserClient } from "@supabase/ssr";
import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";
import { COOKIE_NAME, SUPABASE_KEY, SUPABASE_URL } from "./env";

let client: SupabaseClient | null = null;

/** Supabase in the browser as the signed-in person (for realtime and uploads). */
export function browserClient(): SupabaseClient {
  client ??= createBrowserClient(SUPABASE_URL, SUPABASE_KEY, { cookieOptions: { name: COOKIE_NAME } });
  return client;
}

/**
 * Open a live channel as the signed-in person; returns a function that closes it. The session has to
 * be handed over before joining: a channel that joins without it is refused every change.
 */
export function openChannel(name: string, build: (channel: RealtimeChannel) => RealtimeChannel): () => void {
  const sb = browserClient();
  let channel: RealtimeChannel | null = null;
  let closed = false;
  void sb.realtime.setAuth().then(() => {
    if (closed) return;
    channel = build(sb.channel(`${name}-${Math.random().toString(36).slice(2)}`));
    channel.subscribe((status, error) => {
      if (status === "CHANNEL_ERROR") console.error(`live updates (${name}):`, error?.message ?? status);
    });
  });
  return () => {
    closed = true;
    if (channel) void sb.removeChannel(channel);
  };
}

/** Upload a photo to the private photos bucket. Returns the stored path. Images are shrunk first. */
export async function uploadPhoto(folder: "children" | "adults" | "people", ownerId: string, file: File): Promise<string> {
  const blob = await shrink(file, 800);
  const path = `${folder}/${ownerId}/${Date.now()}.jpg`;
  const { error } = await browserClient().storage.from("photos").upload(path, blob, { contentType: "image/jpeg", upsert: true });
  if (error) throw new Error(error.message.includes("row-level") ? "You can't change this photo." : "The photo didn't upload. Try again.");
  return path;
}

/** Upload an incident photo. Returns the stored path. */
export async function uploadIncidentPhoto(driverId: string, file: File): Promise<string> {
  const blob = await shrink(file, 1600);
  const path = `${driverId}/${Date.now()}-${Math.random().toString(36).slice(2, 7)}.jpg`;
  const { error } = await browserClient().storage.from("incidents").upload(path, blob, { contentType: "image/jpeg" });
  if (error) throw new Error("The photo didn't upload. Try again.");
  return path;
}

async function shrink(file: File, max: number): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("no blob"))), "image/jpeg", 0.85));
  } catch {
    return file;
  }
}
