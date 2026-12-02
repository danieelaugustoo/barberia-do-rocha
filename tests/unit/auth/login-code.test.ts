import { describe, expect, it, vi } from "vitest";
import { createLoginCodeGate, createLoginCodeSender } from "@/modules/auth/application/login-code";
import { DomainError } from "@/shared/errors";
import { FakeEmailSender } from "@/shared/email";
import { manualClock } from "../../helpers/fake-redis";

function setup(over: { used?: number; cap?: number } = {}) {
  const sender = new FakeEmailSender();
  const consumeDaily = vi.fn(async (_name: string, cap: number) => ({
    allowed: (over.used ?? 1) <= cap,
    used: over.used ?? 1,
  }));
  const warn = vi.fn();
  const send = createLoginCodeSender({
    emailSender: sender,
    limiter: { consumeDaily },
    getDailyCap: async () => over.cap ?? 40,
    logger: { info: vi.fn(), warn, error: vi.fn() },
    clock: manualClock("2027-01-15T15:00:00Z"),
  });
  return { sender, consumeDaily, warn, send };
}

describe("createLoginCodeSender", () => {
  it("abaixo do teto envia o e-mail de código com o assunto e a validade", async () => {
    const { sender, send, consumeDaily } = setup();
    await send("ana@example.com", "123456");
    expect(consumeDaily).toHaveBeenCalledWith("otp", 40);
    expect(sender.sent).toHaveLength(1);
    expect(sender.sent[0]).toMatchObject({
      kind: "login_code",
      to: "ana@example.com",
      subject: "Seu código de acesso",
    });
    expect(sender.sent[0]?.text).toContain("123456");
    expect(sender.sent[0]?.text).toContain("10 minutos");
  });

  it("acima do teto diário: nada é enviado e o erro diz quando volta (meia-noite local)", async () => {
    const { sender, send } = setup({ used: 41, cap: 40 });
    const error = await send("ana@example.com", "123456").catch((e) => e);
    expect(error).toBeInstanceOf(DomainError);
    expect(error).toMatchObject({ code: "RATE_LIMITED", meta: { retryAfterSeconds: 12 * 3600 } });
    expect(sender.sent).toEqual([]);
  });

  it("avisa ao cruzar 80% do teto, uma vez, e o aviso não traz e-mail nem código", async () => {
    const at80 = setup({ used: 32, cap: 40 });
    await at80.send("ana@example.com", "654321");
    expect(at80.warn).toHaveBeenCalledTimes(1);
    const logged = JSON.stringify(at80.warn.mock.calls);
    expect(logged).not.toContain("ana@example.com");
    expect(logged).not.toContain("654321");
    const before = setup({ used: 31, cap: 40 });
    await before.send("ana@example.com", "111111");
    expect(before.warn).not.toHaveBeenCalled();
  });
});

describe("createLoginCodeGate (recusa honesta antes do captcha)", () => {
  const gate = (exhausted: boolean) =>
    createLoginCodeGate({
      limiter: { peekDaily: async () => ({ exhausted, used: 40 }) },
      getDailyCap: async () => 40,
      clock: manualClock("2027-01-15T15:00:00Z"),
    });

  it("com teto esgotado devolve quantos segundos faltam para a meia-noite local", async () => {
    expect(await gate(true)()).toBe(12 * 3600);
  });

  it("com folga devolve null (segue o fluxo)", async () => {
    expect(await gate(false)()).toBeNull();
  });
});
