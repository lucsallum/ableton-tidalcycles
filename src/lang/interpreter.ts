import type { MiniNode, MiniPattern, PatternEvent } from "../types/pattern.js";

/** Probabilidade aplicada por cada `?` (igual ao degrade do Tidal). */
const DEGRADE_PROBABILITY = 0.5;

function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b);
}

export function lcm(a: number, b: number): number {
  return (a * b) / gcd(a, b);
}

/**
 * Quantos ciclos o padrão precisa para percorrer todas as alternâncias `<>`.
 * "kick snare"      → 1
 * "<0 7>"           → 2
 * "<a <b c>>"       → 4 (a, b, a, c)
 */
export function cycleCount(node: MiniPattern | MiniNode): number {
  switch (node.kind) {
    case "seq":
    case "group":
      return node.children.reduce((acc, c) => lcm(acc, cycleCount(c)), 1);
    case "alt":
      return (
        node.children.length *
        node.children.reduce((acc, c) => lcm(acc, cycleCount(c)), 1)
      );
    case "repeat":
    case "degrade":
      return cycleCount(node.child);
    case "word":
    case "number":
    case "rest":
      return 1;
  }
}

/**
 * Avalia o padrão para um ciclo específico, produzindo eventos em [0, 1).
 * Determinístico: aleatoriedade (`?`) vira `probability` por nota, que o
 * PRÓPRIO Live re-sorteia a cada volta do loop.
 */
export function queryPattern(pattern: MiniPattern, cycle: number): PatternEvent[] {
  const events: PatternEvent[] = [];
  placeSeq(pattern.children, 0, 1, cycle, 1, events);
  return events;
}

function placeSeq(
  children: MiniNode[],
  start: number,
  duration: number,
  cycle: number,
  probability: number,
  out: PatternEvent[],
): void {
  const step = duration / children.length;
  children.forEach((child, index) => {
    place(child, start + index * step, step, cycle, probability, out);
  });
}

function place(
  node: MiniNode,
  start: number,
  duration: number,
  cycle: number,
  probability: number,
  out: PatternEvent[],
): void {
  switch (node.kind) {
    case "word":
    case "number":
      out.push({
        start,
        duration,
        value: node.value,
        ...(probability < 1 ? { probability } : {}),
      });
      return;
    case "rest":
      return;
    case "group":
      placeSeq(node.children, start, duration, cycle, probability, out);
      return;
    case "repeat": {
      const step = duration / node.times;
      for (let i = 0; i < node.times; i++) {
        place(node.child, start + i * step, step, cycle, probability, out);
      }
      return;
    }
    case "degrade":
      place(node.child, start, duration, cycle, probability * DEGRADE_PROBABILITY, out);
      return;
    case "alt": {
      const index = cycle % node.children.length;
      const child = node.children[index] as MiniNode;
      // alternâncias aninhadas avançam quando a externa completa a volta
      place(child, start, duration, Math.floor(cycle / node.children.length), probability, out);
      return;
    }
  }
}

/**
 * Valor de um padrão de parâmetro no instante `t` (fração do ciclo) —
 * semântica Tidal: a estrutura vem do padrão principal; parâmetros são
 * amostrados no onset de cada nota.
 */
export function valueAt(
  pattern: MiniPattern,
  cycle: number,
  t: number,
): PatternEvent | undefined {
  const events = queryPattern(pattern, cycle);
  const EPS = 1e-9;
  return events.find((e) => e.start - EPS <= t && t < e.start + e.duration - EPS);
}
