import type { PatternValue } from "../types/pattern.js";

/**
 * Mapa nome→pitch para `sound "..."`, baseado no layout General MIDI /
 * Drum Racks padrão do Live (C1 = 36 = kick).
 *
 * A API 1.0.0 do Extensions SDK não expõe o mapeamento pitch→pad de um
 * DrumRack (limitação L8 em docs/01-analise-sdk.md), então usamos esta
 * convenção, que casa com a maioria dos kits de fábrica do Live.
 */
export const DRUM_MAP: Record<string, number> = {
  kick: 36, bd: 36,
  rim: 37, rm: 37,
  snare: 38, sn: 38, sd: 38,
  clap: 39, cp: 39,
  hh: 42, hat: 42, ch: 42, hc: 42,
  oh: 46, openhat: 46, ho: 46,
  lt: 41, lowtom: 41,
  mt: 45, midtom: 45,
  ht: 48, hightom: 48,
  crash: 49, cr: 49,
  ride: 51, rd: 51,
  shaker: 70, sh: 70,
  tamb: 54, tb: 54,
  cow: 56, cb: 56,
  perc: 60,
};

const NOTE_NAME_RE = /^([a-gA-G])(#|s|b)?(-?[0-9])?$/;
const SEMITONES: Record<string, number> = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };

/** Nota base para `note "0"` — C3 = 60 (convenção do Ableton). */
export const BASE_NOTE = 60;

/** "c3" → 60, "c#4" → 73, "eb2" → 51. Octave default: 3. */
export function noteNameToMidi(name: string): number | undefined {
  const m = NOTE_NAME_RE.exec(name);
  if (!m) return undefined;
  const [, letter, accidental, octaveStr] = m;
  const base = SEMITONES[(letter as string).toLowerCase()] as number;
  const acc = accidental === "#" || accidental === "s" ? 1 : accidental === "b" ? -1 : 0;
  const octave = octaveStr !== undefined ? parseInt(octaveStr, 10) : 3;
  return (octave + 2) * 12 + base + acc;
}

export class PitchError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PitchError";
  }
}

/** Resolve o valor de um evento para pitch MIDI, conforme a função estrutural. */
export function resolvePitch(
  fn: "note" | "sound",
  value: PatternValue,
  baseNote: number = BASE_NOTE,
): number {
  let pitch: number;

  if (typeof value === "number") {
    pitch = fn === "note" ? baseNote + Math.round(value) : Math.round(value);
  } else if (fn === "note") {
    const midi = noteNameToMidi(value);
    if (midi === undefined) {
      throw new PitchError(
        `'${value}' não é uma nota válida — use números ("0 3 5 7") ou nomes ("c3 e3 g3")`,
      );
    }
    pitch = midi;
  } else {
    // sound: aceita "kick:2" descartando o índice de sample (sem suporte no MVP)
    const name = value.split(":")[0]?.toLowerCase() ?? "";
    const mapped = DRUM_MAP[name];
    if (mapped === undefined) {
      throw new PitchError(
        `som desconhecido '${value}' — conhecidos: ${Object.keys(DRUM_MAP).join(", ")}`,
      );
    }
    pitch = mapped;
  }

  if (pitch < 0 || pitch > 127) {
    throw new PitchError(`pitch ${pitch} fora do intervalo MIDI (0–127)`);
  }
  return pitch;
}
