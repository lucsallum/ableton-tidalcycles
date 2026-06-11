/**
 * Tipos centrais da linguagem, independentes do SDK do Ableton.
 * Tudo aqui é puro e testável fora do Live.
 */

/** Valor atômico de um padrão: palavra ("kick", "c#4") ou número (0, 1/4). */
export type PatternValue = string | number;

/**
 * Nó da mini-notation (conteúdo entre aspas).
 *
 *   "kick snare"   → seq de words
 *   "0 ~ [3 5]"    → number, rest, group
 *   "kick*2"       → repeat
 *   "<0 7>"        → alt (alterna a cada ciclo)
 *   "hh?"          → degrade (probabilidade nativa do Live)
 */
export type MiniNode =
  | { kind: "word"; value: string }
  | { kind: "number"; value: number }
  | { kind: "rest" }
  | { kind: "group"; children: MiniNode[] }
  | { kind: "alt"; children: MiniNode[] }
  | { kind: "repeat"; child: MiniNode; times: number }
  | { kind: "degrade"; child: MiniNode };

export interface MiniPattern {
  kind: "seq";
  children: MiniNode[];
}

/** Chamada de função de padrão: `note "0 3 5 7"`. */
export interface PatternFunctionCall {
  name: string;
  pattern: MiniPattern;
  /** Conteúdo bruto da string, para funções não-padrão (ex.: instrument). */
  raw: string;
}

/** Statements da linguagem externa. */
export type Statement =
  | PatternStatement
  | { kind: "silence"; channel: string; line: number }
  | { kind: "hush"; line: number }
  | { kind: "setbpm"; bpm: number; line: number };

export interface PatternStatement {
  kind: "pattern";
  channel: string; // "d1".."d9..."
  functions: PatternFunctionCall[];
  line: number;
}

/**
 * Evento resultante da interpretação de um padrão dentro de UM ciclo.
 * `start` e `duration` em frações do ciclo (0..1).
 */
export interface PatternEvent {
  start: number;
  duration: number;
  value: PatternValue;
  /** 0..1 — presente apenas quando o padrão usa `?` (degrade). */
  probability?: number;
}

/** Nota planejada para o clip, já em beats do Live. */
export interface NotePlan {
  pitch: number;
  startBeats: number;
  durationBeats: number;
  velocity: number;
  probability?: number;
}

/** Plano completo de um clip para um canal dN. */
export interface ClipPlan {
  channel: string;
  /** Comprimento do loop em beats (ciclos × beats por ciclo). */
  lengthBeats: number;
  notes: NotePlan[];
  instrument?: string;
}

export type LogLevel = "info" | "ok" | "warn" | "error";

export interface LogMessage {
  level: LogLevel;
  text: string;
}

export interface EvalResult {
  ok: boolean;
  logs: LogMessage[];
}
