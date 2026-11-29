// A rotina por dia da semana (2026-11-29, a 2A de prototypes/semana-e-ritmos.html, pedido do
// Tomi: "deixar o usuário full editar e controlar os pomodoros da semana" — e depois, "a brisa
// de ter cada dia da semana editável").
//
// A rotina era um dia só, copiado sete vezes. Agora cada dia da semana pode ter as sessões
// dele (`config.weekWindows`), e a folga é um dia sem sessão. O dia que não tem entrada segue
// `config.studyWindows` — e o documento de antes não tem entrada nenhuma, então a semana dele
// continua sendo sete cópias do mesmo dia, byte a byte.
//
// O fim de semana pausado (`skipWeekends`) continua valendo como o PADRÃO de sábado e domingo:
// sem entrada, eles folgam. Uma entrada explícita vence. O campo é global e retroativo, e a
// semana não é (ela entra na história da config) — por isso ele não foi migrado pra entradas:
// zerar o campo reescreveria os fins de semana do passado.
//
// Puro.

import { dateFromKey } from './time';
import type { DateKey, LiveRhythm, StudyWindow, UserConfig, WeekWindows, WeekdayKey } from './types';

/** Segunda a domingo — o mesmo índice do `dayIdx` das semanas (0 = segunda). */
export const WEEKDAY_KEYS: readonly WeekdayKey[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

/** O dia da semana de uma data: 0 = segunda … 6 = domingo. */
export const weekdayIndex = (key: DateKey): number => (dateFromKey(key).getDay() + 6) % 7;

/** O que a rotina da semana lê da config. */
export type RoutineWeekConfig = Pick<UserConfig, 'studyWindows'> & {
  skipWeekends?: boolean;
  weekWindows?: WeekWindows;
};

/** As sessões da rotina num dia da semana. Lista vazia = folga. */
export function routineWindowsOn(cfg: RoutineWeekConfig, day: number): StudyWindow[] {
  const own = cfg.weekWindows?.[WEEKDAY_KEYS[day]!];
  if (own) return own;
  if (cfg.skipWeekends === true && day >= 5) return [];
  return cfg.studyWindows;
}

/** A rotina folga neste dia da semana? (Folga explícita, ou fim de semana pausado sem entrada.) */
export const routineRestsOn = (cfg: RoutineWeekConfig, day: number): boolean => routineWindowsOn(cfg, day).length === 0;

/** Os sete dias da rotina, de segunda a domingo — o que o editor da semana mostra. */
export const routineWeek = (cfg: RoutineWeekConfig): StudyWindow[][] =>
  WEEKDAY_KEYS.map((_, i) => routineWindowsOn(cfg, i).map(copyWindow));

const copyWindow = (w: StudyWindow): StudyWindow => {
  const out: StudyWindow = { start: w.start, end: w.end };
  if (w.live) out.live = { ...w.live };
  if (w.rhythm) out.rhythm = { ...w.rhythm };
  return out;
};

const sameRhythm = (a: LiveRhythm | undefined, b: LiveRhythm | undefined): boolean =>
  (!a && !b) || (!!a && !!b && a.pomo === b.pomo && a.shortBreak === b.shortBreak && a.longBreak === b.longBreak);

/** Duas listas de sessões iguais: horários e pomodoros, na mesma ordem. */
export const sameSessions = (a: StudyWindow[], b: StudyWindow[]): boolean =>
  a.length === b.length &&
  a.every((w, i) => w.start === b[i]!.start && w.end === b[i]!.end && sameRhythm(w.rhythm, b[i]!.rhythm) && sameRhythm(w.live, b[i]!.live));

const listKey = (l: StudyWindow[]): string =>
  l.map((w) => `${w.start}-${w.end}${w.rhythm ? `:${w.rhythm.pomo}/${w.rhythm.shortBreak}/${w.rhythm.longBreak}` : ''}`).join('|');

/**
 * Sete listas → o que vai pro documento: a base (`studyWindows`) é a lista mais comum entre os
 * dias que estudam (empate: a primeira da semana), e `weekWindows` guarda só os dias que diferem
 * do padrão deles — a base, ou a folga num fim de semana com `skipWeekends`. Sete dias iguais
 * não geram entrada nenhuma, e a config sai igual à de antes da semana existir.
 */
export function compactWeek(week: StudyWindow[][], skipWeekends: boolean): { studyWindows: StudyWindow[]; weekWindows?: WeekWindows } {
  const conta = new Map<string, { n: number; first: number; list: StudyWindow[] }>();
  week.forEach((l, i) => {
    if (l.length === 0) return;
    const k = listKey(l);
    const c = conta.get(k);
    if (c) c.n++;
    else conta.set(k, { n: 1, first: i, list: l });
  });
  let base: StudyWindow[] = [];
  let melhor = { n: 0, first: 99 };
  for (const c of conta.values()) {
    if (c.n > melhor.n || (c.n === melhor.n && c.first < melhor.first)) {
      melhor = c;
      base = c.list;
    }
  }
  const studyWindows = base.map(copyWindow);
  const weekWindows: WeekWindows = {};
  week.forEach((l, i) => {
    const padrao = skipWeekends && i >= 5 ? [] : studyWindows;
    if (!sameSessions(l, padrao)) weekWindows[WEEKDAY_KEYS[i]!] = l.map(copyWindow);
  });
  return Object.keys(weekWindows).length > 0 ? { studyWindows, weekWindows } : { studyWindows };
}
