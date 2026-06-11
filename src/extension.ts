import {
  initialize,
  type ActivationContext,
  type ContextMenuScope,
} from "@ableton-extensions/sdk";
import { AbletonAdapter } from "./ableton/adapter.js";
import { TidalSession } from "./ableton/session.js";
import { TidalServer } from "./server/server.js";

/**
 * Tidal for Ableton — live coding inspirado em TidalCycles sobre o
 * Ableton Live Extensions SDK (API 1.0.0).
 *
 * Como o SDK não permite execução automática (extensões só rodam quando o
 * usuário invoca um comando — limitação L3), o terminal é aberto via menu
 * de contexto: clique direito numa track / clip slot / cena →
 * "Tidal: Open Terminal".
 */
export function activate(activation: ActivationContext): void {
  const context = initialize(activation, "1.0.0");

  const adapter = new AbletonAdapter(context);
  const server = new TidalServer();
  const session = new TidalSession(adapter, (log) => server.broadcast(log));
  server.onEval = (code) => session.evaluate(code);

  // boas práticas do SDK: registrar comandos/menus de forma síncrona no activate
  context.commands.registerCommand("tidal.openTerminal", () => {
    void openTerminal();
  });

  const scopes: ContextMenuScope[] = ["MidiTrack", "AudioTrack", "ClipSlot", "Scene"];
  for (const scope of scopes) {
    void context.ui.registerContextMenuAction(scope, "Tidal: Open Terminal", "tidal.openTerminal");
  }

  async function openTerminal(): Promise<void> {
    try {
      const port = await server.start();
      const url = `http://127.0.0.1:${port}/`;
      // O terminal também funciona em qualquer navegador externo (recomendado
      // em performance: não cobre a janela do Live). O endereço fica no log
      // do Extension Host (ExtensionHost.txt).
      console.info(`[tidal] terminal disponível em ${url}`);
      await context.ui.showModalDialog(url, 980, 640);
    } catch (err) {
      console.error(`[tidal] falha ao abrir o terminal: ${String(err)}`);
    }
  }
}
