import type { NextRequest } from "next/server";
import { rhkProxy } from "@rhk/data/proxy";

export function proxy(request: NextRequest) {
  return rhkProxy(request);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|txt|webmanifest)$).*)"],
};
