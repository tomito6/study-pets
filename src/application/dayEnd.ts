// Encerrar o dia (manual e pelo prompt automático) e o resumo que vem depois.
//
// Modais deste fluxo vivem em `derived.dayEnd` porque quem os abre é um caso de
// uso (o agendador do fim de dia, o próprio encerramento), não só um clique local.

import { isDayClosed } from '../domain/checks';
import { daySummary } from '../domain/daySummary';
import type { DaySummary, ProgressSnapshot } from '../domain/daySummary';
import { windowsForDay } from '../domain/dayWindows';
import { extendWindowsTo, lastStudyEnd, msUntil, shouldPromptEndOfDay } from '../domain/endOfDay';
import { dropDayCredit } from '../domain/notifications';
import { pausesTotal } from '../domain/pauses';
import { getLevelIdx } from '../domain/progression';
import { dk } from '../domain/time';
import { weekdayIndex } from '../domain/weekRoutine';
import type { TimeString } from '../domain/types';
import { showToast } from '../shared/toast';
import { strings } from '../shared/strings';
import { derived, notify, state } from '../store/store';
import { applyPendingPetXP, revertPetXPForDay } from './pets';
import { blocksForDay, clearBlockCache, computeStatsNow, configAtDay, dayModeOf } from './plan';
import { saveNow, scheduleSave } from './save';
import { stopBlocking } from './siteBlock';
import { stopTimer } from './timer';

export interface DayEndState {
  confirmOpen: boolean;
  promptOpen: boolean;
  /** Horário do último estudo, mostrado no prompt. */
  promptLastEnd: TimeString;
  summary: DaySummary | null;
}

export const initialDayEnd = (): DayEndState => ({ confirmOpen: false, promptOpen: false, promptLastEnd: '', summary: null });

function set(patch: Partial<DayEndState>): void {
  derived.dayEnd = { ...derived.dayEnd, ...patch };
  notify();
}

// ---------------------------------------------------------------- encerrar

export const openFinishDay = (): void => set({ confirmOpen: true });
export const closeFinishDay = (): void => set({ confirmOpen: false });
export const closeSummary = (): void => set({ summary: null });

function snapshot(now: Date): ProgressSnapshot {
  const stats = computeStatsNow(now);
  return {
    totalXP: stats.totalXP,
    coins: stats.coins,
    userLevelIdx: getLevelIdx(stats.totalXP),
    petXP: Object.fromEntries(state.pets.owned.map((p) => [p.id, p.xp || 0])),
  };
}

/**
 * Trava os checks de hoje, credita o XP dos pets na hora, e devolve o resumo (que
 * também vai pro store, pra UI mostrar). Dá pra desfazer enquanto ainda for hoje —
 * ver `reopenDay` logo abaixo.
 */
export function closeDay(now: Date = new Date()): DaySummary {
  const todayKey = dk(now);
  const before = snapshot(now);
  if (derived.timerPausedAt != null) stopTimer(); // encerrar o dia com o timer pausado: a pausa acaba aqui, sem registro
  if (!state.closedDays) state.closedDays = {};
  state.closedDays[todayKey] = true;
  // O memo do `computeStatsNow` é por versão do store: sem isto, a passada que o
  // `applyPendingPetXP` faz logo abaixo (pro sininho) leria o dia ainda aberto.
  notify();
  // Credita os pets e, junto, registra no sininho os dias que acabaram de entrar
  // na conta — o mesmo caminho de quando o dia fecha sozinho na virada do dia.
  applyPendingPetXP(now);
  scheduleSave(); // notifica → o memo de stats invalida
  clearPromptTimer();
  stopBlocking(); // o dia acabou: nada mais bloqueia
  const summary = daySummary(before, snapshot(now), state.pets.owned, pausesTotal(state.pauses?.[todayKey]));
  set({ confirmOpen: false, promptOpen: false, summary });
  return summary;
}

// ---------------------------------------------------------------- reabrir

