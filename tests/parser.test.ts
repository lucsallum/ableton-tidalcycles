import { describe, expect, it } from "vitest";
import { TidalParseError } from "../src/parser/errors.js";
import { parse } from "../src/parser/parser.js";
import type { PatternStatement } from "../src/types/pattern.js";

describe("parser — statements", () => {
  it("parseia o exemplo canônico do briefing", () => {
    const [stmt] = parse('d1 $ note "0 3 5 7"');
    expect(stmt).toMatchObject({
      kind: "pattern",
      channel: "d1",
      functions: [{ name: "note" }],
    });
    const fn = (stmt as PatternStatement).functions[0];
    expect(fn?.pattern.children.map((c) => (c.kind === "number" ? c.value : null))).toEqual([
      0, 3, 5, 7,
    ]);
  });

  it("parseia encadeamento multilinha com #", () => {
    const source = `d1 $ note "0 3 5 7"
    # instrument "Operator"
    # velocity "100 80 100 80"
    # dur "1/8"`;
    const [stmt] = parse(source) as [PatternStatement];
    expect(stmt.functions.map((f) => f.name)).toEqual([
      "note",
      "instrument",
      "velocity",
      "dur",
    ]);
    expect(stmt.functions[1]?.raw).toBe("Operator");
  });

  it("parseia múltiplos statements separados por linha", () => {
    const stmts = parse('d1 $ sound "kick snare"\nd2 $ note "0 7"\nhush');
    expect(stmts.map((s) => s.kind)).toEqual(["pattern", "pattern", "hush"]);
  });

  it("aceita d1 sem $ e silence", () => {
    expect(parse('d1 sound "kick"')[0]?.kind).toBe("pattern");
    expect(parse("d1 silence")[0]).toMatchObject({ kind: "silence", channel: "d1" });
    expect(parse("d1 $ silence")[0]).toMatchObject({ kind: "silence", channel: "d1" });
  });

  it("parseia setbpm e converte setcps (1 ciclo = 4 beats)", () => {
    expect(parse("setbpm 120")[0]).toMatchObject({ kind: "setbpm", bpm: 120 });
    expect(parse("setcps 0.5")[0]).toMatchObject({ kind: "setbpm", bpm: 120 });
  });

  it("rejeita comando desconhecido com mensagem útil", () => {
    expect(() => parse('dx $ note "0"')).toThrowError(/comando desconhecido 'dx'/);
  });

  it("rejeita função sem string", () => {
    expect(() => parse("d1 $ note 0")).toThrowError(/espera um padrão entre aspas/);
  });

  it("rejeita BPM fora do intervalo do Live", () => {
    expect(() => parse("setbpm 5")).toThrowError(/20–999/);
  });

  it("erros da mini-notation apontam a posição absoluta no código", () => {
    const source = 'd1 $ note "0 3 ]"';
    try {
      parse(source);
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(TidalParseError);
      expect((err as TidalParseError).column).toBe(source.indexOf("]") + 1);
    }
  });
});

describe("parser — mini-notation (AST)", () => {
  const firstPattern = (src: string) =>
    (parse(src)[0] as PatternStatement).functions[0]!.pattern;

  it("words, rests e groups", () => {
    const p = firstPattern('d1 $ sound "kick ~ [hh hh] snare"');
    expect(p.children.map((c) => c.kind)).toEqual(["word", "rest", "group", "word"]);
  });

  it("repeat e degrade encadeados", () => {
    const p = firstPattern('d1 $ sound "hh*2?"');
    expect(p.children[0]).toMatchObject({
      kind: "degrade",
      child: { kind: "repeat", times: 2, child: { kind: "word", value: "hh" } },
    });
  });

  it("alternância <>", () => {
    const p = firstPattern('d1 $ note "<0 7>"');
    expect(p.children[0]).toMatchObject({ kind: "alt" });
  });

  it("frações viram números", () => {
    const p = firstPattern('d1 $ dur "1/4"' .replace("dur", "note"));
    expect(p.children[0]).toMatchObject({ kind: "number", value: 0.25 });
  });

  it("nomes de nota com sustenido são words", () => {
    const p = firstPattern('d1 $ note "c#4 eb3"');
    expect(p.children).toMatchObject([
      { kind: "word", value: "c#4" },
      { kind: "word", value: "eb3" },
    ]);
  });

  it("rejeita grupo vazio e padrão vazio", () => {
    expect(() => parse('d1 $ sound "[]"')).toThrowError(/vazio/);
    expect(() => parse('d1 $ sound ""')).toThrowError(/padrão vazio/);
  });
});
