// O pomodoro de cada sessão (`StudyWindow.rhythm`, 2026-11-29): uma manhã de 50 e uma tarde
// de 25 no mesmo dia. Puro: o gerador, a leitura do documento, a história da config e as
// funções do "Parar por aqui" e do "Restaurar rotina".
//
// As duas promessas que este arquivo cobra:
// 1. Sem o campo, nada muda (todo plano que já existe sai igual).
// 2. Uma sessão com ritmo próprio só ouve as trocas de ritmo feitas DENTRO dela — o ritmo do
//    dia inteiro e as trocas de antes dela não a alcançam.

import { describe, expect, it } from 'vitest';
import { DEFAULT_CFG } from '../src/domain/config';
import { normalizeConfigHistory, normalizeStudyWindows, recordConfigChange } from '../src/domain/configHistory';
import { normalizeWindowRhythm, windowRhythmAt, withDayRhythm } from '../src/domain/dayRhythm';
import { routineAfter, stopDayAt } from '../src/domain/dayWindows';
import { emptyPersistedState, hydrateUserDoc, serializeState } from '../src/domain/persistence';
import { generateBlocks } from '../src/domain/planner';
import { defaultDraft, hasMissingNumbers, normalizeConfig } from '../src/domain/settings';
import { timeToMins } from '../src/domain/time';
import type { LiveRhythm, PauseRecord, StudyBlock, StudyEvent, StudyWindow, UserConfig } from '../src/domain/types';

const R25 = { pomo: 25, shortBreak: 5, longBreak: 20 };
const R50 = { pomo: 50, shortBreak: 10, longBreak: 30 };
const R40 = { pomo: 40, shortBreak: 8, longBreak: 15 };
const cfg = (windows: StudyWindow[], r: LiveRhythm = R25): UserConfig => ({
  ...DEFAULT_CFG,
  studyWindows: windows,
  start: windows[0]!.start,
  end: windows[windows.length - 1]!.end,
  ...r,
});
const MANHA = { start: '09:00', end: '12:00' };
const TARDE = { start: '14:00', end: '18:00' };
const dur = (b: StudyBlock) => timeToMins(b.endTime) - timeToMins(b.time);
const estudosEntre = (bs: StudyBlock[], de: string, ate: string) => bs.filter((b) => b.type === 'estudo' && b.time >= de && b.time < ate);

