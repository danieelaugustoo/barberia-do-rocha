import { appendFile } from "node:fs/promises";
import type { EmailMessage, EmailSender } from "./email-sender";

/** Uma linha JSON por e-mail, para o Playwright (outro processo) ler o código. Nunca em produção. */
export class FileEmailSender implements EmailSender {
  constructor(private path: string) {}

  async send(message: EmailMessage): Promise<void> {
    await appendFile(this.path, `${JSON.stringify(message)}\n`);
  }
}
