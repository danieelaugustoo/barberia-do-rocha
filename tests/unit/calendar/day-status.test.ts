import { describe, expect, it } from "vitest";
import { dayStatus } from "@/modules/calendar";

describe("dayStatus", () => {
  it("domingo fecha", () => {
    expect(dayStatus("2027-01-17", [], [0])).toMatchObject({ closed: true, reason: "domingo" });
  });

  it("outro dia da semana configurado como fechado usa o nome do dia", () => {
    expect(dayStatus("2027-01-18", [], [0, 1])).toMatchObject({
      closed: true,
      reason: "segunda-feira",
    });
  });

  it("dia comum, sem exceção, abre", () => {
    expect(dayStatus("2027-01-20", [], [0])).toEqual({
      closed: false,
      reason: null,
      warnings: [],
      reminders: [],
    });
  });

  it("caso 34: Sexta-feira Santa fecha", () => {
    expect(dayStatus("2027-03-26", [], [0])).toMatchObject({
      closed: true,
      reason: "Sexta-feira Santa",
    });
  });

  it("caso 35: Corpus Christi reaberto por exceção", () => {
    const open = [{ date: "2028-06-15", kind: "OPEN_HOLIDAY" as const, reason: "x" }];
    expect(dayStatus("2028-06-15", open, [0]).closed).toBe(false);
  });

  it("caso 36: Carnaval só avisa", () => {
    expect(dayStatus("2027-02-09", [], [0])).toMatchObject({
      closed: false,
      warnings: ["Carnaval (terça)"],
    });
  });

  it("caso 37: fechar dia comum por exceção", () => {
    const close = [{ date: "2027-01-20", kind: "CLOSE_DAY" as const, reason: "Viagem" }];
    expect(dayStatus("2027-01-20", close, [0])).toMatchObject({ closed: true, reason: "Viagem" });
  });

  it("exceção de outra data não afeta o dia", () => {
    const close = [{ date: "2027-01-21", kind: "CLOSE_DAY" as const, reason: "Viagem" }];
    expect(dayStatus("2027-01-20", close, [0]).closed).toBe(false);
  });

  it("Review Focus 4: 09/07/2028 é domingo; OPEN_HOLIDAY não reabre o domingo", () => {
    const open = [{ date: "2028-07-09", kind: "OPEN_HOLIDAY" as const, reason: "x" }];
    expect(dayStatus("2028-07-09", open, [0]).closed).toBe(true);
  });

  it("I7: lembrete de Dia das Mães aparece na semana anterior, não só na véspera", () => {
    // Dia das Mães 2027 = domingo 09/05.
    expect(dayStatus("2027-05-02", [], [0]).reminders).toEqual(["Dia das Mães"]); // 7 dias antes
    expect(dayStatus("2027-05-05", [], [0]).reminders).toEqual(["Dia das Mães"]);
    expect(dayStatus("2027-05-08", [], [0]).reminders).toEqual(["Dia das Mães"]); // sábado
    expect(dayStatus("2027-05-01", [], [0]).reminders).toEqual([]); // 8 dias antes: cedo demais
    expect(dayStatus("2027-05-09", [], [0]).reminders).toEqual([]); // no próprio dia já passou
  });

  it("lembrete e aviso na virada de ano: 31/12 vê o ano seguinte", () => {
    expect(dayStatus("2027-12-31", [], [0]).warnings).toEqual(["Véspera de Ano Novo"]);
    expect(dayStatus("2027-12-31", [], [0]).closed).toBe(false);
    expect(dayStatus("2027-12-31", [], [0]).reminders).toEqual([]);
  });
});
