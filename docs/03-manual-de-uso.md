# Manual de Uso — Tidal for Ableton

Guia prático do terminal de live coding inspirado em TidalCycles dentro do
Ableton Live. Para a referência seca da linguagem veja
[02-linguagem.md](02-linguagem.md); para as limitações do SDK veja
[01-analise-sdk.md](01-analise-sdk.md).

---

## Sumário

1. [Instalação passo a passo](#1-instalação-passo-a-passo)
2. [Preparando o Set do Live](#2-preparando-o-set-do-live)
3. [Abrindo o terminal](#3-abrindo-o-terminal)
4. [Seu primeiro padrão (em 60 segundos)](#4-seu-primeiro-padrão-em-60-segundos)
5. [O modelo mental: como tudo funciona](#5-o-modelo-mental-como-tudo-funciona)
6. [Referência rápida de comandos](#6-referência-rápida-de-comandos)
7. [Mini-notation: o conteúdo entre aspas](#7-mini-notation-o-conteúdo-entre-aspas)
8. [Atalhos do terminal](#8-atalhos-do-terminal)
9. [Receitas (copie e cole)](#9-receitas-copie-e-cole)
10. [Mensagens do console e o que elas significam](#10-mensagens-do-console-e-o-que-elas-significam)
11. [Solução de problemas](#11-solução-de-problemas)
12. [Perguntas frequentes](#12-perguntas-frequentes)

---

## 1. Instalação passo a passo

**Pré-requisitos**
- Ableton Live **12.4.5+ Suite Beta** com suporte a Extensions (Developer Mode ativo)
- **Node.js ≥ 24.14.1**
- O **Extensions SDK 1.0.0-beta.0** (download oficial — não está no npm)

```sh
# 1. dependências de desenvolvimento (typescript, esbuild, vitest, tsx)
npm install

# 2. copie os dois tarballs do download oficial do SDK para vendor/
#    vendor/ableton-extensions-sdk-1.0.0-beta.0.tgz
#    vendor/ableton-extensions-cli-1.0.0-beta.0.tgz
npm run setup:sdk

# 3. APÓS o setup, apague o shim de tipos (passa a usar os tipos reais do SDK)
rm src/types/ableton-extensions-sdk.d.ts

# 4. crie um arquivo .env apontando para o Extension Host do seu Live
#    (caminho conforme seu sistema — ver vendor/README.md)
echo 'EXTENSION_HOST_PATH=/Applications/Ableton Live 12 Beta.app/Contents/.../ExtensionHostNodeModule.node' > .env

# 5. valide tudo (não exige o SDK instalado)
npm test
npm run typecheck

# 6. carregue a extensão no Live
npm start          # build de dev + extensions-cli run
```

Para gerar o pacote distribuível (`.ablx`):

```sh
npm run package    # → dist/tidal-for-ableton.ablx
```

> **Onde ver os logs internos:** `console.*` e stack traces vão para o
> `ExtensionHost.txt` nas Preferences do Live
> (macOS: `~/Library/Preferences/Ableton/Live x.x.x/ExtensionHost.txt`).
> O endereço do terminal (`http://127.0.0.1:<porta>/`) é impresso ali.

---

## 2. Preparando o Set do Live

A extensão escreve em **clips de Session View**. Antes de tocar, garanta que:

- O Set tem **pelo menos uma cena** (uma linha de clip slots). Sem cena, não há
  slot para o clip — a extensão avisa.
- Você vai deixar a extensão **criar as tracks** (`Tidal d1`, `Tidal d2`, …).
  Não precisa criá-las à mão; se já existir uma track com esse nome, ela é
  reutilizada (precisa ser MIDI).
- Para `sound "kick snare ..."` funcionar, a track do canal precisa de um
  **instrumento que responda ao drum map GM** (um Drum Rack de fábrica do Live
  já serve: kick=C1=36, snare=38, hi-hat=42…). Você pode deixar `instrument`
  inserir um, ou arrastar o seu antes.

Layout típico depois de algumas avaliações:

```
            CENA 1
Tidal d1   [ d1 ⟳ ]   ← clip MIDI em loop (sua melodia)
Tidal d2   [ d2 ⟳ ]   ← clip MIDI em loop (sua bateria)
Tidal d3   [ d3 ⟳ ]
```

---

## 3. Abrindo o terminal

Extensões do Live **só rodam quando você as invoca** (não há autostart). Então:

1. **Clique direito** em qualquer track, clip slot ou cena.
2. Escolha **"Tidal: Open Terminal"**.

O terminal abre numa janela WebView do Live. **Dica de performance:** o mesmo
endereço `http://127.0.0.1:<porta>/` (veja no `ExtensionHost.txt`) abre em
**qualquer navegador** — recomendado ao vivo, porque não cobre a janela do Live
e você pode pôr num segundo monitor. Vários terminais abertos compartilham o
mesmo console de logs.

---

## 4. Seu primeiro padrão (em 60 segundos)

1. No terminal, digite:

   ```tidal
   d1 $ sound "kick snare kick snare"
   ```

2. Pressione **⌘+Enter** (macOS) ou **Ctrl+Enter** (Windows), ou clique **Run**.

   O console mostra algo como:
   ```
   d1: 4 nota(s) em 1 compasso(s) → 'Tidal d1'
   d1: clip novo — dispare-o uma vez na Session View ...
   ```

3. Vá ao Live: a track **Tidal d1** apareceu com um clip **d1 ⟳** no slot 1.
   **Dispare esse clip uma vez** (clique no ▶ do slot, ou Push). Ele entra em
   loop.

4. Agora **mude o padrão sem parar** — digite e avalie de novo:

   ```tidal
   d1 $ sound "kick [snare snare] kick snare"
   ```

   O clip troca de conteúdo **enquanto toca**. Esse é o loop de live coding.

5. Adicione uma melodia em outro canal:

   ```tidal
   d2 $ note "0 3 5 7" # instrument "Operator"
   ```

   Dispare o clip de **Tidal d2** uma vez. Pronto: dois canais tocando.

6. Para parar: `d1 silence` (muta um) ou `hush` (muta todos).

---

## 5. O modelo mental: como tudo funciona

A regra de ouro, que explica todo o comportamento:

> **O Ableton é o relógio. A extensão só escreve clips.**

O Extensions SDK **não** tem agendamento em tempo real nem dispara clips. Então,
em vez de "tocar notas", a extensão **compila seu padrão para um clip MIDI em
loop** e deixa o engine do Live tocá-lo. Consequências práticas:

| Você faz | A extensão faz | Resultado |
|---|---|---|
| Avalia `dN $ ...` | cria/acha a track `Tidal dN`, cria/acha o clip do slot 1, reescreve as notas e o loop | clip atualizado |
| Avalia o **mesmo** `dN` de novo | reescreve as notas **do mesmo clip** | troca ao vivo, sem parar o loop |
| Primeira vez num canal | cria o clip mas **não pode dispará-lo** (limite do SDK) | **você dispara 1× na mão** |
| `?` num padrão | grava `probability` **nativa** na nota | o **Live** re-sorteia a cada volta |

Detalhes de timing:

- **1 ciclo = 1 compasso 4/4 = 4 beats.** `note "0 3 5 7"` = quatro semínimas.
- `<a b>` faz o loop do clip **crescer** para abranger as alternâncias (até 16
  compassos). `note "<0 7>"` vira um clip de 2 compassos.
- `dur "1/4"` = duração de uma semínima; `dur "1/8"` = colcheia. É fração do
  ciclo, não do beat.

---

## 6. Referência rápida de comandos

```tidal
-- ESTRUTURA (escolha UMA por padrão)
d1 $ note "0 3 5 7"            -- melodia: números relativos a C3(=60), ou nomes
d1 $ note "c3 e3 g3 c4"       -- nomes de nota também valem
d1 $ sound "kick snare hh sn" -- bateria via drum map (kick, snare, hh, oh, clap...)

-- MODIFICADORES (encadeie com #)
d1 $ note "0 3 5 7"
    # instrument "Operator"   -- insere o device do browser na track (se faltar)
    # velocity "100 80 90 70" -- velocity por nota (1..127)
    # dur "1/8"               -- duração como fração do ciclo

-- CONTROLE
d1 silence                    -- muta o canal d1
hush                          -- muta TODOS os canais Tidal
setbpm 128                    -- muda o tempo do Set
setcps 0.5                    -- convenção Tidal: 0.5 ciclo/s = 120 BPM (1 ciclo = 4 beats)

-- COMENTÁRIOS
-- isto é um comentário        (estilo Tidal/Haskell)
// isto também é               (estilo C)
```

**Apelidos aceitos:** `note`≡`n`, `sound`≡`s`, `velocity`≡`vel`≡`amp`,
`dur`≡`sustain`≡`legato`, `instrument`≡`inst`. O `$` é opcional.

**Drum map** (nomes para `sound`): `kick/bd`(36), `rim`(37), `snare/sn/sd`(38),
`clap/cp`(39), `hh/hat/ch`(42), `oh/openhat`(46), `lt`(41), `mt`(45), `ht`(48),
`crash/cr`(49), `ride/rd`(51), `shaker/sh`(70), `tamb/tb`(54), `cow/cb`(56),
`perc`(60).

---

## 7. Mini-notation: o conteúdo entre aspas

| Escreva | Significa | Exemplo sonoro |
|---|---|---|
| `a b c d` | divide o ciclo em partes iguais | `sound "kick snare kick snare"` |
| `~` | silêncio (rest) | `sound "kick ~ snare ~"` |
| `[a b]` | subdivide **um** passo | `sound "kick [snare snare]"` (snare dobrada) |
| `a*4` | repete subdividindo | `sound "hh*4"` (quatro hi-hats) |
| `<a b>` | **alterna** a cada ciclo | `note "<0 7>"` (compasso 1 = 0, compasso 2 = 7) |
| `a?` | 50% de chance (degrade) | `sound "hh*8?"` (hi-hats fantasma) |
| `a??` | 25% de chance | acumula: cada `?` multiplica por 0.5 |
| `1/4` | número fracionário | usado em `dur "1/4"` |

Combine livremente: `sound "kick [hh hh]*2? snare"`. Pós-fixos encadeiam:
`hh*2?` = repete 2× **e** aplica 50%.

> **`?` é especial:** ele não sorteia na hora — grava a probabilidade **na
> nota**, e o motor do Live decide a cada volta do loop. Por isso o "fantasma"
> muda organicamente sem você reavaliar nada.

---

## 8. Atalhos do terminal

| Tecla | Ação |
|---|---|
| **⌘+Enter** / **Ctrl+Enter** | executa o código (Run) |
| **↑** / **↓** (no início/fim do texto) | navega no histórico de comandos |
| **Tab** | abre/aceita o autocomplete (d1…d8, note, sound, velocity, dur, instrument, hush, silence, setbpm…) |
| **↑/↓** com autocomplete aberto | escolhe a sugestão |
| **Esc** | fecha o autocomplete; (Esc de novo) fecha o diálogo modal do Live |

O editor tem **destaque de sintaxe** (canais em ciano, strings em verde, `#` em
laranja, números em amarelo) e **console de erros** com linha/coluna e um caret
apontando o problema.

---

## 9. Receitas (copie e cole)

**Batida house básica**
```tidal
d1 $ sound "kick kick kick kick"
d2 $ sound "~ clap ~ clap"
d3 $ sound "hh*8?"
```

**Baixo que alterna a cada compasso**
```tidal
d4 $ note "<0 0 0 3> ~ 0 ~"
    # instrument "Operator"
    # dur "1/8"
```

**Acorde arpejado com dinâmica**
```tidal
d5 $ note "0 4 7 12 7 4"
    # instrument "Operator"
    # velocity "110 70 80 100 70 80"
    # dur "1/8"
```

**Levada com fills e fantasmas**
```tidal
d1 $ sound "kick ~ [kick kick] ~"
d2 $ sound "~ snare ~ [snare snare?]"
d3 $ sound "hh*16?"
```

**Mudar de seção ao vivo** (avalie uma linha de cada vez)
```tidal
setbpm 124
d1 $ sound "kick*4"
d1 $ sound "kick*4" # velocity "120 80 100 80"   -- adiciona groove
hush                                              -- corta tudo
```

---

## 10. Mensagens do console e o que elas significam

| Mensagem | Significado | Ação |
|---|---|---|
| `dN: N nota(s) em M compasso(s) → 'Tidal dN'` ✅ | clip escrito com sucesso | — |
| `dN: clip novo — dispare-o uma vez na Session View` ⚠️ | é a primeira vez nesse canal | **dispare o clip 1×** no Live |
| `dN: instrumento 'X' inserido` ✅ | o device foi adicionado à track | — |
| `tempo → N BPM` ✅ | `setbpm`/`setcps` aplicado | — |
| `hush — N canal(is) silenciado(s)` ✅ | tudo mutado | reavalie para voltar |
| `erro de sintaxe: ... (linha L, coluna C)` ❌ | parsing falhou; vem com caret | corrija o trecho apontado |
| `dN: som desconhecido 'x'` ❌ | nome fora do drum map | use um nome conhecido (seção 6) |
| `dN: o padrão precisa de uma função estrutural` ❌ | só havia modificadores | adicione `note` ou `sound` |
| `... não é suportado pela API 1.0.0 do Extensions SDK` ❌ | recurso indisponível no SDK | siga a instrução manual da mensagem |

---

## 11. Solução de problemas

**"Tidal: Open Terminal" não aparece no menu**
A extensão não carregou. Rode `npm start` e confira o `ExtensionHost.txt`;
verifique o `EXTENSION_HOST_PATH` no `.env` e o Developer Mode no Live.

**Avaliei o padrão, mas não sai som**
Quase sempre é o **disparo inicial**: a extensão cria o clip mas o SDK não pode
dispará-lo. Dispare o clip `dN ⟳` uma vez no Live. Confirme também que a track
tem um instrumento e o monitor/volume estão ok.

**`sound "kick"` toca a nota errada (ou nada)**
O instrumento da track não segue o drum map GM. Use um **Drum Rack de fábrica**
do Live (kick em C1=36) ou ajuste os pads. A API 1.0.0 não expõe o mapeamento
pad→nota do rack, então a extensão assume o padrão GM.

**O terminal abre mas o console fica "reconectando…"**
O canal de logs (SSE) caiu. Os resultados de cada `Run` ainda aparecem (fallback
local). Recarregue a página do terminal; se persistir, reabra pelo menu.

**Mudei o padrão mas o loop não atualizou**
Verifique se você avaliou o **mesmo canal** (`d1` continua `d1`). Avaliar `d2`
cria/atualiza outro clip, não o de `d1`. E confirme que não há erro vermelho no
console — um statement que falhou não toca no Live.

**A extensão criou uma track mas reclama que "não é MIDI"**
Já existia uma track de áudio chamada `Tidal dN`. Renomeie ou apague-a.

---

## 12. Perguntas frequentes

**Dá para tocar tudo automaticamente sem disparar clips na mão?**
Não na API 1.0.0 — o SDK não dispara clips nem controla o transporte. O fluxo é:
dispare a cena/clips uma vez, depois faça live coding trocando o conteúdo.

**Isso é o TidalCycles de verdade?**
Não. É uma **linguagem inspirada** em Tidal, nativa do Live. Prioriza integração
profunda com clips/tracks/devices em vez de compatibilidade total. Veja o
roadmap no [README](../README.md) (euclidean, `rev/fast/slow/jux`, controle de
parâmetros de device por padrão, etc.).

**Preciso de Max for Live, Remote Scripts ou VST?**
Não. O projeto usa **exclusivamente** o Extensions SDK oficial.

**Posso ter d1…d9 ou mais?**
Sim — qualquer `dN` com N inteiro vira a track `Tidal dN`.

**Onde aprendo a sintaxe completa?**
[docs/02-linguagem.md](02-linguagem.md). As limitações e decisões de arquitetura
estão em [docs/01-analise-sdk.md](01-analise-sdk.md).
