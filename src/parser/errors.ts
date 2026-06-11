/** Erro de parsing com posição absoluta no código-fonte e snippet com caret. */
export class TidalParseError extends Error {
  readonly line: number;
  readonly column: number;
  readonly snippet: string;

  constructor(message: string, source: string, position: number) {
    const { line, column, snippet } = locate(source, position);
    super(`${message} (linha ${line}, coluna ${column})`);
    this.name = "TidalParseError";
    this.line = line;
    this.column = column;
    this.snippet = snippet;
  }
}

function locate(
  source: string,
  position: number,
): { line: number; column: number; snippet: string } {
  const clamped = Math.max(0, Math.min(position, source.length));
  const before = source.slice(0, clamped);
  const line = before.split("\n").length;
  const lineStart = before.lastIndexOf("\n") + 1;
  const column = clamped - lineStart + 1;
  const lineEnd = source.indexOf("\n", clamped);
  const lineText = source.slice(lineStart, lineEnd === -1 ? undefined : lineEnd);
  const snippet = `${lineText}\n${" ".repeat(column - 1)}^`;
  return { line, column, snippet };
}