describe('gerador: cada sessão com o pomodoro dela', () => {
  it('a manhã em 50 e a tarde no ritmo da rotina', () => {
    const plano = generateBlocks(cfg([{ ...MANHA, rhythm: R50 }, TARDE]), []);
    expect(estudosEntre(plano, '09:00', '12:00').map(dur).slice(0, 2)).toEqual([50, 50]);
    expect(plano.find((b) => b.time === '09:50')).toMatchObject({ type: 'pausa', endTime: '10:00' });
    expect(estudosEntre(plano, '14:00', '18:00').map(dur).slice(0, 3)).toEqual([25, 25, 25]);
    expect(plano.find((b) => b.time === '14:25')).toMatchObject({ endTime: '14:30' });
  });

  it('sem o campo — ou com ele igual ao da config — o plano é byte a byte o de sempre', () => {
    const almoco: StudyEvent = { name: '🍽️ Almoço', start: '12:30', end: '13:30', countsAsStudy: false };
    const aula: StudyEvent = { name: 'Aula', start: '15:10', end: '16:00', countsAsStudy: true };
    const pausas: PauseRecord[] = [{ at: '09:10', secs: 400 }];
    const janelas: StudyWindow[][] = [
      [{ start: '09:00', end: '18:00' }],
      [MANHA, TARDE],
      [{ start: '07:30', end: '11:45' }, { start: '13:10', end: '17:20' }, { start: '19:00', end: '22:00' }],
    ];
    for (const ws of janelas)
      for (const r of [R25, R50, R40, { pomo: 30, shortBreak: 7, longBreak: 25 }])
        for (const ev of [[], [almoco], [almoco, aula]])
          for (const ps of [[], pausas]) {
            const base = generateBlocks(cfg(ws, r), ev, ps);
            const comCampo = generateBlocks(cfg(ws.map((w) => ({ ...w, rhythm: { ...r } })), r), ev, ps);
            expect(comCampo).toEqual(base);
          }
  });

  it('o ritmo do dia inteiro não alcança a sessão que tem o dela', () => {
    const dia = withDayRhythm(cfg([{ ...MANHA, rhythm: R50 }, TARDE]), [R40]);
    const plano = generateBlocks(dia, []);
    expect(estudosEntre(plano, '09:00', '12:00')[0]).toMatchObject({ endTime: '09:50' }); // a dela
    expect(estudosEntre(plano, '14:00', '18:00')[0]).toMatchObject({ endTime: '14:40' }); // a do dia
  });

  it('uma troca feita ANTES da sessão não a alcança; uma feita dentro dela, sim', () => {
    const ws = [MANHA, { ...TARDE, rhythm: R50 }];
    // Troca às 10:00 pra 40: a manhã muda, a tarde (com ritmo próprio, começa às 14h) não.
    const antes = generateBlocks({ ...cfg(ws), rhythmChanges: [{ at: '10:00', ...R40 }] }, []);
    expect(estudosEntre(antes, '14:00', '18:00')[0]).toMatchObject({ endTime: '14:50' });
    expect(estudosEntre(antes, '10:00', '12:00')[0]).toMatchObject({ time: '10:00', endTime: '10:40' });
    // Troca às 15:00, dentro da tarde: vale dali em diante.
    const dentro = generateBlocks({ ...cfg(ws), rhythmChanges: [{ at: '15:00', ...R40 }] }, []);
    expect(estudosEntre(dentro, '14:00', '15:00').map(dur)).toEqual([50]);
    expect(estudosEntre(dentro, '15:00', '18:00')[0]).toMatchObject({ time: '15:00', endTime: '15:40' });
  });

  it('windowRhythmAt diz o mesmo que o gerador, bloco por bloco', () => {
    const ws = [{ ...MANHA, rhythm: R50 }, TARDE, { start: '19:00', end: '21:00', rhythm: R40 }];
    const entries = [R25, { ...R40, from: '10:40' }, { ...R50, from: '15:00' }];
    const plano = generateBlocks(withDayRhythm(cfg(ws), entries), []);
    for (const b of plano.filter((x) => x.type === 'estudo' && !x.mini)) {
      const w = ws.find((x) => timeToMins(x.start) <= timeToMins(b.time) && timeToMins(b.time) < timeToMins(x.end))!;
      const r = windowRhythmAt(w, R25, entries, timeToMins(b.time));
      // O último estudo de uma sessão pode esticar com a sobra; os outros têm o pomo exato.
      if (b.endTime !== w.end) expect(dur(b), `${b.time}`).toBe(r.pomo);
    }
  });
});

describe('o documento', () => {
  it('normalizeWindowRhythm: três inteiros de 1 a 600, ou nada', () => {
    expect(normalizeWindowRhythm(R50)).toEqual(R50);
    expect(normalizeWindowRhythm({ ...R50, extra: 1 })).toEqual(R50);
    expect(normalizeWindowRhythm({ pomo: 0, shortBreak: 5, longBreak: 20 })).toBeUndefined();
    expect(normalizeWindowRhythm({ pomo: 25.5, shortBreak: 5, longBreak: 20 })).toBeUndefined();
    expect(normalizeWindowRhythm(null)).toBeUndefined();
    expect(normalizeWindowRhythm([25, 5, 20])).toBeUndefined();
  });

  it('a rotina guarda o ritmo de cada sessão, e um inválido some na leitura em vez de quebrar o dia', () => {
    const s = emptyPersistedState();
    s.config = { ...s.config, studyWindows: [{ ...MANHA, rhythm: R50 }, TARDE] };
    s.windowOverrides = { '2026-09-03': { studyWindows: [{ ...MANHA, rhythm: R40 }] } };
    const lido = hydrateUserDoc(JSON.parse(JSON.stringify(serializeState(s))));
    expect(lido.config.studyWindows).toEqual([{ ...MANHA, rhythm: R50 }, TARDE]);
    expect(lido.windowOverrides['2026-09-03']!.studyWindows).toEqual([{ ...MANHA, rhythm: R40 }]);

    const ruim = serializeState(s) as unknown as { config: { studyWindows: unknown[] } };
    ruim.config.studyWindows = [{ ...MANHA, rhythm: { pomo: 'x', shortBreak: 5, longBreak: 20 } }, TARDE];
    expect(hydrateUserDoc(JSON.parse(JSON.stringify(ruim))).config.studyWindows).toEqual([MANHA, TARDE]);
  });

  it('as janelas do dia e as da história leem o ritmo da sessão', () => {
    expect(normalizeStudyWindows([{ ...MANHA, rhythm: R50 }, { ...TARDE, rhythm: { pomo: -1 } }])).toEqual([{ ...MANHA, rhythm: R50 }, TARDE]);
    const h = normalizeConfigHistory([{ until: '2026-09-01', studyWindows: [{ ...MANHA, rhythm: R50 }, TARDE], ...R25 }]);
    expect(h[0]!.studyWindows).toEqual([{ ...MANHA, rhythm: R50 }, TARDE]);
  });

  it('mudar só o ritmo de uma sessão é uma mudança de config: a versão anterior vai pra história', () => {
    const velha = { ...DEFAULT_CFG, studyWindows: [MANHA, TARDE] };
    const nova = { ...velha, studyWindows: [MANHA, { ...TARDE, rhythm: R50 }] };
    const r = recordConfigChange([], velha, nova, { today: '2026-09-02', todayHasFacts: true, periodStart: '2026-08-01' });
    expect(r).not.toBeNull();
    expect(r!.history[0]!.studyWindows).toEqual([MANHA, TARDE]);
  });
});

