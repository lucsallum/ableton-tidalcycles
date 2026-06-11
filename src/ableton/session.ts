import type { NoteDescription } from "@ableton-extensions/sdk";
import { MidiClip } from "@ableton-extensions/sdk";
import { TidalParseError } from "../parser/errors.js";
import { parse } from "../parser/parser.js";
import { buildClipPlan, ScheduleError } from "../scheduler/scheduler.js";
import { PitchError } from "../scheduler/pitch.js";
import type {
  ClipPlan,
  EvalResult,
  LogMessage,
  Statement,
} from "../types/pattern.js";
import type { AbletonAdapter } from "./adapter.js";

const TRACK_PREFIX = "Tidal ";
const TIDAL_TRACK_RE = /^Tidal d[0-9]+$/;

/**
 * Orquestra uma sessão de live coding: recebe código do terminal,
 * compila e aplica nos objetos do Live.
 *
 * Modelo de execução ("hot-swap de clips em loop"):
 *  - cada canal dN tem uma track MIDI "Tidal dN" com um clip em loop no slot 1;
 *  - avaliar um padrão reescreve as notas do clip — se ele estiver tocando,
 *    o Live aplica a mudança sem interromper o loop;
 *  - o PRIMEIRO disparo de cada clip é manual (a API 1.0.0 não dispara clips).
 */
export class TidalSession {
  constructor(
    private readonly adapter: AbletonAdapter,
    private readonly emit: (log: LogMessage) => void = () => {},
  ) {}

  async evaluate(source: string): Promise<EvalResult> {
    const logs: LogMessage[] = [];
    const log = (level: LogMessage["level"], text: string) => {
      const message: LogMessage = { level, text };
      logs.push(message);
      this.emit(message);
    };

    let statements: Statement[];
    try {
      statements = parse(source);
    } catch (err) {
      if (err instanceof TidalParseError) {
        log("error", `erro de sintaxe: ${err.message}`);
        log("error", err.snippet);
      } else {
        log("error", `erro inesperado no parser: ${String(err)}`);
      }
      return { ok: false, logs };
    }

    if (statements.length === 0) {
      log("warn", "nada para executar");
      return { ok: true, logs };
    }

    let ok = true;
    for (const stmt of statements) {
      try {
        await this.execute(stmt, log);
      } catch (err) {
        ok = false;
        if (
          err instanceof ScheduleError ||
          err instanceof PitchError ||
          err instanceof TidalParseError
        ) {
          log("error", err.message);
        } else {
          log("error", `falha ao aplicar no Live: ${String(err)}`);
        }
      }
    }
    return { ok, logs };
  }

  private async execute(
    stmt: Statement,
    log: (level: LogMessage["level"], text: string) => void,
  ): Promise<void> {
    switch (stmt.kind) {
      case "pattern": {
        const plan = buildClipPlan(stmt);
        await this.applyPlan(plan, log);
        return;
      }
      case "silence":
        await this.silence(stmt.channel, log);
        return;
      case "hush":
        await this.hush(log);
        return;
      case "setbpm":
        this.adapter.setTempo(stmt.bpm);
        log("ok", `tempo → ${stmt.bpm} BPM`);
        return;
    }
  }

  private async applyPlan(
    plan: ClipPlan,
    log: (level: LogMessage["level"], text: string) => void,
  ): Promise<void> {
    const trackName = `${TRACK_PREFIX}${plan.channel}`;
    const track = await this.adapter.ensureMidiTrack(trackName);

    if (plan.instrument) {
      const inserted = await this.adapter.ensureInstrument(track, plan.instrument);
      if (inserted) log("ok", `${plan.channel}: instrumento '${plan.instrument}' inserido`);
    }

    const { clip, created } = await this.adapter.createMidiClip(track, plan.lengthBeats);

    const notes: NoteDescription[] = plan.notes.map((n) => ({
      pitch: n.pitch,
      startTime: n.startBeats,
      duration: n.durationBeats,
      velocity: n.velocity,
      ...(n.probability !== undefined ? { probability: n.probability } : {}),
    }));

    this.adapter.writeNotes(clip, notes, plan.lengthBeats);
    clip.name = `${plan.channel} ⟳`;

    const bars = plan.lengthBeats / 4;
    log(
      "ok",
      `${plan.channel}: ${plan.notes.length} nota(s) em ${bars} compasso(s) → '${trackName}'`,
    );
    if (created) {
      log(
        "warn",
        `${plan.channel}: clip novo — dispare-o uma vez na Session View ` +
          "(a API do SDK não dispara clips; depois disso as edições são ao vivo)",
      );
    }
  }

  private async silence(
    channel: string,
    log: (level: LogMessage["level"], text: string) => void,
  ): Promise<void> {
    const track = this.adapter.findTrackByName(`${TRACK_PREFIX}${channel}`);
    const clip = track?.clipSlots[0]?.clip;
    if (!track || !clip || !(clip instanceof MidiClip)) {
      log("warn", `${channel}: nada tocando`);
      return;
    }
    clip.muted = true;
    log("ok", `${channel}: silenciado`);
  }

  private async hush(
    log: (level: LogMessage["level"], text: string) => void,
  ): Promise<void> {
    let count = 0;
    for (const track of this.adapter.song.tracks) {
      if (!TIDAL_TRACK_RE.test(track.name)) continue;
      const clip = track.clipSlots[0]?.clip;
      if (clip instanceof MidiClip) {
        clip.muted = true;
        count++;
      }
    }
    log("ok", count > 0 ? `hush — ${count} canal(is) silenciado(s)` : "hush — nada tocando");
  }
}
