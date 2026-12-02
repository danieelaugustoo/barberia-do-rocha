import type { Env } from "../env-schema";
import type { EmailSender } from "./email-sender";
import { FakeEmailSender } from "./fake-email-sender";
import { FileEmailSender } from "./file-email-sender";

export type { EmailKind, EmailMessage, EmailSender } from "./email-sender";
export { FakeEmailSender } from "./fake-email-sender";
export { FileEmailSender } from "./file-email-sender";

export function createEmailSender(
  env: Pick<Env, "EMAIL_DRIVER" | "EMAIL_OUTBOX_FILE" | "NODE_ENV">,
): EmailSender {
  if (env.EMAIL_DRIVER === "resend")
    throw new Error("Driver de e-mail `resend` ainda não implementado (fase 4)");
  if (env.NODE_ENV === "production")
    throw new Error("Em produção só o driver `resend` é permitido");
  if (env.EMAIL_DRIVER === "file") {
    if (!env.EMAIL_OUTBOX_FILE) throw new Error("EMAIL_OUTBOX_FILE é obrigatória no driver `file`");
    return new FileEmailSender(env.EMAIL_OUTBOX_FILE);
  }
  return new FakeEmailSender();
}
