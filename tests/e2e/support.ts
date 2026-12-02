import { test as base, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { OUTBOX } from "./env";

export { APP_URL, E2E_DATABASE_URL, OUTBOX, PORT, serverEnv } from "./env";

/** Último código de login enviado para `email` (lê a caixa de saída; espera o e-mail chegar). */
export async function readLoginCode(email: string, timeoutMs = 10_000): Promise<string> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    let lines: string[] = [];
    try {
      lines = readFileSync(OUTBOX, "utf8").split("\n").filter(Boolean);
    } catch {
      /* ainda não existe */
    }
    for (const line of lines.reverse()) {
      const msg = JSON.parse(line) as { kind: string; to: string; text: string };
      if (msg.kind === "login_code" && msg.to === email.toLowerCase()) {
        const code = /\b(\d{6})\b/.exec(msg.text)?.[1];
        if (code) return code;
      }
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error("o e-mail com o código não chegou na caixa de saída");
}

/**
 * Cada teste ganha um e-mail e um IP próprios: os limites de tentativas (por e-mail e por IP) não
 * podem fazer um teste atrapalhar o outro. O IP vai no header que a Netlify usa em produção.
 */
export const test = base.extend<{ email: string }>({
  email: async ({}, provide) => provide(`e2e-${randomUUID().slice(0, 8)}@example.com`),
  extraHTTPHeaders: async ({}, provide) => {
    const n = () => Math.floor(Math.random() * 250) + 1;
    await provide({ "x-nf-client-connection-ip": `10.${n()}.${n()}.${n()}` });
  },
});
export { expect };