/**
 * Reabrir existe só em HOJE, e só num dia encerrado.
 *
 * Amanhã este dia já é passado, e passado o app trata como escrito — mexer nele
 * seria reescrever histórico, que é o mesmo motivo pelo qual o "Encerrar o dia"
 * também só aparece em hoje. Dentro do dia, porém, encerrar é um clique só, e um
 * clique não pode custar o resto do dia: o app promete não fazer ninguém se sentir
 * mal por mudar de ideia, e o botão fica logo abaixo da lista.
 */
export function canReopenDay(now: Date = new Date()): boolean {
  return isDayClosed(state.closedDays, dk(now));
}

/**
 * Desfaz o encerramento de hoje. Três coisas voltam, e uma não volta.
 *
 * Voltam: os checks aceitam toque de novo (`closedDays`), o XP e as moedas do
 * usuário voltam a ser PENDENTES — eles são derivados dos checks, então basta o dia
 * reabrir —, e o crédito que os pets receberam é devolvido. O do pet é o único
 * acumulado: sem devolvê-lo, ou o dia pagaria duas vezes ao ser encerrado de novo,
 * ou (com `xpProcessedUntil` já em hoje) os blocos marcados daqui em diante não
 * pagariam nada.
 *
 * Não volta o runtime: o timer que o encerramento parou e o bloqueio de sites que
 * ele soltou continuam parados. Reabrir é sobre o registro do dia, não sobre voltar
 * no tempo.
 */
export function reopenDay(now: Date = new Date()): boolean {
  const todayKey = dk(now);
  if (!canReopenDay(now)) return false;
  delete state.closedDays[todayKey];
  revertPetXPForDay(todayKey);
  // As linhas que o crédito deste dia deixou no sininho saem junto: id repetido faz
  // a linha ANTIGA vencer, então ela continuaria dizendo o ganho de antes depois de
  // o dia fechar de novo com mais blocos marcados.
  state.notifications = dropDayCredit(state.notifications ?? [], todayKey);
  // O prompt fica calado até a próxima mudança de plano. Reabrir às 18:05 e levar um
  // "🌙 Passou do horário" no mesmo segundo seria o app discordando de si mesmo — é a
  // mesma decisão do "■ Parar por aqui".
  suspendEndOfDayPrompt();
  set({ confirmOpen: false, promptOpen: false, summary: null });
  void saveNow(); // o conserto de um clique errado não espera o debounce
  return true;
}

// ---------------------------------------------------------------- prompt automático

let promptTimeout: ReturnType<typeof setTimeout> | null = null;
/** Evita reabrir o prompt depois que já apareceu (até prolongar ou salvar config). */
let promptShown = false;

function clearPromptTimer(): void {
  if (promptTimeout) clearTimeout(promptTimeout);
  promptTimeout = null;
}

function todayLastStudyEnd(now: Date): TimeString | null {
  return lastStudyEnd(blocksForDay(dk(now)));
}

/**
 * Num dia AO VIVO o prompt não existe. O "último estudo do plano" ali é sempre o bloco
 * que acabou de acontecer — o plano acaba onde a pessoa parou —, então qualquer coisa
 * que reagende (retomar uma pausa, salvar Configurações, parar) o dispararia na hora:
 * "🌙 Passou do horário — o último bloco (12:36) já passou" às 12:57, com o almoço pela
 * frente. E o "Prolongar" dele esticaria a CORRIDA, inventando um plano num dia que não
 * tem plano. As portas de encerrar continuam lá: o botão da lista e a folha do
 * "Parar por aqui".
 */
const semPrompt = (now: Date): boolean => dayModeOf(dk(now)) === 'live';

function checkEndOfDayPrompt(now: Date): void {
  if (promptShown) return;
  if (semPrompt(now)) return;
  // Com o timer pausado o último estudo ainda vai mudar — quem retoma reagenda; um "encerrar?" em cima de um pomo pausado é a coisa errada na hora errada.
  if (derived.timerPausedAt != null) return;
  const todayKey = dk(now);
  const ok = shouldPromptEndOfDay({
    dayClosed: isDayClosed(state.closedDays, todayKey),
    hasCheckToday: Object.keys(state.checks[todayKey] ?? {}).length > 0,
    lastEnd: todayLastStudyEnd(now),
    now,
  });
  if (!ok) return;
  promptShown = true;
  openEndOfDayPrompt(now);
}

