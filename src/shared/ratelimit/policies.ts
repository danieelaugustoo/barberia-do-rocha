export type PolicyName =
  | "otp-request"
  | "otp-verify"
  | "admin-login"
  | "admin-second-factor"
  | "booking"
  | "profile"
  | "sensitive"
  | "read"
  | "global";

export type PolicyRule = {
  by: "email" | "ip" | "user" | "account" | "email-ip";
  limit: number;
  windowSeconds: number;
  progressive: boolean;
};

const HOUR = 3600;
const rule = (
  by: PolicyRule["by"],
  limit: number,
  windowSeconds: number,
  progressive = false,
): PolicyRule => ({
  by,
  limit,
  windowSeconds,
  progressive,
});

/** Tabela de 05 (5.5). Login falha fechado: sem Redis, recusa em vez de liberar tentativas. */
export const POLICIES: Record<PolicyName, { failClosed: boolean; rules: PolicyRule[] }> = {
  "otp-request": { failClosed: true, rules: [rule("email", 3, 900), rule("ip", 10, HOUR)] },
  // Por e-mail+IP e não só por e-mail: um anônimo (a verificação não tem captcha) não esgota o
  // balde de um e-mail alheio. A adivinhação segue limitada pelos 5 erros por código e pelos 3 códigos
  // por 15 min por e-mail.
  "otp-verify": { failClosed: true, rules: [rule("email-ip", 10, HOUR), rule("ip", 30, HOUR)] },
  "admin-login": {
    failClosed: true,
    rules: [rule("account", 5, 900, true), rule("ip", 5, 900, true)],
  },
  // TOTP, código de recuperação e passkey: não há e-mail no corpo; a trava por conta é do Better Auth.
  "admin-second-factor": { failClosed: true, rules: [rule("ip", 10, 900, true)] },
  booking: { failClosed: false, rules: [rule("user", 10, HOUR)] },
  profile: { failClosed: false, rules: [rule("user", 10, HOUR)] },
  sensitive: { failClosed: false, rules: [rule("user", 3, 86400)] },
  read: { failClosed: false, rules: [rule("user", 120, 60)] },
  global: { failClosed: false, rules: [rule("ip", 100, 60)] },
};
