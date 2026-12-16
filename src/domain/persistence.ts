// Formato do documento salvo em `users/{uid}` e a ponte entre ele e o estado do app.
//
// Duas funções puras:
// - `hydrateUserDoc`: documento cru (possivelmente antigo, com campos faltando) → estado.
//   É a função explícita de migração: tudo que o Firestore já tem precisa passar por aqui.
// - `serializeState`: estado → documento pra salvar.
//
// `SCHEMA_VERSION` é gravado no doc. Docs sem o campo são v0 — o formato de antes
// da migração pro Vite; v1 tinha pets por espécie (`owned: ['cat']`, `xp: {cat: 120}`,
// `skills.owl`); v2 tem pets como instâncias, com nome, caminho e skill próprios;
// v3 tirou o almoço da config (`lunch`/`lunchDur`/`hasLunch` + `lunchOverrides`) —
// virou uma série diária de evento sem XP, convertida na leitura; v4 tirou a lista
// de sites de dentro do hardcore (`config.hardcore.{mode,sites}`) e a pôs em
// `config.siteBlock`, que vale com ou sem hardcore; v5 passou as pausas do timer de
// minutos pra SEGUNDOS (`pauses[dia][].mins` → `.secs`), porque um registro por toque,
// cada um arredondado pra cima sozinho, transformava dez toques em sete segundos em dez
// minutos de dia empurrado — `normalizePauses` lê `mins` como `secs: mins * 60`, o que
// devolve o mesmo plano minuto a minuto (420 planos comparados, nenhum diferente).
// Todos são lidos.

import { parseSafetyNet } from './backup';
import type { SafetyNet } from './backup';
import { DEFAULT_AVATAR, normalizeAvatar } from './avatar';
import type { AvatarConfig } from './avatar';
import { DEFAULT_CFG, migrateConfig } from './config';
import { normalizeConfigHistory, normalizeStudyWindows, normalizeWeekWindows } from './configHistory';
import type { ConfigHistory } from './configHistory';
import type { WindowOverrides } from './dayWindows';
import { normalizeDayModeDefault, normalizeDayModes } from './dayMode';
import type { DayModeDefault, DayModes } from './dayMode';
import { normalizeDayRhythms, normalizeWindowRhythm } from './dayRhythm';
import type { DayRhythms } from './dayRhythm';
import { LUNCH_SERIES_ID, migrateLunch } from './eventPresets';
import type { LegacyLunch } from './eventPresets';
import { DEFAULT_GROUP_NAME } from './groups';
import { normalizeHardcoreConfig, normalizePenalties } from './hardcore';
import { normalizeNotifications } from './notifications';
import { normalizeStreakCheerMark } from './streakCheer';
import type { StreakCheerMark } from './streakCheer';
import type { Notification } from './notifications';
import { normalizeNotes } from './notes';
import type { NotesByDate } from './notes';
import { normalizePauses } from './pauses';
import { migrateSiteBlock } from './siteBlock';
import { legacyPetInstance, normalizePetInstance, petForm } from './pets';
import { normalizeTutorialSeen } from './tutorial';
import type { TutorialSeen } from './tutorial';
import type {
  ChecksByDate,
  DateKey,
  GroupsByDate,
  PausesByDate,
  PenaltiesByDate,
  PetInstance,
  PetInstanceId,
  RecurringEventSeries,
  StudyEvent,
  StudyWindow,
  UserConfig,
} from './types';

export const SCHEMA_VERSION = 5;

export interface PetsState {
  owned: PetInstance[];
  active: PetInstanceId | null;
  /**
   * ms de quando o pet ativo foi equipado. Junto com `skillActivatedAt`, fecha o
   * exploit de equipar no fim do bloco: o bônus só vale pra blocos que começam depois.
   */
  activeSince: number;
  /** Último dia já processado por `applyPendingPetXP`. `null` = ainda não inicializado. */
  xpProcessedUntil: DateKey | null;
}

