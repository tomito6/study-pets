# O pomodoro de cada sessão (1A)

2026-11-29. Pedido do Tomi: "permitir o usuário ter pomodoros com horários diferentes em um
dia — tipo sessões com tipos de pomodoro diferentes". Dos esboços de
`prototypes/semana-e-ritmos.html` ele escolheu **"1A, depois 2A"**: primeiro cada sessão com o
ritmo dela, depois o editor da semana. Este é o primeiro PR. Pediu também que fosse feito em
cima da branch `design/configuracoes-ritmo` (o redesenho das Configurações que ele aprovou),
que foi mesclada antes de começar.

## A decisão

**O ritmo é um campo da janela**: `StudyWindow.rhythm?: { pomo, shortBreak, longBreak }`.
Ausente = a janela segue a config, como toda janela sempre seguiu.

Descartados (estão nos esboços): tipos de pomodoro com nome (1B — uma camada a mais pra
pessoa aprender, quando o que ela quer é "a tarde em 25") e ritmo no grupo (1C — grupo é
anotação e nunca entra no gerador; mudar isso mexe num princípio).

## O gerador

Uma linha: `const base = win.live ?? win.rhythm ?? cfg`. A corrida é fato e vence.

A pergunta difícil era a troca do meio do dia (`rhythmChanges`): ela vale "do próximo bloco
em diante", e sem cuidado uma troca às 10h atravessaria o almoço e apagaria a tarde de 50 que
a pessoa montou. Regra: **uma janela com ritmo próprio só ouve as trocas feitas dentro dela**
(`changeAt(cur, chao)`, com o chão no início da janela). O ritmo do dia inteiro também não a
alcança.

Medido antes de entrar, como manda o CLAUDE.md: o gerador novo contra o anterior em
janelas × ritmos × eventos × pausas, sem o campo — byte a byte igual. A varredura ficou como
teste (`tests/windowRhythm.test.ts`, "sem o campo — ou com ele igual ao da config").

## Onde a pessoa mexe

Só com duas sessões ou mais: com uma, o card do ritmo já é o ritmo dela.

- **Configurações** (o design novo): o card grande "Ritmo Pomodoro" é o padrão. Cada sessão
  ganha uma linha com os três números embaixo do horário — apagada enquanto segue o card,
  cheia com um ↺ quando tem um ritmo próprio. Salvar apaga o ritmo igual ao card.
- **Estrutura do dia**: as mesmas linhas, valendo só praquele dia, no lugar do bloco "Ritmo do
  pomodoro".

Sessão nova nasce com o ritmo da anterior.

## Salvar no modal do dia (o que já passou nunca muda)

- Dia que não começou: cada sessão guarda um ritmo só onde difere da rotina; `dayRhythms` sai;
  tudo igual à rotina = o override some.
- Hoje com fato: sessão terminada fica trancada; a em andamento muda do próximo bloco em
  diante (uma entrada com `from` no corte); as de depois mudam inteiras.
- Todas as linhas destrancadas iguais e nenhuma com ritmo próprio: o caminho antigo
  (`dayRhythms`), porque o modo ao vivo e o "Estudar agora" leem o ritmo do dia.

## Fora deste PR

- "Janela" → "sessão" nos textos (36 frases e testes que as afirmam) — junto com a 2A.
- O editor da semana (2A).

## Bordas aceitas

- À noite, com todas as sessões já terminadas, o modal com duas sessões não deixa mudar o
  ritmo do dia (não há o que mudar: tudo já aconteceu).
- "Restaurar rotina" num dia com fato e ritmos próprios pode deixar um override (o "· editado"
  continua), porque o que passou fica como foi.

## Depois do primeiro teste do Tomi (mesmo dia)

Ele gostou e trouxe dois ajustes.

- **"A cor do treco de configurações tá branca e não tá mais café da manhã."** O design novo
  trazia uma paleta própria (um branco frio, linha esverdeada) em `settings-page.css`. Agora
  aquelas variáveis são só nomes curtos pros tokens do tema (`--paper` = `--bg2`, `--line` =
  `--border`, `--green` = `--accent`…), e `--bg`/`--muted`/`--field` não são redefinidos: a
  página é creme no Café de casa e azul-noite no Loft, como o resto do app. As cores da
  ilustração (os livros, o vaso) ficaram: são desenho, como um sprite.
- **"Com cada sessão num horário diferente, a gente perde a função de encaixar direitinho os
  horários."** O Encaixar do card só variava o ritmo padrão, então uma sessão com ritmo próprio
  não tinha como fechar redonda. Cada sessão ganhou o 🎯 dela, que abre o mesmo Encaixar só
  pra ela e preenche os números dela. Isso também respondeu a pergunta do "encaixar o dia".
