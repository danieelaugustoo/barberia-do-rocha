import { describe, expect, it } from "vitest";
import {
  addDays,
  diffMinutes,
  fixedClock,
  formatDateLong,
  formatTime,
  localToUtc,
  secondsUntilNextLocalDay,
  timeToMinutes,
  toLocalDate,
  toLocalTime,
  weekdayOf,
} from "@/shared/time";

describe("tempo no fuso de São Paulo", () => {
  it("converte instante UTC para data e hora locais", () => {
    expect(toLocalDate(new Date("2027-01-01T02:00:00Z"))).toBe("2026-12-31");
    expect(toLocalTime(new Date("2027-01-01T02:00:00Z"))).toBe("23:00");
  });

  it("converte data e hora locais para UTC", () => {
    expect(localToUtc("2027-01-15", "09:00").toISOString()).toBe("2027-01-15T12:00:00.000Z");
  });

  it("dia da semana e soma de dias", () => {
    expect(weekdayOf("2027-03-28")).toBe(0); // domingo de Páscoa
    expect(addDays("2027-02-28", 1)).toBe("2027-03-01");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2027-01-01", -1)).toBe("2026-12-31");
  });

  it("I1: aceita hora com segundos (coluna time do Postgres devolve 08:00:00)", () => {
    expect(localToUtc("2027-01-15", "09:00:00").toISOString()).toBe("2027-01-15T12:00:00.000Z");
    expect(timeToMinutes("08:00:00")).toBe(480);
    expect(timeToMinutes("22:00")).toBe(1320);
    expect(() => localToUtc("2027-01-15", "9h")).toThrow();
  });

  it("diferença em minutos", () => {
    expect(diffMinutes(new Date("2027-01-15T12:50:00Z"), new Date("2027-01-15T12:00:00Z"))).toBe(
      50,
    );
  });

  it("formata em pt-BR no fuso de SP", () => {
    expect(formatDateLong(new Date("2027-01-15T12:00:00Z"))).toBe("sexta, 15 de janeiro");
    expect(formatTime(new Date("2027-01-15T12:00:00Z"))).toBe("09:00");
  });

  it("relógio fixo", () => {
    expect(fixedClock("2027-01-15T12:00:00Z").now().toISOString()).toBe("2027-01-15T12:00:00.000Z");
  });
});

describe("secondsUntilNextLocalDay (reinício do teto diário)", () => {
  it("conta até a próxima meia-noite de São Paulo, não de UTC", () => {
    expect(secondsUntilNextLocalDay(new Date("2027-01-15T15:00:00Z"))).toBe(12 * 3600); // 12:00 local
    expect(secondsUntilNextLocalDay(new Date("2027-01-16T02:59:59Z"))).toBe(1); // 23:59:59 local
    expect(secondsUntilNextLocalDay(new Date("2027-01-16T03:00:00Z"))).toBe(24 * 3600); // 00:00 local
  });
});
