import { TidalParseError } from "./errors.js";

export type TokenType =
  | "ident"
  | "number"
  | "string"
  | "dollar"
  | "hash"
  | "newline"
  | "eof";

export interface Token {
  type: TokenType;
  /** Texto do token; para strings, o conteúdo SEM aspas. */
  value: string;
  /** Offset absoluto do token no código-fonte. */
  start: number;
  /** Para strings: offset absoluto do primeiro caractere interno (após a aspa). */
  innerStart?: number;
}

const IDENT_START = /[A-Za-z_]/;
const IDENT_PART = /[A-Za-z0-9_]/;
const DIGIT = /[0-9]/;

/**
 * Tokenizer da linguagem externa (fora das aspas).
 * Comentários: `--` (estilo Haskell/Tidal) e `//` até o fim da linha.
 * Newlines são tokens — eles delimitam statements (com continuação via `#`).
 */
export function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;

  const push = (type: TokenType, value: string, start: number, innerStart?: number) =>
    tokens.push({ type, value, start, ...(innerStart !== undefined ? { innerStart } : {}) });

  while (i < source.length) {
    const ch = source[i] as string;

    if (ch === " " || ch === "\t" || ch === "\r") {
      i++;
      continue;
    }

    if (ch === "\n") {
      // colapsa múltiplas linhas em branco num único newline
      if (tokens.length > 0 && tokens[tokens.length - 1]?.type !== "newline") {
        push("newline", "\n", i);
      }
      i++;
      continue;
    }

    // comentários
    if (source.startsWith("--", i) || source.startsWith("//", i)) {
      const eol = source.indexOf("\n", i);
      i = eol === -1 ? source.length : eol;
      continue;
    }

    if (ch === "$") {
      push("dollar", "$", i);
      i++;
      continue;
    }

    if (ch === "#") {
      push("hash", "#", i);
      i++;
      continue;
    }

    if (ch === '"') {
      const start = i;
      i++;
      let content = "";
      while (i < source.length && source[i] !== '"') {
        if (source[i] === "\n") {
          throw new TidalParseError("string não terminada (faltou aspas?)", source, start);
        }
        content += source[i];
        i++;
      }
      if (i >= source.length) {
        throw new TidalParseError("string não terminada (faltou aspas?)", source, start);
      }
      push("string", content, start, start + 1);
      i++; // fecha aspas
      continue;
    }

    if (DIGIT.test(ch) || (ch === "-" && DIGIT.test(source[i + 1] ?? ""))) {
      const start = i;
      if (ch === "-") i++;
      while (i < source.length && /[0-9./]/.test(source[i] as string)) i++;
      push("number", source.slice(start, i), start);
      continue;
    }

    if (IDENT_START.test(ch)) {
      const start = i;
      while (i < source.length && IDENT_PART.test(source[i] as string)) i++;
      push("ident", source.slice(start, i), start);
      continue;
    }

    throw new TidalParseError(`caractere inesperado '${ch}'`, source, i);
  }

  // remove newline final pendente e fecha com EOF
  if (tokens[tokens.length - 1]?.type === "newline") tokens.pop();
  push("eof", "", source.length);
  return tokens;
}
