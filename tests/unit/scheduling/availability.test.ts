import { describe, expect, it } from "vitest";
import { availableSlots, type BusyInterval, type ScheduleBlock } from "@/modules/scheduling";
import { DomainError } from "@/shared/errors";
import { localToUtc } from "@/shared/time";
import { SETTINGS } from "../fixtures";

const NOW = new Date("2027-01-18T12:00:00Z"); // segunda, 09:00 locais
const DAY = "2027-01-19";
const settings = {
  serviceDurationMinutes: SETTINGS.serviceDurationMinutes,
  slotStepMinutes: SETTINGS.slotStepMinutes,
  minLeadMinutes: SETTINGS.minLeadMinutes,
  maxAdvanceDays: SETTINGS.maxAdvanceDays,
};
const block = (startTime: string, endTime: string): ScheduleBlock => ({ startTime, endTime });
const busy = (date: string, from: string, to: string): BusyInterval => ({
  startsAt: localToUtc(date, from),
  endsAt: localToUtc(date, to),
});

function slots(over: Partial<Parameters<typeof availableSlots>[0]> = {}) {
  return availableSlots({
    date: DAY,
    barberId: "b1",
    blocks: [block("09:00", "12:00")],
    busy: [],
    dayClosed: false,
    now: NOW,
    settings,
    ...over,
  });
}
const labels = (over: Partial<Parameters<typeof availableSlots>[0]> = {}) =>
  slots(over).map((s) => s.label);

describe("availableSlots", () => {
  it("caso 32: período 9h–12h com 50 min dá 9:00, 9:50 e 10:40 (11:30 não cabe)", () => {
    expect(labels()).toEqual(["09:00", "09:50", "10:40"]);
  });

  it("almoço: dois períodos no mesmo dia", () => {
    expect(labels({ blocks: [block("09:00", "12:00"), block("14:00", "16:00")] })).toEqual([
      "09:00",
      "09:50",
      "10:40",
      "14:00",
      "14:50",
    ]);
  });

  it("períodos fora de ordem saem ordenados", () => {
    expect(labels({ blocks: [block("14:00", "15:00"), block("09:00", "10:00")] })).toEqual([
      "09:00",
      "14:00",
    ]);
  });

  it("devolve UTC, fim, rótulo local e o barbeiro", () => {
    const [first] = slots();
    expect(first?.startsAt.toISOString()).toBe("2027-01-19T12:00:00.000Z");
    expect(first?.endsAt.toISOString()).toBe("2027-01-19T12:50:00.000Z");
    expect(first).toMatchObject({ label: "09:00", barberId: "b1" });
  });

  it("passo diferente da duração: passo 30, duração 50", () => {
    expect(
      labels({ blocks: [block("09:00", "11:00")], settings: { ...settings, slotStepMinutes: 30 } }),
    ).toEqual(["09:00", "09:30", "10:00"]);
  });

  it("Review Focus 3: bloqueio parcial 10:00–10:30 remove só o horário das 9:50", () => {
    expect(labels({ busy: [busy(DAY, "10:00", "10:30")] })).toEqual(["09:00", "10:40"]);
  });

  it("atendimento existente 10:40–11:30 remove só o das 10:40 (encostar não conflita)", () => {
    expect(labels({ busy: [busy(DAY, "10:40", "11:30")] })).toEqual(["09:00", "09:50"]);
  });

  it("caso 33: dia sem período aberto não tem horário", () => {
    expect(labels({ blocks: [] })).toEqual([]);
  });

  it("caso 34: dia fechado não tem horário, mesmo com período aberto", () => {
    expect(labels({ dayClosed: true })).toEqual([]);
  });

  it("caso 30: antecedência de 120 min no mesmo dia", () => {
    const sameDay = "2027-01-18";
    expect(labels({ date: sameDay, blocks: [block("09:00", "13:00")] })).toEqual(["11:30"]);
    expect(labels({ date: sameDay, blocks: [block("11:00", "12:00")] })).toEqual(["11:00"]); // exatamente 120 min
  });

  it("caso 31: depois de 30 dias não tem horário; no 30º tem", () => {
    expect(labels({ date: "2027-02-18" })).toEqual([]); // 31 dias
    expect(labels({ date: "2027-02-17" })).toEqual(["09:00", "09:50", "10:40"]); // 30 dias
  });

  it("data no passado não tem horário", () => {
    expect(labels({ date: "2027-01-17" })).toEqual([]);
  });

  it("passo inválido (0) falha em vez de travar", () => {
    let error: unknown;
    try {
      slots({ settings: { ...settings, slotStepMinutes: 0 } });
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(DomainError);
  });
});