/** A parte do `state` que vai pro Firestore. Nada de UI aqui. */
export interface PersistedState {
  checks: ChecksByDate;
  events: Record<DateKey, StudyEvent[]>;
  eventSeries: RecurringEventSeries[];
  closedDays: Record<DateKey, boolean>;
  config: UserConfig;
  /**
   * As versões da config que deixaram de valer, com o último dia em que cada uma valeu
   * (ver domain/configHistory.ts). É o que faz mudar o ritmo do pomodoro não reescrever
   * o passado: cada dia é gerado pela config que valia nele. Vazia = a atual sempre valeu.
   */
  configHistory: ConfigHistory;
  pets: PetsState;
  coinsSpent: number;
  /** Grupos de estudo por dia (nome + objetivo num trecho). */
  groups: GroupsByDate;
  /**
   * Uma frase sua presa a um bloco só, por dia e por horário ("lavar roupa" na pausa longa).
   * Anotação por horário, como checks e grupos — nunca entra no gerador (ver domain/notes.ts).
   */
  notes: NotesByDate;
  /** Janelas de estudo só de um dia; lista vazia = dia livre (ver domain/dayWindows.ts). */
  windowOverrides: WindowOverrides;
  /**
   * De que jeito cada dia nasce: pela rotina (o padrão, e a ausência) ou ao vivo. Só os
   * dias em que a pessoa escolheu explicitamente entram aqui — ver domain/dayMode.ts.
   */
  dayModes: DayModes;
  /**
   * O padrão de quem já decidiu: "prefiro o modo ao vivo, e vale pros meus dias".
   *
   * Fica FORA de `config` de propósito. `normalizeConfig` (`domain/settings.ts`) monta um
   * objeto novo campo a campo, então um campo novo lá some no primeiro Salvar das
   * Configurações — em silêncio. É o mesmo motivo pelo qual o avatar mora fora.
   *
   * E carrega `since`, que é o que impede o desastre: sem ele a leitura só poderia ser
   * retroativa, todo dia passado sem janela editada viraria "ao vivo sem corrida", e XP
   * total, nível, moedas, sequência, melhor dia e o heatmap inteiro sumiriam da tela num
   * clique. `null` = nunca decidiu, e o app segue na rotina.
   */
  dayModeDefault: DayModeDefault | null;
  /**
   * O ritmo do pomodoro só de um dia (ver domain/dayRhythm.ts): o do dia inteiro, e as
   * trocas do meio do dia. Mapa próprio, como `dayModes`, e não um campo do
   * `windowOverrides`: um override de janelas tira o sábado da folga e some a cada corrida
   * do modo ao vivo — o ritmo do dia não é nem uma coisa nem outra.
   */
  dayRhythms: DayRhythms;
  /** Áreas cujo tour contextual já foi visto. Cancelar sessão NÃO zera — quem cancelou já conhece o app. */
  tutorialSeen: TutorialSeen;
  /**
   * O estado de antes de "Apagar todo o histórico", guardado por 30 dias pra dar
   * marcha a ré. Fica no próprio documento: quando o histórico é apagado, o que
   * sobra no doc é praticamente só esta cópia, então o tamanho não dobra. `null`
   * quando não há nada a desfazer. NÃO existe rede para apagar a CONTA — ver
   * domain/backup.ts.
   */
  safetyNet: SafetyNet | null;
  /**
   * A pessoa declarou ter a idade mínima ao criar a conta. Guarda só o `true`, nunca a
   * idade nem a data de nascimento — é o registro de que a pergunta foi feita e respondida,
   * que é o que o art. 8 do GDPR (16 anos, na escolha alemã) pede de um serviço deste porte.
   * `false` num documento antigo quer dizer "nunca foi perguntado", e é a verdade.
   */
  ageConfirmed: boolean;
  /** Desistências no modo hardcore, por dia (ver domain/hardcore.ts). */
  penalties: PenaltiesByDate;
  /** Pausas do timer por dia: o bloco que contém cada uma fica mais longo e o resto do dia desliza (ver domain/pauses.ts). */
  pauses: PausesByDate;
  /**
   * O que aconteceu enquanto você não estava olhando (ver domain/notifications.ts).
   * Persistido de propósito: o `read` precisa sobreviver ao reload, senão o selo do
   * sininho voltaria a acender a cada abertura do app — e o ganho de um dia que
   * fechou com o app desligado só existe aqui.
   */
  notifications: Notification[];
  /**
   * A última sequência já comemorada pelo pop-up (ver domain/streakCheer.ts). É o que
   * faz o parabéns sair UMA vez por aumento: sem ela, desmarcar e remarcar o bloco que
   * bateu a meta repetiria a festa — e no documento, não no aparelho, porque o mesmo
   * dia pode ser marcado no celular e no laptop. `null` = nunca comemorou.
   */
  streakCheered: StreakCheerMark | null;
  /**
   * A aparência do personagem (tom de pele, cor e penteado do cabelo). Fica fora
   * de `config` de propósito: é identidade, não regra do dia — "Cancelar sessão"
   * não mexe nela. Ver `domain/avatar.ts`.
   */
  avatar: AvatarConfig;
}

