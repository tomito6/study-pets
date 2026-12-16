// O plano lido a partir do estado: semanas, blocos de cada dia e estatísticas.
// Único lugar que liga o domínio ao store — React e legado consomem daqui.

import { configAt, generatorAt, rhythmOf } from '../domain/configHistory';
import { rhythmInEffect, windowRhythmAt, withDayRhythm } from '../domain/dayRhythm';
import type { DayConfig } from '../domain/dayRhythm';
import { configForDay, isBonusDay, restDayKind, windowsForDay } from '../domain/dayWindows';
import { modeForDay } from '../domain/dayMode';
import type { DayMode } from '../domain/dayMode';
import type { RestKind } from '../domain/dayWindows';
import { expandEventsForDate } from '../domain/events';
import { blockagesOnly, generateBlocks as generateBlocksPure } from '../domain/planner';
import { computeStats, calcStreaks } from '../domain/stats';
import type { Stats } from '../domain/stats';
import { dk, timeToMins } from '../domain/time';
import { routineRestsOn, weekdayIndex } from '../domain/weekRoutine';
import type { DateKey, LiveRhythm, PauseRecord, PlannerConfig, StudyBlock, StudyEvent, UserConfig } from '../domain/types';
import { buildWeeks, dateForWeekDay as dateForWeekDayIn, findWeek as findWeekIn, weekDays } from '../domain/weeks';
import type { WeekDay } from '../domain/weeks';
import { isDayClosed } from '../domain/checks';
import { derived, getVersion, notify, setView, state } from '../store/store';

// ---------------------------------------------------------------- gerador memoizado
// Memoização é preocupação de performance da UI, não regra de domínio — por isso mora aqui.
const blockCache = new Map<string, StudyBlock[]>();

export function generateBlocks(cfg: PlannerConfig, events: StudyEvent[] = [], pauses: PauseRecord[] = []): StudyBlock[] {
  const cacheKey = JSON.stringify({ cfg, events, pauses });
  const hit = blockCache.get(cacheKey);
  if (hit) return hit;
  const blocks = generateBlocksPure(cfg, events, pauses);
  blockCache.set(cacheKey, blocks);
  if (blockCache.size > 500) {
    for (const k of [...blockCache.keys()].slice(0, 250)) blockCache.delete(k);
  }
  return blocks;
}

/** Sempre que config, eventos ou as pausas de um dia mudarem. */
export function clearBlockCache(): void {
  blockCache.clear();
  statsCache = null;
}

// ---------------------------------------------------------------- semanas
export function rebuildWeeks(now: Date = new Date()): void {
  derived.weeks = buildWeeks({
    periodStart: state.config.periodStart,
    periodEnd: state.config.periodEnd,
    dataKeys: [
      ...Object.keys(state.checks),
      ...Object.keys(state.events),
      ...Object.keys(state.groups),
      ...Object.keys(state.windowOverrides),
      ...Object.keys(state.dayRhythms ?? {}),
      ...Object.keys(state.pauses ?? {}),
    ],
    today: now,
  });
  notify();
}

export const dateForWeekDay = (weekN: number, dayIdx: number): Date =>
  dateForWeekDayIn(derived.weeks, weekN, dayIdx);

export const findWeek = (date: Date): number => findWeekIn(derived.weeks, date);

/**
 * Põe a semana/dia visíveis em cima de HOJE. O boot e a virada da meia-noite
 * chamam o mesmo caminho — a conta morava só dentro do `initAfterLoad`, e por
 * isso a virada com o app aberto não tinha como reaproveitá-la.
 *
 * O índice do dia sai do tempo decorrido desde a segunda, com teto em 6. Parece
 * frágil perto do horário de verão, mas não é: na UE a virada cai sempre no
 * DOMINGO, o último dia da semana exibida, onde o teto já segura — conferido em
 * Europe/Berlin contra a conta por data de calendário, 2025–2027, sem uma
 * divergência. Ficou como estava de propósito: isto é extração, não mudança.
 */
export function viewToday(now: Date = new Date()): void {
  const semana = findWeek(now);
  const w = derived.weeks[semana - 1];
  const dia = w ? Math.min(6, Math.max(0, Math.floor((now.getTime() - w.start.getTime()) / 86400000))) : 0;
  setView(semana, dia);
}

// ---------------------------------------------------------------- descanso
/**
 * A ROTINA folga neste dia? A folga de um dia da semana (a semana editável) é da versão da
 * config que valia nele — folgar na quarta a partir de hoje não faz das quartas de setembro
 * descanso. O fim de semana pausado (`skipWeekends`) continua global, como sempre foi.
 */
export function routineRestOn(dateKey: DateKey, day: number = weekdayIndex(dateKey)): boolean {
  const v = generatorAt(state.config, state.configHistory, dateKey);
  return routineRestsOn({ studyWindows: v.studyWindows, weekWindows: v.weekWindows, skipWeekends: state.config.skipWeekends === true }, day);
}

