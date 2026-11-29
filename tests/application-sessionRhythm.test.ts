// O pomodoro de cada sessão nos casos de uso (application/dayWindows.ts e settings.ts): a
// rotina com uma manhã de 50 e uma tarde de 25, e o modal "🕘 Estrutura do dia" mudando o
// ritmo de UMA sessão só naquela data. Sem DOM.
//
// A régua é a mesma do ritmo do dia: num dia que não começou, o ritmo de uma sessão vale ela
// inteira; em hoje com algo vivido, o que já aconteceu fica igual (checks e XP no lugar).

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { toggleBlockCheck } from '../src/application/checks';
import {
  clearDayWindows,
  dayEdited,
  previewDayPlan,
  saveDayStructure,
  sessionRhythms,
  setDayRhythm,
} from '../src/application/dayWindows';
import { blocksForDay, clearBlockCache, computeStatsNow, rebuildWeeks, rhythmAtMinute } from '../src/application/plan';
import { saveSettings } from '../src/application/settings';
import { stopTimer } from '../src/application/timer';
import { emptyPersistedState } from '../src/domain/persistence';
import { draftFromConfig } from '../src/domain/settings';
import { timeToMins } from '../src/domain/time';
import type { StudyBlock, StudyWindow } from '../src/domain/types';
import { derived, state } from '../src/store/store';

const HOJE = '2026-09-02'; // quarta
const AMANHA = '2026-09-03';
const em = (hm: string) => new Date(`${HOJE}T${hm}:00`);
const R25 = { pomo: 25, shortBreak: 5, longBreak: 20 };
const R50 = { pomo: 50, shortBreak: 10, longBreak: 30 };
const R40 = { pomo: 40, shortBreak: 8, longBreak: 15 };
const MANHA = { start: '09:00', end: '12:00' };
const TARDE = { start: '14:00', end: '18:00' };
const dur = (b: StudyBlock) => timeToMins(b.endTime) - timeToMins(b.time);
const estudos = (dia: string, de = '00:00', ate = '24:00') =>
  blocksForDay(dia).filter((b) => b.type === 'estudo' && b.time >= de && b.time < ate);
const marcar = (dia: string, time: string, quando: Date) => {
  const b = blocksForDay(dia).find((x) => x.time === time)!;
  expect(toggleBlockCheck(dia, b, quando), `o check das ${time} não entrou`).not.toBeNull();
};
const rotina = (ws: StudyWindow[]) => {
  state.config.studyWindows = ws;
  state.config.start = ws[0]!.start;
  state.config.end = ws[ws.length - 1]!.end;
  clearBlockCache();
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(em('08:00'));
  Object.assign(state, emptyPersistedState(), { user: { uid: 'u', displayName: null, email: null }, uiWeek: 1, uiDay: 2 });
  state.config.periodStart = '2026-08-01';
  derived.timerBlock = null;
  derived.timerDay = null;
  derived.timerPausedAt = null;
  derived.timerEndsAt = null;
  derived.focusOpen = false;
  derived.hardcore = null;
  derived.weeks = [];
  rotina([MANHA, TARDE]);
  rebuildWeeks(em('08:00'));
});
afterEach(() => {
  stopTimer();
  vi.useRealTimers();
});

/** A mesma lista nos sete dias da semana (o rascunho guarda um dia por linha). */
const semana = (l: StudyWindow[]): StudyWindow[][] => Array.from({ length: 7 }, () => l.map((w) => ({ ...w })));

describe('a rotina com um ritmo por sessão', () => {
  it('salvar a tarde em 50 nas Configurações: todo dia novo nasce assim, e o ritmo vai pro documento', () => {
    const d = draftFromConfig(state.config);
    d.week = semana([MANHA, { ...TARDE, rhythm: R50 }]);
    expect(saveSettings(d, em('08:00'))).toEqual({ ok: true, plan: 'from-today' });
    expect(state.config.studyWindows).toEqual([MANHA, { ...TARDE, rhythm: R50 }]);
    expect(estudos(AMANHA, '09:00', '12:00')[0]).toMatchObject({ endTime: '09:25' });
    expect(estudos(AMANHA, '14:00', '18:00').map(dur).slice(0, 3)).toEqual([50, 50, 50]);
  });

  it('com o dia já começado, mudar o ritmo de uma sessão na rotina vale de amanhã — hoje fica como está', () => {
    marcar(HOJE, '09:00', em('09:30'));
    const hoje = blocksForDay(HOJE);
    const d = draftFromConfig(state.config);
    d.week = semana([MANHA, { ...TARDE, rhythm: R50 }]);
    expect(saveSettings(d, em('10:03'))).toEqual({ ok: true, plan: 'from-tomorrow' });
    expect(blocksForDay(HOJE)).toEqual(hoje);
    expect(estudos(AMANHA, '14:00', '18:00')[0]).toMatchObject({ endTime: '14:50' });
  });

  it('um número vazio numa sessão é recusado, como no card', () => {
    const d = draftFromConfig(state.config);
    d.week = semana([MANHA, { ...TARDE, rhythm: { pomo: NaN, shortBreak: 10, longBreak: 30 } }]);
    expect(saveSettings(d, em('08:00'))).toEqual({ ok: false, reason: 'incomplete' });
  });

  it('a skill Preguiça reconhece a pausa longa DA SESSÃO (30 min na tarde de 50, 20 na manhã de 25)', () => {
    rotina([MANHA, { ...TARDE, rhythm: R50 }]);
    expect(rhythmAtMinute(AMANHA, timeToMins('09:30'))).toEqual(R25);
    expect(rhythmAtMinute(AMANHA, timeToMins('15:00'))).toEqual(R50);
    expect(rhythmAtMinute(AMANHA, timeToMins('13:00'))).toEqual(R25); // fora de sessão: o do dia
  });
});

