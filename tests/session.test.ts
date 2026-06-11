import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Integração da TidalSession/AbletonAdapter contra um mock fiel do
 * @ableton-extensions/sdk (o pacote real só existe dentro do download
 * oficial do SDK e do Extension Host do Live).
 */
vi.mock("@ableton-extensions/sdk", () => {
  class DataModelObject {}
  class Clip extends DataModelObject {
    name = "";
    muted = false;
    looping = false;
    loopStart = 0;
    loopEnd = 0;
    startMarker = 0;
    endMarker = 0;
  }
  class MidiClip extends Clip {
    notes: unknown[] = [];
  }
  class ClipSlot extends DataModelObject {
    clip: Clip | null = null;
    async createMidiClip(_length: number): Promise<MidiClip> {
      const clip = new MidiClip();
      this.clip = clip;
      return clip;
    }
  }
  class Device extends DataModelObject {
    parameters: unknown[] = [];
    constructor(public name: string) {
      super();
    }
  }
  class Track extends DataModelObject {
    name = "";
    devices: Device[] = [];
    clipSlots: ClipSlot[] = [new ClipSlot()];
    async insertDevice(name: string, index: number): Promise<void> {
      this.devices.splice(index, 0, new Device(name));
    }
  }
  class MidiTrack extends Track {}
  class AudioTrack extends Track {}
  return {
    DataModelObject,
    Clip,
    MidiClip,
    ClipSlot,
    Device,
    Track,
    MidiTrack,
    AudioTrack,
  };
});

import { MidiClip, MidiTrack, type ExtensionContext } from "@ableton-extensions/sdk";
import { AbletonAdapter, UnsupportedFeatureError } from "../src/ableton/adapter.js";
import { TidalSession } from "../src/ableton/session.js";

interface FakeSong {
  tracks: InstanceType<typeof MidiTrack>[];
  tempo: number;
  createMidiTrack(): Promise<InstanceType<typeof MidiTrack>>;
}

function makeContext(): { context: ExtensionContext; song: FakeSong } {
  const song: FakeSong = {
    tracks: [],
    tempo: 120,
    async createMidiTrack() {
      const track = new (MidiTrack as unknown as new () => InstanceType<typeof MidiTrack>)();
      song.tracks.push(track);
      return track;
    },
  };
  const context = {
    application: { song },
    withinTransaction: <T>(body: () => T): T => body(),
  } as unknown as ExtensionContext;
  return { context, song };
}

describe("TidalSession (SDK mockado)", () => {
  let context: ExtensionContext;
  let song: FakeSong;
  let session: TidalSession;

  beforeEach(() => {
    ({ context, song } = makeContext());
    session = new TidalSession(new AbletonAdapter(context));
  });

  it("cria track, instrumento e clip em loop na primeira avaliação", async () => {
    const result = await session.evaluate(
      'd1 $ note "0 3 5 7" # instrument "Operator" # velocity "100 80 100 80"',
    );
    expect(result.ok).toBe(true);

    const track = song.tracks[0]!;
    expect(track.name).toBe("Tidal d1");
    expect(track.devices.map((d) => d.name)).toEqual(["Operator"]);

    const clip = track.clipSlots[0]!.clip as InstanceType<typeof MidiClip>;
    expect(clip.looping).toBe(true);
    expect(clip.loopEnd).toBe(4);
    expect(clip.notes).toMatchObject([
      { pitch: 60, startTime: 0, velocity: 100 },
      { pitch: 63, startTime: 1, velocity: 80 },
      { pitch: 65, startTime: 2, velocity: 100 },
      { pitch: 67, startTime: 3, velocity: 80 },
    ]);
    // primeiro clip → avisa que o disparo inicial é manual
    expect(result.logs.some((l) => l.text.includes("dispare"))).toBe(true);
  });

  it("reavaliar troca as notas no MESMO clip (hot-swap) e desmuta", async () => {
    await session.evaluate('d1 $ sound "kick snare"');
    const clip = song.tracks[0]!.clipSlots[0]!.clip as InstanceType<typeof MidiClip>;
    clip.muted = true;

    const result = await session.evaluate('d1 $ sound "kick kick kick kick"');
    expect(result.ok).toBe(true);
    expect(song.tracks).toHaveLength(1);
    expect(song.tracks[0]!.clipSlots[0]!.clip).toBe(clip);
    expect(clip.notes).toHaveLength(4);
    expect(clip.muted).toBe(false);
    // segunda avaliação não repete o aviso de disparo
    expect(result.logs.some((l) => l.text.includes("dispare"))).toBe(false);
  });

  it("não duplica o instrumento já presente", async () => {
    await session.evaluate('d1 $ note "0" # instrument "Operator"');
    await session.evaluate('d1 $ note "7" # instrument "Operator"');
    expect(song.tracks[0]!.devices).toHaveLength(1);
  });

  it("silence e hush mutam clips; setbpm muda o tempo", async () => {
    await session.evaluate('d1 $ sound "kick"\nd2 $ sound "hh*4"');
    const clip1 = song.tracks[0]!.clipSlots[0]!.clip as InstanceType<typeof MidiClip>;
    const clip2 = song.tracks[1]!.clipSlots[0]!.clip as InstanceType<typeof MidiClip>;

    await session.evaluate("d1 silence");
    expect(clip1.muted).toBe(true);
    expect(clip2.muted).toBe(false);

    await session.evaluate("hush");
    expect(clip2.muted).toBe(true);

    const result = await session.evaluate("setbpm 140");
    expect(result.ok).toBe(true);
    expect(song.tempo).toBe(140);
  });

  it("erro de sintaxe vira log com snippet, sem tocar no Live", async () => {
    const result = await session.evaluate('d1 $ note "0 3');
    expect(result.ok).toBe(false);
    expect(result.logs.some((l) => l.level === "error" && /não terminada/.test(l.text))).toBe(true);
    expect(song.tracks).toHaveLength(0);
  });

  it("um statement inválido não impede os demais", async () => {
    const result = await session.evaluate('d1 $ sound "xyzzy"\nd2 $ sound "kick"');
    expect(result.ok).toBe(false);
    expect(song.tracks.map((t) => t.name)).toEqual(["Tidal d2"]);
  });

  it("launchClip/launchScene falham com erro honesto (limitação do SDK)", () => {
    const adapter = new AbletonAdapter(context);
    expect(() => adapter.launchClip()).toThrowError(UnsupportedFeatureError);
    expect(() => adapter.launchScene()).toThrowError(/não é suportado pela API 1.0.0/);
  });
});
