# Passo 1 — Análise do Ableton Live Extensions SDK (beta 1.0.0)

> Análise realizada em 2026-06-11 contra o **Ableton Extensions SDK 1.0.0-beta.0**
> (API version `"1.0.0"`), distribuído junto ao **Live 12.4.5 Suite Beta**.
>
> Fontes: documentação oficial ([ableton.github.io/extensions-sdk](https://ableton.github.io/extensions-sdk/)),
> [página oficial do produto](https://www.ableton.com/en/live/extensions),
> [blog de anúncio](https://www.ableton.com/en/blog/introducing-extensions-sdk/),
> [FAQ oficial](https://help.ableton.com/hc/en-us/articles/27303428331420-Ableton-Extensions-FAQ)
> e material técnico da comunidade que transcreve a superfície da API
> ([ableton-extensions-skill](https://github.com/Ronvaknins/ableton-extensions-skill),
> [audio.ooo](https://audio.ooo/thoughts/ableton-extension-sdk/),
> [CDM](https://cdm.link/ableton-extensions-beta/)).

---

## 1. Capacidades REAIS do SDK (confirmadas)

### Plataforma
- Extensões são módulos **Node.js** (≥ 24.14.1) escritos em **JavaScript/TypeScript**,
  executados dentro do **Extension Host** do Live (processo Node embarcado,
  `ExtensionHostNodeModule.node`).
- Fonte ESM, bundle **CommonJS** via esbuild; pacote final `.ablx` (ZIP com
  `manifest.json` + `extension.js` + assets).
- Por ser Node completo, a extensão tem acesso aos módulos nativos (`node:http`,
  `node:fs`, etc.) — isso é importante para a nossa solução de UI (ver §5).

### Ponto de entrada e ciclo de vida
- A extensão exporta `activate(activation: ActivationContext)` e chama
  `initialize(activation, "1.0.0")` para obter o `ExtensionContext`.
- Registro de funcionalidades: `commands.registerCommand(id, cb)` +
  `ui.registerContextMenuAction(scope, title, commandId)`.
- **Extensões só são acionadas pelo usuário** (menu de contexto). O FAQ oficial é
  explícito: *não há execução automática* no load do Set nem em resposta a eventos.

### Modelo de objetos (leitura e escrita do Live Set)
- `context.application.song` → `Song`: `tracks[]`, `returnTracks[]`, `scenes[]`,
  `cuePoints[]`, `tempo` (get/set), `gridQuantization`, `gridIsTriplet`,
  escalas (`rootNote`, `scaleName`, `scaleIntervals`).
- `Song`: `createMidiTrack()`, `createAudioTrack()`, `createScene(index)`,
  `deleteTrack()`, `duplicateTrack()` etc. (assíncronos).
- `Track` → `MidiTrack`/`AudioTrack`: `name`, `arm`, `mute`, `solo`, `devices[]`,
  `clipSlots[]`, `arrangementClips[]`, `insertDevice(name, index)`,
  `deleteClip(c)`, `clearClipsInRange(a, b)`; `MidiTrack.createMidiClip(start, dur)`
  (Arrangement).
- `ClipSlot` (Session View): `clip`, `createMidiClip(length)`, `createAudioClip(...)`,
  `deleteClip()`.
- `Clip` → `MidiClip`/`AudioClip`: `name`, `color`, `muted`, `looping`,
  `loopStart`, `loopEnd`, `startMarker`, `endMarker`, `duration`…
- **Edição MIDI**: `MidiClip.notes` é lido/escrito como **array completo** de
  `NoteDescription { pitch, startTime, duration, velocity?, releaseVelocity?,
  probability?, velocityDeviation?, muted? }`.
  - Destaque: `probability` e `velocityDeviation` são **nativos** — recursos de
    chance/variação do Live 12 acessíveis por nota.
- `Device` → `RackDevice` → `DrumRack`; `Simpler`; `DeviceParameter` com
  `getValue()/setValue()`, `min`, `max`, `isQuantized`, `valueItems`.
- `context.withinTransaction(fn)` agrupa mutações em **um único undo step**.
- `context.resources`: `importIntoProject(path)`, `renderPreFxAudio(track, a, b)`.

### UI
- `ui.registerContextMenuAction(scope, …)` — escopos documentados: `"AudioClip"`,
  `"MidiClip"`, `"AudioTrack"`, `"MidiTrack"`, `"ClipSlot"`, `"Scene"`, `"Sample"`,
  `"Simpler"`, `"DrumRack"`, mais escopos de seleção (`*.ArrangementSelection`,
  `"ClipSlotSelection"`).
- `ui.showModalDialog(url, width, height): Promise<string>` — abre uma **WebView**
  (data-URI ou URL). A ponte documentada de volta para a extensão é
  `window.webkit.messageHandlers.live` (macOS) / `window.chrome.webview` (Windows)
  com o método `close_and_send` — ou seja, o canal nativo devolve dados
  **apenas ao fechar** o diálogo.
- `ui.withinProgressDialog(...)` — progresso cancelável.

---

## 2. Limitações técnicas relevantes

| # | Limitação (confirmada) | Impacto no projeto |
|---|---|---|
| L1 | **Sem callbacks de áudio/MIDI em tempo real.** Extensões são uma camada de *edição offline* do data model. | Não dá para agendar eventos nota-a-nota como o TidalCycles faz (que envia OSC a cada tick). |
| L2 | **Sem API de transporte/disparo**: não há `play/stop`, `clipSlot.fire()`, `scene.launch()` nem posição do playhead na API `1.0.0`. | A extensão não consegue disparar clips/cenas programaticamente. |
| L3 | **Sem eventos/observers**: não há listeners de mudança (tempo, playback, seleção). Extensões não rodam sozinhas; só quando o usuário invoca um comando. | Sincronização bidirecional contínua é inviável; tudo parte de ações do usuário. |
| L4 | **UI apenas modal**: nenhum painel dockável/persistente documentado; a ponte nativa WebView→extensão só entrega dados ao fechar (`close_and_send`). | Um terminal que fecha a cada `Run` mataria a experiência de live coding. Precisa de workaround (ver §5). |
| L5 | `MidiClip.notes` é substituído **por inteiro** (sem edição incremental nota-a-nota). | Cada avaliação reescreve o array completo do clip — aceitável (clips de poucos compassos). |
| L6 | **Handles são efêmeros** — invalidam após deleções/mudanças de Set; não devem ser cacheados. | O adapter resolve tracks/clips **por nome, a cada avaliação**, nunca guarda referências entre execuções. |
| L7 | Sem automação de envelope de clip documentada na API `1.0.0`. | "Automação contínua baseada em padrões" fica no roadmap; hoje só `DeviceParameter.setValue` (valor estático por avaliação). |
| L8 | Sem mapa de pitch→pad exposto no `DrumRack` (chains têm nome, mas não a nota de recepção documentada). | `sound "kick snare"` usa um drum map padrão (GM-like, configurável) em vez de introspecção do rack. |
| L9 | Requer **Live 12 Suite Beta 12.4.5+** com Developer Mode; SDK distribuído como tarballs (`vendor/`), **não publicado no npm**. | O repositório referencia o tarball local; sem ele, apenas `build` final fica indisponível (testes e typecheck funcionam com o shim de tipos). |

---

## 3. O que é possível (recursos inspirados em TidalCycles)

| Recurso Tidal | Viável? | Como |
|---|---|---|
| `d1 $ note "0 3 5 7"` — padrões por canal | ✅ | Cada canal `dN` vira uma **track MIDI dedicada** com um **clip em loop na Session View**; avaliar reescreve as notas do clip *enquanto ele toca*. |
| Mini-notation: palavras, números, `~` (rest), `[a b]` (subdivisão), `a*2`, `<a b>` (alternância) | ✅ | Parser próprio; `<a b>` expande o loop do clip para N ciclos (LCM). |
| `?` (degrade) | ✅ **melhor que no Tidal** | Mapeia para `NoteDescription.probability` — a chance é avaliada pelo **engine do Live a cada volta do loop**, em tempo real, sem a extensão rodar. |
| `# velocity`, `# dur` | ✅ | Campos nativos de `NoteDescription`. |
| `# sound "kick snare"` | ✅ | Drum map nome→pitch sobre Drum Rack/instrumento da track. |
| `# instrument "Operator"` | ✅ | `track.insertDevice("Operator", 0)` se ainda não existir. |
| `setbpm 120` (análogo a `setcps`) | ✅ | `song.tempo = 120`. |
| `hush` / `d1 silence` | ✅ | Esvazia as notas (e/ou muta) dos clips Tidal. |
| Timing sample-accurate, sincronizado ao BPM e ao grid | ✅ (indireto) | Quem toca é o **engine do Live** (clip em loop). A extensão nunca está no caminho do áudio — o que elimina jitter por definição. |
| Undo de uma avaliação inteira | ✅ | `withinTransaction`. |

## 4. O que NÃO é possível (na API beta 1.0.0)

1. **Disparar clips/cenas e controlar o transporte** (L2). O *primeiro* disparo do
   clip de cada canal é manual (clique, Enter, ou Push). Depois disso o fluxo é
   100% live coding: o clip segue em loop e cada avaliação troca o conteúdo.
2. **Agendamento em tempo real orientado a eventos** (L1, L3) — sem OSC-style tick,
   sem callback por ciclo. `sometimes`/aleatoriedade *re-sorteada pela extensão* a
   cada ciclo não existe; o que existe é a `probability` nativa por nota (que o
   Live re-sorteia a cada volta — cobre `degrade`/`?`).
3. **Painel dockável persistente** (L4) — só dialog modal WebView.
4. **Automação contínua / envelopes de clip** (L7).
5. **Quantização do *momento da troca* ao fim do ciclo**: como não lemos o playhead,
   a reescrita de notas é aplicada imediatamente (o Live aplica a edição no clip
   tocando sem interromper o loop — comportamento padrão de edição de clip em
   reprodução). Não há como "esperar a fronteira do ciclo" como o Tidal faz.

## 5. Workarounds adotados

| Limitação | Workaround |
|---|---|
| L1/L2 (tempo real, disparo) | **"Hot-swap de clips em loop"**: cada canal tem um clip looping na Session View. O usuário dispara a cena `Tidal` uma única vez; daí em diante o **Live é o scheduler** e a extensão apenas reescreve notas/loop-length. É exatamente o modelo "geração antecipada + atualização incremental de clips" pedido no briefing. |
| L4 (UI modal, canal só-no-fechar) | A extensão sobe um **servidor HTTP local (`node:http`)** no Extension Host. O terminal é uma página servida em `http://127.0.0.1:<porta>`, aberta via `ui.showModalDialog(url, …)` **ou em qualquer navegador externo** (recomendado para live coding, pois não bloqueia a UI do Live). O `Run` faz `POST /eval`; logs chegam por **SSE** (`GET /events`). A ponte `close_and_send` fica só para fechar o diálogo. |
| L3 (sem auto-start) | O comando "Tidal: Open Terminal" é registrado em vários escopos de menu de contexto (track, clip slot, scene) — um clique direito em qualquer um deles abre o terminal. |
| L6 (handles efêmeros) | O `AbletonAdapter` localiza tracks **por nome** (`Tidal d1`…) a cada avaliação e recria o que faltar. |
| L8 (drum map) | Mapa GM-like embutido (`kick→36`, `snare→38`, `hh→42`…), documentado e extensível. |

> **Ponto a validar no beta** (marcado também no código): o comportamento do Extension
> Host com o event loop ativo *enquanto* `showModalDialog` está aberto, e a permanência
> do processo entre invocações de comando. O design degrada graciosamente: se o host
> suspender o servidor com o diálogo aberto, usa-se o terminal no navegador externo,
> que depende apenas do processo Node vivo.

## 6. Arquitetura proposta

```
            ┌────────────────────────────────────────────────┐
            │  Terminal UI (WebView modal OU navegador)       │
            │  HTML/JS puro · highlight · histórico · SSE     │
            └───────────────┬────────────────▲───────────────┘
                    POST /eval          SSE /events
            ┌───────────────▼────────────────┴───────────────┐
            │  TidalServer (node:http, 127.0.0.1)            │
            ├────────────────────────────────────────────────┤
            │  Tokenizer ─▶ Parser ─▶ AST                    │
            │  (linguagem externa + mini-notation)           │
            ├────────────────────────────────────────────────┤
            │  Interpreter (AST ─▶ eventos por ciclo)        │
            ├────────────────────────────────────────────────┤
            │  Scheduler (eventos ─▶ ClipPlan:               │
            │   loop length em beats, NoteDescription[])     │
            ├────────────────────────────────────────────────┤
            │  AbletonAdapter (SDK oficial)                  │
            │   tracks por canal · clips em loop · notes     │
            │   devices · tempo · withinTransaction          │
            └───────────────┬────────────────────────────────┘
                            ▼
                  Ableton Live (engine = clock)
```

Decisões-chave:

1. **O Live é o relógio.** A extensão nunca tenta ser sequenciador; ela compila
   padrões para clips em loop e deixa o engine tocar. Zero jitter, zero polling.
2. **1 ciclo Tidal = 1 compasso (4 beats)** por padrão; padrões com `<>` expandem
   o loop para `LCM` ciclos (cap em 16).
3. **Parser puro e isolado** (sem dependência do SDK) → 100% testável com Vitest.
4. **Adapter fino e nomeado igual ao briefing** (`createMidiClip`, `writeNotes`,
   `launchClip`…). Métodos sem suporte na API beta (`launchClip`, `launchScene`)
   existem, lançam `UnsupportedFeatureError` com explicação e instrução manual —
   nada de fingir capacidade.
5. **Shim de tipos** (`src/types/ableton-extensions-sdk.d.ts`) transcrevendo a API
   documentada, para typecheck/testes sem o tarball proprietário; ao instalar o
   tarball `vendor/`, o shim é removido.
