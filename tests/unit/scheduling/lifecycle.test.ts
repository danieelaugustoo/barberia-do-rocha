import { describe, expect, it } from "vitest";
import {
  canAdminCancel,
  closeDay,
  complete,
  correct,
  creditDelta,
  markNoShow,
  markPaid,
  type AppointmentStatus,
  type ApptState,
} from "@/modules/scheduling";
import { DomainError } from "@/shared/errors";
import { localToUtc } from "@/shared/time";

const STARTS = localToUtc("2027-01-19", "10:00");
const ENDS = localToUtc("2027-01-19", "10:50");
const appt = (over: Partial<ApptState> = {}): ApptState => ({
  status: "CONFIRMED",
  paymentKind: "SINGLE",
  paymentStatus: "NOT_APPLICABLE",
  startsAt: STARTS,
  endsAt: ENDS,
  ...over,
});
const plan = (over: Partial<ApptState> = {}) => appt({ paymentKind: "PLAN_CREDIT", ...over });
const codeOf = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    return e instanceof DomainError ? e.code : "OUTRO_ERRO";
  }
  return "NAO_LANCOU";
};
const DAY = 86_400_000;
const afterEnd = (ms: number) => new Date(ENDS.getTime() + ms);
const AFTER = afterEnd(60_000); // 10:51: o atendimento já começou e terminou

describe("complete", () => {
  it("caso 25: avulso concluído e pago", () => {
    expect(complete(appt(), true, AFTER)).toEqual({ status: "COMPLETED", paymentStatus: "PAID" });
  });
  it("avulso concluído sem pagar fica pendente", () => {
    expect(complete(appt(), false, AFTER)).toEqual({
      status: "COMPLETED",
      paymentStatus: "PENDING",
    });
  });
  it("plano não tem pagamento por atendimento", () => {
    expect(complete(plan(), true, AFTER).paymentStatus).toBe("NOT_APPLICABLE");
    expect(complete(plan(), false, AFTER).paymentStatus).toBe("NOT_APPLICABLE");
  });
  it("só conclui o que está confirmado", () => {
    expect(codeOf(() => complete(appt({ status: "CANCELLED" }), true, AFTER))).toBe(
      "INVALID_TRANSITION",
    );
    expect(codeOf(() => complete(appt({ status: "COMPLETED" }), true, AFTER))).toBe(
      "INVALID_TRANSITION",
    );
  });
  it("I3: não conclui atendimento que ainda não começou (toque errado no painel)", () => {
    const nextWeek = appt({
      startsAt: new Date(STARTS.getTime() + 7 * DAY),
      endsAt: new Date(ENDS.getTime() + 7 * DAY),
    });
    expect(codeOf(() => complete(nextWeek, true, AFTER))).toBe("INVALID_TRANSITION");
    expect(codeOf(() => complete(appt(), true, new Date(STARTS.getTime() - 1)))).toBe(
      "INVALID_TRANSITION",
    );
  });
  it("no instante exato do início já pode concluir", () => {
    expect(complete(appt(), true, STARTS).status).toBe("COMPLETED");
  });
});

describe("markNoShow", () => {
  it("caso 24: falta de avulso, sem cobrança", () => {
    expect(markNoShow(appt(), AFTER)).toEqual({
      status: "NO_SHOW",
      paymentStatus: "NOT_APPLICABLE",
    });
  });
  it("só marca falta no que está confirmado", () => {
    expect(codeOf(() => markNoShow(appt({ status: "COMPLETED" }), AFTER))).toBe(
      "INVALID_TRANSITION",
    );
  });
  it("I3: não marca falta antes do início (consumiria o crédito e ocuparia o horário)", () => {
    expect(codeOf(() => markNoShow(plan(), new Date(STARTS.getTime() - 60_000)))).toBe(
      "INVALID_TRANSITION",
    );
    expect(markNoShow(plan(), STARTS).status).toBe("NO_SHOW");
  });
});

describe("canAdminCancel (01, 1.7: antes do início)", () => {
  it("cancela confirmado antes do início, a qualquer hora", () => {
    expect(canAdminCancel(appt(), new Date(STARTS.getTime() - 60_000))).toEqual({ ok: true });
    expect(canAdminCancel(appt(), new Date(STARTS.getTime() - 30 * 60_000))).toEqual({ ok: true });
  });
  it("depois do início não cancela: concluir ou marcar falta", () => {
    expect(canAdminCancel(appt(), STARTS)).toEqual({ ok: false, code: "INVALID_TRANSITION" });
    expect(canAdminCancel(appt(), AFTER)).toEqual({ ok: false, code: "INVALID_TRANSITION" });
  });
  it("só cancela o que está confirmado", () => {
    for (const status of ["CANCELLED", "COMPLETED", "NO_SHOW"] as const) {
      expect(canAdminCancel(appt({ status }), new Date(STARTS.getTime() - 60_000))).toEqual({
        ok: false,
        code: "INVALID_TRANSITION",
      });
    }
  });
});

