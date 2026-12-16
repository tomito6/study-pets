// Regras da tela de Configurações: normalizar o formulário em config, resumir
// o dia que essa config gera, e o "Encaixar estudo" — tudo puro.

import { DEFAULT_CFG } from './config';
import { normalizeHardcoreConfig } from './hardcore';
import { normalizeSiteBlockConfig, normalizeSites } from './siteBlock';
import { calcActualEnd, generateBlocks } from './planner';
import { blockMins, minsToTime, timeToMins } from './time';
import type { DateKey, PlannerConfig, SiteBlockMode, StudyBlock, StudyEvent, StudyWindow, TimeString, UserConfig, WeekWindows } from './types';
import { compactWeek, routineWeek } from './weekRoutine';

/** O formulário como o usuário digita — números em string pra permitir campo vazio. */
export interface ConfigDraft {
  /**
   * As sessões de cada dia da semana, de segunda a domingo (2026-11-29, a 2A). Sete listas
   * explícitas: lista vazia = folga. Ao salvar, `normalizeConfig` compacta de volta em
   * `studyWindows` (o dia mais comum) + `weekWindows` (só os dias que diferem).
   */
  week: StudyWindow[][];
  pomo: string;
  shortBreak: string;
  longBreak: string;
  periodEnd: string;
  /**
   * Sem chave na tela desde a 2A: é o padrão de sábado e domingo de quem pediu no onboarding
   * (ver domain/weekRoutine.ts). Passa intacto — o editor da semana já mostra a folga.
   */
  skipWeekends: boolean;
  dailyStudyMin: string;
  hardcore: boolean;
  /** Bloqueio de sites: independente do hardcore. */
  siteBlock: boolean;
  siteBlockMode: SiteBlockMode;
  /** A lista de sites como o usuário digita (uma por linha); vira domínios ao salvar. */
  siteBlockSites: string;
}

export function draftFromConfig(cfg: UserConfig): ConfigDraft {
  const hc = normalizeHardcoreConfig(cfg.hardcore);
  const sb = normalizeSiteBlockConfig(cfg.siteBlock);
  const base =
    Array.isArray(cfg.studyWindows) && cfg.studyWindows.length > 0
      ? cfg.studyWindows
      : [{ start: cfg.start || '09:00', end: cfg.end || '18:00' }];
  return {
    week: routineWeek({ studyWindows: base, skipWeekends: cfg.skipWeekends === true, weekWindows: cfg.weekWindows }),
    pomo: String(cfg.pomo),
    shortBreak: String(cfg.shortBreak),
    longBreak: String(cfg.longBreak),
    periodEnd: cfg.periodEnd || '',
    skipWeekends: cfg.skipWeekends === true,
    dailyStudyMin: String(cfg.dailyStudyMin || 60),
    hardcore: hc.enabled,
    siteBlock: sb.enabled,
    siteBlockMode: sb.mode,
    siteBlockSites: sb.sites.join('\n'),
  };
}

/** "↺ Padrão": tudo volta ao default — menos o período, que é fixo por sessão. */
export function defaultDraft(): ConfigDraft {
  return {
    ...draftFromConfig(DEFAULT_CFG),
    periodEnd: '',
  };
}

/** Minutos de uma janela; null se incompleta, <= 0 se o fim vem antes. */
export function windowMinutes(w: StudyWindow): number | null {
  if (!w.start || !w.end) return null;
  return timeToMins(w.end) - timeToMins(w.start);
}

export const isValidWindow = (w: StudyWindow): boolean => (windowMinutes(w) ?? 0) > 0;

/** "1h 30min", "2h", "45min" — como aparece ao lado de cada janela. */
export function formatWindowDuration(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? (m > 0 ? `${h}h ${m}min` : `${h}h`) : `${m}min`;
}

/** "1h30", "2h", "45min", "0min" — como aparece nos tiles do resumo. */
export function formatCompact(mins: number): string {
  if (mins <= 0) return '0min';
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return `${m}min`;
  if (m === 0) return `${h}h`;
  return `${h}h${m}`;
}

/** Duração da janela sugerida, e onde o dia acaba pra ela. */
const NEW_WINDOW_MINS = 180;
const LAST_MINUTE = 23 * 60 + 59;

