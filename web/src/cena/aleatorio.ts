/** Gerador determinístico (mulberry32): o mundo é sempre desenhado igual. */
export function rng(semente: number): () => number {
  let a = semente >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Ruído suave barato, para o relevo. */
export function ruido(x: number, y: number): number {
  return (
    Math.sin(x * 0.9 + Math.cos(y * 0.7) * 1.3) * 0.5 +
    Math.sin(y * 1.3 + Math.sin(x * 0.5) * 1.7) * 0.3 +
    Math.sin((x + y) * 2.1) * 0.2
  );
}