describe("closeDay (job das 23h59)", () => {
  it("caso 26: avulso terminado vira concluído e pago", () => {
    expect(closeDay(appt(), AFTER)).toEqual({ status: "COMPLETED", paymentStatus: "PAID" });
  });
  it("plano terminado vira concluído sem pagamento", () => {
    expect(closeDay(plan(), AFTER)).toEqual({
      status: "COMPLETED",
      paymentStatus: "NOT_APPLICABLE",
    });
  });
  it("terminando exatamente agora já fecha", () => {
    expect(closeDay(appt(), ENDS)).not.toBeNull();
  });
  it("ainda não terminou: não mexe", () => {
    expect(closeDay(appt(), afterEnd(-60_000))).toBeNull();
  });
  it("não mexe no que já tem desfecho", () => {
    for (const status of ["CANCELLED", "COMPLETED", "NO_SHOW"] as const) {
      expect(closeDay(appt({ status }), afterEnd(DAY))).toBeNull();
    }
  });
});

describe("correct (até 7 dias depois)", () => {
  const done = appt({ status: "COMPLETED", paymentStatus: "PAID" });
  const fix = (a: ApptState, target: Parameters<typeof correct>[1], ms: number) =>
    correct(a, target, afterEnd(ms), 7);

  it("concluído vira falta dentro da janela, inclusive no limite de 7 dias", () => {
    expect(fix(done, { status: "NO_SHOW" }, 6 * DAY)).toEqual({
      status: "NO_SHOW",
      paymentStatus: "NOT_APPLICABLE",
    });
    expect(fix(done, { status: "NO_SHOW" }, 7 * DAY)).toMatchObject({ status: "NO_SHOW" });
  });
  it("depois de 7 dias não corrige", () => {
    expect(codeOf(() => fix(done, { status: "NO_SHOW" }, 7 * DAY + 60_000))).toBe(
      "INVALID_TRANSITION",
    );
  });
  it("pago vira pendente e pendente vira pago", () => {
    expect(fix(done, { status: "COMPLETED", paid: false }, DAY).paymentStatus).toBe("PENDING");
    const pending = appt({ status: "COMPLETED", paymentStatus: "PENDING" });
    expect(fix(pending, { status: "COMPLETED", paid: true }, DAY).paymentStatus).toBe("PAID");
  });
  it("falta vira concluído (avulso fica pago ou pendente; plano, sem pagamento)", () => {
    const missed = appt({ status: "NO_SHOW" });
    expect(fix(missed, { status: "COMPLETED", paid: false }, DAY)).toEqual({
      status: "COMPLETED",
      paymentStatus: "PENDING",
    });
    expect(
      fix(plan({ status: "NO_SHOW" }), { status: "COMPLETED", paid: true }, DAY).paymentStatus,
    ).toBe("NOT_APPLICABLE");
  });
  it("só corrige o que já tem desfecho de comparecimento", () => {
    for (const status of ["CONFIRMED", "CANCELLED"] as const) {
      expect(codeOf(() => fix(appt({ status }), { status: "NO_SHOW" }, DAY))).toBe(
        "INVALID_TRANSITION",
      );
    }
  });
});

describe('markPaid ("Recebido")', () => {
  it("avulso concluído e pendente passa a pago", () => {
    expect(markPaid(appt({ status: "COMPLETED", paymentStatus: "PENDING" }))).toEqual({
      paymentStatus: "PAID",
    });
  });
  it("não vale para plano, para quem já pagou nem para quem não foi concluído", () => {
    expect(codeOf(() => markPaid(plan({ status: "COMPLETED" })))).toBe("INVALID_TRANSITION");
    expect(codeOf(() => markPaid(appt({ status: "COMPLETED", paymentStatus: "PAID" })))).toBe(
      "INVALID_TRANSITION",
    );
    expect(codeOf(() => markPaid(appt({ status: "CONFIRMED", paymentStatus: "PENDING" })))).toBe(
      "INVALID_TRANSITION",
    );
  });
});

describe("creditDelta", () => {
  const statuses: AppointmentStatus[] = ["CONFIRMED", "CANCELLED", "COMPLETED", "NO_SHOW"];
  it("caso 23: falta continua consumindo o crédito; cancelar devolve", () => {
    expect(creditDelta("CONFIRMED", "NO_SHOW", "PLAN_CREDIT")).toBe(0);
    expect(creditDelta("CONFIRMED", "COMPLETED", "PLAN_CREDIT")).toBe(0);
    expect(creditDelta("COMPLETED", "NO_SHOW", "PLAN_CREDIT")).toBe(0);
    expect(creditDelta("CONFIRMED", "CANCELLED", "PLAN_CREDIT")).toBe(-1);
  });
  it("sair de cancelado volta a consumir (aritmética total, mesmo que a transição seja proibida)", () => {
    expect(creditDelta("CANCELLED", "CONFIRMED", "PLAN_CREDIT")).toBe(1);
  });
  it("avulso nunca mexe em crédito", () => {
    for (const from of statuses)
      for (const to of statuses) expect(creditDelta(from, to, "SINGLE")).toBe(0);
  });
});
