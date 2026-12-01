import { describe, expect, it } from "vitest";
import { checkClientLimits, weekRange } from "@/modules/scheduling";
import type { AppointmentStatus } from "@/modules/scheduling";
import { localToUtc } from "@/shared/time";
import { SETTINGS } from "../fixtures";

const at = (date: string, time = "10:00") => localToUtc(date, time);
const ex = (date: string, status: AppointmentStatus = "CONFIRMED", time = "10:00") => ({
  startsAt: at(date, time),
  status,
});
const check = (target: Date, existing: ReturnType<typeof ex>[]) =>
  checkClientLimits({
    target,
    existing,
    maxPerWeek: SETTINGS.maxBookingsPerWeek,
    maxPerDay: SETTINGS.maxBookingsPerDayPerClient,
  });

describe("weekRange (segunda a domingo)", () => {
  it.each([
    ["2027-01-18", "2027-01-18", "2027-01-24"], // segunda
    ["2027-01-20", "2027-01-18", "2027-01-24"], // quarta
    ["2027-01-24", "2027-01-18", "2027-01-24"], // domingo fica na semana que termina nele
    ["2027-04-03", "2027-03-29", "2027-04-04"], // cruza março e abril
  ])("%s", (date, start, end) => {
    expect(weekRange(date)).toEqual({ start, end });
  });
});

describe("checkClientLimits", () => {
  it("sem atendimentos, passa", () => {
    expect(check(at("2027-01-20"), [])).toEqual({ ok: true });
  });

  it("caso 16: 3º atendimento na mesma semana", () => {
    expect(check(at("2027-01-20"), [ex("2027-01-18"), ex("2027-01-19")])).toEqual({
      ok: false,
      code: "MAX_BOOKINGS_PER_WEEK",
    });
  });

  it("caso 17: a semana que cruza dois meses soma tudo", () => {
    expect(check(at("2027-04-03"), [ex("2027-03-29"), ex("2027-04-01")])).toEqual({
      ok: false,
      code: "MAX_BOOKINGS_PER_WEEK",
    });
  });

  it("caso 18: cancelado não conta", () => {
    expect(check(at("2027-01-20"), [ex("2027-01-18"), ex("2027-01-19", "CANCELLED")])).toEqual({
      ok: true,
    });
  });

  it("concluído e falta contam", () => {
    expect(
      check(at("2027-01-20"), [ex("2027-01-18", "COMPLETED"), ex("2027-01-19", "NO_SHOW")]),
    ).toEqual({
      ok: false,
      code: "MAX_BOOKINGS_PER_WEEK",
    });
  });

  it("caso 19: segundo atendimento no mesmo dia", () => {
    expect(check(at("2027-01-20", "15:00"), [ex("2027-01-20")])).toEqual({
      ok: false,
      code: "MAX_BOOKINGS_PER_DAY",
    });
  });

  it("o limite do dia vem antes do da semana", () => {
    expect(check(at("2027-01-20", "15:00"), [ex("2027-01-20"), ex("2027-01-19")])).toEqual({
      ok: false,
      code: "MAX_BOOKINGS_PER_DAY",
    });
  });

  it("atendimentos de outras semanas não contam", () => {
    expect(check(at("2027-01-20"), [ex("2027-01-12"), ex("2027-01-13"), ex("2027-01-26")])).toEqual(
      { ok: true },
    );
  });

  it("Review Focus 1 e 2: domingo 23:30 locais (segunda em UTC) pertence à semana que termina nele", () => {
    const sundayLate = { startsAt: new Date("2027-01-25T02:30:00Z"), status: "CONFIRMED" as const };
    const existing = [ex("2027-01-20"), sundayLate];
    // Segunda 25/01 09:00 locais: semana nova, passa.
    expect(check(new Date("2027-01-25T12:00:00Z"), existing)).toEqual({ ok: true });
    // Sábado 23/01: ainda na semana de 18 a 24, que já tem 2.
    expect(check(new Date("2027-01-23T12:00:00Z"), existing)).toEqual({
      ok: false,
      code: "MAX_BOOKINGS_PER_WEEK",
    });
  });
});
