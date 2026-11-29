# Cada dia da semana editável (2A)

2026-11-29, mesma noite da 1A. Pedido do Tomi: "deixar o usuário full editar e controlar os
pomodoros da semana", e depois de testar a 1A: "hm e a brisa de ter cada dia da semana
editável". É a **2A** de `prototypes/semana-e-ritmos.html`, a que ele escolheu ("1A, depois 2A").

## O dado

`config.weekWindows?: { mon?, tue?, wed?, thu?, fri?, sat?, sun? }` — as sessões de cada dia da
semana. Dia **ausente** segue `config.studyWindows`, como todo dia sempre seguiu. Lista **vazia**
é folga. Cada sessão continua podendo ter o pomodoro dela (`StudyWindow.rhythm`, da 1A).

Ausente o campo inteiro = a semana é sete cópias do mesmo dia, que é o que toda conta tem hoje.

Por que um campo novo e não sete configs: tudo que já lê a rotina de um dia passa por
`configAt` (a história da config), e é lá que o dia da semana se resolve — `configAtDay(dia)`
já devolve as sessões daquele dia da semana, então o plano, a prévia do modal, o "Restaurar
rotina", o corte do "Parar por aqui", a Preguiça e o resto pegaram o dia certo sem mudar uma
linha. O gerador não foi tocado.

## A folga

Folga é um dia sem sessão. Vira descanso exatamente como o fim de semana pausado: neutro na
sequência e na meta, e abrir uma sessão naquele dia pelo "🕘 Estrutura do dia" faz dele um dia
bônus. `restDayKind` deixou de perguntar "é fim de semana e o `skipWeekends` está ligado?" e
passou a perguntar "a rotina deste dia da semana é folga?" (`routineRestsOn`).

**O `skipWeekends` fica no documento, e a chave sai da tela.** Ele é global e retroativo (mudar
reescrevia todos os sábados do passado), e a folga da semana não é: ela entra na história da
config como as sessões, então folgar na quarta a partir de hoje não transforma as quartas de
setembro em descanso. Por isso a chave "Pausar nos fins de semana" não foi trocada por uma
migração que zerasse o campo — quem tem ele ligado continua com sábado e domingo de folga (é o
padrão desses dois dias), e o editor mostra isso. Mudar sábado pra dia de estudo grava uma
entrada explícita, de hoje em diante. O onboarding continua perguntando.

## Salvar

O rascunho tem sete listas explícitas (`ConfigDraft.week`). Ao salvar, `normalizeConfig` compacta:
a base (`studyWindows`) é a lista de sessões mais comum entre os dias que estudam, e
`weekWindows` guarda só os dias que diferem do padrão deles (a base, ou a folga num fim de semana
com `skipWeekends`). Sete dias iguais = sem `weekWindows`, igual ao documento de antes.

Mudar a semana é mudança de config: vale de hoje se hoje não tem fato, senão de amanhã, e a
versão anterior vai pra `configHistory` com o `weekWindows` dela. `sameGeneratorConfig` compara
dia a dia, não a representação.

Recusa: um dia com sessões e nenhuma válida (ia virar folga calado), e a semana inteira de folga.

## A tela

Na aba Estrutura da rotina, "Janelas de estudo" e "Pausar nos fins de semana" saem do cartão
"Horários de estudo", e "Como fica a semana" sobe pro lugar deles e passa a ser o editor: no modo
Rotina cada régua é um botão, e o dia tocado abre ali mesmo com as sessões dele (as linhas da 1A,
agora sempre com o pomodoro embaixo — com uma sessão só também, senão um sábado curto não teria
como ter o ritmo dele), "+ Sessão", "🌴 Folga" e "Copiar pra" (os outros seis dias; o que já está
igual aparece marcado). Abre no dia da semana de hoje. "Esta semana" continua só de leitura.

"Como fica o dia" mostra o dia aberto. O 🎯 de cada sessão encaixa no dia dela.

## O que ficou de fora

- Trocar "janela" por "sessão" em todas as frases (36 frases e os testes que as afirmam): as
  frases novas já dizem sessão.
- Mexer direto na Semana do Plano (2C).
