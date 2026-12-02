// Textos da tela de login, num só lugar para revisão de tom (07, 7.7).
export const copy = {
  title: "Entrar",
  pageTitle: "Entrar",
  emailLabel: "Seu e-mail",
  emailHelp: "Vamos mandar um código de 6 dígitos para o seu e-mail. Sem senha.",
  emailInvalid: "Informe um e-mail válido, como nome@exemplo.com.",
  receiveCode: "Receber código",
  sending: "Enviando…",
  codeTitle: "Digite o código",
  codeIntro: (maskedEmail: string) => `Digite o código que enviamos para ${maskedEmail}`,
  codeLabel: "Código de 6 dígitos",
  confirm: "Entrar",
  confirming: "Confirmando…",
  resend: "Reenviar código",
  resendIn: (seconds: number) => `Reenviar código em ${seconds}s`,
  changeEmail: "Trocar e-mail",
  spamHint: "Não chegou? Olhe a caixa de spam ou promoções.",
  codeSent: "Código enviado. Ele vale por 10 minutos.",
  wrongCode: (left: number) =>
    left > 0
      ? `Código incorreto. Você ainda tem ${left} ${left === 1 ? "tentativa" : "tentativas"}.`
      : "Código incorreto. Peça um novo código para tentar de novo.",
  expired: "Esse código expirou. Peça um novo.",
  usedUp: "Você errou o código muitas vezes. Peça um novo código.",
  rateLimited: (wait: string) => `Muitas tentativas. Tente de novo em ${wait}.`,
  captchaFailed:
    "Não conseguimos confirmar que você é uma pessoa. Recarregue a página e tente de novo.",
  unavailable: "O serviço está indisponível agora. Tente de novo em instantes.",
  generic: "Não foi possível concluir. Tente de novo em instantes.",
  captchaMissing: "A verificação de segurança não está disponível. Tente de novo mais tarde.",
} as const;
