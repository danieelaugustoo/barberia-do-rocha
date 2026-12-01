import { DomainError } from "@/shared/errors";
import { addDays, localToUtc, toLocalDate } from "@/shared/time";

export type ScheduleBlock = { startTime: string; endTime: string };
export type BusyInterval = { startsAt: Date; endsAt: Date };
export type Slot = { startsAt: Date; endsAt: Date; label: string; barberId: string };
export type AvailabilitySettings = {
  serviceDurationMinutes: number;
  slotStepMinutes: number;
  minLeadMinutes: number;
  maxAdvanceDays: number;
};

const MINUTE = 60_000;

const toMinutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const toHhmm = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/**
 * Horários livres de um dia local para um barbeiro (01, 1.5). Os períodos abertos são divididos
 * em passos; saem os que não cabem, os que encostam em bloqueio ou atendimento (intervalos
 * meio-abertos: terminar às 10:40 não conflita com começar às 10:40) e os que começam antes da
 * antecedência mínima.
 */
export function availableSlots(input: {
  date: string;
  barberId: string;
  blocks: ScheduleBlock[];
  busy: BusyInterval[];
  dayClosed: boolean;
  now: Date;
  settings: AvailabilitySettings;
}): Slot[] {
  const { date, barberId, blocks, busy, dayClosed, now, settings } = input;
  if (settings.slotStepMinutes <= 0 || settings.serviceDurationMinutes <= 0) {
    throw new DomainError("INTERNAL", { reason: "passo ou duração inválidos" });
  }
  const today = toLocalDate(now);
  if (dayClosed || date < today || date > addDays(today, settings.maxAdvanceDays)) return [];

  const earliest = now.getTime() + settings.minLeadMinutes * MINUTE;
  const result: Slot[] = [];
  for (const b of blocks) {
    const end = toMinutes(b.endTime);
    for (
      let start = toMinutes(b.startTime);
      start + settings.serviceDurationMinutes <= end;
      start += settings.slotStepMinutes
    ) {
      const startsAt = localToUtc(date, toHhmm(start));
      const endsAt = new Date(startsAt.getTime() + settings.serviceDurationMinutes * MINUTE);
      const taken = busy.some((i) => i.startsAt < endsAt && startsAt < i.endsAt);
      if (startsAt.getTime() < earliest || taken) continue;
      result.push({ startsAt, endsAt, label: toHhmm(start), barberId });
    }
  }
  return result.sort((x, y) => x.startsAt.getTime() - y.startsAt.getTime());
}
