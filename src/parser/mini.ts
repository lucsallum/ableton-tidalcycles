import type { MiniNode, MiniPattern } from "../types/pattern.js";
import { TidalParseError } from "./errors.js";

/**
 * Parser da mini-notation (o conteúdo entre aspas).
 *
 * Suportado no MVP:
 *   palavras        kick snare c#4
 *   números         0 3 -12 0.5 1/4
 *   silêncio        ~
 *   subdivisão      [a b c]
 *   repetição       a*2
 *   alternância     <a b>    (uma alternativa por ciclo)
 *   degrade         a?       (probability nativa do Live, 50% por `?`)
 *
 * `baseOffset`/`fullSource` servem só para que erros apontem a posição
 * absoluta no código digitado no terminal.
 */
export function parseMini(
  content: string,
  baseOffset = 0,
  fullSource?: string,
): MiniPattern {
  const src = fullSource ?? content;
  let i = 0;

  const fail = (message: string, at: number): never => {
    throw new TidalParseError(message, src, baseOffset + at);
  };

  const skipWs = () => {
    while (i < content.length && /\s/.test(content[i] as string)) i++;
  };

  const isWordStart = (ch: string) => /[A-Za-z]/.test(ch);
  const isWordPart = (ch: string) => /[A-Za-z0-9#'._:-]/.test(ch);
  const isNumberStart = (ch: string, next: string) =>
    /[0-9]/.test(ch) || (ch === "-" && /[0-9]/.test(next));

  function parseSeq(terminator: "]" | ">" | null): MiniNode[] {
    const children: MiniNode[] = [];
    for (;;) {
      skipWs();
      if (i >= content.length) {
        if (terminator) fail(`esperava '${terminator}' antes do fim do padrão`, i);
        break;
      }
      const ch = content[i] as string;
      if (ch === "]" || ch === ">") {
        if (ch !== terminator) fail(`'${ch}' sem abertura correspondente`, i);
        break;
      }
      children.push(parseTerm());
    }
    return children;
  }

  function parseTerm(): MiniNode {
    let node = parseAtom();
    // pós-fixos podem encadear: "kick*2?"
    for (;;) {
      const ch = content[i];
      if (ch === "*") {
        const at = i;
        i++;
        const start = i;
        while (i < content.length && /[0-9]/.test(content[i] as string)) i++;
        if (start === i) fail("esperava um número inteiro após '*'", at + 1);
        const times = parseInt(content.slice(start, i), 10);
        if (times < 1) fail("repetição precisa ser >= 1", start);
        node = { kind: "repeat", child: node, times };
      } else if (ch === "?") {
        i++;
        node = { kind: "degrade", child: node };
      } else {
        return node;
      }
    }
  }

  function parseAtom(): MiniNode {
    const at = i;
    const ch = content[i] as string;

    if (ch === "~") {
      i++;
      return { kind: "rest" };
    }

    if (ch === "[") {
      i++;
      const children = parseSeq("]");
      if (children.length === 0) fail("grupo '[]' vazio", at);
      i++; // ']'
      return { kind: "group", children };
    }

    if (ch === "<") {
      i++;
      const children = parseSeq(">");
      if (children.length === 0) fail("alternância '<>' vazia", at);
      i++; // '>'
      return { kind: "alt", children };
    }

    if (isNumberStart(ch, content[i + 1] ?? "")) {
      const start = i;
      if (ch === "-") i++;
      while (i < content.length && /[0-9.]/.test(content[i] as string)) i++;
      // fração: 1/4
      if (content[i] === "/" && /[0-9]/.test(content[i + 1] ?? "")) {
        i++;
        const denStart = i;
        while (i < content.length && /[0-9]/.test(content[i] as string)) i++;
        const num = parseFloat(content.slice(start, denStart - 1));
        const den = parseFloat(content.slice(denStart, i));
        if (den === 0) fail("divisão por zero na fração", denStart);
        return { kind: "number", value: num / den };
      }
      const value = parseFloat(content.slice(start, i));
      if (Number.isNaN(value)) fail(`número inválido '${content.slice(start, i)}'`, start);
      return { kind: "number", value };
    }

    if (isWordStart(ch)) {
      const start = i;
      while (i < content.length && isWordPart(content[i] as string)) i++;
      return { kind: "word", value: content.slice(start, i) };
    }

    return fail(`símbolo inesperado '${ch}' na mini-notation`, at);
  }

  skipWs();
  if (i >= content.length) fail("padrão vazio", 0);
  const children = parseSeq(null);
  return { kind: "seq", children };
}
