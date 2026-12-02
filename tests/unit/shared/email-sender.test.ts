import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createEmailSender,
  FakeEmailSender,
  FileEmailSender,
  type EmailMessage,
} from "@/shared/email";

const msg = (to: string, text = "Seu código é 123456"): EmailMessage => ({
  kind: "login_code",
  to,
  subject: "Seu código de acesso",
  text,
});

afterEach(() => vi.restoreAllMocks());

describe("FakeEmailSender", () => {
  it("guarda o que enviou e devolve o último por destinatário, sem diferenciar maiúsculas", async () => {
    const s = new FakeEmailSender();
    await s.send(msg("Ana@Example.com", "primeiro"));
    await s.send(msg("outra@example.com"));
    await s.send(msg("ana@example.com", "segundo"));
    expect(s.sent).toHaveLength(3);
    expect(s.last("ANA@example.com")?.text).toBe("segundo");
    expect(s.last("ninguem@example.com")).toBeUndefined();
    s.clear();
    expect(s.sent).toEqual([]);
  });
});

describe("FileEmailSender (só para o Playwright ler o código)", () => {
  const dirs: string[] = [];
  afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

  it("acrescenta uma linha JSON por e-mail", async () => {
    const dir = mkdtempSync(join(tmpdir(), "emails-"));
    dirs.push(dir);
    const file = join(dir, "outbox.jsonl");
    const s = new FileEmailSender(file);
    await s.send(msg("a@example.com", "um"));
    await s.send(msg("b@example.com", "dois"));
    const lines = readFileSync(file, "utf8").trim().split("\n");
    expect(lines).toHaveLength(2);
    expect(JSON.parse(lines[1]!)).toMatchObject({
      to: "b@example.com",
      text: "dois",
      kind: "login_code",
    });
  });
});

describe("createEmailSender", () => {
  it("fake e file fora de produção", () => {
    expect(createEmailSender({ NODE_ENV: "test", EMAIL_DRIVER: "fake" })).toBeInstanceOf(
      FakeEmailSender,
    );
    expect(
      createEmailSender({
        NODE_ENV: "development",
        EMAIL_DRIVER: "file",
        EMAIL_OUTBOX_FILE: "/x/out.jsonl",
      }),
    ).toBeInstanceOf(FileEmailSender);
  });
  it("file sem arquivo é erro", () => {
    expect(() => createEmailSender({ NODE_ENV: "test", EMAIL_DRIVER: "file" })).toThrow(
      /EMAIL_OUTBOX_FILE/,
    );
  });
  it("em produção recusa fake e file (código de login em arquivo ou memória nunca)", () => {
    expect(() => createEmailSender({ NODE_ENV: "production", EMAIL_DRIVER: "fake" })).toThrow(
      /produção/,
    );
    expect(() =>
      createEmailSender({ NODE_ENV: "production", EMAIL_DRIVER: "file", EMAIL_OUTBOX_FILE: "/x" }),
    ).toThrow(/produção/);
  });
  it("resend ainda não existe (fase 4)", () => {
    expect(() => createEmailSender({ NODE_ENV: "production", EMAIL_DRIVER: "resend" })).toThrow(
      /fase 4/,
    );
  });
});

describe("conteúdo do e-mail não vai para log", () => {
  it("nenhum sender escreve o texto (com o código) em console", async () => {
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation(() => {}),
    );
    const dir = mkdtempSync(join(tmpdir(), "emails-"));
    try {
      await new FakeEmailSender().send(msg("a@example.com"));
      await new FileEmailSender(join(dir, "o.jsonl")).send(msg("a@example.com"));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
  });
});