/** Agenda o prompt pro momento exato em que o último estudo de hoje termina. Sem polling. */
export function scheduleEndOfDayPrompt(now: Date = new Date()): void {
  clearPromptTimer();
  if (promptShown) return;
  if (isDayClosed(state.closedDays, dk(now))) return;
  if (semPrompt(now)) return;
  const lastEnd = todayLastStudyEnd(now);
  if (!lastEnd) return;
  const delay = msUntil(lastEnd, now);
  if (delay <= 0) {
    checkEndOfDayPrompt(now);
    return;
  }
  promptTimeout = setTimeout(() => {
    promptTimeout = null;
    checkEndOfDayPrompt(new Date());
  }, delay);
}

/** Config mudou (ou o dia foi prolongado): o prompt pode aparecer de novo no novo horário. */
export function rescheduleEndOfDayPrompt(now: Date = new Date()): void {
  promptShown = false;
  scheduleEndOfDayPrompt(now);
}

/**
 * "■ Parar por aqui": o dia acabou de ser cortado em agora, e o último estudo passou a
 * ser o parcial — reagendar por ele disparava o prompt no mesmo segundo, oferecendo o
 * "Encerrar" que a folha acabou de oferecer. A parada é uma decisão explícita: o prompt
 * fica calado até a próxima mudança de plano ("Voltar ao padrão", prolongar, salvar
 * Configurações), que reagenda pelo caminho de sempre.
 */
export function suspendEndOfDayPrompt(): void {
  clearPromptTimer();
  promptShown = true;
}

export function openEndOfDayPrompt(now: Date = new Date()): void {
  set({ promptOpen: true, promptLastEnd: todayLastStudyEnd(now) || state.config.end || '18:00' });
}

export const closeEndOfDayPrompt = (): void => set({ promptOpen: false });

/** "Encerrar o dia" no prompt: fecha o prompt e abre a confirmação normal. */
export const promptFinish = (): void => set({ promptOpen: false, confirmOpen: true });

/**
 * "Prolongar": novo fim do dia; a última janela de estudo estica até lá — **como janela
 * só de hoje** (`windowOverrides[hoje]`), nunca na rotina. Até 2026-09-15 um dia sem
 * override esticava a rotina: prolongar hoje porque a tarde rendeu deixava amanhã e todos
 * os dias seguintes terminando mais tarde. E com a história da config (domain/configHistory.ts)
 * mexer na rotina nem chegaria a hoje quando hoje já está congelado. O que a pessoa pediu
 * foi "hoje vai até mais tarde", e é isso que fica.
 */
export function extendDay(newEnd: TimeString, now: Date = new Date()): void {
  if (!newEnd) return;
  const todayKey = dk(now);
  // Num dia ao vivo não há o que prolongar: o override é a corrida, e esticá-la fabricava
  // um plano inteiro (dez estudos futuros) dentro de um dia que só registra o que aconteceu.
  if (dayModeOf(todayKey) === 'live') return;
  const windows = windowsForDay(configAtDay(todayKey), state.windowOverrides[todayKey], weekdayIndex(todayKey));
  if (windows.length === 0) return; // dia livre / folga da rotina: não há janela pra esticar
  state.windowOverrides[todayKey] = { studyWindows: extendWindowsTo(windows, newEnd) };
  clearBlockCache();
  scheduleSave();
  set({ promptOpen: false });
  rescheduleEndOfDayPrompt(now);
  showToast(strings.dayEnd.extended(newEnd));
}

/** Só pra testes: esquece que o prompt já apareceu. */
export function resetEndOfDayPrompt(): void {
  clearPromptTimer();
  promptShown = false;
}
