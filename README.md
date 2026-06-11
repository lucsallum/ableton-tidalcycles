# Tidal for Ableton Extension

Live coding inspirado em **TidalCycles**, rodando **dentro do Ableton Live** —
construído exclusivamente sobre o novo **[Ableton Live Extensions SDK](https://www.ableton.com/en/live/extensions)**
(JavaScript/TypeScript + Node.js). Sem Max for Live, sem Remote Scripts, sem VSTs.

```tidal
d1 $ note "0 3 5 7"
    # instrument "Operator"
    # velocity "100 80 100 80"
    # dur "1/8"

d2 $ sound "kick snare [hh hh] snare"

d3 $ note "<0 3> <7 10>" # dur "1/4"
```

Você digita num terminal (fundo preto, fonte mono, à la macOS Terminal /
SuperCollider), aperta **⌘/Ctrl+Enter**, e a extensão compila o padrão para
**clips MIDI em loop nativos** do Live — tracks, devices, notas, probability
por nota, tempo. O engine do Live é o relógio; a extensão nunca está no
caminho do áudio.

> **Leia primeiro:** [docs/01-analise-sdk.md](docs/01-analise-sdk.md) — análise
> obrigatória das capacidades e limitações reais do SDK (beta 1.0.0) que
> definiu esta arquitetura. Em resumo: o SDK **não** tem callbacks de tempo
> real, **não** dispara clips/cenas e **não** tem painéis persistentes — por
> isso o modelo é *hot-swap de clips em loop* + terminal servido por HTTP local.

## Requisitos

- **Ableton Live 12.4.5+ Suite Beta** com suporte a Extensions (Developer Mode ativo)
- **Node.js ≥ 24.14.1** (exigência do Extension Host)
- **Extensions SDK 1.0.0-beta.0** — download oficial em
  [ableton.com/en/live/extensions](https://www.ableton.com/en/live/extensions)
  (não é publicado no npm; veja [vendor/README.md](vendor/README.md))

## Instalação e desenvolvimento

```sh
npm install                 # ferramentas (typescript, esbuild, vitest, tsx)

# copie os tarballs do download oficial do SDK para vendor/ e então:
npm run setup:sdk           # instala @ableton-extensions/sdk e a CLI
#   → depois disso, delete src/types/ableton-extensions-sdk.d.ts (shim de tipos)

# crie .env apontando para o Extension Host do seu Live (ver vendor/README.md):
#   EXTENSION_HOST_PATH=/Applications/Ableton Live 12 Beta.app/.../ExtensionHostNodeModule.node

npm test                    # testes do tokenizer/parser/interpreter/scheduler (não exigem o SDK)
npm run typecheck           # tsc --noEmit
npm run build:dev           # bundle CJS com sourcemaps (dist/extension.js)
npm start                   # build + carrega a extensão no Live (extensions-cli run)
npm run package             # gera dist/tidal-for-ableton.ablx distribuível
```

Logs de runtime (`console.*`) vão para o `ExtensionHost.txt` nas Preferences
do Live.

## Como usar

1. Abra um Set no Live e **clique direito** numa track, clip slot ou cena →
   **"Tidal: Open Terminal"** (extensões só rodam por invocação manual — regra
   do SDK). O terminal abre num diálogo WebView; o mesmo endereço
   `http://127.0.0.1:<porta>/` (impresso no ExtensionHost.txt) pode ser aberto
   **num navegador externo**, o que é recomendado em performance porque não
   cobre a janela do Live.
2. Digite um padrão e avalie com **⌘/Ctrl+Enter** (ou botão **Run**).
   A extensão cria a track `Tidal d1`, o clip em loop, insere o instrumento e
   escreve as notas.
3. **Dispare o clip uma única vez** na Session View (a API do SDK não dispara
   clips — limitação documentada). A partir daí, cada avaliação **troca o
   padrão com o clip tocando**, sem interromper o loop.
4. `d1 silence` muta um canal; `hush` muta todos; `setbpm 130` muda o tempo.

O terminal tem histórico (↑/↓), autocomplete (Tab), highlight de sintaxe e
console de logs/erros ao vivo (SSE) — múltiplos terminais abertos compartilham
os logs.

A linguagem completa do MVP está em [docs/02-linguagem.md](docs/02-linguagem.md).

## Arquitetura

```
UI (terminal WebView/navegador)
 ↓ POST /eval · SSE /events
TidalServer (node:http no Extension Host)
 ↓
Tokenizer → Parser → AST          src/parser/
 ↓
Interpreter (AST → eventos/ciclo) src/lang/
 ↓
Scheduler (eventos → ClipPlan)    src/scheduler/
 ↓
AbletonAdapter (SDK oficial)      src/ableton/
 ↓
Ableton Live (clips em loop = relógio)
```

```
src/
  extension.ts     ponto de entrada (activate, comandos, menu de contexto)
  ui/              terminal.html (UI vanilla, embutida no bundle)
  server/          servidor HTTP local (eval + SSE)
  parser/          tokenizer, parser, mini-notation, erros posicionados
  lang/            interpreter (padrões → eventos por ciclo)
  scheduler/       compilação para beats do Live + drum map/pitches
  ableton/         AbletonAdapter + TidalSession (orquestração)
  types/           AST/tipos + shim de tipos do SDK
tests/             vitest: tokenizer, parser, interpreter, scheduler
docs/              análise do SDK + especificação da linguagem
```

Decisões de design e limitações: [docs/01-analise-sdk.md](docs/01-analise-sdk.md).
Pontos principais, honestamente:

| Limitação real do SDK | Consequência aqui |
|---|---|
| Sem tempo real / eventos / transporte | O Live toca; a extensão compila padrões para clips em loop ("geração antecipada + atualização incremental"). |
| Sem disparo de clips/cenas | Primeiro disparo manual; `AbletonAdapter.launchClip()` existe e lança `UnsupportedFeatureError` explicando — sem fingir capacidade. |
| UI apenas modal (dados só no fechar) | Terminal servido por `node:http` no próprio Extension Host; WebView ou navegador conversam via `POST /eval` + SSE. |
| Handles efêmeros | Tracks/clips resolvidos **por nome** a cada avaliação (`Tidal dN`, slot 1). |
| `?` do Tidal | Vira `probability` **nativa** por nota — o Live re-sorteia a cada volta, em tempo real. Integração mais profunda que uma emulação. |

## Roadmap

- **Linguagem**: euclidean rhythms (`(3,8)`), polirritmia (`{a b, c d}`),
  `rev`/`fast`/`slow`/`jux`, `sometimes`/`rarely` (sobre `probability` e
  `velocityDeviation` nativos), mini-notation mais completa.
- **Ableton**: controle de parâmetros de devices por padrão
  (`# param "Filter Freq" "0.2 0.8"` via `DeviceParameter.setValue`), presets/
  snapshots, bibliotecas de padrões, import/export, sincronização bidirecional
  (ler clips → mini-notation).
- **Sessão**: múltiplos slots por canal (variações por cena), Follow Actions
  como aproximação de transições, visualização gráfica dos padrões no terminal,
  colaboração em rede (o servidor local já aceita múltiplos clientes).
- **Dependentes de evolução do SDK**: disparo de clips/cenas e transporte,
  automação de envelopes de clip, painel dockável, eventos/observers, Push.

## Licença

MIT