/**
 * Carimbo de quem escreveu o documento por último. `writer` identifica uma carga
 * da página (não o usuário): o snapshot que volta com o nosso próprio `writer` é
 * eco da nossa escrita. `writtenAt` é o relógio de quem escreveu — só serve pra
 * reconhecer a MESMA emissão de novo, nunca pra ordenar entre dispositivos.
 */
export interface DocMeta {
  writer: string;
  writtenAt: number;
}

/** O documento como é escrito. */
export interface UserDoc extends PersistedState {
  schemaVersion: number;
  meta?: DocMeta;
}

/** O carimbo de um documento cru, se ele tem um válido. */
export function readDocMeta(raw: unknown): DocMeta | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const meta = (raw as { meta?: unknown }).meta;
  if (!meta || typeof meta !== 'object' || Array.isArray(meta)) return null;
  const { writer, writtenAt } = meta as { writer?: unknown; writtenAt?: unknown };
  return typeof writer === 'string' && writer && typeof writtenAt === 'number' && Number.isFinite(writtenAt)
    ? { writer, writtenAt }
    : null;
}

export const emptyPets = (): PetsState => ({ owned: [], active: null, activeSince: 0, xpProcessedUntil: null });

/** Estado de uma conta nova (documento inexistente). */
export function emptyPersistedState(): PersistedState {
  return {
    checks: {},
    events: {},
    eventSeries: [],
    closedDays: {},
    config: { ...DEFAULT_CFG },
    configHistory: [],
    pets: emptyPets(),
    coinsSpent: 0,
    groups: {},
    notes: {},
    windowOverrides: {},
    dayModes: {},
    dayModeDefault: null,
    dayRhythms: {},
    tutorialSeen: {},
    safetyNet: null,
    ageConfirmed: false,
    penalties: {},
    pauses: {},
    notifications: [],
    streakCheered: null,
    avatar: { ...DEFAULT_AVATAR },
  };
}

type Raw = Record<string, unknown>;

const isObj = (v: unknown): v is Raw => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (v: unknown, fallback = 0): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);

/** Instância salva no formato v2, com defaults pra qualquer campo que falte, já no catálogo atual. */
function hydratePetInstance(raw: Raw): PetInstance {
  const pet = normalizePetInstance({
    id: raw.id as string,
    species: raw.species as string,
    name: str(raw.name) ?? '',
    xp: num(raw.xp),
    path: str(raw.path),
    stage: Math.max(0, Math.floor(num(raw.stage))),
    skill: str(raw.skill),
    skillActivatedAt: num(raw.skillActivatedAt),
    adoptedAt: num(raw.adoptedAt),
  });
  return pet.name ? pet : { ...pet, name: petForm(pet).name };
}

/** `pets` em qualquer formato que já existiu → instâncias. */
function hydratePets(d: Raw): PetsState {
  const pets = isObj(d.pets) ? d.pets : {};
  // v0/v1: XP por espécie e a skill da coruja moravam fora da instância.
  const legacyXp = isObj(pets.xp) ? pets.xp : {};
  const legacySkills = isObj(d.skills) ? d.skills : null;

  const owned: PetInstance[] = [];
  if (Array.isArray(pets.owned)) {
    for (const raw of pets.owned) {
      if (typeof raw === 'string') {
        const skill = raw === 'owl' && legacySkills ? str(legacySkills.owl) : null;
        owned.push(legacyPetInstance(raw, num(legacyXp[raw]), skill, skill && legacySkills ? num(legacySkills.activatedAt) : 0));
      } else if (isObj(raw) && typeof raw.id === 'string' && typeof raw.species === 'string') {
        owned.push(hydratePetInstance(raw));
      }
    }
  }

  const active = str(pets.active);
  return {
    owned,
    active: active && owned.some((p) => p.id === active) ? active : null,
    activeSince: num(pets.activeSince),
    xpProcessedUntil: typeof pets.xpProcessedUntil === 'string' ? pets.xpProcessedUntil : null,
  };
}

