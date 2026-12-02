export type EmailKind = "login_code" | "admin_new_device" | "admin_security_change";

export type EmailMessage = {
  kind: EmailKind;
  to: string;
  subject: string;
  /** Texto puro. Pode conter o código de login: nunca vai para log. */
  text: string;
};

/** Porta de envio. O Resend (com outbox) entra na fase 4; aqui só os drivers de teste. */
export interface EmailSender {
  send(message: EmailMessage): Promise<void>;
}
