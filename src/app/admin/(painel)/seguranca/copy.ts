// Textos da tela de segurança e da inscrição de funcionários, para revisão de tom (07, 7.7).
export const copy = {
  pageTitle: "Segurança",
  title: "Segurança da conta",
  intro: "Para usar o painel, conclua estes passos. Leva poucos minutos.",
  doneTitle: "Tudo pronto",
  doneText: "Sua conta está protegida com senha própria, app autenticador e passkey.",
  goToPanel: "Ir para o painel",
  step: (n: number, total: number) => `Passo ${n} de ${total}`,

  passwordTitle: "Troque a senha provisória",
  passwordHelp: "Use pelo menos 12 caracteres. Uma frase longa funciona bem.",
  currentPassword: "Senha provisória",
  newPassword: "Nova senha",
  confirmPassword: "Repita a nova senha",
  passwordSubmit: "Trocar senha",
  passwordSaving: "Trocando…",
  passwordTooShort: "A nova senha precisa ter pelo menos 12 caracteres.",
  passwordMismatch: "As senhas não são iguais.",
  passwordUnchanged: "A nova senha precisa ser diferente da atual.",
  passwordWrong: "A senha atual não confere.",
  passwordCompromised: "Essa senha apareceu em vazamentos. Escolha outra.",

  totpTitle: "Ative o app autenticador",
  totpIntro: "Use um app como Google Authenticator, Authy ou 1Password.",
  totpPasswordLabel: "Sua senha",
  totpStart: "Gerar código de configuração",
  totpSecretLabel: "Chave de configuração",
  totpSecretHelp:
    "No app, escolha adicionar conta por chave e digite esta chave. No celular, você também pode abrir o link:",
  totpOpenLink: "Abrir no app autenticador",
  recoveryTitle: "Códigos de recuperação",
  recoveryHelp:
    "Guarde estes 10 códigos em lugar seguro. Cada um vale uma vez e só aparece agora. Eles entram no lugar do app se você perder o celular.",
  recoverySaved: "Guardei os códigos de recuperação",
  totpCodeLabel: "Código de 6 dígitos do app",
  totpVerify: "Ativar app autenticador",
  totpVerifying: "Ativando…",
  totpWrong: "Código incorreto. Confira o app e tente de novo.",
  totpNeedSaved: "Confirme que guardou os códigos de recuperação.",

  passkeyTitle: "Cadastre uma passkey",
  passkeyIntro:
    "A passkey usa a biometria ou o PIN do seu aparelho. É a forma mais segura e mais rápida de entrar.",
  passkeyNameLabel: "Nome do aparelho",
  passkeyAdd: "Cadastrar passkey",
  passkeyAdding: "Aguardando o aparelho…",
  passkeyFailed: "Não foi possível cadastrar a passkey. Tente de novo.",
  passkeysTitle: "Suas passkeys",
  noPasskeys: "Nenhuma passkey cadastrada.",

  sessionsTitle: "Sessões",
  sessionsText: "Encerre as sessões de outros aparelhos se não reconhecer algum acesso.",
  revokeOthers: "Encerrar todas as outras sessões",
  revoking: "Encerrando…",
  revoked: (n: number) =>
    n === 0
      ? "Não havia outras sessões."
      : `${n} ${n === 1 ? "sessão encerrada" : "sessões encerradas"}.`,
  revokeFailed: "Não foi possível encerrar as sessões. Tente de novo.",
  stepUpTitle: "Confirme sua identidade",

  rateLimited: "Muitas tentativas. Tente de novo em alguns minutos.",
  generic: "Não foi possível concluir. Tente de novo em instantes.",
} as const;
