import type { EmailSender } from "@/shared/email";
import { DomainError } from "@/shared/errors";
import type { AppLogger } from "@/shared/logger";
import { secondsUntilNextLocalDay, type Clock } from "@/shared/time";

export const OTP_VALID_MINUTES = 10;
export const OTP_DAILY_CAP_DEFAULT = 40;
// Avisa o dono ao passar de 80% do teto: sinal de abuso antes de esgotar a cota do Resend.
const WARN_RATIO = 0.8;

type Deps = {
  emailSender: EmailSender;
  limiter: { consumeDaily(name: string, cap: number): Promise<{ allowed: boolean; used: number }> };
  getDailyCap: () => Promise<number>;
  logger: AppLogger;
  clock: Clock;
};

/**
 * Envia o código de login respeitando o teto diário (abaixo da cota do Resend).
 * O código e o e-mail nunca vão para o log.
 */
export function createLoginCodeSender(deps: Deps) {
  return async function sendLoginCode(email: string, code: string): Promise<void> {
    const cap = await deps.getDailyCap();
    const { allowed, used } = await deps.limiter.consumeDaily("otp", cap);
    if (!allowed) {
      deps.logger.error({ used, cap }, "teto diário de códigos de login atingido");
      throw new DomainError("RATE_LIMITED", {
        retryAfterSeconds: secondsUntilNextLocalDay(deps.clock.now()),
      });
    }
    if (used === Math.ceil(cap * WARN_RATIO)) {
      deps.logger.warn({ used, cap }, "códigos de login passaram de 80% do teto diário");
    }
    await deps.emailSender.send({
      kind: "login_code",
      to: email,
      subject: "Seu código de acesso",
      text: `Seu código de acesso é ${code}.\nEle vale por ${OTP_VALID_MINUTES} minutos e só pode ser usado uma vez.\nSe não foi você que pediu, ignore este e-mail.`,
    });
  };
}

/**
 * O Better Auth envia o código em segundo plano e engole o erro, então o teto estourado viraria
 * "200 sem e-mail". Este portão olha o teto (sem gastar) antes do captcha e devolve os segundos até
 * recomeçar, ou null se há folga. O gasto de verdade continua dentro de `sendLoginCode`.
 */
export function createLoginCodeGate(
  deps: Pick<Deps, "getDailyCap" | "clock"> & {
    limiter: {
      peekDaily(name: string, cap: number): Promise<{ exhausted: boolean; used: number }>;
    };
  },
) {
  return async function loginCodeGate(): Promise<number | null> {
    const { exhausted } = await deps.limiter.peekDaily("otp", await deps.getDailyCap());
    return exhausted ? secondsUntilNextLocalDay(deps.clock.now()) : null;
  };
}
