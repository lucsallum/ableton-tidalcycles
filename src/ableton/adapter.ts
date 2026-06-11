import {
  Device,
  MidiClip,
  MidiTrack,
  type ExtensionContext,
  type NoteDescription,
  type Song,
  type Track,
} from "@ableton-extensions/sdk";

/**
 * Recursos que a API 1.0.0 do Extensions SDK NÃO expõe.
 * Mantemos os métodos na interface (conforme o briefing) mas falhamos com
 * uma mensagem honesta em vez de fingir capacidade.
 */
export class UnsupportedFeatureError extends Error {
  constructor(feature: string, workaround: string) {
    super(
      `${feature} não é suportado pela API 1.0.0 do Extensions SDK. ${workaround}`,
    );
    this.name = "UnsupportedFeatureError";
  }
}

/**
 * Camada fina sobre o SDK oficial.
 *
 * Regra de ouro (limitação L6): handles/objetos do Live são efêmeros —
 * nunca cacheamos `Track`/`Clip` entre avaliações; tudo é resolvido por
 * nome a cada chamada.
 */
export class AbletonAdapter {
  constructor(private readonly context: ExtensionContext) {}

  get song(): Song {
    return this.context.application.song;
  }

  findTrackByName(name: string): Track | undefined {
    return this.song.tracks.find((t) => t.name === name);
  }

  /** Cria uma track MIDI já nomeada (uma por canal dN). */
  async createTrack(name: string): Promise<MidiTrack> {
    const track = await this.song.createMidiTrack();
    track.name = name;
    return track;
  }

  async ensureMidiTrack(name: string): Promise<MidiTrack> {
    const existing = this.findTrackByName(name);
    if (existing) {
      if (!(existing instanceof MidiTrack)) {
        throw new Error(
          `a track '${name}' existe mas não é MIDI — renomeie-a ou apague-a`,
        );
      }
      return existing;
    }
    return this.createTrack(name);
  }

  /**
   * Garante um clip MIDI em loop no primeiro clip slot da track.
   * Retorna o clip e se ele acabou de ser criado (primeiro disparo é manual).
   */
  async createMidiClip(
    track: MidiTrack,
    lengthBeats: number,
  ): Promise<{ clip: MidiClip; created: boolean }> {
    const slot = track.clipSlots[0];
    if (!slot) {
      throw new Error(
        `a track '${track.name}' não tem clip slots — o Set precisa de ao menos uma cena`,
      );
    }
    const existing = slot.clip;
    if (existing) {
      if (!(existing instanceof MidiClip)) {
        throw new Error(
          `o slot 1 de '${track.name}' contém um clip de áudio — apague-o primeiro`,
        );
      }
      return { clip: existing, created: false };
    }
    const clip = await slot.createMidiClip(lengthBeats);
    return { clip, created: true };
  }

  /** Substitui as notas e ajusta o loop num único undo step. */
  writeNotes(clip: MidiClip, notes: NoteDescription[], lengthBeats: number): void {
    this.context.withinTransaction(() => {
      clip.looping = true;
      clip.loopStart = 0;
      clip.loopEnd = lengthBeats;
      clip.startMarker = 0;
      clip.endMarker = lengthBeats;
      clip.muted = false;
      clip.notes = notes;
    });
  }

  /** Edição incremental: a API troca o array inteiro (limitação L5). */
  updateNotes(
    clip: MidiClip,
    transform: (notes: NoteDescription[]) => NoteDescription[],
  ): void {
    this.context.withinTransaction(() => {
      clip.notes = transform(clip.notes);
    });
  }

  launchClip(): never {
    throw new UnsupportedFeatureError(
      "Disparo programático de clips",
      "Dispare o clip uma única vez (clique/Enter/Push); as avaliações seguintes trocam o conteúdo com ele tocando.",
    );
  }

  launchScene(): never {
    throw new UnsupportedFeatureError(
      "Disparo programático de cenas",
      "Dispare a cena manualmente; os clips Tidal em loop continuam sendo atualizados a cada avaliação.",
    );
  }

  /** Insere um instrumento do browser do Live se a track ainda não o tiver. */
  async ensureInstrument(track: Track, deviceName: string): Promise<boolean> {
    const has = track.devices.some(
      (d: Device) => d.name.toLowerCase() === deviceName.toLowerCase(),
    );
    if (has) return false;
    await track.insertDevice(deviceName, 0);
    return true;
  }

  async setDeviceParameter(
    track: Track,
    deviceName: string,
    parameterName: string,
    value: number,
  ): Promise<void> {
    const device = track.devices.find(
      (d: Device) => d.name.toLowerCase() === deviceName.toLowerCase(),
    );
    if (!device) {
      throw new Error(`device '${deviceName}' não encontrado na track '${track.name}'`);
    }
    const param = device.parameters.find(
      (p) => p.name.toLowerCase() === parameterName.toLowerCase(),
    );
    if (!param) {
      throw new Error(`parâmetro '${parameterName}' não encontrado em '${deviceName}'`);
    }
    const clamped = Math.min(param.max, Math.max(param.min, value));
    await param.setValue(clamped);
  }

  setTempo(bpm: number): void {
    this.song.tempo = bpm;
  }
}
