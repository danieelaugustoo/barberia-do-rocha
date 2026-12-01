import { addDays, localToUtc, timeToMinutes, toLocalDate, toLocalTime } from "@/shared/time";
import type { AppointmentStatus } from "./types";

export type CancelSettings = {
  cancelHoursBefore: number;
  cancelEarliestTime: string;
  cancelPreviousDayTime: string;
};

/**
 * Prazo para o cliente cancelar pelo app (01, 1.7): `cancelHoursBefore` antes do início; se isso
 * cair antes de `cancelEarliestTime` (hora local), vale `cancelPreviousDayTime` da véspera.
 */
export function cancelDeadline(startsAt: Date, s: CancelSettings): Date {
  const raw = new Date(startsAt.getTime() - s.cancelHoursBefore * 3_600_000);
  if (timeToMinutes(toLocalTime(raw)) < timeToMinutes(s.cancelEarliestTime)) {
    return localToUtc(addDays(toLocalDate(startsAt), -1), s.cancelPreviousDayTime);
  }
  return raw;
}

export function canClientCancel(input: {
  startsAt: Date;
  status: AppointmentStatus;
  now: Date;
  settings: CancelSettings;
}):
  | { ok: true }
  | { ok: false; code: "CANCEL_DEADLINE_PASSED"; deadline: Date }
  | { ok: false; code: "INVALID_TRANSITION" } {
  if (input.status !== "CONFIRMED") return { ok: false, code: "INVALID_TRANSITION" };
  const deadline = cancelDeadline(input.startsAt, input.settings);
  if (input.now.getTime() > deadline.getTime()) {
    return { ok: false, code: "CANCEL_DEADLINE_PASSED", deadline };
  }
  return { ok: true };
}
