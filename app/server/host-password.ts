import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export function validAdminPassword(value: unknown): value is string {
  return typeof value === "string" && value.length >= 10 && value.length <= 128 && value.trim().length > 0;
}

export function equalAdminPassword(expected: string, supplied: string) {
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(expected), digest(supplied));
}

export function adminSessionHash(token: string, password?: string) {
  // Changing a configured password also invalidates its sessions.
  return (password ? createHmac("sha256", password) : createHash("sha256")).update(token).digest("hex");
}
