// Tipos do domínio do Study Pets.
// Estes tipos descrevem os dados como eles existem hoje no Firestore — inclusive
// os formatos antigos que ainda precisam carregar. Nada aqui conhece DOM, React,
// Firebase ou estado global.

/** Horário no formato "HH:MM" (relógio local do usuário). */
export type TimeString = string;

/** Dia no formato "YYYY-MM-DD" (data local, nunca UTC). */
export type DateKey = string;

export type PetId = string;

/**
 * O ritmo com que uma corrida do modo ao vivo de fato rodou, congelado no fato.
 *
 * Mora na JANELA e não na config por uma razão medida: o app regenera o dia inteiro a
 * cada leitura e a chave do check é o horário. Com o ritmo na config, trocar 25·5·15
 * por 50·10·20 às 14h deformaria a manhã e deixaria os checks dela órfãos — o XP
 * evaporaria em silêncio. Com o ritmo na janela, mudar o pomodoro em dezembro não
 * mexe em setembro.
 */
export interface LiveRhythm {
  pomo: number;
  shortBreak: number;
  longBreak: number;
}

/**
 * O ritmo carimbado numa janela que já é FATO (`StudyWindow.live`).
 *
 * `whole` (2026-11-26): a janela de rotina que rodou até o fim que a rotina deu a ela. É
 * fato como uma corrida — ninguém a devolve pra rotina, e o ritmo dela não muda mais —,
 * mas o gerador a trata como janela de ROTINA, porque foi assim que ela aconteceu. Sem a
 * marca, carimbar como corrida uma janela inteira ligava os desligamentos da corrida no
 * rabo dela: no dia padrão sem refeição o mini-estudo das 17:40 virava pausa longa, e um
 * check de 40 XP passava a valer 20 depois de um "■ Parar por aqui" às 21h.
 */
export interface RunRhythm extends LiveRhythm {
  whole?: true;
}

/** Janela de estudo: um intervalo do dia em que o app gera pomodoros. */
export interface StudyWindow {
  start: TimeString;
  end: TimeString;
  /**
   * Presente = esta janela é uma **corrida que aconteceu** (modo ao vivo), não uma
   * faixa reservada pela rotina. O gerador para de "preencher a janela bonito" dentro
   * dela: a sobra vira estudo da duração real em vez de mini ou de esticar o anterior,
   * a pausa do pomodoro é emitida sempre que couber, e a pausa final não é descartada
   * — parar no meio de uma pausa é um fato.
   *
   * Ausente = tudo como sempre foi. Nenhum dia que já existe tem a marca, então dia de
   * rotina sai byte a byte igual — e isso é teste, não promessa.
   */
  live?: RunRhythm;
  /**
   * O pomodoro PRÓPRIO desta janela (2026-11-29, pedido do Tomi: "sessões com tipos de
   * pomodoro diferentes" — manhã de 50, tarde de 25). Ausente = a janela segue o ritmo da
   * config, como toda janela sempre seguiu.
   *
   * Uma janela com ritmo próprio decide o ritmo dela sozinha: nem o ritmo do dia inteiro
   * (`dayRhythms`) nem uma troca feita ANTES de ela começar (`RhythmChange`) a alcançam — só
   * uma troca feita dentro dela. Sem isso, "daqui pra frente 50" às 10h na manhã atravessaria
   * o almoço e passaria por cima da tarde de 25 que a pessoa montou.
   *
   * Nenhum dia que já existe tem o campo, então todo plano de antes sai byte a byte igual —
   * e isso é teste (tests/windowRhythm.test.ts), não promessa.
   */
  rhythm?: LiveRhythm;
}

/** Config do usuário, como salva em `users/{uid}.config`. */
export interface UserConfig {
  /** Fonte da verdade das janelas de estudo. */
  studyWindows: StudyWindow[];
  /** Derivados da primeira/última janela — mantidos só pra retrocompat. */
  start: TimeString;
  end: TimeString;
  pomo: number;
  shortBreak: number;
  longBreak: number;
  periodStart: DateKey | null;
  periodEnd: DateKey | null;
  skipWeekends: boolean;
  /** Minutos de estudo/dia pra contar streak e bônus. */
  dailyStudyMin: number;
  /** Modo hardcore: sair de um estudo no foco custa XP (ver domain/hardcore.ts). */
  hardcore: HardcoreConfig;
  /** Bloqueio de sites durante o estudo — independente do hardcore (ver domain/siteBlock.ts). */
  siteBlock: SiteBlockConfig;
  /**
   * As sessões de cada dia da semana (2026-11-29, a 2A de prototypes/semana-e-ritmos.html).
   * Dia ausente segue `studyWindows`; lista vazia é folga. Ausente o campo = sete dias iguais,
   * que é o que todo documento de antes tem. Ver domain/weekRoutine.ts.
   */
  weekWindows?: WeekWindows;
}

/** Os dias da semana como chave do documento, de segunda a domingo (o `dayIdx` do app). */
export type WeekdayKey = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';

