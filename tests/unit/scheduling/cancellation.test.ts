import { describe, expect, it } from "vitest";
import { cancelDeadline, canClientCancel } from "@/modules/scheduling";
import type { AppointmentStatus } from "@/modules/scheduling";
import { localToUtc } from "@/shared/time";
import { SETTINGS } from "../fixtures";

const s = {
  cancelHoursBefore: SETTINGS.cancelHoursBefore,
  cancelEarliestTime: SETTINGS.cancelEarliestTime,
  cancelPreviousDayTime: SETTINGS.cancelPreviousDayTime,
};
const at = (date: string, time: string) => localToUtc(date, time);

describe("cancelDeadline (tabela de 01, 1.7; atendimentos na terça 2027-01-19)", () => {
  it.each([
    ["09:00", "2027-01-18", "22:00"], // 5h antes = 04:00 < 08:00 → véspera 22:00
    ["12:00", "2027-01-18", "22:00"], // 07:00
    ["12:50", "2027-01-18", "22:00"], // 07:50
    ["13:00", "2027-01-19", "08:00"], // 08:00 exato fica no mesmo dia
    ["16:20", "2027-01-19", "11:20"],
  ])("atendimento às %s → prazo %s %s", (time, deadlineDate, deadlineTime) => {
    expect(cancelDeadline(at("2027-01-19", time), s)).toEqual(at(deadlineDate, deadlineTime));
  });

  it("I1: configurações no formato do Postgres (08:00:00 e 22:00:00) dão o mesmo prazo", () => {
    const pg = { ...s, cancelEarliestTime: "08:00:00", cancelPreviousDayTime: "22:00:00" };
    expect(cancelDeadline(at("2027-01-19", "13:00"), pg)).toEqual(at("2027-01-19", "08:00"));
    expect(cancelDeadline(at("2027-01-19", "12:50"), pg)).toEqual(at("2027-01-18", "22:00"));
    expect(cancelDeadline(at("2027-01-19", "09:00"), pg)).toEqual(at("2027-01-18", "22:00"));
  });

  it("virada de mês: atendimento em 01/02 às 09:00 → prazo 31/01 às 22:00", () => {
    expect(cancelDeadline(at("2027-02-01", "09:00"), s)).toEqual(at("2027-01-31", "22:00"));
  });
});

describe("canClientCancel", () => {
  const can = (
    start: [string, string],
    now: [string, string],
    status: AppointmentStatus = "CONFIRMED",
  ) => canClientCancel({ startsAt: at(...start), status, now: at(...now), settings: s });

  it("caso 20: atendimento 16:20, cancelando às 11:00 do mesmo dia (prazo 11:20)", () => {
    expect(can(["2027-01-19", "16:20"], ["2027-01-19", "11:00"])).toEqual({ ok: true });
  });

  it("caso 21: atendimento 12:00, cancelando às 07:00 do mesmo dia (prazo foi 22:00 da véspera)", () => {
    expect(can(["2027-01-19", "12:00"], ["2027-01-19", "07:00"])).toEqual({
      ok: false,
      code: "CANCEL_DEADLINE_PASSED",
      deadline: at("2027-01-18", "22:00"),
    });
  });

  it("caso 22: atendimento 13:00, cancelando às 08:00 em ponto (prazo exato)", () => {
    expect(can(["2027-01-19", "13:00"], ["2027-01-19", "08:00"])).toEqual({ ok: true });
  });

  it("um minuto depois do prazo já não pode", () => {
    expect(can(["2027-01-19", "13:00"], ["2027-01-19", "08:01"])).toMatchObject({
      ok: false,
      code: "CANCEL_DEADLINE_PASSED",
    });
  });

  it("antes das 08:00 do dia, atendimento das 09:00 ainda cancela até 22:00 da véspera", () => {
    expect(can(["2027-01-19", "09:00"], ["2027-01-18", "21:59"])).toEqual({ ok: true });
    expect(can(["2027-01-19", "09:00"], ["2027-01-18", "22:01"])).toMatchObject({ ok: false });
  });

  it.each(["CANCELLED", "COMPLETED", "NO_SHOW"] as const)("status %s não cancela", (status) => {
    expect(can(["2027-01-25", "10:00"], ["2027-01-19", "10:00"], status)).toEqual({
      ok: false,
      code: "INVALID_TRANSITION",
    });
  });
});
