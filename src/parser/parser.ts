import type {
  PatternFunctionCall,
  PatternStatement,
  Statement,
} from "../types/pattern.js";
import { TidalParseError } from "./errors.js";
import { parseMini } from "./mini.js";
import { tokenize, type Token } from "./tokenizer.js";

const CHANNEL_RE = /^d[0-9]+$/;
const TEMPO_COMMANDS = new Set(["setbpm", "bpm", "setcps"]);

/** Beats por ciclo — 1 ciclo Tidal = 1 compasso 4/4. */
export const BEATS_PER_CYCLE = 4;

/**
 * Parser da linguagem externa.
 *
 *   program   := { statement }
 *   statement := CHANNEL ["$"] body | "hush" | TEMPO number
 *   body      := "silence" | func { "#" func }
 *   func      := IDENT STRING
 *
 * Statements são separados por quebra de linha; uma linha começando com `#`
 * continua o statement anterior (estilo Tidal):
 *
 *   d1 $ note "0 3 5 7"
 *       # instrument "Operator"
 */
export function parse(source: string): Statement[] {
  const tokens = tokenize(source);
  let pos = 0;

  const peek = (): Token => tokens[pos] as Token;
  const next = (): Token => tokens[pos++] as Token;

  const fail = (message: string, token: Token): never => {
    throw new TidalParseError(message, source, token.start);
  };

  const skipNewlines = () => {
    while (peek().type === "newline") pos++;
  };

  const lineOf = (token: Token): number =>
    source.slice(0, token.start).split("\n").length;

  function parseFunc(): PatternFunctionCall {
    const nameTok = next();
    if (nameTok.type !== "ident") {
      return fail("esperava o nome de uma função (note, sound, velocity, ...)", nameTok);
    }
    const strTok = next();
    if (strTok.type !== "string") {
      return fail(`a função '${nameTok.value}' espera um padrão entre aspas`, strTok);
    }
    const pattern = parseMini(strTok.value, strTok.innerStart ?? strTok.start + 1, source);
    return { name: nameTok.value.toLowerCase(), pattern, raw: strTok.value };
  }

  function parseChannelStatement(channelTok: Token): Statement {
    const channel = channelTok.value;
    if (peek().type === "dollar") pos++;

    const bodyTok = peek();
    if (bodyTok.type === "ident" && bodyTok.value === "silence") {
      pos++;
      return { kind: "silence", channel, line: lineOf(channelTok) };
    }

    const functions: PatternFunctionCall[] = [parseFunc()];
    for (;;) {
      // continuação `# func` na mesma linha ou na(s) próxima(s)
      const mark = pos;
      skipNewlines();
      if (peek().type === "hash") {
        pos++;
        functions.push(parseFunc());
      } else {
        pos = mark;
        break;
      }
    }
    return { kind: "pattern", channel, functions, line: lineOf(channelTok) } satisfies PatternStatement;
  }

  const statements: Statement[] = [];
  skipNewlines();
  while (peek().type !== "eof") {
    const tok = next();
    if (tok.type !== "ident") {
      fail("esperava um statement (d1..dN, hush, setbpm)", tok);
    }

    if (CHANNEL_RE.test(tok.value)) {
      statements.push(parseChannelStatement(tok));
    } else if (tok.value === "hush") {
      statements.push({ kind: "hush", line: lineOf(tok) });
    } else if (TEMPO_COMMANDS.has(tok.value)) {
      const numTok = next();
      if (numTok.type !== "number") {
        fail(`'${tok.value}' espera um número (ex.: ${tok.value === "setcps" ? "0.5" : "120"})`, numTok);
      }
      const value = parseNumeric(numTok.value, numTok, source);
      // setcps usa a convenção do Tidal: ciclos por segundo.
      // 1 ciclo = 1 compasso (BEATS_PER_CYCLE beats) → bpm = cps * beats/ciclo * 60
      const bpm = tok.value === "setcps" ? value * BEATS_PER_CYCLE * 60 : value;
      if (bpm < 20 || bpm > 999) {
        fail(`tempo fora do intervalo suportado pelo Live (20–999 BPM): ${bpm}`, numTok);
      }
      statements.push({ kind: "setbpm", bpm, line: lineOf(tok) });
    } else {
      fail(
        `comando desconhecido '${tok.value}' — use d1..dN, hush, silence, setbpm ou setcps`,
        tok,
      );
    }

    const sep = peek();
    if (sep.type !== "eof" && sep.type !== "newline") {
      fail("esperava fim de linha após o statement", sep);
    }
    skipNewlines();
  }

  return statements;
}

function parseNumeric(text: string, token: Token, source: string): number {
  if (text.includes("/")) {
    const [num, den] = text.split("/");
    const n = parseFloat(num ?? "");
    const d = parseFloat(den ?? "");
    if (!Number.isFinite(n) || !Number.isFinite(d) || d === 0) {
      throw new TidalParseError(`número inválido '${text}'`, source, token.start);
    }
    return n / d;
  }
  const value = parseFloat(text);
  if (!Number.isFinite(value)) {
    throw new TidalParseError(`número inválido '${text}'`, source, token.start);
  }
  return value;
}