/**
 * Sugestão pra janela nova: começa onde a última termina, 3h de duração (até 23:59).
 *
 * **Com `now`** (o dia é hoje — 2026-12-15, pedido do Tomi: "será que teria como o bloco
 * novo ter o horário atual?"): começa no primeiro minuto LIVRE a partir de agora, no
 * minuto exato — arredondar pra cima faria a pessoa esperar o primeiro estudo, e é pra
 * estudar agora que ela tocou. Se agora cai dentro de uma janela, começa onde ela acaba
 * (é o mais perto de agora que não sobrepõe); e termina antes da janela seguinte, se
 * houver uma no caminho — 08:00 com 09:00–18:00 vira 08:00–09:00, que o Salvar aceita.
 * Sem minuto livre até 23:59, cai na regra de sempre.
 */
export function nextWindowAfter(windows: StudyWindow[], now: TimeString | null = null): StudyWindow {
  if (now) {
    const ocupadas = windows
      .filter(isValidWindow)
      .map((w) => ({ start: timeToMins(w.start), end: timeToMins(w.end) }))
      .sort((a, b) => a.start - b.start);
    let start = timeToMins(now);
    // Em ordem: uma janela colada na outra empurra o começo de novo.
    for (const w of ocupadas) if (w.start <= start && start < w.end) start = w.end;
    const proxima = ocupadas.find((w) => w.start > start)?.start ?? LAST_MINUTE;
    const end = Math.min(start + NEW_WINDOW_MINS, proxima, LAST_MINUTE);
    if (end > start) return { start: minsToTime(start), end: minsToTime(end) };
  }
  const last = windows[windows.length - 1];
  if (!last || !last.end) return { start: '09:00', end: '12:00' };
  const endMins = Math.min(timeToMins(last.end) + 180, 23 * 60 + 59);
  return {
    start: last.end,
    end: `${String(Math.floor(endMins / 60)).padStart(2, '0')}:${String(endMins % 60).padStart(2, '0')}`,
  };
}

export function sanitizeDailyStudyMin(n: number): number {
  return Math.min(240, Math.max(15, Number.isFinite(n) ? n : 60));
}

/** `start`/`end` derivados das janelas válidas — mantidos no schema só por retrocompat. */
export function deriveStartEnd(windows: StudyWindow[]): { start: TimeString; end: TimeString } {
  const sorted = windows.filter(isValidWindow).sort((a, b) => timeToMins(a.start) - timeToMins(b.start));
  return {
    start: sorted[0]?.start ?? '09:00',
    end: sorted[sorted.length - 1]?.end ?? '18:00',
  };
}

/** O formulário vira config. Campo numérico vazio vira NaN — quem salva decide o que fazer. */
export function normalizeConfig(draft: ConfigDraft, periodStart: DateKey | null): UserConfig {
  const pomo = parseInt(draft.pomo, 10);
  const shortBreak = parseInt(draft.shortBreak, 10);
  const longBreak = parseInt(draft.longBreak, 10);
  // O pomodoro próprio de uma sessão (`StudyWindow.rhythm`) só fica guardado quando é diferente
  // do padrão: igual a ele, a sessão volta a seguir o card do Ritmo Pomodoro — e mudar o card
  // muda junto todas as sessões que não pediram um ritmo seu. (Até a 2A, uma sessão sozinha
  // perdia o ritmo próprio: a linha dele não aparecia. No editor da semana ela aparece sempre —
  // um sábado curto de uma sessão só precisa ter o ritmo dele.)
  const dia = (lista: StudyWindow[]): StudyWindow[] =>
    lista.filter(isValidWindow).map((w) => {
      const { rhythm, ...janela } = w;
      if (!rhythm) return janela;
      return rhythm.pomo === pomo && rhythm.shortBreak === shortBreak && rhythm.longBreak === longBreak ? janela : { ...janela, rhythm: { ...rhythm } };
    });
  const { studyWindows, weekWindows } = compactWeek(draft.week.map(dia), draft.skipWeekends);
  const cfg: UserConfig = {
    ...deriveStartEnd(studyWindows),
    studyWindows,
    pomo,
    shortBreak,
    longBreak,
    periodStart,
    periodEnd: draft.periodEnd || null,
    skipWeekends: draft.skipWeekends,
    dailyStudyMin: sanitizeDailyStudyMin(parseInt(draft.dailyStudyMin, 10)),
    hardcore: { enabled: draft.hardcore === true },
    siteBlock: {
      enabled: draft.siteBlock === true,
      mode: draft.siteBlockMode === 'whitelist' ? 'whitelist' : 'blacklist',
      sites: normalizeSites(draft.siteBlockSites || ''),
    },
  };
  // Só com dia diferente: o Firestore recusa `undefined`, e sete dias iguais = o documento de antes.
  if (weekWindows) cfg.weekWindows = weekWindows;
  return cfg;
}

