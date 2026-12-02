/** Contagem ponderada da janela deslizante: o que sobra da janela anterior ainda pesa. */
export function slidingCount(i: {
  current: number;
  previous: number;
  elapsedSeconds: number;
  windowSeconds: number;
}): number {
  return i.current + i.previous * (1 - i.elapsedSeconds / i.windowSeconds);
}

/** Espera progressiva: 60 s, 120 s, 240 s... até o teto de 1 h. */
export function lockSeconds(strikes: number): number {
  return Math.min(60 * 2 ** (strikes - 1), 3600);
}

/**
 * Tempo exato até uma nova tentativa passar, com as contagens congeladas. `current` já inclui a
 * tentativa que acabou de ser negada. Resolve `contagem(t) <= limite` em fórmula fechada:
 * na mesma janela (se ainda couber) ou na seguinte (a atual vira a "anterior" e decai).
 */
export function secondsUntilAllowed(i: {
  current: number;
  previous: number;
  elapsedSeconds: number;
  windowSeconds: number;
  limit: number;
}): number {
  const { current: c, previous: p, elapsedSeconds: e, windowSeconds: w, limit: l } = i;
  const room = l - c - 1;
  if (p > 0 && room >= 0) {
    const sameWindow = w * (1 - room / p) - e;
    if (sameWindow < w - e) return Math.max(1, Math.ceil(sameWindow));
  }
  const decay = Math.max(0, w * (1 - (l - 1) / c));
  return Math.max(1, Math.ceil(w - e + decay));
}