describe('🕘 Estrutura do dia: um dia que ainda não começou', () => {
  it('a tarde de amanhã em 50, a manhã como está: as janelas guardam o ritmo, e o ritmo do dia não é tocado', () => {
    const prevista = previewDayPlan(AMANHA, [MANHA, TARDE], null, em('08:00'), 'rotina', [null, R50]);
    const r = saveDayStructure(AMANHA, { windows: [MANHA, TARDE], rhythm: null, rhythms: [R25, R50] }, em('08:00'));
    expect(r).toEqual({ ok: true, windows: false, rhythm: 'whole-day', mode: false });
    expect(state.windowOverrides[AMANHA]).toEqual({ studyWindows: [MANHA, { ...TARDE, rhythm: R50 }] });
    expect(state.dayRhythms[AMANHA]).toBeUndefined();
    expect(blocksForDay(AMANHA)).toEqual(prevista); // a prévia é o que o Salvar faz
    expect(estudos(AMANHA, '14:00', '18:00')[0]).toMatchObject({ endTime: '14:50' });
    expect(estudos(HOJE, '14:00', '18:00')[0]).toMatchObject({ endTime: '14:25' }); // só amanhã
    expect(dayEdited(AMANHA)).toBe(true);
    expect(sessionRhythms(AMANHA, state.windowOverrides[AMANHA]!.studyWindows, em('08:00'))).toEqual([
      { rhythm: R25, locked: false },
      { rhythm: R50, locked: false },
    ]);
  });

  it('as duas sessões no mesmo ritmo: o caminho de sempre (ritmo do dia), sem prender as janelas', () => {
    const r = saveDayStructure(AMANHA, { windows: [MANHA, TARDE], rhythm: null, rhythms: [R40, R40] }, em('08:00'));
    expect(r).toMatchObject({ ok: true, rhythm: 'whole-day' });
    expect(state.dayRhythms[AMANHA]).toEqual([R40]);
    expect(state.windowOverrides[AMANHA]).toBeUndefined();
  });

  it('pedir exatamente o que a rotina já tem não cria dia editado', () => {
    rotina([MANHA, { ...TARDE, rhythm: R50 }]);
    const r = saveDayStructure(AMANHA, { windows: [MANHA, { ...TARDE, rhythm: R50 }], rhythm: null, rhythms: [R25, R50] }, em('08:00'));
    expect(r).toEqual({ ok: true, windows: false, rhythm: 'unchanged', mode: false });
    expect(state.windowOverrides[AMANHA]).toBeUndefined();
    expect(dayEdited(AMANHA)).toBe(false);
  });

  it('voltar a sessão pro ritmo da rotina apaga o dia editado', () => {
    saveDayStructure(AMANHA, { windows: [MANHA, TARDE], rhythm: null, rhythms: [R25, R50] }, em('08:00'));
    const r = saveDayStructure(AMANHA, { windows: state.windowOverrides[AMANHA]!.studyWindows, rhythm: null, rhythms: [R25, R25] }, em('08:00'));
    expect(r).toMatchObject({ ok: true, rhythm: 'whole-day' });
    expect(state.windowOverrides[AMANHA]).toBeUndefined();
    expect(dayEdited(AMANHA)).toBe(false);
  });

  it('ritmo fora da faixa é recusado antes de mudar qualquer coisa', () => {
    const r = saveDayStructure(AMANHA, { windows: [MANHA, TARDE], rhythm: null, rhythms: [R25, { pomo: 0, shortBreak: 5, longBreak: 20 }] }, em('08:00'));
    expect(r).toEqual({ ok: false, reason: 'invalid-rhythm' });
    expect(state.windowOverrides).toEqual({});
  });

  it('"Restaurar rotina" devolve horários e ritmos da rotina', () => {
    saveDayStructure(AMANHA, { windows: [MANHA, TARDE], rhythm: null, rhythms: [R50, R40] }, em('08:00'));
    expect(clearDayWindows(AMANHA, em('08:00'))).toEqual({ ok: true });
    expect(state.windowOverrides[AMANHA]).toBeUndefined();
    expect(estudos(AMANHA)[0]).toMatchObject({ endTime: '09:25' });
  });
});

