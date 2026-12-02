import { describe, expect, it } from "vitest";
import { ERROR_CODES } from "@/shared/errors";
import { formatWait, problemFor } from "@/shared/http/problem";

describe("problemFor (catálogo 4.3)", () => {
  it("todo código tem status, título e texto em pt-BR", () => {
    for (const code of ERROR_CODES) {
      const { status, body } = problemFor(code, {}, "req-1");
      expect(status).toBeGreaterThanOrEqual(400);
      expect(body).toMatchObject({ code, status, requestId: "req-1" });
      expect(body.title.length).toBeGreaterThan(3);
      expect(body.detail.length).toBeGreaterThan(8);
      expect(body.detail).not.toMatch(/[{}]/); // placeholder sem valor nunca vaza para o usuário
      expect(body.type).toMatch(/^\/problems\/[a-z-]+$/);
    }
  });

  it("status e textos da especificação", () => {
    expect(problemFor("UNAUTHENTICATED")).toMatchObject({ status: 401 });
    expect(problemFor("UNAUTHENTICATED").body.detail).toBe("Sua sessão expirou. Entre de novo.");
    expect(problemFor("CSRF_REJECTED").status).toBe(403);
    expect(problemFor("ENROLLMENT_REQUIRED").status).toBe(403);
    expect(problemFor("SLOT_TAKEN")).toMatchObject({ status: 409 });
    expect(problemFor("SLOT_TAKEN").body.detail).toBe(
      "Esse horário acabou de ser reservado. Escolha outro.",
    );
    expect(problemFor("VALIDATION_FAILED").status).toBe(400);
    expect(problemFor("PAYLOAD_TOO_LARGE").status).toBe(413);
    expect(problemFor("UNSUPPORTED_MEDIA_TYPE").status).toBe(415);
    expect(problemFor("RATE_LIMITED").status).toBe(429);
    expect(problemFor("SERVICE_UNAVAILABLE").status).toBe(503);
    expect(problemFor("INTERNAL").status).toBe(500);
  });

  it("preenche os placeholders com o que vem em meta", () => {
    expect(problemFor("MAX_BOOKINGS_PER_WEEK", { n: 2 }).body.detail).toBe(
      "Você já tem 2 horários nesta semana. Escolha um dia da semana que vem.",
    );
    expect(problemFor("RATE_LIMITED", { retryAfterSeconds: 300 }).body.detail).toBe(
      "Muitas tentativas. Tente de novo em 5 minutos.",
    );
    expect(problemFor("CANCEL_DEADLINE_PASSED", { prazo: "segunda, 22:00" }).body.detail).toContain(
      "segunda, 22:00",
    );
  });

  it("erros por campo vão junto do problema de validação", () => {
    const { body } = problemFor("VALIDATION_FAILED", {}, "r", [
      { field: "phone", message: "Telefone inválido" },
    ]);
    expect(body.errors).toEqual([{ field: "phone", message: "Telefone inválido" }]);
  });

  it("erro inesperado e desconhecido nunca mostram detalhe técnico", () => {
    expect(problemFor("INTERNAL", { cause: "SELECT * FROM x" }).body.detail).toBe(
      "Algo deu errado do nosso lado. Tente de novo em instantes.",
    );
  });
});

describe("formatWait", () => {
  it.each([
    [1, "1 segundo"],
    [30, "30 segundos"],
    [60, "1 minuto"],
    [90, "2 minutos"],
    [3600, "1 hora"],
    [5400, "2 horas"],
  ])("%i s → %s", (s, text) => {
    expect(formatWait(s)).toBe(text);
  });
});
