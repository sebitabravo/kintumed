import { createHash, timingSafeEqual } from "node:crypto";

const digest = (value: string) => createHash("sha256").update(value).digest();

export function json(status: number, body: unknown): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export function authorize(request: Request): Response | null {
  const secret =
    (typeof import.meta !== "undefined" && import.meta.env?.CRON_SECRET) ||
    (typeof process !== "undefined" && process.env?.CRON_SECRET) ||
    "";
  const authorization = request.headers.get("authorization");
  if (secret && authorization && timingSafeEqual(digest(authorization), digest(`Bearer ${secret}`))) {
    return null;
  }
  return json(401, { error: "cron_no_autorizado" });
}
