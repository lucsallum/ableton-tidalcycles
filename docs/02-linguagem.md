# Especificação da Linguagem (MVP)

Linguagem de live coding **inspirada** em TidalCycles, compilada para objetos
nativos do Ableton Live. Não é (nem pretende ser) o Tidal completo.

## Statements

```tidal
d1 $ note "0 3 5 7"                 -- padrão no canal d1
d1 $ sound "kick snare"             -- bateria via drum map
d1 silence                          -- silencia o canal (muta o clip)
hush                                -- silencia todos os canais
setbpm 120                          -- tempo do Set
setcps 0.5                          -- convenção Tidal: 0.5 cps = 120 BPM (1 ciclo = 1 compasso 4/4)
```

- Um statement por linha; linhas começando com `#` continuam o statement
  anterior (estilo Tidal).
- O `$` é opcional (`d1 sound "kick"` também vale).
- Comentários: `-- ...` ou `// ...`.
- Canais: `d1`, `d2`, … `dN` — cada um vira a track MIDI `Tidal dN`.

## Funções de padrão

| Função | Papel | Exemplo |
|---|---|---|
| `note` / `n` | **estrutural** — melodia/harmonia; números relativos a C3=60 ou nomes (`c3`, `c#4`, `eb3`) | `note "0 3 5 7"`, `note "c3 e3 g3"` |
| `sound` / `s` | **estrutural** — bateria; nomes do drum map (GM-like: `kick`=36, `snare`=38, `hh`=42, `oh`=46, `clap`=39, `rim`, `lt/mt/ht`, `crash`, `ride`, `shaker`, `tamb`, `cow`, `perc`) | `sound "kick snare kick snare"` |
| `velocity` / `vel` | velocity por nota (1–127), amostrada no onset | `# velocity "100 80"` |
| `dur` / `sustain` | duração da nota como **fração do ciclo** (`"1/4"` = semínima num compasso 4/4) | `# dur "1/8"` |
| `instrument` / `inst` | insere o instrumento do browser do Live na track do canal (se ainda não existir) | `# instrument "Operator"` |

Exatamente **uma** função estrutural por padrão; a estrutura rítmica vem dela
(semântica do Tidal: "structure comes from the left").

## Mini-notation

| Sintaxe | Significado | Mapeamento no Live |
|---|---|---|
| `a b c` | divide o ciclo igualmente | posições no clip |
| `~` | silêncio | espaço sem nota |
| `[a b]` | subdivisão do passo | notas mais curtas |
| `a*2` | repete subdividindo | idem |
| `<a b>` | alternância por ciclo | o **loop do clip expande** para LCM de ciclos (cap: 16 compassos) |
| `a?` | degrade 50% (`a??` = 25%…) | **`probability` nativa da nota** — o Live re-sorteia a cada volta do loop, em tempo real |
| `1/4` | fração numérica | valor 0.25 (útil em `dur`) |

## Semântica de execução

1 ciclo = 1 compasso 4/4 (4 beats). Avaliar `dN $ …`:

1. localiza/cria a track `Tidal dN`;
2. insere o `instrument` se pedido e ausente;
3. localiza/cria o clip em loop no **slot 1** da track;
4. reescreve as notas e o loop num **único undo step** (`withinTransaction`);
5. se o clip já está tocando, o Live aplica a mudança sem parar o loop.

> **Disparo inicial é manual** (a API 1.0.0 do SDK não dispara clips/cenas).
> Sugestão de fluxo: avalie os padrões, dispare a cena 1 uma vez e siga
> codificando — cada avaliação troca o conteúdo ao vivo.

## Erros

Erros de parsing apontam linha/coluna e mostram a linha com um caret:

```
erro de sintaxe: esperava um número inteiro após '*' (linha 1, coluna 16)
d1 $ sound "hh*x"
               ^
```
