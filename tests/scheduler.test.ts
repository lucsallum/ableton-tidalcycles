import { describe, expect, it } from "vitest";
import { parse } from "../src/parser/parser.js";
import { noteNameToMidi, resolvePitch } from "../src/scheduler/pitch.js";
import { buildClipPlan } from "../src/scheduler/scheduler.js";
import type { PatternStatement } from "../src/types/pattern.js";

const planOf = (src: string) =>
  buildClipPlan(parse(src)[0] as PatternStatement);

describe("scheduler — buildClipPlan", () => {
  it("compila o exemplo completo do briefing", () => {
    const plan = planOf(
      `d1 $ note "0 3 5 7"
          # instrument "Operator"
          # velocity "100 80 100 80"
          # dur "1/8"`,
    );
    expect(plan.channel).toBe("d1");
    expect(plan.instrument).toBe("Operator");
    expect(plan.lengthBeats).toBe(4); // 1 ciclo = 1 compasso
    expect(plan.notes).toMatchObject([
      { pitch: 60, startBeats: 0, durationBeats: 0.5, velocity: 100 },
      { pitch: 63, startBeats: 1, durationBeats: 0.5, velocity: 80 },
      { pitch: 65, startBeats: 2, durationBeats: 0.5, velocity: 100 },
      { pitch: 67, startBeats: 3, durationBeats: 0.5, velocity: 80 },
    ]);
  });

  it("sound usa o drum map (kick=36, snare=38)", () => {
    const plan = planOf('d1 $ sound "kick snare kick snare"');
    expect(plan.notes.map((n) => n.pitch)).toEqual([36, 38, 36, 38]);
  });

  it("duração default ocupa o espaço do evento", () => {
    const plan = planOf('d1 $ note "0 3"');
    expect(plan.notes).toMatchObject([
      { startBeats: 0, durationBeats: 2 },
      { startBeats: 2, durationBeats: 2 },
    ]);
  });

  it("alternância expande o loop para vários compassos", () => {
    const plan = planOf('d1 $ note "<0 7>"');
    expect(plan.lengthBeats).toBe(8);
    expect(plan.notes).toMatchObject([
      { pitch: 60, startBeats: 0 },
      { pitch: 67, startBeats: 4 },
    ]);
  });

  it("degrade vira probability nativa por nota", () => {
    const plan = planOf('d1 $ sound "hh*4?"');
    expect(plan.notes.every((n) => n.probability === 0.5)).toBe(true);
  });

  it("velocity clampa em 1..127 e arredonda", () => {
    const plan = planOf('d1 $ note "0 0" # velocity "300 64.4"');
    expect(plan.notes.map((n) => n.velocity)).toEqual([127, 64]);
  });

  it("erros úteis: sem função estrutural, função desconhecida, som desconhecido", () => {
    expect(() => planOf('d1 $ velocity "100"')).toThrowError(/função estrutural/);
    expect(() => planOf('d1 $ note "0" # blah "x"')).toThrowError(/desconhecida 'blah'/);
    expect(() => planOf('d1 $ sound "xyzzy"')).toThrowError(/som desconhecido/);
    expect(() => planOf('d1 $ note "0" # n "1"')).toThrowError(/uma função estrutural/);
  });
});

describe("scheduler — pitches", () => {
  it("note numérico é relativo a C3=60", () => {
    expect(resolvePitch("note", 0)).toBe(60);
    expect(resolvePitch("note", -12)).toBe(48);
  });

  it("nomes de nota: c3=60, c#4=73, eb3=63, octave default 3", () => {
    expect(noteNameToMidi("c3")).toBe(60);
    expect(noteNameToMidi("c#4")).toBe(73);
    expect(noteNameToMidi("eb3")).toBe(63);
    expect(noteNameToMidi("a")).toBe(69);
    expect(noteNameToMidi("h4")).toBeUndefined();
  });

  it("sound aceita sufixo :n descartando o índice", () => {
    expect(resolvePitch("sound", "kick:2")).toBe(36);
  });

  it("rejeita pitch fora de 0..127", () => {
    expect(() => resolvePitch("note", 1000)).toThrowError(/0–127/);
  });
});