/** Grupos: só entradas com id/start/end de verdade; nome e objetivo ganham default. */
function hydrateGroups(raw: unknown): GroupsByDate {
  if (!isObj(raw)) return {};
  const out: GroupsByDate = {};
  for (const [day, list] of Object.entries(raw)) {
    if (!Array.isArray(list)) continue;
    const groups = list.filter(isObj).flatMap((g) =>
      typeof g.id === 'string' && typeof g.start === 'string' && typeof g.end === 'string'
        ? [{
            id: g.id,
            start: g.start,
            end: g.end,
            name: typeof g.name === 'string' && g.name.trim() ? g.name : DEFAULT_GROUP_NAME,
            goal: typeof g.goal === 'string' ? g.goal : '',
          }]
        : [],
    );
    if (groups.length > 0) out[day] = groups;
  }
  return out;
}

/**
 * O ritmo próprio das janelas da rotina (`StudyWindow.rhythm`, 2026-11-29) passa pela mesma
 * régua do resto: três inteiros de 1 a 600, ou some. O resto da janela fica como o
 * `migrateConfig` deixou — config antiga não tem o campo, e sai exatamente igual.
 */
function withWindowRhythms<T extends { studyWindows: StudyWindow[] }>(cfg: T): T {
  return {
    ...cfg,
    studyWindows: cfg.studyWindows.map((w) => {
      if (!isObj(w) || !('rhythm' in w)) return w;
      const { rhythm, ...resto } = w;
      const r = normalizeWindowRhythm(rhythm);
      return r ? { ...resto, rhythm: r } : resto;
    }),
  };
}

/**
 * As sessões de cada dia da semana (`config.weekWindows`, 2026-11-29) lidas pela mesma régua das
 * janelas da rotina. Doc sem o campo (todo doc de antes da semana) sai sem a chave — e a semana
 * dele continua sendo sete cópias do mesmo dia.
 */
function withWeekWindows(cfg: UserConfig, raw: unknown): UserConfig {
  const { weekWindows: _cru, ...resto } = cfg;
  const ww = normalizeWeekWindows(raw);
  return ww ? { ...resto, weekWindows: ww } : resto;
}

/** Janelas por dia: só entradas com `studyWindows` em lista; janela sem start/end de texto cai fora. */
function hydrateWindowOverrides(raw: unknown): WindowOverrides {
  if (!isObj(raw)) return {};
  const out: WindowOverrides = {};
  for (const [day, v] of Object.entries(raw)) {
    if (!isObj(v) || !Array.isArray(v.studyWindows)) continue;
    // A leitura da janela (com o `live` da corrida, que não pode cair no caminho) é a mesma
    // da história da config — ver `normalizeStudyWindows` em configHistory.ts.
    out[day] = { studyWindows: normalizeStudyWindows(v.studyWindows) };
  }
  return out;
}

/**
 * Lê um documento cru com tolerância a tudo que já existiu no Firestore: campos
 * ausentes, config sem `studyWindows`, checks como `true`, pets por espécie, etc.
 */
