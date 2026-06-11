import { describe, expect, it } from "vitest";
import { cycleCount, queryPattern, valueAt } from "../src/lang/interpreter.js";
import { parseMini } from "../src/parser/mini.js";

describe("interpreter — queryPattern", () => {
  it("divide o ciclo igualmente entre os elementos", () => {
    const events = queryPattern(parseMini("kick snare kick snare"), 0);
    expect(events).toMatchObject([
      { start: 0, duration: 0.25, value: "kick" },
      { start: 0.25, duration: 0.25, value: "snare" },
      { start: 0.5, duration: 0.25, value: "kick" },
      { start: 0.75, duration: 0.25, value: "snare" },
    ]);
  });

  it("rests ocupam espaço mas não geram eventos", () => {
    const events = queryPattern(parseMini("kick ~ snare ~"), 0);
    expect(events).toMatchObject([
      { start: 0, value: "kick" },
      { start: 0.5, value: "snare" },
    ]);
  });

  it("groups subdividem o seu próprio espaço", () => {
    const events = queryPattern(parseMini("kick [hh hh]"), 0);
    expect(events).toMatchObject([
      { start: 0, duration: 0.5 },
      { start: 0.5, duration: 0.25 },
      { start: 0.75, duration: 0.25 },
    ]);
  });

  it("repeat subdivide como um group", () => {
    expect(queryPattern(parseMini("hh*4"), 0)).toHaveLength(4);
    expect(queryPattern(parseMini("kick hh*2"), 0)).toMatchObject([
      { start: 0, duration: 0.5 },
      { start: 0.5, duration: 0.25 },
      { start: 0.75, duration: 0.25 },
    ]);
  });

  it("degrade aplica probability 0.5 (e 0.25 com dois ?)", () => {
    expect(queryPattern(parseMini("hh?"), 0)[0]?.probability).toBe(0.5);
    expect(queryPattern(parseMini("hh??"), 0)[0]?.probability).toBe(0.25);
    expect(queryPattern(parseMini("hh"), 0)[0]?.probability).toBeUndefined();
  });

  it("alternância <> escolhe um filho por ciclo", () => {
    const p = parseMini("kick <snare clap>");
    expect(queryPattern(p, 0)[1]?.value).toBe("snare");
    expect(queryPattern(p, 1)[1]?.value).toBe("clap");
    expect(queryPattern(p, 2)[1]?.value).toBe("snare");
  });

  it("alternância aninhada segue a semântica do Tidal (a b a c)", () => {
    const p = parseMini("<a <b c>>");
    const at = (cycle: number) => queryPattern(p, cycle)[0]?.value;
    expect([at(0), at(1), at(2), at(3)]).toEqual(["a", "b", "a", "c"]);
  });
});

describe("interpreter — cycleCount", () => {
  it("padrões sem alternância valem 1 ciclo", () => {
    expect(cycleCount(parseMini("kick snare [hh hh]*2?"))).toBe(1);
  });

  it("alternâncias definem o número de ciclos (LCM)", () => {
    expect(cycleCount(parseMini("<0 7>"))).toBe(2);
    expect(cycleCount(parseMini("<0 7> <1 2 3>"))).toBe(6);
    expect(cycleCount(parseMini("<a <b c>>"))).toBe(4);
  });
});

describe("interpreter — valueAt (amostragem de parâmetros)", () => {
  it("amostra o valor vigente no onset", () => {
    const vel = parseMini("100 80");
    expect(valueAt(vel, 0, 0)?.value).toBe(100);
    expect(valueAt(vel, 0, 0.25)?.value).toBe(100);
    expect(valueAt(vel, 0, 0.5)?.value).toBe(80);
    expect(valueAt(vel, 0, 0.99)?.value).toBe(80);
  });

  it("retorna undefined em cima de um rest", () => {
    const vel = parseMini("100 ~");
    expect(valueAt(vel, 0, 0.75)).toBeUndefined();
  });
});
