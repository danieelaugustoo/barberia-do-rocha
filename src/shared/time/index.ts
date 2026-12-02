import { TZDate } from "@date-fns/tz";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";

// systemClock fica de fora de propósito: só a borda (application/infra) lê o relógio, via "./clock".
export { fixedClock, type Clock } from "./clock";

/** Fuso único do sistema: toda regra de calendário usa a data local de São Paulo. */
export const APP_TZ = "America/Sao_Paulo";

const YMD = /^(\d{4})-(\d{2})-(\d{2})$/;
// Aceita HH:mm e HH:mm:ss: a coluna `time` do Postgres devolve "08:00:00".
const HM = /^(\d{2}):(\d{2})(?::\d{2})?$/;

function parseYmd(date: string): [number, number, number] {
  const m = YMD.exec(date);
  if (!m) throw new Error(`Data local inválida (esperado YYYY-MM-DD): ${date}`);
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

const inAppTz = (instant: Date) => new TZDate(instant, APP_TZ);

/** Minutos desde 00:00 de uma hora local "HH:mm" ou "HH:mm:ss". */
export function timeToMinutes(time: string): number {
  const t = HM.exec(time);
  if (!t) throw new Error(`Hora local inválida (esperado HH:mm): ${time}`);
  return Number(t[1]) * 60 + Number(t[2]);
}

export function toLocalDate(instant: Date): string {
  return format(inAppTz(instant), "yyyy-MM-dd");
}

export function toLocalTime(instant: Date): string {
  return format(inAppTz(instant), "HH:mm");
}

export function localToUtc(date: string, time: string): Date {
  const [y, mo, d] = parseYmd(date);
  const minutes = timeToMinutes(time);
  const local = new TZDate(y, mo - 1, d, Math.floor(minutes / 60), minutes % 60, 0, APP_TZ);
  return new Date(local.getTime());
}

export function addDays(date: string, n: number): string {
  const [y, mo, d] = parseYmd(date);
  const utc = new Date(Date.UTC(y, mo - 1, d));
  utc.setUTCDate(utc.getUTCDate() + n);
  return utc.toISOString().slice(0, 10);
}

/** 0 = domingo … 6 = sábado. */
export function weekdayOf(date: string): number {
  const [y, mo, d] = parseYmd(date);
  return new Date(Date.UTC(y, mo - 1, d)).getUTCDay();
}

export function diffMinutes(a: Date, b: Date): number {
  return (a.getTime() - b.getTime()) / 60_000;
}

/** "sexta, 15 de janeiro" */
export function formatDateLong(instant: Date): string {
  return format(inAppTz(instant), "EEEE, d 'de' MMMM", { locale: ptBR }).replace("-feira", "");
}

/** "09:00" */
export function formatTime(instant: Date): string {
  return toLocalTime(instant);
}

/** Segundos até a próxima meia-noite de São Paulo (quando o teto diário recomeça). */
export function secondsUntilNextLocalDay(now: Date): number {
  const nextMidnight = localToUtc(addDays(toLocalDate(now), 1), "00:00");
  return Math.ceil((nextMidnight.getTime() - now.getTime()) / 1000);
}
