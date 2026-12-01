import { describe, expect, it } from "vitest";
import { easterSunday, holidaysForYear } from "@/modules/calendar";

// Conferida com o calendário publicado (Páscoa, Carnaval, Corpus Christi, Dia das Mães e dos Pais).
const REF = [
  {
    year: 2026,
    easter: "2026-04-05",
    carnivalTue: "2026-02-17",
    goodFriday: "2026-04-03",
    corpusChristi: "2026-06-04",
    mothersDay: "2026-05-10",
    fathersDay: "2026-08-09",
  },
  {
    year: 2027,
    easter: "2027-03-28",
    carnivalTue: "2027-02-09",
    goodFriday: "2027-03-26",
    corpusChristi: "2027-05-27",
    mothersDay: "2027-05-09",
    fathersDay: "2027-08-08",
  },
  {
    year: 2028,
    easter: "2028-04-16",
    carnivalTue: "2028-02-29",
    goodFriday: "2028-04-14",
    corpusChristi: "2028-06-15",
    mothersDay: "2028-05-14",
    fathersDay: "2028-08-13",
  },
  {
    year: 2029,
    easter: "2029-04-01",
    carnivalTue: "2029-02-13",
    goodFriday: "2029-03-30",
    corpusChristi: "2029-05-31",
    mothersDay: "2029-05-13",
    fathersDay: "2029-08-12",
  },
  {
    year: 2030,
    easter: "2030-04-21",
    carnivalTue: "2030-03-05",
    goodFriday: "2030-04-19",
    corpusChristi: "2030-06-20",
    mothersDay: "2030-05-12",
    fathersDay: "2030-08-11",
  },
  {
    year: 2031,
    easter: "2031-04-13",
    carnivalTue: "2031-02-25",
    goodFriday: "2031-04-11",
    corpusChristi: "2031-06-12",
    mothersDay: "2031-05-11",
    fathersDay: "2031-08-10",
  },
  {
    year: 2032,
    easter: "2032-03-28",
    carnivalTue: "2032-02-10",
    goodFriday: "2032-03-26",
    corpusChristi: "2032-05-27",
    mothersDay: "2032-05-09",
    fathersDay: "2032-08-08",
  },
  {
    year: 2033,
    easter: "2033-04-17",
    carnivalTue: "2033-03-01",
    goodFriday: "2033-04-15",
    corpusChristi: "2033-06-16",
    mothersDay: "2033-05-08",
    fathersDay: "2033-08-14",
  },
  {
    year: 2034,
    easter: "2034-04-09",
    carnivalTue: "2034-02-21",
    goodFriday: "2034-04-07",
    corpusChristi: "2034-06-08",
    mothersDay: "2034-05-14",
    fathersDay: "2034-08-13",
  },
  {
    year: 2035,
    easter: "2035-03-25",
    carnivalTue: "2035-02-06",
    goodFriday: "2035-03-23",
    corpusChristi: "2035-05-24",
    mothersDay: "2035-05-13",
    fathersDay: "2035-08-12",
  },
];

describe("holidaysForYear", () => {
  it.each(REF)("Páscoa e datas móveis de $year", (r) => {
    expect(easterSunday(r.year)).toBe(r.easter);
    const byName = Object.fromEntries(holidaysForYear(r.year).map((e) => [e.name, e]));
    expect(byName["Carnaval (terça)"]).toMatchObject({ date: r.carnivalTue, effect: "WARN" });
    expect(byName["Sexta-feira Santa"]).toMatchObject({
      date: r.goodFriday,
      effect: "CLOSE",
      scope: "NACIONAL",
    });
    expect(byName["Corpus Christi"]).toMatchObject({
      date: r.corpusChristi,
      effect: "CLOSE",
      scope: "MUNICIPAL",
    });
    expect(byName["Dia das Mães"]).toMatchObject({ date: r.mothersDay, effect: "REMINDER" });
    expect(byName["Dia dos Pais"]).toMatchObject({ date: r.fathersDay, effect: "REMINDER" });
  });

  it("datas fixas de 2027 com efeito e escopo", () => {
    const entries = holidaysForYear(2027);
    const close = entries.filter((e) => e.effect === "CLOSE").map((e) => e.date);
    expect(close).toEqual(
      expect.arrayContaining([
        "2027-01-01",
        "2027-01-25",
        "2027-04-21",
        "2027-05-01",
        "2027-07-09",
        "2027-09-07",
        "2027-10-12",
        "2027-11-02",
        "2027-11-15",
        "2027-11-20",
        "2027-12-25",
      ]),
    );
    const warn = entries.filter((e) => e.effect === "WARN").map((e) => e.date);
    expect(warn).toEqual(
      expect.arrayContaining([
        "2027-02-08",
        "2027-02-09",
        "2027-02-10",
        "2027-12-24",
        "2027-12-31",
      ]),
    );
    const byDate = Object.fromEntries(entries.map((e) => [e.date, e]));
    expect(byDate["2027-01-25"]).toMatchObject({ scope: "MUNICIPAL" });
    expect(byDate["2027-07-09"]).toMatchObject({ scope: "ESTADUAL" });
    expect(byDate["2027-04-21"]).toMatchObject({ scope: "NACIONAL" });
  });

  it("devolve ordenado por data e sem datas repetidas com efeito CLOSE", () => {
    const dates = holidaysForYear(2028).map((e) => e.date);
    expect(dates).toEqual([...dates].sort());
    const closeDates = holidaysForYear(2028)
      .filter((e) => e.effect === "CLOSE")
      .map((e) => e.date);
    expect(new Set(closeDates).size).toBe(closeDates.length);
  });
});
