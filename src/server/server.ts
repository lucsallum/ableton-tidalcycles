import * as http from "node:http";
import type { EvalResult, LogMessage } from "../types/pattern.js";
import terminalHtml from "../ui/terminal.html";

/**
 * Servidor HTTP local que sustenta o terminal de live coding.
 *
 * Por que ele existe (limitação L4 em docs/01-analise-sdk.md): a única UI do
 * Extensions SDK é `ui.showModalDialog(url, ...)`, cuja ponte nativa
 * (`close_and_send`) só devolve dados AO FECHAR o diálogo. Para um terminal
 * persistente, a WebView carrega `http://127.0.0.1:<porta>` servido por este
 * processo Node (o Extension Host é Node completo) e conversa por:
 *
 *   POST /eval    { code } → EvalResult        (Cmd/Ctrl+Enter, botão Run)
 *   GET  /events  text/event-stream            (logs ao vivo via SSE)
 *   GET  /        terminal.html
 *
 * O mesmo endereço pode ser aberto num navegador externo — recomendado em
 * performance, pois não bloqueia a UI do Live como o diálogo modal.
 */
export class TidalServer {
  onEval: (code: string) => Promise<EvalResult> = async () => ({
    ok: false,
    logs: [{ level: "error", text: "engine não inicializado" }],
  });

  private server: http.Server | undefined;
  private port: number | undefined;
  private readonly sseClients = new Set<http.ServerResponse>();

  /** Sobe o servidor (idempotente) e retorna a porta. */
  async start(): Promise<number> {
    if (this.server && this.port !== undefined) return this.port;

    const server = http.createServer((req, res) => {
      void this.route(req, res).catch((err) => {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: String(err) }));
      });
    });

    // porta 0 = SO escolhe uma porta livre; loopback apenas (sem exposição na rede)
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", resolve);
    });

    const address = server.address();
    if (address === null || typeof address === "string") {
      throw new Error("não foi possível determinar a porta do servidor");
    }
    this.server = server;
    this.port = address.port;
    return this.port;
  }

  stop(): void {
    for (const client of this.sseClients) client.end();
    this.sseClients.clear();
    this.server?.close();
    this.server = undefined;
    this.port = undefined;
  }

  /** Propaga um log para todos os terminais conectados. */
  broadcast(log: LogMessage): void {
    const payload = `data: ${JSON.stringify(log)}\n\n`;
    for (const client of this.sseClients) client.write(payload);
  }

  private async route(
    req: http.IncomingMessage,
    res: http.ServerResponse,
  ): Promise<void> {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");

    if (req.method === "GET" && url.pathname === "/") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(terminalHtml);
      return;
    }

    if (req.method === "GET" && url.pathname === "/events") {
      res.writeHead(200, {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
      });
      res.write(": connected\n\n");
      this.sseClients.add(res);
      req.on("close", () => this.sseClients.delete(res));
      return;
    }

    if (req.method === "POST" && url.pathname === "/eval") {
      const body = await readBody(req);
      let code: string;
      try {
        code = String((JSON.parse(body) as { code?: unknown }).code ?? "");
      } catch {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "JSON inválido" }));
        return;
      }
      const result = await this.onEval(code);
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(result));
      return;
    }

    res.writeHead(404, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "not found" }));
  }
}

function readBody(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}
