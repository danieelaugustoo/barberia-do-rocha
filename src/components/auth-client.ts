"use client";

import { passkeyClient } from "@better-auth/passkey/client";
import { createAuthClient } from "better-auth/client";

/** Cliente do Better Auth só para o que precisa do navegador (WebAuthn: criar e usar passkey). */
export const authClient = createAuthClient({ plugins: [passkeyClient()] });

export type JsonResult<T = Record<string, unknown>> = {
  ok: boolean;
  status: number;
  data: T;
  retryAfter?: number;
};

/** POST JSON same-origin. O corpo é sempre consumido (o navegador não deixa a requisição "aberta"). */
export async function postJson<T = Record<string, unknown>>(
  path: string,
  body: unknown,
  headers: Record<string, string> = {},
): Promise<JsonResult<T>> {
  const res = await fetch(path, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as T;
  const retry = Number(res.headers.get("retry-after"));
  return {
    ok: res.ok,
    status: res.status,
    data,
    retryAfter: Number.isFinite(retry) && retry > 0 ? retry : undefined,
  };
}