export function hydrateUserDoc(raw: unknown): PersistedState {
  const d: Raw = isObj(raw) ? raw : {};
  const rawCfg = isObj(d.config) ? d.config : {};
  const events: Record<DateKey, StudyEvent[]> = isObj(d.events) ? { ...(d.events as Record<DateKey, StudyEvent[]>) } : {};
  const eventSeries: RecurringEventSeries[] = Array.isArray(d.eventSeries) ? [...(d.eventSeries as RecurringEventSeries[])] : [];

  // v0–v2: o almoço morava na config (com ajustes por dia em `lunchOverrides`). Vira uma série
  // diária sem XP — sem âncora, pra cobrir os dias já passados — mais um avulso em cada dia
  // editado. Só pra doc que tem config de verdade: `{}` continua sendo conta nova.
  if (num(d.schemaVersion) < 3 && isObj(d.config) && !eventSeries.some((s) => s.id === LUNCH_SERIES_ID)) {
    const m = migrateLunch({
      hasLunch: rawCfg.hasLunch !== false, // o default antigo era almoçar
      lunch: str(rawCfg.lunch) ?? '13:00',
      lunchDur: num(rawCfg.lunchDur, 60),
      overrides: isObj(d.lunchOverrides) ? (d.lunchOverrides as LegacyLunch['overrides']) : {},
    });
    if (m.series) eventSeries.push(m.series);
    for (const [day, evs] of Object.entries(m.events)) events[day] = [...(events[day] ?? []), ...evs];
  }

  return {
    checks: (d.checks as ChecksByDate) || {},
    events,
    eventSeries,
    // Migra ANTES de aplicar os defaults: se o doc antigo só tem start/end, a janela
    // nasce deles. (O código original fazia ao contrário e a janela padrão 09–18
    // engolia os horários reais do usuário — corrigido na Fase 4.)
    // `hardcore` sempre normalizado: doc de antes do modo (sem o campo) fica desligado.
    // `siteBlock` vem do próprio campo (v4) ou da lista que morava no hardcore (v0–v3).
    config: withWeekWindows(
      {
        ...DEFAULT_CFG,
        ...withWindowRhythms(migrateConfig(rawCfg)),
        hardcore: normalizeHardcoreConfig(rawCfg.hardcore),
        siteBlock: migrateSiteBlock(rawCfg.siteBlock, rawCfg.hardcore),
      } as UserConfig,
      rawCfg.weekWindows,
    ),
    // Doc de antes da história: vazia — a config atual sempre valeu, que é o que era verdade.
    configHistory: normalizeConfigHistory(d.configHistory),
    pets: hydratePets(d),
    closedDays: isObj(d.closedDays) ? (d.closedDays as Record<DateKey, boolean>) : {},
    coinsSpent: typeof d.coinsSpent === 'number' ? d.coinsSpent : 0,
    groups: hydrateGroups(d.groups),
    notes: normalizeNotes(d.notes), // doc de antes das notas: nenhuma
    windowOverrides: hydrateWindowOverrides(d.windowOverrides),
    dayModes: normalizeDayModes(d.dayModes),
    dayModeDefault: normalizeDayModeDefault(d.dayModeDefault),
    // Doc de antes do ritmo por dia: nenhum — todo dia segue a rotina, que é o que era verdade.
    dayRhythms: normalizeDayRhythms(d.dayRhythms),
    // Doc de antes do tour: vazio, então a conta que já existe também vê o tour uma vez.
    tutorialSeen: normalizeTutorialSeen(d.tutorialSeen),
    // Só a forma; o prazo de 30 dias é conferido em application/backup.ts, que tem o relógio.
    safetyNet: parseSafetyNet(d.safetyNet),
    // Documento anterior à pergunta: false, que é literalmente "não declarou".
    ageConfirmed: d.ageConfirmed === true,
    avatar: normalizeAvatar(d.avatar),
    penalties: normalizePenalties(d.penalties),
    // Doc de antes de pausar existir: sem pausa nenhuma.
    pauses: normalizePauses(d.pauses),
    // Doc de antes do sininho: nenhuma notificação (nada é reconstruído pra trás —
    // o painel começa vazio e vai enchendo com o que acontecer daqui em diante).
    notifications: normalizeNotifications(d.notifications),
    // Doc de antes do pop-up da sequência: nunca comemorou — o próximo aumento comemora.
    streakCheered: normalizeStreakCheerMark(d.streakCheered),
  };
}

/** Monta o documento a salvar. Só o formato atual — a leitura é que tolera os antigos. */
export function serializeState(s: PersistedState): UserDoc {
  const pets = s.pets || emptyPets();
  return {
    schemaVersion: SCHEMA_VERSION,
    checks: s.checks,
    events: s.events,
    eventSeries: s.eventSeries || [],
    closedDays: s.closedDays || {},
    config: s.config,
    configHistory: s.configHistory || [],
    pets: {
      owned: pets.owned || [],
      active: pets.active || null,
      activeSince: pets.activeSince || 0,
      xpProcessedUntil: pets.xpProcessedUntil ?? null,
    },
    coinsSpent: s.coinsSpent || 0,
    groups: s.groups || {},
    notes: s.notes || {},
    windowOverrides: s.windowOverrides || {},
    dayModes: s.dayModes || {},
    dayModeDefault: s.dayModeDefault ?? null,
    dayRhythms: s.dayRhythms || {},
    tutorialSeen: s.tutorialSeen || {},
    safetyNet: s.safetyNet ?? null,
    ageConfirmed: s.ageConfirmed === true,
    avatar: normalizeAvatar(s.avatar),
    penalties: s.penalties || {},
    pauses: s.pauses || {},
    notifications: s.notifications || [],
    streakCheered: s.streakCheered ?? null,
  };
}
