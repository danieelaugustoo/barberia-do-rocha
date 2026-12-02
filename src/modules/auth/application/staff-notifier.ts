import type { EmailSender } from "@/shared/email";
import type { SecurityChange } from "../domain/staff-events";
import { formatDateLong, formatTime } from "@/shared/time";

/** Avisos de segurança a funcionários (08, 8.1). Sem IP; só o que a pessoa precisa para reconhecer. */
export interface StaffNotifier {
  newDevice(i: { userId: string; email: string; label: string; at: Date }): Promise<void>;
  securityChange(i: {
    userId: string;
    email: string;
    what: SecurityChange;
    at: Date;
  }): Promise<void>;
}

const WHAT: Record<SecurityChange, string> = {
  PASSWORD: "A senha foi alterada",
  PASSKEY_ADDED: "Uma passkey foi cadastrada",
  PASSKEY_REMOVED: "Uma passkey foi removida",
  TWO_FACTOR_ENABLED: "O app autenticador foi ativado",
  TWO_FACTOR_DISABLED: "O app autenticador foi desativado",
  RECOVERY_CODES: "Novos códigos de recuperação foram gerados",
};

/** Texto puro pelo `EmailSender`; as versões em React Email chegam na fase 4. */
export function createEmailStaffNotifier(deps: {
  emailSender: EmailSender;
  appUrl: string;
}): StaffNotifier {
  const link = `${deps.appUrl.replace(/\/$/, "")}/admin/seguranca`;
  const when = (at: Date) => `${formatDateLong(at)}, às ${formatTime(at)}`;
  return {
    async newDevice({ email, label, at }) {
      await deps.emailSender.send({
        kind: "admin_new_device",
        to: email,
        subject: "Novo acesso ao painel",
        text: [
          "Houve um acesso ao painel em um dispositivo que não conhecemos.",
          "",
          `Quando: ${when(at)}`,
          `Dispositivo: ${label}`,
          "",
          `Não foi você? Encerre as sessões e troque a senha: ${link}`,
        ].join("\n"),
      });
    },
    async securityChange({ email, what, at }) {
      await deps.emailSender.send({
        kind: "admin_security_change",
        to: email,
        subject: "Segurança da conta alterada",
        text: [
          `${WHAT[what]}.`,
          "",
          `Quando: ${when(at)}`,
          "",
          `Não foi você? Encerre as sessões e troque a senha: ${link}`,
        ].join("\n"),
      });
    },
  };
}
