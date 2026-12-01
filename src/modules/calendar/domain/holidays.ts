import { addDays, weekdayOf } from "@/shared/time";

export type CalendarEffect = "CLOSE" | "WARN" | "REMINDER";
export type CalendarScope = "NACIONAL" | "ESTADUAL" | "MUNICIPAL" | "COMEMORATIVA";
export type CalendarEntry = {
  date: string;
  name: string;
  effect: CalendarEffect;
  scope: CalendarScope;
};

const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (year: number, month: number, day: number) => `${year}-${pad(month)}-${pad(day)}`;

/** Domingo de Páscoa (algoritmo de Meeus/Jones/Butcher, calendário gregoriano). */
export function easterSunday(year: number): string {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return ymd(year, month, day);
}

/** n-ésimo domingo do mês (n >= 1). */
function nthSunday(year: number, month: number, n: number): string {
  const first = ymd(year, month, 1);
  const firstSunday = addDays(first, (7 - weekdayOf(first)) % 7);
  return addDays(firstSunday, 7 * (n - 1));
}

type Fixed = {
  month: number;
  day: number;
  name: string;
  effect: CalendarEffect;
  scope: CalendarScope;
};
type EasterRelative = {
  offset: number;
  name: string;
  effect: CalendarEffect;
  scope: CalendarScope;
};

// São Paulo capital (decisão do dono, 01 1.9). Datas fixas:
const FIXED: Fixed[] = [
  { month: 1, day: 1, name: "Confraternização Universal", effect: "CLOSE", scope: "NACIONAL" },
  { month: 1, day: 25, name: "Aniversário de São Paulo", effect: "CLOSE", scope: "MUNICIPAL" },
  { month: 4, day: 21, name: "Tiradentes", effect: "CLOSE", scope: "NACIONAL" },
  { month: 5, day: 1, name: "Dia do Trabalho", effect: "CLOSE", scope: "NACIONAL" },
  { month: 7, day: 9, name: "Revolução Constitucionalista", effect: "CLOSE", scope: "ESTADUAL" },
  { month: 9, day: 7, name: "Independência do Brasil", effect: "CLOSE", scope: "NACIONAL" },
  { month: 10, day: 12, name: "Nossa Senhora Aparecida", effect: "CLOSE", scope: "NACIONAL" },
  { month: 11, day: 2, name: "Finados", effect: "CLOSE", scope: "NACIONAL" },
  { month: 11, day: 15, name: "Proclamação da República", effect: "CLOSE", scope: "NACIONAL" },
  { month: 11, day: 20, name: "Consciência Negra", effect: "CLOSE", scope: "NACIONAL" },
  { month: 12, day: 24, name: "Véspera de Natal", effect: "WARN", scope: "COMEMORATIVA" },
  { month: 12, day: 25, name: "Natal", effect: "CLOSE", scope: "NACIONAL" },
  { month: 12, day: 31, name: "Véspera de Ano Novo", effect: "WARN", scope: "COMEMORATIVA" },
];

const EASTER_RELATIVE: EasterRelative[] = [
  { offset: -48, name: "Carnaval (segunda)", effect: "WARN", scope: "NACIONAL" },
  { offset: -47, name: "Carnaval (terça)", effect: "WARN", scope: "NACIONAL" },
  { offset: -46, name: "Quarta-feira de Cinzas", effect: "WARN", scope: "NACIONAL" },
  { offset: -2, name: "Sexta-feira Santa", effect: "CLOSE", scope: "NACIONAL" },
  { offset: 60, name: "Corpus Christi", effect: "CLOSE", scope: "MUNICIPAL" },
];

/** Todas as datas especiais de um ano, ordenadas. As datas são calculadas, nunca listadas à mão. */
export function holidaysForYear(year: number): CalendarEntry[] {
  const easter = easterSunday(year);
  const entries: CalendarEntry[] = [
    ...FIXED.map((f) => ({
      date: ymd(year, f.month, f.day),
      name: f.name,
      effect: f.effect,
      scope: f.scope,
    })),
    ...EASTER_RELATIVE.map((r) => ({
      date: addDays(easter, r.offset),
      name: r.name,
      effect: r.effect,
      scope: r.scope,
    })),
    {
      date: nthSunday(year, 5, 2),
      name: "Dia das Mães",
      effect: "REMINDER",
      scope: "COMEMORATIVA",
    },
    {
      date: nthSunday(year, 8, 2),
      name: "Dia dos Pais",
      effect: "REMINDER",
      scope: "COMEMORATIVA",
    },
  ];
  return entries.sort((x, y) => x.date.localeCompare(y.date));
}