const restInputFor = (dateKey: DateKey, day?: number) => ({
  routineRest: routineRestOn(dateKey, day),
  override: state.windowOverrides[dateKey],
});

/** Por que o dia está sem blocos — a folga da rotina ou dia declarado livre — ou null se ele conta. */
export const restKindOf = (dateKey: DateKey): RestKind | null => restDayKind(restInputFor(dateKey));

/** Folga da rotina em que o usuário abriu janelas: um dia a mais, nunca uma obrigação. */
export const isBonusDayKey = (dateKey: DateKey): boolean => isBonusDay(restInputFor(dateKey));

/** Um dia que conta, com a marca de dia bônus (ver `isBonusDay`). */
export type PlanDay = WeekDay & { bonus: boolean };

/**
 * Todos os dias que contam. A folga da rotina (o fim de semana pausado, ou qualquer dia da
 * semana sem sessão) e o dia declarado livre ficam de fora do mesmo jeito: neutros — não quebram a sequência nem
 * contam como meta batida, e não têm minuto planejado. Um fim de semana em que
 * o usuário abriu janelas entra, como dia bônus.
 */
export function allDays(): PlanDay[] {
  const out: PlanDay[] = [];
  for (const d of weekDays(derived.weeks, false)) {
    const input = restInputFor(d.key, d.dayIdx);
    if (restDayKind(input) !== null) continue;
    out.push({ ...d, bonus: isBonusDay(input) });
  }
  return out;
}

/** Compatibilidade com o legado, que itera dias com callback. */
export function forEachDay(cb: (key: DateKey, date: Date, weekIdx: number, dayIdx: number) => void): void {
  for (const d of allDays()) cb(d.key, d.date, d.weekIdx, d.dayIdx);
}

/** Chave do dia visível na aba Plano. */
export const currentDayKey = (): DateKey => dk(dateForWeekDay(state.uiWeek, state.uiDay));

// ---------------------------------------------------------------- blocos do dia
export function getEventsForDate(dateKey: DateKey): StudyEvent[] {
  return expandEventsForDate(dateKey, state.events, state.eventSeries || []);
}

/** De que jeito este dia nasce: pela rotina (o padrão) ou ao vivo. */
export const dayModeOf = (dateKey: DateKey): DayMode => modeForDay(dateKey, state.dayModes, state.dayModeDefault);

/**
 * A ROTINA que valia neste dia: a config atual, ou a versão que valia antes de uma mudança
 * de ritmo/janelas (ver domain/configHistory.ts). Sem o ritmo próprio do dia — quem quer o
 * dia como ele é chama `configAtDay`.
 */
export const routineConfigAt = (dateKey: DateKey): UserConfig => configAt(state.config, state.configHistory, dateKey);

/**
 * A config que vale NESTE dia: a rotina que valia nele (`routineConfigAt`) com o ritmo só
 * dele por cima, se houver (ver domain/dayRhythm.ts) — o do dia inteiro no lugar do da
 * rotina, e as trocas do meio do dia em `rhythmChanges`, que o gerador lê. Tudo que gera ou
 * lê o plano de um dia passa por aqui — nunca por `state.config` direto —, senão a mudança
 * de dezembro reescreve setembro, e o ritmo que a pessoa escolheu pra hoje não vale.
 */
export const configAtDay = (dateKey: DateKey): DayConfig => withDayRhythm(routineConfigAt(dateKey), state.dayRhythms?.[dateKey]);

/**
 * O ritmo com que nasce um bloco que começa em `minute` neste dia — sem minuto, o que vale
 * do fim do dia: "de agora em diante". (Dentro de uma corrida a base é o ritmo da janela;
 * quem precisa disso pergunta por `changeInEffect`.)
 */
export const rhythmAtDay = (dateKey: DateKey, minute?: number): LiveRhythm =>
  rhythmInEffect(rhythmOf(routineConfigAt(dateKey)), state.dayRhythms?.[dateKey], minute);

/**
 * O ritmo de um bloco que começa em `minute`, contando a SESSÃO em que ele cai: uma janela com
 * ritmo próprio (ou uma corrida, com o dela) manda no dela; fora de qualquer janela, o do dia.
 * É a pergunta da skill Preguiça ("esta pausa foi a longa?") — num dia com uma sessão de 50 e
 * outra de 25, a pausa longa da manhã e a da tarde não têm o mesmo tamanho.
 */
export function rhythmAtMinute(dateKey: DateKey, minute: number): LiveRhythm {
  const cfg = configAtDay(dateKey);
  const janela = windowsForDay(cfg, state.windowOverrides[dateKey], weekdayIndex(dateKey)).find(
    (w) => timeToMins(w.start) <= minute && minute < timeToMins(w.end),
  );
  if (!janela) return rhythmAtDay(dateKey, minute);
  return windowRhythmAt(janela, rhythmOf(routineConfigAt(dateKey)), state.dayRhythms?.[dateKey], minute);
}

