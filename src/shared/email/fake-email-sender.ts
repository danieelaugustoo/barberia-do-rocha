import type { EmailMessage, EmailSender } from "./email-sender";

/** Guarda em memória, para testes. */
export class FakeEmailSender implements EmailSender {
  sent: EmailMessage[] = [];

  async send(message: EmailMessage): Promise<void> {
    this.sent.push(message);
  }

  /** Último e-mail para o destinatário (sem diferenciar maiúsculas). */
  last(to: string): EmailMessage | undefined {
    const wanted = to.toLowerCase();
    return [...this.sent].reverse().find((m) => m.to.toLowerCase() === wanted);
  }

  clear(): void {
    this.sent = [];
  }
}
