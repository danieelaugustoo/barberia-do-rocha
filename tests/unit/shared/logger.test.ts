import { Writable } from "node:stream";
import { describe, expect, it } from "vitest";
import { createLogger } from "@/shared/logger";

function capture() {
  const lines: string[] = [];
  const destination = new Writable({
    write(chunk, _enc, cb) {
      lines.push(String(chunk));
      cb();
    },
  });
  return { lines, logger: createLogger({ destination, level: "debug" }) };
}

describe("logger sem dados pessoais", () => {
  it("troca dados pessoais e credenciais por [Redacted], em qualquer nível raso", () => {
    const { logger, lines } = capture();
    logger.info({
      email: "vitima@example.com",
      phone: "+5511912345678",
      password: "senha",
      user: { email: "outra@example.com", phone: "+5511900000000" },
      req: { headers: { cookie: "sessao=abc", authorization: "Bearer x" } },
    });
    const out = lines.join("");
    for (const secret of [
      "vitima@example.com",
      "outra@example.com",
      "5511912345678",
      "senha",
      "sessao=abc",
      "Bearer x",
    ]) {
      expect(out).not.toContain(secret);
    }
    expect(out).toContain("[Redacted]");
  });

  it("campos comuns passam", () => {
    const { logger, lines } = capture();
    logger.info({ requestId: "req-1", route: "/api/v1/me", status: 200 }, "acesso");
    const entry = JSON.parse(lines[0]!);
    expect(entry).toMatchObject({
      requestId: "req-1",
      route: "/api/v1/me",
      status: 200,
      msg: "acesso",
    });
  });
});
