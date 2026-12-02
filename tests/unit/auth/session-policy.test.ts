import { describe, expect, it } from "vitest";
import { sessionTimes, slideSession } from "@/modules/auth";

const t = (iso: string) => new Date(iso);
const MIN = 60_000;
const DAY = 86_400_000;
const CREATED = t("2027-01-15T12:00:00Z");

describe("sessionTimes", () => {
  it("cliente: 30 dias e sem teto absoluto (renovada com o uso)", () => {
    expect(sessionTimes("CLIENT", CREATED)).toEqual({
      expiresAt: t("2027-02-14T12:00:00Z"),
      maxExpiresAt: null,
    });
  });
  it("funcionário: 30 min de inatividade e teto de 8 h", () => {
    for (const role of ["ADMIN", "BARBER"] as const) {
      expect(sessionTimes(role, CREATED)).toEqual({
        expiresAt: t("2027-01-15T12:30:00Z"),
        maxExpiresAt: t("2027-01-15T20:00:00Z"),
      });
    }
  });
});

describe("slideSession", () => {
  const staff = { role: "ADMIN" as const, maxExpiresAt: t("2027-01-15T20:00:00Z") };

  it("Review Focus 3: 29min59s parado ainda vale e estende; 30 min expira", () => {
    const base = { ...staff, expiresAt: t("2027-01-15T12:30:00Z") };
    expect(slideSession({ ...base, now: t("2027-01-15T12:29:59Z") })).toEqual({
      status: "OK",
      expiresAt: t("2027-01-15T12:59:59Z"),
      changed: true,
    });
    expect(slideSession({ ...base, now: t("2027-01-15T12:30:00Z") })).toEqual({
      status: "EXPIRED",
    });
  });

  it("Review Focus 3: no teto de 8 h a sessão cai mesmo estando ativa", () => {
    const active = { ...staff, expiresAt: t("2027-01-15T20:10:00Z") };
    expect(slideSession({ ...active, now: t("2027-01-15T20:00:00Z") })).toEqual({
      status: "EXPIRED",
    });
    expect(slideSession({ ...active, now: t("2027-01-15T20:30:00Z") })).toEqual({
      status: "EXPIRED",
    });
  });

  it("a extensão nunca passa do teto", () => {
    const r = slideSession({
      ...staff,
      now: t("2027-01-15T19:50:00Z"),
      expiresAt: t("2027-01-15T19:55:00Z"),
    });
    expect(r).toEqual({ status: "OK", expiresAt: t("2027-01-15T20:00:00Z"), changed: true });
  });

  it("funcionário: ganho de 30 s não grava; de 1 min grava", () => {
    const now = t("2027-01-15T13:00:00Z");
    expect(
      slideSession({ ...staff, now, expiresAt: new Date(now.getTime() + 29 * MIN + 30_000) }),
    ).toEqual({
      status: "OK",
      expiresAt: new Date(now.getTime() + 29 * MIN + 30_000),
      changed: false,
    });
    expect(
      slideSession({ ...staff, now, expiresAt: new Date(now.getTime() + 29 * MIN) }),
    ).toMatchObject({ changed: true });
  });

  it("cliente: sem teto; ganho de 1 h não grava, de 1 dia grava", () => {
    const client = { role: "CLIENT" as const, maxExpiresAt: null };
    const now = t("2027-03-01T12:00:00Z");
    expect(
      slideSession({ ...client, now, expiresAt: new Date(now.getTime() + 30 * DAY - 60 * MIN) }),
    ).toMatchObject({ status: "OK", changed: false });
    expect(slideSession({ ...client, now, expiresAt: new Date(now.getTime() + 29 * DAY) })).toEqual(
      {
        status: "OK",
        expiresAt: new Date(now.getTime() + 30 * DAY),
        changed: true,
      },
    );
  });

  it("cliente expirado cai; cliente com meses de uso e sessão viva continua", () => {
    const client = { role: "CLIENT" as const, maxExpiresAt: null };
    expect(
      slideSession({
        ...client,
        now: t("2027-03-01T12:00:00Z"),
        expiresAt: t("2027-03-01T12:00:00Z"),
      }),
    ).toEqual({ status: "EXPIRED" });
    expect(
      slideSession({
        ...client,
        now: t("2027-09-01T12:00:00Z"),
        expiresAt: t("2027-09-20T12:00:00Z"),
      }),
    ).toMatchObject({ status: "OK" });
  });
});
