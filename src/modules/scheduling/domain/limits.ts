import { addDays, toLocalDate, weekdayOf } from "@/shared/time";
import type { AppointmentStatus } from "./types";

/** Semana de segunda a domingo que contém a data local. */
export function weekRange(date: string): { start: string; end: string } {
  const daysSinceMonday = (weekdayOf(date) + 6) % 7;
  const start = addDays(date, -daysSinceMonday);
  return { start, end: addDays(start, 6) };
}

// Cancelado não conta; concluído e falta contam (01, 1.6).
const COUNTED: AppointmentStatus[] = ["CONFIRMED", "COMPLETED", "NO_SHOW"];

/**
 * Limites por cliente, avulso ou mensalista: no máximo `maxPerDay` no dia e `maxPerWeek` na semana
 * (seg–dom, data LOCAL). A semana que cruza dois meses soma tudo. O limite do dia vem primeiro.
 */
export function checkClientLimits(input: {
  target: Date;
  existing: { startsAt: Date; status: AppointmentStatus }[];
  maxPerWeek: number;
  maxPerDay: number;
}): { ok: true } | { ok: false; code: "MAX_BOOKINGS_PER_WEEK" | "MAX_BOOKINGS_PER_DAY" } {
  const targetDate = toLocalDate(input.target);
  const { start, end } = weekRange(targetDate);
  const dates = input.existing
    .filter((e) => COUNTED.includes(e.status))
    .map((e) => toLocalDate(e.startsAt));

  if (dates.filter((d) => d === targetDate).length >= input.maxPerDay) {
    return { ok: false, code: "MAX_BOOKINGS_PER_DAY" };
  }
  if (dates.filter((d) => d >= start && d <= end).length >= input.maxPerWeek) {
    return { ok: false, code: "MAX_BOOKINGS_PER_WEEK" };
  }
  return { ok: true };
}