/** As sessões de cada dia da semana que difere do padrão. Lista vazia = folga. */
export type WeekWindows = Partial<Record<WeekdayKey, StudyWindow[]>>;

/**
 * Modo hardcore: só a penalidade. A lista de sites saiu daqui em 2026-09-08 e
 * virou `siteBlock` — bloquear site funciona com ou sem hardcore.
 */
export interface HardcoreConfig {
  enabled: boolean;
}

export type SiteBlockMode = 'blacklist' | 'whitelist';

/** O que o usuário escolheu em Configurações → Geral → Bloqueio de sites. */
export interface SiteBlockConfig {
  enabled: boolean;
  /** `blacklist` = bloquear os sites da lista durante o estudo; `whitelist` = permitir só eles. */
  mode: SiteBlockMode;
  /** Domínios normalizados ("youtube.com"). Só a extensão do navegador aplica. */
  sites: string[];
}

/**
 * O que `generateBlocks` realmente lê da config. `studyWindows` é opcional porque
 * configs antigas (pré-migração) só tinham `start`/`end`.
 */
export interface PlannerConfig {
  studyWindows?: StudyWindow[];
  start: TimeString;
  end: TimeString;
  pomo: number;
  shortBreak: number;
  longBreak: number;
  /**
   * O ritmo mudou no MEIO deste dia (ver domain/dayRhythm.ts). Nunca mora na config
   * salva: quem monta é `configAtDay`, a partir do ritmo próprio do dia. Ausente = o
   * gerador sai byte a byte igual ao de sempre.
   */
  rhythmChanges?: RhythmChange[];
}

/**
 * "Às 14:00 o ritmo passa a ser 50 · 10 · 20": vale pro primeiro bloco que COMEÇA em
 * `at` ou depois. O que começou antes — inclusive o bloco em andamento, e a sobra colada
 * nele — fica exatamente como estava.
 */
export interface RhythmChange extends LiveRhythm {
  at: TimeString;
}

/** `almoco` deixou de existir em 2026-09-06: a refeição é um evento sem XP, tipo `intervalo`. */
export type BlockType = 'estudo' | 'pausa' | 'event' | 'intervalo';

/** Um bloco do plano do dia. Gerado, nunca persistido. */
export interface StudyBlock {
  time: TimeString;
  endTime: TimeString;
  name: string;
  type: BlockType;
  xp: number;
  /** Índice da sessão colorida. Ausente em intervalo. */
  cycle?: number | undefined;
  /** Estudo menor que um pomo, encaixado num gap. */
  mini?: boolean;
  /**
   * O bloco nasceu dentro de uma janela de **corrida** (ver `StudyWindow.live`): ele é
   * registro do que aconteceu, não uma faixa que o plano reservou. Gerado, nunca salvo.
   *
   * Só em **estudo**: quem lê isto é a regra da skill Ponto final, e nenhuma skill vale
   * pra pausa. Marcar a pausa também seria simétrico e não serviria a ninguém.
   */
  live?: boolean;
  /**
   * Minutos em que o timer ficou pausado dentro deste bloco (ver `PauseRecord`). O
   * `endTime` já inclui esse tempo: um pomo de 25 min com 7 de pausa vai de 09:00
   * a 09:32. A duração que vale (XP, moedas, meta) é `blockMins`, que desconta isto.
   */
  paused?: number;
  /** Presente quando o bloco veio de uma série recorrente. */
  _seriesId?: string;
}

/**
 * Uma pausa do timer que acabou, salva em `users/{uid}.pauses[dia]`: o minuto do
 * relógio em que começou e quanto durou. O gerador estica o bloco que contém `at`
 * e empurra o resto do dia; eventos e o fim da janela continuam fixos. Só `at` e
 * `secs`: o bloco que a contém sai do próprio plano, sem chave que envelheça.
 */
export interface PauseRecord {
  at: TimeString;
  /**
   * Quanto durou, em **segundos** (inteiro, mínimo 1). Era em minutos arredondados pra
   * cima até 2026-09-13, e cada registro arredondava sozinho: pausar e retomar 10 vezes
   * em 7 segundos empurrava o dia em 10 minutos. O plano continua andando em minutos
   * cheios (é a régua dele), mas quem arredonda é o gerador, **uma vez, sobre a soma**
   * dos segundos que caem dentro do bloco. Doc antigo (`mins`) entra como `mins * 60`,
   * o que reproduz o plano de antes minuto a minuto.
   */
  secs: number;
}

/** Pausas por dia, em ordem de `at`. */
export type PausesByDate = Record<DateKey, PauseRecord[]>;

/** Compromisso do usuário — avulso ou expandido de uma série. */
export interface StudyEvent {
  name: string;
  start: TimeString;
  end: TimeString;
  /** `false` = só bloqueia o tempo (tipo 'intervalo'). Ausente = true (retrocompat). */
  countsAsStudy?: boolean;
  /**
   * De onde veio, quando não foi digitado aqui: `ics:<UID>` pra evento importado
   * de calendário. É o que deixa reimportar o mesmo arquivo substituir em vez de
   * duplicar. Ausente = é do usuário, e nenhuma importação encosta nele.
   */
  externalId?: string;
  _seriesId?: string;
}

