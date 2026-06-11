import { cycleCount, lcm, queryPattern, valueAt } from "../lang/interpreter.js";
import type {
  ClipPlan,
  MiniPattern,
  NotePlan,
  PatternStatement,
} from "../types/pattern.js";
import { BASE_NOTE, resolvePitch } from "./pitch.js";

/**
 * O scheduler NÃO agenda eventos em tempo real — o Extensions SDK não tem
 * callbacks de tempo real nem API de transporte (limitações L1–L3 em
 * docs/01-analise-sdk.md). Em vez disso, ele compila o padrão para um plano
 * de clip MIDI em loop; o engine do Live é o relógio.
 *
 * Convenções:
 *   1 ciclo = 1 compasso 4/4 = 4 beats
 *   padrões com `<>` expandem o loop para LCM ciclos (cap em maxCycles)
 */
export interface ScheduleOptions {
  beatsPerCycle?: number;
  baseNote?: number;
  /** Limite de expansão de ciclos para alternâncias aninhadas. */
  maxCycles?: number;
  defaultVelocity?: number;
}

const STRUCTURAL = new Map<string, "note" | "sound">([
  ["note", "note"],
  ["n", "note"],
  ["sound", "sound"],
  ["s", "sound"],
]);

const VELOCITY_NAMES = new Set(["velocity", "vel", "amp"]);
const DURATION_NAMES = new Set(["dur", "sustain", "legato"]);
const INSTRUMENT_NAMES = new Set(["instrument", "inst"]);

export class ScheduleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ScheduleError";
  }
}

/** Compila um statement `dN $ ...` num plano de clip em beats do Live. */
export function buildClipPlan(
  stmt: PatternStatement,
  options: ScheduleOptions = {},
): ClipPlan {
  const beatsPerCycle = options.beatsPerCycle ?? 4;
  const baseNote = options.baseNote ?? BASE_NOTE;
  const maxCycles = options.maxCycles ?? 16;
  const defaultVelocity = options.defaultVelocity ?? 100;

  const structural = stmt.functions.find((f) => STRUCTURAL.has(f.name));
  if (!structural) {
    throw new ScheduleError(
      `${stmt.channel}: o padrão precisa de uma função estrutural (note/n ou sound/s)`,
    );
  }
  const structuralKind = STRUCTURAL.get(structural.name) as "note" | "sound";

  let velocityPattern: MiniPattern | undefined;
  let durationPattern: MiniPattern | undefined;
  let instrument: string | undefined;

  for (const fn of stmt.functions) {
    if (fn === structural) continue;
    if (VELOCITY_NAMES.has(fn.name)) velocityPattern = fn.pattern;
    else if (DURATION_NAMES.has(fn.name)) durationPattern = fn.pattern;
    else if (INSTRUMENT_NAMES.has(fn.name)) instrument = fn.raw.trim();
    else if (STRUCTURAL.has(fn.name)) {
      throw new ScheduleError(
        `${stmt.channel}: apenas uma função estrutural por padrão (encontrei '${structural.name}' e '${fn.name}')`,
      );
    } else {
      throw new ScheduleError(
        `${stmt.channel}: função desconhecida '${fn.name}' — suportadas: note, sound, velocity, dur, instrument`,
      );
    }
  }

  // Loop do clip cobre todas as alternâncias de todos os padrões envolvidos.
  let cycles = cycleCount(structural.pattern);
  if (velocityPattern) cycles = lcm(cycles, cycleCount(velocityPattern));
  if (durationPattern) cycles = lcm(cycles, cycleCount(durationPattern));
  cycles = Math.max(1, Math.min(cycles, maxCycles));

  const notes: NotePlan[] = [];
  for (let cycle = 0; cycle < cycles; cycle++) {
    for (const event of queryPattern(structural.pattern, cycle)) {
      const pitch = resolvePitch(structuralKind, event.value, baseNote);

      let velocity = defaultVelocity;
      if (velocityPattern) {
        const v = valueAt(velocityPattern, cycle, event.start);
        if (v !== undefined) {
          if (typeof v.value !== "number") {
            throw new ScheduleError(
              `${stmt.channel}: velocity espera números, recebi '${v.value}'`,
            );
          }
          velocity = v.value;
        }
      }
      velocity = Math.min(127, Math.max(1, Math.round(velocity)));

      // duração default = o espaço do evento; `dur` é fração do ciclo
      // (dur "1/4" = semínima quando 1 ciclo = 1 compasso 4/4)
      let durationBeats = event.duration * beatsPerCycle;
      if (durationPattern) {
        const d = valueAt(durationPattern, cycle, event.start);
        if (d !== undefined) {
          if (typeof d.value !== "number" || d.value <= 0) {
            throw new ScheduleError(
              `${stmt.channel}: dur espera números positivos (ex.: "1/4"), recebi '${d.value}'`,
            );
          }
          durationBeats = d.value * beatsPerCycle;
        }
      }

      notes.push({
        pitch,
        startBeats: (cycle + event.start) * beatsPerCycle,
        durationBeats,
        velocity,
        ...(event.probability !== undefined ? { probability: event.probability } : {}),
      });
    }
  }

  return {
    channel: stmt.channel,
    lengthBeats: cycles * beatsPerCycle,
    notes,
    ...(instrument ? { instrument } : {}),
  };
}
