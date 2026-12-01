const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

/** Dinheiro vive em centavos (inteiro); só a borda formata. */
export function formatBRL(cents: number): string {
  return brl.format(cents / 100);
}