describe('as Configurações', () => {
  /** A mesma lista nos sete dias da semana (o rascunho guarda um dia por linha). */
  const semana = (l: StudyWindow[]): StudyWindow[][] => Array.from({ length: 7 }, () => l.map((w) => ({ ...w })));

  it('o ritmo de uma sessão igual ao card some (ela volta a seguir o card); diferente, fica', () => {
    const d = { ...defaultDraft(), week: semana([{ ...MANHA, rhythm: { ...R25 } }, { ...TARDE, rhythm: R50 }]) };
    expect(normalizeConfig(d, '2026-08-01').studyWindows).toEqual([MANHA, { ...TARDE, rhythm: R50 }]);
  });

  it('com uma sessão só, o ritmo próprio fica — no editor da semana a linha dele aparece sempre (um sábado curto tem o ritmo dele)', () => {
    const d = { ...defaultDraft(), week: semana([{ ...MANHA, rhythm: R50 }]) };
    expect(normalizeConfig(d, '2026-08-01').studyWindows).toEqual([{ ...MANHA, rhythm: R50 }]);
  });

  it('um número vazio numa sessão não deixa salvar — em qualquer dia da semana', () => {
    const d = { ...defaultDraft(), week: semana([MANHA, { ...TARDE, rhythm: { pomo: NaN, shortBreak: 10, longBreak: 30 } }]) };
    expect(hasMissingNumbers(normalizeConfig(d, '2026-08-01'))).toBe(true);
    const sabado = semana([MANHA]);
    sabado[5] = [{ ...MANHA, rhythm: { pomo: NaN, shortBreak: 10, longBreak: 30 } }];
    expect(hasMissingNumbers(normalizeConfig({ ...defaultDraft(), week: sabado }, '2026-08-01'))).toBe(true);
  });
});

describe('"Parar por aqui" e "Restaurar rotina" guardam o ritmo da sessão', () => {
  const em = (hm: string) => new Date(`2026-09-02T${hm}:00`);

  it('a sessão cortada vira corrida com o ritmo DELA, não o do dia', () => {
    const r = stopDayAt([MANHA, { ...TARDE, rhythm: R50 }], em('15:20'), R25);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.windows).toEqual([
      { ...MANHA, live: { ...R25, whole: true } },
      { start: '14:00', end: '15:20', rhythm: R50, live: R50 },
    ]);
  });

  it('a rotina que volta depois da corrida traz o ritmo de cada sessão', () => {
    const r = routineAfter([{ start: '09:00', end: '10:12', live: R25 }], [MANHA, { ...TARDE, rhythm: R50 }], em('10:12'));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.windows.find((w) => w.start === '14:00')).toEqual({ ...TARDE, rhythm: R50 });
  });
});
