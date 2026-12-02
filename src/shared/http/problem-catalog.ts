import type { ErrorCode } from "../errors";

export type CatalogEntry = {
  status: number;
  type: string;
  title: string;
  detail: string;
  /** Usado quando `meta` não traz algum valor dos placeholders de `detail`. */
  fallback?: string;
};

const GENERIC = "Algo deu errado do nosso lado. Tente de novo em instantes.";

/** Catálogo de 04 (4.3): único lugar dos textos; a interface decide pelo `code`. */
export const CATALOG: Record<ErrorCode, CatalogEntry> = {
  VALIDATION_FAILED: {
    status: 400,
    type: "/problems/validation-failed",
    title: "Dados inválidos",
    detail: "Confira os campos e tente de novo.",
  },
  UNAUTHENTICATED: {
    status: 401,
    type: "/problems/unauthenticated",
    title: "Sessão expirada",
    detail: "Sua sessão expirou. Entre de novo.",
  },
  FORBIDDEN: {
    status: 403,
    type: "/problems/forbidden",
    title: "Acesso negado",
    detail: "Você não tem acesso a isso.",
  },
  CSRF_REJECTED: {
    status: 403,
    type: "/problems/csrf-rejected",
    title: "Origem não confirmada",
    detail: "Não foi possível confirmar a origem do pedido. Recarregue a página.",
  },
  ACCOUNT_BLOCKED: {
    status: 403,
    type: "/problems/account-blocked",
    title: "Conta bloqueada",
    detail: "Sua conta está bloqueada. Fale com a barbearia.",
  },
  PROFILE_INCOMPLETE: {
    status: 403,
    type: "/problems/profile-incomplete",
    title: "Cadastro incompleto",
    detail: "Complete seu cadastro para continuar.",
  },
  STEP_UP_REQUIRED: {
    status: 403,
    type: "/problems/step-up-required",
    title: "Confirme sua identidade",
    detail: "Confirme sua identidade para continuar.",
  },
  ENROLLMENT_REQUIRED: {
    status: 403,
    type: "/problems/enrollment-required",
    title: "Configuração de segurança pendente",
    detail: "Conclua a configuração de segurança da sua conta para continuar.",
  },
  NOT_FOUND: {
    status: 404,
    type: "/problems/not-found",
    title: "Não encontrado",
    detail: "Não encontramos isso.",
  },
  SLOT_TAKEN: {
    status: 409,
    type: "/problems/slot-taken",
    title: "Horário indisponível",
    detail: "Esse horário acabou de ser reservado. Escolha outro.",
  },
  OVER_LIMIT_CONFIRMATION_REQUIRED: {
    status: 409,
    type: "/problems/over-limit-confirmation-required",
    title: "Confirmação necessária",
    detail: "Este cliente já atingiu o limite de horários. Marcar mesmo assim?",
  },
  IDEMPOTENCY_KEY_REUSED: {
    status: 422,
    type: "/problems/idempotency-key-reused",
    title: "Pedido repetido com dados diferentes",
    detail: "Esse pedido já foi enviado com outros dados. Recarregue a página e tente de novo.",
  },
  SLOT_UNAVAILABLE: {
    status: 422,
    type: "/problems/slot-unavailable",
    title: "Horário indisponível",
    detail: "Esse horário não está mais disponível.",
  },
  OUTSIDE_BOOKING_WINDOW: {
    status: 422,
    type: "/problems/outside-booking-window",
    title: "Fora do período de agendamento",
    detail: "Dá para agendar de {min} até {max} dias à frente.",
    fallback: "Esse dia está fora do período de agendamento.",
  },
  MAX_BOOKINGS_PER_WEEK: {
    status: 422,
    type: "/problems/max-bookings-per-week",
    title: "Limite semanal",
    detail: "Você já tem {n} horários nesta semana. Escolha um dia da semana que vem.",
    fallback: "Você já tem horários demais nesta semana. Escolha um dia da semana que vem.",
  },
  MAX_BOOKINGS_PER_DAY: {
    status: 422,
    type: "/problems/max-bookings-per-day",
    title: "Limite diário",
    detail: "Você já tem um horário nesse dia.",
  },
  DAY_CLOSED: {
    status: 422,
    type: "/problems/day-closed",
    title: "Dia fechado",
    detail: "Esse dia está fechado ({motivo}).",
    fallback: "Esse dia está fechado.",
  },
  SCHEDULE_CONFLICT: {
    status: 422,
    type: "/problems/schedule-conflict",
    title: "Conflito na agenda",
    detail: "Há atendimentos nesse período. Cancele ou remarque antes.",
  },
  CANCEL_DEADLINE_PASSED: {
    status: 422,
    type: "/problems/cancel-deadline-passed",
    title: "Prazo de cancelamento encerrado",
    detail: "O prazo para cancelar pelo app era {prazo}. Fale com a barbearia pelo WhatsApp.",
    fallback: "O prazo para cancelar pelo app já passou. Fale com a barbearia pelo WhatsApp.",
  },
  PLAN_NOT_ALLOWED_IN_PERIOD: {
    status: 422,
    type: "/problems/plan-not-allowed-in-period",
    title: "Plano indisponível no período",
    detail: "O plano mensalista não vale em {mês}.",
    fallback: "O plano mensalista não vale nesse mês.",
  },
  INVALID_TRANSITION: {
    status: 422,
    type: "/problems/invalid-transition",
    title: "Ação não permitida",
    detail: "Essa ação não é possível agora.",
  },
  PAYLOAD_TOO_LARGE: {
    status: 413,
    type: "/problems/payload-too-large",
    title: "Pedido grande demais",
    detail: "O pedido é grande demais.",
  },
  UNSUPPORTED_MEDIA_TYPE: {
    status: 415,
    type: "/problems/unsupported-media-type",
    title: "Formato não aceito",
    detail: "Formato de pedido não aceito.",
  },
  RATE_LIMITED: {
    status: 429,
    type: "/problems/rate-limited",
    title: "Muitas tentativas",
    detail: "Muitas tentativas. Tente de novo em {tempo}.",
    fallback: "Muitas tentativas. Tente de novo em instantes.",
  },
  INTERNAL: { status: 500, type: "/problems/internal", title: "Erro interno", detail: GENERIC },
  PRICE_RULE_MISSING: {
    status: 500,
    type: "/problems/internal",
    title: "Erro interno",
    detail: GENERIC,
  },
  SERVICE_UNAVAILABLE: {
    status: 503,
    type: "/problems/service-unavailable",
    title: "Serviço indisponível",
    detail: "Serviço temporariamente indisponível. Tente de novo em instantes.",
  },
};