describe('🕘 Estrutura do dia: hoje, com a manhã já marcada', () => {
  beforeEach(() => {
    marcar(HOJE, '09:00', em('09:30'));
    marcar(HOJE, '09:30', em('10:00'));
  });

  it('a tarde em 50 às 10:03: a manhã fica idêntica, os checks e o XP no lugar', () => {
    const antes = blocksForDay(HOJE);
    const xp = computeStatsNow(em('10:03')).todayXP;
    const prevista = previewDayPlan(HOJE, [MANHA, TARDE], null, em('10:03'), 'rotina', [null, R50]);
    const r = saveDayStructure(HOJE, { windows: [MANHA, TARDE], rhythm: null, rhythms: [R25, R50] }, em('10:03'));
    expect(r).toEqual({ ok: true, windows: false, rhythm: 'from-now', mode: false });
    const depois = blocksForDay(HOJE);
    expect(depois).toEqual(prevista);
    expect(depois.filter((b) => b.time < '14:00')).toEqual(antes.filter((b) => b.time < '14:00'));
    expect(computeStatsNow(em('10:03')).todayXP).toBe(xp);
    expect(estudos(HOJE, '14:00', '18:00')[0]).toMatchObject({ endTime: '14:50' });
    expect(state.dayRhythms[HOJE]).toBeUndefined(); // a manhã não mudou: nenhuma troca no meio
  });

  it('a manhã (em andamento) em 50 às 10:03: o que começou antes fica, o resto da manhã em 50, a tarde em 25', () => {
    const antes = blocksForDay(HOJE);
    const emAndamento = antes.find((b) => b.time <= '10:03' && b.endTime > '10:03')!;
    const r = saveDayStructure(HOJE, { windows: [MANHA, TARDE], rhythm: null, rhythms: [R50, R25] }, em('10:03'));
    expect(r).toMatchObject({ ok: true, rhythm: 'from-now' });
    const depois = blocksForDay(HOJE);
    expect(depois.filter((b) => b.time <= emAndamento.time)).toEqual(antes.filter((b) => b.time <= emAndamento.time));
    const seguintes = estudos(HOJE, emAndamento.endTime, '12:00');
    expect(dur(seguintes[0]!)).toBe(50);
    expect(estudos(HOJE, '14:00', '18:00')[0]).toMatchObject({ endTime: '14:25' }); // a tarde não ouviu
    expect(state.dayRhythms[HOJE]).toEqual([{ ...R50, from: '10:03' }]);
  });

  it('a sessão que já acabou está trancada: pedir outro ritmo pra ela não muda nada', () => {
    const antes = blocksForDay(HOJE);
    expect(sessionRhythms(HOJE, [MANHA, TARDE], em('15:03')).map((s) => s.locked)).toEqual([true, false]);
    const r = saveDayStructure(HOJE, { windows: [MANHA, TARDE], rhythm: null, rhythms: [R50, R25] }, em('15:03'));
    expect(r).toEqual({ ok: true, windows: false, rhythm: 'unchanged', mode: false });
    expect(blocksForDay(HOJE)).toEqual(antes);
  });

  it('uma troca do dia feita antes (10:03 → 40) continua valendo no passado quando a tarde ganha o ritmo dela', () => {
    setDayRhythm(HOJE, R40, em('10:03'));
    const comTroca = blocksForDay(HOJE);
    // A tarde já rodava em 40 (a troca das 10:03 vale pro dia inteiro dali em diante). Às 15:03,
    // com a tarde em andamento, ela passa pra 50 — e o que começou antes das 15:03 fica igual.
    const corte = '15:03';
    const emAndamento = comTroca.find((b) => b.time <= corte && b.endTime > corte)!;
    const r = saveDayStructure(HOJE, { windows: [MANHA, TARDE], rhythm: null, rhythms: [R40, R50] }, em(corte));
    expect(r).toMatchObject({ ok: true, rhythm: 'from-now' });
    const depois = blocksForDay(HOJE);
    expect(depois.filter((b) => b.time <= emAndamento.time)).toEqual(comTroca.filter((b) => b.time <= emAndamento.time));
    expect(dur(estudos(HOJE, emAndamento.endTime, '18:00')[0]!)).toBe(50);
  });

  it('"Restaurar rotina" com a tarde em 50 já estudada: o passado fica, o resto volta pro ritmo da rotina', () => {
    saveDayStructure(HOJE, { windows: [MANHA, TARDE], rhythm: null, rhythms: [R25, R50] }, em('10:03'));
    marcar(HOJE, '14:00', em('14:50'));
    const antes = blocksForDay(HOJE);
    const xp = computeStatsNow(em('15:05')).todayXP;
    expect(clearDayWindows(HOJE, em('15:05'))).toEqual({ ok: true });
    const depois = blocksForDay(HOJE);
    const emAndamento = antes.find((b) => b.time <= '15:05' && b.endTime > '15:05')!;
    expect(depois.filter((b) => b.time <= emAndamento.time)).toEqual(antes.filter((b) => b.time <= emAndamento.time));
    expect(computeStatsNow(em('15:05')).todayXP).toBe(xp);
    expect(dur(estudos(HOJE, emAndamento.endTime, '18:00')[0]!)).toBe(25);
  });
});
