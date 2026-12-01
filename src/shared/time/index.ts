import { TZDate } from "@date-fns/tz";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";

export { fixedClock, systemClock, type Clock } from "./clock";

/** Fuso único do sistema: toda regra de calendário usa a data local de São Paulo. */
export const APP_TZ = "America/Sao_Paulo";

const YMD = /^(\d{4})-(\d{2})-(\d{2})$/;
const HM = /^(\d{2}):(\d{2})$/;

function parseYmd(date: string): [number, number, number] {
  const m = YMD.exec(date);
  if (!m) throw new Error(`Data local inválida (esperado YYYY-MM-DD): ${date}`);
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

const inAppTz = (instant: Date) => new TZDate(instant, APP_TZ);

export function toLocalDate(instant: Date): string {
  return format(inAppTz(instant), "yyyy-MM-dd");
}

export function toLocalTime(instant: Date): string {
  return format(inAppTz(instant), "HH:mm");
}

export function localToUtc(date: string, time: string): Date {
  const [y, mo, d] = parseYmd(date);
  const t = HM.exec(time);
  if (!t) throw new Error(`Hora local inválida (esperado HH:mm): ${time}`);
  const local = new TZDate(y, mo - 1, d, Number(t[1]), Number(t[2]), 0, APP_TZ);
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