/** O que impede a semana de ser salva: um dia com sessões e nenhuma válida (ia virar folga calado), ou a semana toda de folga. */
export type WeekProblem = { kind: 'empty-day'; day: number } | { kind: 'all-rest' };

export function weekProblem(week: StudyWindow[][]): WeekProblem | null {
  const dia = week.findIndex((l) => l.length > 0 && !l.some(isValidWindow));
  if (dia >= 0) return { kind: 'empty-day', day: dia };
  if (!week.some((l) => l.some(isValidWindow))) return { kind: 'all-rest' };
  return null;
}

export const hasMissingNumbers = (cfg: PlannerConfig & { weekWindows?: WeekWindows }): boolean =>
  [cfg.pomo, cfg.shortBreak, cfg.longBreak].some((n) => Number.isNaN(n)) ||
  [...(cfg.studyWindows ?? []), ...Object.values(cfg.weekWindows ?? {}).flat()].some(
    (w) => !!w.rhythm && [w.rhythm.pomo, w.rhythm.shortBreak, w.rhythm.longBreak].some((n) => !Number.isInteger(n) || n < 1),
  );

export type ConfigSummary =
  | { kind: 'warn'; reason: 'incomplete' | 'no-windows' | 'no-blocks' }
  | {
      kind: 'ok';
      pomos: number;
      studyMins: number;
      pauseMins: number;
      totalXP: number;
      windowsCount: number;
      /** Onde o último estudo termina, e quanto isso difere do fim da última janela. */
      actualEnd: TimeString;
      end: TimeString;
      diffMins: number;
    };

/** "Como fica o dia": um dia só com as janelas e o ritmo (sem eventos — refeição inclusive). */
export function summarizeConfig(cfg: PlannerConfig): ConfigSummary {
  if (hasMissingNumbers(cfg)) return { kind: 'warn', reason: 'incomplete' };
  const validWindows = (cfg.studyWindows || []).filter(isValidWindow);
  if (validWindows.length === 0) return { kind: 'warn', reason: 'no-windows' };
  const blocks = generateBlocks(cfg, []);
  if (blocks.length === 0) return { kind: 'warn', reason: 'no-blocks' };
  const dur = blockMins;
  const study = blocks.filter((b) => b.type === 'estudo');
  const pause = blocks.filter((b) => b.type === 'pausa');
  const actualEnd = calcActualEnd(cfg);
  const diffMins = timeToMins(actualEnd) - timeToMins(cfg.end);
  return {
    kind: 'ok',
    pomos: study.length,
    studyMins: study.reduce((s, b) => s + dur(b), 0),
    pauseMins: pause.reduce((s, b) => s + dur(b), 0),
    totalXP: blocks.reduce((s, b) => s + (b.xp || 0), 0),
    windowsCount: validWindows.length,
    actualEnd,
    end: cfg.end,
    diffMins,
  };
}

// ---------------------------------------------------------------- o resumo de um plano

/**
 * O que se lê de um plano JÁ GERADO — o de um dia de verdade, com a refeição, a aula e
 * o yoga dele (o "Como fica o dia" do modal 🕘 Estrutura do dia, e cada linha de "Como
 * fica a semana"). `summarizeConfig` continua sendo o da rotina: só janelas e ritmo.
 */
export interface PlanSummary {
  /** Blocos de estudo (o mini conta). */
  pomos: number;
  studyMins: number;
  /** Eventos que contam como estudo (a aula). */
  eventMins: number;
  pauseMins: number;
  totalXP: number;
  /** Onde termina o último bloco que vale (estudo ou evento com XP); null sem nenhum. */
  lastStudyEnd: TimeString | null;
  /** O bloqueio que vem depois disso (o yoga das 17h), se houver. */
  after: { name: string; end: TimeString } | null;
}

