import { createHash, randomInt } from "node:crypto";

/** A 6-digit code, uniformly random. */
export const newCode = () => String(randomInt(0, 1_000_000)).padStart(6, "0");

/** Codes are stored hashed with the user id and a server secret, never in plain text. */
export const hashCode = (code: string, userId: string) =>
  createHash("sha256").update(`${code}:${userId}:${process.env.SUPABASE_SECRET_KEY ?? ""}`).digest("hex");

/** The session id inside a Supabase access token (not verified: only used right after our own sign-in call). */
export function sessionIdOf(accessToken: string) {
  try {
    const payload = JSON.parse(Buffer.from(accessToken.split(".")[1], "base64url").toString("utf8"));
    return String(payload.session_id ?? "");
  } catch {
    return "";
  }
}
