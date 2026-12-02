// Classes compartilhadas dos formulários. Só os tokens existentes (--background e --foreground):
// a identidade visual (cores, fontes, logo) chega do dono depois (07, 7.9).
export const label = "block text-base font-medium";
export const hint = "text-sm text-foreground/70";
export const input =
  "block min-h-11 w-full rounded-md border border-foreground/50 bg-background px-3 text-base text-foreground " +
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground " +
  "aria-[invalid=true]:border-2 aria-[invalid=true]:border-foreground";
export const buttonPrimary =
  "inline-flex min-h-11 w-full items-center justify-center rounded-md bg-foreground px-4 text-base font-medium text-background " +
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground disabled:opacity-60";
export const buttonSecondary =
  "inline-flex min-h-11 items-center justify-center rounded-md border border-foreground/50 px-4 text-base font-medium " +
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground disabled:opacity-60";
export const linkButton =
  "inline-flex min-h-11 items-center text-base underline underline-offset-4 " +
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground disabled:opacity-60";
/** Erro: texto + ícone + borda (não depende só de cor). */
export const errorBox = "rounded-md border-2 border-foreground p-3 text-base";
export const page = "mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-6 px-4 py-10";
