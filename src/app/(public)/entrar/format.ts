/** `daniel@gmail.com` → `d****@gmail.com` (só para mostrar na tela). */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf("@");
  if (at < 1) return email;
  return `${email[0]}****${email.slice(at)}`;
}

/** Segundos de espera → "40 segundos", "3 minutos", "1 hora". */
export function formatWait(seconds: number): string {
  const s = Math.max(1, Math.ceil(seconds));
  if (s < 60) return `${s} ${s === 1 ? "segundo" : "segundos"}`;
  const m = Math.ceil(s / 60);
  if (m < 60) return `${m} ${m === 1 ? "minuto" : "minutos"}`;
  const h = Math.ceil(m / 60);
  return `${h} ${h === 1 ? "hora" : "horas"}`;
}