export type RecurrenceFreq = 'weekly' | 'biweekly' | 'monthly';

/** Série recorrente de eventos, salva em `users/{uid}.eventSeries`. */
export interface RecurringEventSeries {
  id: string;
  name: string;
  start: TimeString;
  end: TimeString;
  /** Dias da semana no formato de `Date.getDay()` — 0 = domingo. */
  weekdays: number[];
  freq: RecurrenceFreq;
  anchor?: DateKey;
  until?: DateKey | null;
  exceptions?: DateKey[];
  countsAsStudy?: boolean;
  /** Origem externa — ver `StudyEvent.externalId`. */
  externalId?: string;
}

/**
 * Registro de um bloco marcado. `true` é o formato antigo (sem pet, sem bônus) e
 * ainda existe em dados salvos — por isso continua no tipo.
 */
export type CheckRecord = { pet: PetId | null; bonus?: number } | true;

/** Checks por dia e por horário do bloco. */
export type ChecksByDate = Record<DateKey, Record<TimeString, CheckRecord>>;

/**
 * Grupo de estudo: nome e objetivo sobre um trecho do dia, salvo em `users/{uid}.groups`.
 * É anotação por horário — nunca entra no gerador de blocos (ver `domain/groups.ts`).
 */
export interface StudyGroup {
  id: string;
  start: TimeString;
  end: TimeString;
  name: string;
  /** Texto livre; vazio = sem objetivo. */
  goal: string;
}

/** Grupos por dia. */
export type GroupsByDate = Record<DateKey, StudyGroup[]>;

/**
 * Uma desistência no modo hardcore, salva em `users/{uid}.penalties`. É o único
 * XP negativo do app: entra no total na hora (não espera o dia fechar). `xp` e
 * `petXp` são o que de fato saiu — limitados ao saldo que havia.
 */
export interface PenaltyRecord {
  time: TimeString;
  endTime: TimeString;
  /** Nome do bloco sem emoji ("Estudo 3"). */
  name: string;
  xp: number;
  /** Pet equipado na hora (instância), ou null. */
  pet: PetInstanceId | null;
  petXp: number;
  /** ms de quando aconteceu. */
  at: number;
  /** `quit` = "Desistir" no foco; `abandon` = o app foi fechado e o bloco acabou sem ele. */
  reason: 'quit' | 'abandon';
}

/** Desistências por dia. Um bloco com registro aqui está abandonado: sem check, e não pode ser marcado. */
export type PenaltiesByDate = Record<DateKey, PenaltyRecord[]>;

/** Forma de um pet: o que aparece na tela (sprite) e quais skills ela pode ter. */
export type FormId = string;
export type SkillId = string;
/** Id de um pet adotado (instância). Legado: igual ao id da espécie ("cat"). */
export type PetInstanceId = string;

export interface PetForm {
  id: FormId;
  /** Nome da forma em pt-BR ("Cachorro", "Lobo"). */
  name: string;
  /** Fallback visual quando o sprite não carrega. */
  emoji: string;
  frames: number;
  sprite: (frame: number) => string;
  /** Skills que um pet nesta forma pode ativar. */
  skills: SkillId[];
}

export interface EvolutionStage {
  /** Nível do pet em que este estágio fica disponível. */
  level: number;
  form: FormId;
}

/** Um caminho de evolução: a escolha que o usuário faz, e os estágios que vêm dela. */
export interface EvolutionPath {
  id: string;
  name: string;
  desc: string;
  /** Em ordem crescente de nível. */
  stages: EvolutionStage[];
}

/** Uma espécie: o que a loja vende. */
export interface PetSpecies {
  id: PetId;
  price: number;
  /** Forma com que o pet nasce. */
  form: FormId;
  /** Vazio = essa espécie não evolui (ainda). */
  paths: EvolutionPath[];
  /** Sugestões de nome, sorteadas ao adotar. */
  names: string[];
}

/**
 * Um pet adotado. É a instância que tem nome, XP e caminho — a espécie é só o
 * catálogo. Dá pra ter dois cachorros: cada um é uma instância.
 */
export interface PetInstance {
  id: PetInstanceId;
  species: PetId;
  name: string;
  /** XP acumulado, creditado quando o dia do check fecha. */
  xp: number;
  /** Caminho de evolução escolhido; `null` = ainda não escolheu. */
  path: string | null;
  /** Quantos estágios do caminho já foram aplicados (0 = forma base). */
  stage: number;
  /** Skill ativa — uma por pet. */
  skill: SkillId | null;
  /** ms da última troca de skill; o bônus só vale pra blocos que começam depois. */
  skillActivatedAt: number;
  /** ms da adoção (0 em pets migrados do formato antigo). */
  adoptedAt: number;
}
