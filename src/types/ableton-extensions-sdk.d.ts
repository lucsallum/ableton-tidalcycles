/**
 * SHIM DE TIPOS do `@ableton-extensions/sdk` (1.0.0-beta.0).
 *
 * O SDK oficial NÃO é publicado no npm — ele é distribuído como tarball no
 * download do Extensions SDK (https://www.ableton.com/en/live/extensions).
 * Este arquivo transcreve a superfície DOCUMENTADA da API
 * (https://ableton.github.io/extensions-sdk/) apenas para permitir
 * typecheck e testes neste repositório sem o tarball proprietário.
 *
 * ⚠️ Ao instalar o SDK real (`npm run setup:sdk`), DELETE este arquivo para
 * usar os tipos oficiais do pacote.
 *
 * Nenhuma API abaixo foi inventada; tudo segue a documentação oficial do
 * beta 1.0.0. Onde a documentação não especifica um tipo de retorno, usamos
 * o mais conservador (`Promise<void>` / `unknown`).
 */
declare module "@ableton-extensions/sdk" {
  export interface Handle {
    id: bigint;
  }

  export const EXTENSIONS_API_VERSIONS: readonly string[];

  export interface ActivationContext {
    hostApiVersion: string;
  }

  export function initialize(
    activation: ActivationContext,
    apiVersion: "1.0.0",
  ): ExtensionContext;

  export interface ExtensionContext {
    application: Application;
    commands: Commands;
    ui: Ui;
    resources: Resources;
    environment: Environment;
    getObjectFromHandle<T extends DataModelObject>(
      handle: Handle,
      ctor: abstract new (...args: never[]) => T,
    ): T;
    /** Agrupa mutações num único undo step. */
    withinTransaction<T>(body: () => T): T;
  }

  export interface Commands {
    registerCommand(id: string, callback: (...args: unknown[]) => void): void;
    executeCommand(id: string, ...args: unknown[]): void;
  }

  export type ContextMenuScope =
    | "AudioClip"
    | "MidiClip"
    | "AudioTrack"
    | "MidiTrack"
    | "ClipSlot"
    | "Scene"
    | "Sample"
    | "Simpler"
    | "DrumRack"
    | "AudioTrack.ArrangementSelection"
    | "MidiTrack.ArrangementSelection"
    | "ClipSlotSelection";

  export interface Ui {
    registerContextMenuAction(
      scope: ContextMenuScope,
      title: string,
      commandId: string,
    ): Promise<() => Promise<void>>;
    showModalDialog(url: string, width: number, height: number): Promise<string>;
    withinProgressDialog(
      text: string,
      options: { progress?: number },
      body: (
        update: (text: string, progress?: number) => Promise<void>,
        signal: AbortSignal,
      ) => Promise<unknown>,
    ): Promise<unknown>;
  }

  export interface Resources {
    importIntoProject(filePath: string): Promise<string>;
    renderPreFxAudio(track: Track, startTime: number, endTime: number): Promise<string>;
  }

  export interface Environment {
    /** ISO-639-1 maiúsculo, ex.: "EN". */
    language: string;
    storageDirectory: string;
    temporaryDirectory: string;
  }

  export abstract class DataModelObject {
    readonly handle: Handle;
    readonly parent: DataModelObject | null;
  }

  export interface Application {
    song: Song;
  }

  export class Song extends DataModelObject {
    tracks: Track[];
    returnTracks: Track[];
    mainTrack: Track;
    scenes: Scene[];
    cuePoints: CuePoint[];
    tempo: number;
    gridQuantization: GridQuantization;
    gridIsTriplet: boolean;
    rootNote: number;
    scaleName: string;
    scaleMode: boolean;
    scaleIntervals: number[];
    createAudioTrack(): Promise<AudioTrack>;
    createMidiTrack(): Promise<MidiTrack>;
    /** index −1 adiciona ao final. */
    createScene(index: number): Promise<Scene>;
    createCuePoint(time: number): Promise<CuePoint>;
    deleteTrack(track: Track): Promise<void>;
    deleteScene(scene: Scene): Promise<void>;
    deleteCuePoint(cuePoint: CuePoint): Promise<void>;
    duplicateTrack(track: Track): Promise<Track>;
    duplicateScene(scene: Scene): Promise<Scene>;
  }

