import { describe, expect, it } from "vitest";
import { TidalParseError } from "../src/parser/errors.js";
import { tokenize } from "../src/parser/tokenizer.js";

describe("tokenizer", () => {
  it("tokeniza um statement simples", () => {
    const tokens = tokenize('d1 $ sound "kick snare"');
    expect(tokens.map((t) => t.type)).toEqual([
      "ident",
      "dollar",
      "ident",
      "string",
      "eof",
    ]);
    expect(tokens[0]?.value).toBe("d1");
    expect(tokens[2]?.value).toBe("sound");
    expect(tokens[3]?.value).toBe("kick snare");
  });

  it("registra o offset interno das strings (para erros na mini-notation)", () => {
    const source = 'd1 $ note "0 3"';
    const str = tokenize(source).find((t) => t.type === "string");
    expect(str?.innerStart).toBe(source.indexOf("0"));
  });

  it("trata newlines como separadores e colapsa linhas em branco", () => {
    const tokens = tokenize('hush\n\n\nsetbpm 120');
    expect(tokens.map((t) => t.type)).toEqual([
      "ident",
      "newline",
      "ident",
      "number",
      "eof",
    ]);
  });

  it("ignora comentários -- e //", () => {
    const tokens = tokenize('hush -- para tudo\n// linha inteira\nsetbpm 90');
    expect(tokens.filter((t) => t.type === "ident").map((t) => t.value)).toEqual([
      "hush",
      "setbpm",
    ]);
  });

  it("tokeniza # e números (inclusive frações e negativos)", () => {
    const tokens = tokenize("# 1/4 -12 0.5");
    expect(tokens.map((t) => [t.type, t.value])).toEqual([
      ["hash", "#"],
      ["number", "1/4"],
      ["number", "-12"],
      ["number", "0.5"],
      ["eof", ""],
    ]);
  });

  it("erro claro em string não terminada", () => {
    expect(() => tokenize('d1 $ note "0 3')).toThrowError(TidalParseError);
    expect(() => tokenize('d1 $ note "0 3')).toThrowError(/não terminada/);
  });

  it("erro em caractere inesperado, com posição", () => {
    try {
      tokenize("d1 @ note");
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(TidalParseError);
      expect((err as TidalParseError).column).toBe(4);
    }
  });
});