export function summarizePlan(blocks: StudyBlock[]): PlanSummary {
  const s: PlanSummary = { pomos: 0, studyMins: 0, eventMins: 0, pauseMins: 0, totalXP: 0, lastStudyEnd: null, after: null };
  let lastEnd = -1;
  for (const b of blocks) {
    const dur = blockMins(b);
    if (b.type === 'estudo') {
      s.pomos++;
      s.studyMins += dur;
    } else if (b.type === 'event') {
      s.eventMins += dur;
    } else if (b.type === 'pausa') {
      s.pauseMins += dur;
    }
    s.totalXP += b.xp || 0;
    if (b.type === 'estudo' || b.type === 'event') {
      const e = timeToMins(b.endTime);
      if (e > lastEnd) {
        lastEnd = e;
        s.lastStudyEnd = b.endTime;
      }
    }
  }
  if (s.lastStudyEnd !== null) {
    const next = blocks.find((b) => b.type === 'intervalo' && timeToMins(b.time) >= lastEnd);
    if (next) s.after = { name: next.name, end: next.endTime };
  }
  return s;
}

// ---------------------------------------------------------------- encaixar estudo

export interface FitIdeal {
  pomo: number;
  short: number;
  long: number;
  /** ±minutos de flexibilidade em cada parâmetro. */
  flex: number;
}

export interface FitSuggestion {
  pomo: number;
  short: number;
  long: number;
  studyTotal: number;
  /** Minutos desde a meia-noite do fim do último bloco. */
  lastEnd: number;
  studyCount: number;
  score: number;
}

const range = (from: number, to: number, step: number): number[] => {
  const out: number[] = [];
  for (let v = from; v <= to; v += step) out.push(v);
  return out;
};

/**
 * Varia pomo (passo 5), pausa curta (passo 1) e longa (passo 5) dentro da
 * flexibilidade, simula o dia com os eventos, e ranqueia por estudo total menos
 * uma penalidade pelo desvio do ideal (pomo pesa 1, curta 0.5, longa 0.3). Top 3.
 *
 * Com `session` (o índice de uma janela), o que varia é o pomodoro DAQUELA sessão — o
 * ritmo próprio dela (2026-11-29: com cada sessão no ritmo dela, o encaixe do card só
 * mexia nas sessões que seguem o padrão, e as outras ficavam sem jeito de encaixar). O
 * dia inteiro continua sendo simulado, porque a contagem de pomos até a pausa longa
 * atravessa as sessões; o estudo, a contagem e o fim são medidos só dentro dela.
 */
export function fitStudySuggestions(cfgBase: PlannerConfig, events: StudyEvent[], ideal: FitIdeal, session?: number): FitSuggestion[] {
  const pomos = range(Math.max(15, ideal.pomo - ideal.flex), Math.min(90, ideal.pomo + ideal.flex), 5);
  const shorts = range(Math.max(3, ideal.short - ideal.flex), Math.min(20, ideal.short + ideal.flex), 1);
  const longs = range(Math.max(10, ideal.long - ideal.flex), Math.min(60, ideal.long + ideal.flex), 5);
  const janela = session === undefined ? undefined : cfgBase.studyWindows?.[session];
  if (session !== undefined && !janela) return [];
  const de = janela ? timeToMins(janela.start) : -Infinity;
  const ate = janela ? timeToMins(janela.end) : Infinity;
  const comRitmo = (pomo: number, short: number, long: number): PlannerConfig =>
    janela
      ? { ...cfgBase, studyWindows: (cfgBase.studyWindows ?? []).map((w, i) => (i === session ? { ...w, rhythm: { pomo, shortBreak: short, longBreak: long } } : w)) }
      : { ...cfgBase, pomo, shortBreak: short, longBreak: long };

  const candidates: FitSuggestion[] = [];
  for (const pomo of pomos) {
    for (const short of shorts) {
      for (const long of longs) {
        const blocks = generateBlocks(comRitmo(pomo, short, long), events).filter((b) => {
          const t = timeToMins(b.time);
          return t >= de && t < ate;
        });
        const study = blocks.filter((b) => b.type === 'estudo');
        const studyTotal = study.reduce((s, b) => s + blockMins(b), 0);
        const lastEnd = blocks.length > 0 ? timeToMins(blocks[blocks.length - 1]!.endTime) : 0;
        const penalty = Math.abs(pomo - ideal.pomo) + Math.abs(short - ideal.short) * 0.5 + Math.abs(long - ideal.long) * 0.3;
        candidates.push({ pomo, short, long, studyTotal, lastEnd, studyCount: study.length, score: studyTotal - penalty * 0.5 });
      }
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  return candidates.slice(0, 3);
}