  export class Track extends DataModelObject {
    name: string;
    arm: boolean;
    mute: boolean;
    solo: boolean;
    readonly mutedViaSolo: boolean;
    readonly groupTrack: Track | null;
    readonly mixer: TrackMixer;
    devices: Device[];
    clipSlots: ClipSlot[];
    arrangementClips: Clip[];
    takeLanes: TakeLane[];
    insertDevice(name: string, index: number): Promise<void>;
    duplicateDevice(device: Device): Promise<void>;
    deleteDevice(device: Device): Promise<void>;
    deleteClip(clip: Clip): Promise<void>;
    clearClipsInRange(startTime: number, endTime: number): Promise<void>;
    createTakeLane(): Promise<TakeLane>;
  }

  export class MidiTrack extends Track {
    /** Cria clip no Arrangement. */
    createMidiClip(startTime: number, duration: number): Promise<MidiClip>;
  }

  export class AudioTrack extends Track {
    createAudioClip(options: {
      filePath: string;
      startTime: number;
      duration: number;
      isWarped?: boolean;
    }): Promise<AudioClip>;
  }

  export interface ClipLoopSettings {
    looping?: boolean;
    startMarker?: number;
    endMarker?: number;
    loopStart?: number;
    loopEnd?: number;
  }

  export class ClipSlot extends DataModelObject {
    clip: Clip | null;
    /** `length` em beats. */
    createMidiClip(length: number): Promise<MidiClip>;
    createAudioClip(options: {
      filePath: string;
      isWarped?: boolean;
      loopSettings?: ClipLoopSettings;
    }): Promise<AudioClip>;
    deleteClip(): Promise<void>;
  }

  export class Clip extends DataModelObject {
    name: string;
    color: number;
    muted: boolean;
    looping: boolean;
    readonly startTime: number;
    readonly endTime: number;
    readonly duration: number;
    loopStart: number;
    loopEnd: number;
    startMarker: number;
    endMarker: number;
  }

  export interface NoteDescription {
    pitch: number;
    startTime: number;
    duration: number;
    velocity?: number;
    releaseVelocity?: number;
    probability?: number;
    velocityDeviation?: number;
    muted?: boolean;
    selected?: boolean;
  }

  export class MidiClip extends Clip {
    /** Lido/escrito como array completo. */
    notes: NoteDescription[];
  }

  export class AudioClip extends Clip {
    readonly filePath: string;
    warping: boolean;
    warpMode: WarpMode;
    readonly warpMarkers: unknown[];
  }

  export class Scene extends DataModelObject {
    name: string;
  }

  export class CuePoint extends DataModelObject {
    name: string;
    time: number;
  }

  export class TakeLane extends DataModelObject {
    name: string;
  }

  export class Sample extends DataModelObject {
    readonly filePath: string;
  }

  export class Device extends DataModelObject {
    name: string;
    parameters: DeviceParameter[];
  }

  export class RackDevice extends Device {
    chains: Chain[];
    selectedChain: Chain | null;
  }

  export class DrumRack extends RackDevice {}

  export class Simpler extends Device {}

  export class Chain extends DataModelObject {
    name: string;
    devices: Device[];
    readonly mixer: ChainMixer;
  }

  export class DrumChain extends Chain {}

  export class TrackMixer extends DataModelObject {
    volume: DeviceParameter;
    panning: DeviceParameter;
  }

  export class ChainMixer extends DataModelObject {
    volume: DeviceParameter;
    panning: DeviceParameter;
  }

  export class DeviceParameter extends DataModelObject {
    readonly name: string;
    readonly min: number;
    readonly max: number;
    readonly defaultValue: number;
    readonly isQuantized: boolean;
    readonly valueItems: DeviceParameterValueItem[];
    getValue(): Promise<number>;
    setValue(value: number): Promise<void>;
  }

  export interface DeviceParameterValueItem {
    name: string;
    value: number;
  }

  export enum WarpMode {
    Beats = 0,
    Tones = 1,
    Texture = 2,
    Repitch = 3,
    Complex = 4,
    ComplexPro = 6,
  }

  export enum GridQuantization {
    NoGrid = 0,
    EightBars = 1,
    FourBars = 2,
    TwoBars = 3,
    Bar = 4,
    Half = 5,
    Quarter = 6,
    Eighth = 7,
    Sixteenth = 8,
    ThirtySecond = 9,
  }
}
