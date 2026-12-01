import { addDays, weekdayOf } from "@/shared/time";
import { holidaysForYear } from "./holidays";

export type CalendarOverride = { date: string; kind: "CLOSE_DAY" | "OPEN_HOLIDAY"; reason: string };
export type DayStatus = {
  closed: boolean;
  reason: string | null;
  warnings: string[];
  reminders: string[];
};

const weekdayName = new Intl.DateTimeFormat("pt-BR", { weekday: "long", timeZone: "UTC" });

const yearOf = (date: string) => Number(date.slice(0, 4));

/**
 * Situação de um dia local (YYYY-MM-DD). Ordem de precedência para fechar:
 * 1. exceção CLOSE_DAY do barbeiro; 2. dia da semana fechado (domingo: nem OPEN_HOLIDAY reabre);
 * 3. feriado CLOSE, a menos que haja OPEN_HOLIDAY naquela data.
 */
export function dayStatus(
  date: string,
  overrides: CalendarOverride[],
  closedWeekdays: number[],
): DayStatus {
  // Lembretes (Dia das Mães/Pais) aparecem nos 7 dias anteriores à data, para o barbeiro se preparar.
  const horizon = addDays(date, 7);
  const entries = [...new Set([yearOf(date), yearOf(horizon)])].flatMap((y) => holidaysForYear(y));
  const today = entries.filter((e) => e.date === date);
  const override = overrides.find((o) => o.date === date);
  const weekday = weekdayOf(date);

  const warnings = today.filter((e) => e.effect === "WARN").map((e) => e.name);
  const reminders = entries
    .filter((e) => e.effect === "REMINDER" && e.date > date && e.date <= horizon)
    .map((e) => e.name);

  if (override?.kind === "CLOSE_DAY")
    return { closed: true, reason: override.reason, warnings, reminders };
  if (closedWeekdays.includes(weekday)) {
    const reason = weekdayName.format(new Date(`${date}T12:00:00Z`));
    return { closed: true, reason, warnings, reminders };
  }
  const holiday = today.find((e) => e.effect === "CLOSE");
  if (holiday && override?.kind !== "OPEN_HOLIDAY") {
    return { closed: true, reason: holiday.name, warnings, reminders };
  }
  return { closed: false, reason: null, warnings, reminders };
}
