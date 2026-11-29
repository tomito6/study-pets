// "Como fica a semana" (Configurações → Estrutura da rotina): os sete dias da semana
// de hoje, em dois modos.
//
// `rotina` é o MOLDE: o que a config — o rascunho que está sendo editado, então a
// semana reage antes do Salvar — e as séries recorrentes dão em qualquer semana. Sem
// avulso, sem janela editada, sem pausa registrada. As datas desta semana servem de
// amostra (é o que resolve a quinzenal e o "até").
//
// `semana` é a semana de verdade, pelo MESMO `blocksForDay` do Plano: os avulsos, as
// janelas só do dia, o dia livre, as corridas do modo ao vivo. Um dia com janela
// editada, ritmo próprio ou evento avulso ganha a marca "diferente da rotina".

import { currentWeekKeys } from '../domain/analytics';
import { expandEventsForDate } from '../domain/events';
import { deriveStartEnd, hasMissingNumbers, isValidWindow } from '../domain/settings';
import type { DateKey, UserConfig } from '../domain/types';
import type { WeekPreviewDay } from '../domain/weekPreview';
import { WEEKDAY_KEYS, routineWindowsOn } from '../domain/weekRoutine';
import { state } from '../store/store';
import { blocksForDay, generateBlocks, restKindOf } from './plan';

export type WeekPreviewMode = 'rotina' | 'semana';

/** A config dá pra gerar? (campo vazio, ou nenhum dia da semana com sessão válida = ainda não). */
export const weekPreviewValid = (cfg: UserConfig): boolean =>
  !hasMissingNumbers(cfg) && WEEKDAY_KEYS.some((_, i) => routineWindowsOn(cfg, i).some(isValidWindow));

/** A config da rotina num dia da semana: as sessões daquele dia no lugar da base. */
export function routineDayConfig(cfg: UserConfig, dayIdx: number): UserConfig {
  const own = routineWindowsOn(cfg, dayIdx);
  return own === cfg.studyWindows ? cfg : { ...cfg, studyWindows: own, ...deriveStartEnd(own) };
}

export function weekPreview(mode: WeekPreviewMode, cfg: UserConfig, now: Date = new Date()): WeekPreviewDay[] {
  return currentWeekKeys(now).map((key, dayIdx) => (mode === 'rotina' ? routineDay(key, dayIdx, cfg) : realDay(key, dayIdx)));
}

function routineDay(key: DateKey, dayIdx: number, cfg: UserConfig): WeekPreviewDay {
  const dia = routineDayConfig(cfg, dayIdx);
  if (dia.studyWindows.length === 0) return { key, dayIdx, rest: 'weekend', blocks: [], changed: false }; // folga
  const events = expandEventsForDate(key, {}, state.eventSeries || []); // só as séries: o avulso não é rotina
  return { key, dayIdx, rest: null, blocks: generateBlocks(dia, events), changed: false };
}

function realDay(key: DateKey, dayIdx: number): WeekPreviewDay {
  const changed = !!state.windowOverrides[key] || (state.dayRhythms?.[key]?.length ?? 0) > 0 || (state.events[key]?.length ?? 0) > 0;
  return { key, dayIdx, rest: restKindOf(key), blocks: blocksForDay(key), changed };
}