/**
 * O dia já tem algo que o plano não pode mais mexer: check, encerramento, pausa registrada,
 * desistência, corrida do modo ao vivo, ou o bloco que está no timer. É o que decide se uma
 * mudança de config vale de hoje ou só de amanhã.
 */
export function dayHasFacts(dateKey: DateKey): boolean {
  if (Object.keys(state.checks[dateKey] ?? {}).length > 0) return true;
  if (isDayClosed(state.closedDays, dateKey)) return true;
  if ((state.pauses?.[dateKey]?.length ?? 0) > 0) return true;
  if ((state.penalties?.[dateKey]?.length ?? 0) > 0) return true;
  if (state.windowOverrides[dateKey]?.studyWindows.some((w) => w.live)) return true;
  return !!derived.timerBlock && derived.timerDay === dateKey;
}

export function blocksForDay(dateKey: DateKey): StudyBlock[] {
  if (restKindOf(dateKey) !== null) return []; // folga da rotina (sem janelas do dia) ou dia livre
  const windowOv = state.windowOverrides[dateKey];
  const events = getEventsForDate(dateKey);
  // Dia ao vivo que ainda não começou não tem PLANO nenhum — é o ponto do modo —, mas
  // tem os compromissos dele: a aula das 10h e a refeição das 13h existem, e precisam
  // aparecer. Sem isso elas ficavam invisíveis até a primeira corrida e então apareciam
  // (o gerador emite bloqueios que caem depois da janela): o compromisso piscava na tela.
  //
  // Não dá pra chamar o gerador aqui: com `studyWindows: []` ele cai no fallback
  // `cfg.start`/`cfg.end`, e `deriveStartEnd([])` devolve 09:00–18:00 — o dia que não
  // começou nasceria com o plano inteiro, 33 blocos que ninguém pediu.
  if (!windowOv && dayModeOf(dateKey) === 'live') return blockagesOnly(events);
  const dayCfg = configForDay(configAtDay(dateKey), windowOv); // a config que valia no dia, com as janelas só dele, se houver
  return generateBlocks(dayCfg, events, state.pauses?.[dateKey] ?? []); // e as pausas do timer daquele dia
}

// ---------------------------------------------------------------- estatísticas
// Memoizadas pela versão do store e pelo dia: quem chama várias vezes por render
// (cabeçalho, Plano, legado) paga uma passada só.
let statsCache: { key: string; stats: Stats } | null = null;

export function computeStatsNow(now: Date = new Date()): Stats {
  const todayKey = dk(now);
  const key = `${getVersion()}|${todayKey}|${derived.weeks.length}`;
  if (statsCache && statsCache.key === key) return statsCache.stats;
  const stats = computeStats({
    days: allDays(),
    getBlocks: blocksForDay,
    checks: state.checks,
    dayClosed: (k) => isDayClosed(state.closedDays, k),
    todayKey,
    currentDayKey: currentDayKey(),
    currentWeekIdx: state.uiWeek - 1,
    dailyStudyMin: state.config.dailyStudyMin || 60,
    penalties: state.penalties,
  });
  statsCache = { key, stats };
  return stats;
}

export function calcStreaksNow(dayStudyMins: Record<DateKey, number>, now: Date = new Date()) {
  const min = state.config.dailyStudyMin || 60;
  // Dia bônus só entra se bateu a meta: estudar na folga nunca quebra a sequência.
  const keys = allDays()
    .filter((d) => !d.bonus || (dayStudyMins[d.key] || 0) >= min)
    .map((d) => d.key);
  return calcStreaks(dayStudyMins, keys, dk(now), min);
}

/**
 * A sequência como a tela mostra AGORA. Com o dia de hoje aberto e a meta ainda por
 * bater, vale a que chegou até ontem, e `todayOpen` diz que hoje ainda pode somar.
 * Hoje encerrado abaixo da meta zera, como qualquer dia fechado. `calcStreaksNow`
 * continua sendo a régua de quem ancora num dia já fechado (o marco do sininho).
 */
export function currentStreak(dayStudyMins: Record<DateKey, number>, now: Date = new Date()) {
  const min = state.config.dailyStudyMin || 60;
  const todayKey = dk(now);
  const closed = isDayClosed(state.closedDays, todayKey);
  const days = allDays();
  // Dia bônus só entra se bateu a meta, como em `calcStreaksNow`.
  const keys = days.filter((d) => !d.bonus || (dayStudyMins[d.key] || 0) >= min).map((d) => d.key);
  const streaks = calcStreaks(dayStudyMins, keys, todayKey, min, !closed);
  const todayOpen = !closed && days.some((d) => d.key === todayKey) && (dayStudyMins[todayKey] || 0) < min;
  return { ...streaks, todayOpen };
}
