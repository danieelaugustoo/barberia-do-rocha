import { describe, expect, it } from "vitest";
import { createEmailStaffNotifier } from "@/modules/auth";
import { FakeEmailSender } from "@/shared/email";

const at = new Date("2027-01-15T12:30:00Z"); // 09:30 em São Paulo
const setup = () => {
  const sender = new FakeEmailSender();
  return {
    sender,
    notifier: createEmailStaffNotifier({ emailSender: sender, appUrl: "https://app.example.com" }),
  };
};

describe("EmailStaffNotifier", () => {
  it("dispositivo novo: assunto, rótulo, data e hora de São Paulo, link e nenhum IP", async () => {
    const { sender, notifier } = setup();
    await notifier.newDevice({
      userId: "u1",
      email: "rocha@example.com",
      label: "Chrome em Windows",
      at,
    });
    const [mail] = sender.sent;
    expect(mail).toMatchObject({
      kind: "admin_new_device",
      to: "rocha@example.com",
      subject: "Novo acesso ao painel",
    });
    expect(mail?.text).toContain("Chrome em Windows");
    expect(mail?.text).toContain("sexta, 15 de janeiro");
    expect(mail?.text).toContain("09:30");
    expect(mail?.text).toContain("Não foi você?");
    expect(mail?.text).toContain("https://app.example.com/admin/seguranca");
    expect(mail?.text).not.toMatch(/\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/);
  });

  it.each([
    ["PASSWORD", "A senha foi alterada"],
    ["PASSKEY_ADDED", "Uma passkey foi cadastrada"],
    ["PASSKEY_REMOVED", "Uma passkey foi removida"],
    ["TWO_FACTOR_ENABLED", "O app autenticador foi ativado"],
    ["TWO_FACTOR_DISABLED", "O app autenticador foi desativado"],
    ["RECOVERY_CODES", "Novos códigos de recuperação foram gerados"],
  ] as const)("mudança de segurança %s", async (what, phrase) => {
    const { sender, notifier } = setup();
    await notifier.securityChange({ userId: "u1", email: "rocha@example.com", what, at });
    const [mail] = sender.sent;
    expect(mail).toMatchObject({
      kind: "admin_security_change",
      to: "rocha@example.com",
      subject: "Segurança da conta alterada",
    });
    expect(mail?.text).toContain(phrase);
    expect(mail?.text).toContain("09:30");
    expect(mail?.text).toContain("https://app.example.com/admin/seguranca");
  });
});
