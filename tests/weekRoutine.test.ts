// A rotina por dia da semana (src/domain/weekRoutine.ts) e o que ela muda na história da config.
// O ponto mais caro: uma config SEM `weekWindows` — todo documento que já existe — tem que gerar
// exatamente o que gerava antes. A varredura de `configAt` compara com a implementação anterior,
// copiada aqui ao pé da letra.

import { describe, expect, it } from 'vitest';
import { DEFAULT_CFG } from '../src/domain/config';
import { configAt, normalizeConfigHistory, normalizeWeekWindows, recordConfigChange, sameGeneratorConfig } from '../src/domain/configHistory';
import type { ConfigHistory } from '../src/domain/configHistory';
import { hydrateUserDoc, serializeState, emptyPersistedState } from '../src/domain/persistence';
import { deriveStartEnd, draftFromConfig, normalizeConfig, weekProblem } from '../src/domain/settings';
import type { DateKey, StudyWindow, UserConfig } from '../src/domain/types';
import { WEEKDAY_KEYS, compactWeek, routineRestsOn, routineWeek, routineWindowsOn, sameSessions, weekdayIndex } from '../src/domain/weekRoutine';

const MANHA: StudyWindow[] = [{ start: '09:00', end: '12:00' }];
const DIA: StudyWindow[] = [{ start: '09:00', end: '12:00' }, { start: '14:00', end: '18:00' }];
const SABADO: StudyWindow[] = [{ start: '10:00', end: '12:00', rhythm: { pomo: 50, shortBreak: 10, longBreak: 20 } }];
const semana = (...dias: StudyWindow[][]): StudyWindow[][] => dias;

describe('weekdayIndex', () => {
  it('segunda = 0 … domingo = 6, no relógio local', () => {
    expect(weekdayIndex('2026-08-31')).toBe(0);
    expect(weekdayIndex('2026-09-02')).toBe(2);
    expect(weekdayIndex('2026-09-06')).toBe(6);
  });
});

describe('routineWindowsOn', () => {
  it('sem entrada, todo dia é a base — a semana de sete cópias de antes', () => {
    const cfg = { studyWindows: DIA };
    for (let i = 0; i < 7; i++) expect(routineWindowsOn(cfg, i)).toBe(DIA);
  });

  it('o fim de semana pausado folga sábado e domingo, e só eles', () => {
    const cfg = { studyWindows: DIA, skipWeekends: true };
    expect(routineWindowsOn(cfg, 4)).toBe(DIA);
    expect(routineWindowsOn(cfg, 5)).toEqual([]);
    expect(routineRestsOn(cfg, 6)).toBe(true);
    expect(routineRestsOn(cfg, 0)).toBe(false);
  });

  it('uma entrada explícita vence a base e o fim de semana pausado', () => {
    const cfg = { studyWindows: DIA, skipWeekends: true, weekWindows: { wed: [], sat: SABADO } };
    expect(routineRestsOn(cfg, 2)).toBe(true); // quarta de folga
    expect(routineWindowsOn(cfg, 5)).toBe(SABADO); // sábado estuda mesmo pausado
    expect(routineRestsOn(cfg, 6)).toBe(true); // domingo continua pausado
  });

  it('routineWeek devolve cópias: mexer no editor não mexe na config', () => {
    const cfg = { studyWindows: DIA, weekWindows: { sat: SABADO } };
    const w = routineWeek(cfg);
    w[5]![0]!.rhythm!.pomo = 99;
    w[0]![0]!.start = '07:00';
    expect(SABADO[0]!.rhythm!.pomo).toBe(50);
    expect(DIA[0]!.start).toBe('09:00');
  });
});

describe('compactWeek', () => {
  it('sete dias iguais não geram entrada nenhuma', () => {
    const r = compactWeek(Array.from({ length: 7 }, () => DIA), false);
    expect(r).toEqual({ studyWindows: DIA });
    expect('weekWindows' in r).toBe(false);
  });

  it('com o fim de semana pausado, sábado e domingo vazios são o padrão deles', () => {
    const r = compactWeek(semana(DIA, DIA, DIA, DIA, DIA, [], []), true);
    expect(r).toEqual({ studyWindows: DIA });
  });

  it('a base é a lista mais comum; só os dias diferentes ficam', () => {
    const r = compactWeek(semana(MANHA, DIA, DIA, DIA, MANHA, SABADO, []), false);
    expect(r.studyWindows).toEqual(DIA);
    expect(r.weekWindows).toEqual({ mon: MANHA, fri: MANHA, sat: SABADO, sun: [] });
  });

  it('empate fica com a primeira da semana', () => {
    const r = compactWeek(semana(MANHA, DIA, MANHA, DIA, [], [], []), false);
    expect(r.studyWindows).toEqual(MANHA);
    expect(r.weekWindows).toEqual({ tue: DIA, thu: DIA, fri: [], sat: [], sun: [] });
  });

  it('o pomodoro da sessão entra na comparação: mesmo horário, ritmo diferente é outro dia', () => {
    const tarde50: StudyWindow[] = [{ start: '09:00', end: '12:00', rhythm: { pomo: 50, shortBreak: 10, longBreak: 20 } }];
    const r = compactWeek(semana(MANHA, MANHA, MANHA, MANHA, tarde50, [], []), true);
    expect(r.studyWindows).toEqual(MANHA);
    expect(r.weekWindows).toEqual({ fri: tarde50 });
  });

  it('ida e volta: routineWeek(compactWeek(semana)) é a mesma semana, com ou sem fim de semana pausado', () => {
    const semanas = [
      semana(MANHA, DIA, DIA, DIA, MANHA, SABADO, []),
      semana(DIA, DIA, [], DIA, DIA, [], []),
      semana(DIA, DIA, DIA, DIA, DIA, DIA, DIA),
      semana([], [], [], [], [], SABADO, SABADO),
    ];
    for (const w of semanas) {
      for (const skip of [false, true]) {
        const c = compactWeek(w, skip);
        const volta = routineWeek({ ...c, skipWeekends: skip });
        volta.forEach((l, i) => expect(sameSessions(l, w[i]!)).toBe(true));
      }
    }
  });
});

describe('o rascunho das Configurações', () => {
  const draftDe = (cfg: UserConfig) => draftFromConfig(cfg);

  it('a config de antes da semana abre com sete dias iguais e salva igual, sem `weekWindows`', () => {
    const d = draftDe(DEFAULT_CFG);
    expect(d.week).toHaveLength(7);
    d.week.forEach((l) => expect(l).toEqual(DEFAULT_CFG.studyWindows));
    const cfg = normalizeConfig(d, DEFAULT_CFG.periodStart);
    expect('weekWindows' in cfg).toBe(false);
    expect(cfg.studyWindows).toEqual(DEFAULT_CFG.studyWindows);
  });

  it('o fim de semana pausado abre como dois dias de folga, e volta igual', () => {
    const d = draftDe({ ...DEFAULT_CFG, skipWeekends: true });
    expect(d.week[5]).toEqual([]);
    expect(d.week[6]).toEqual([]);
    const cfg = normalizeConfig(d, null);
    expect(cfg.skipWeekends).toBe(true);
    expect('weekWindows' in cfg).toBe(false);
  });

  it('uma quarta de folga e um sábado curto: sai só o que difere, e o rascunho de novo é a mesma semana', () => {
    const d = draftDe({ ...DEFAULT_CFG, skipWeekends: true });
    d.week[2] = [];
    d.week[5] = SABADO.map((w) => ({ ...w, rhythm: { ...w.rhythm! } }));
    const cfg = normalizeConfig(d, null);
    expect(cfg.weekWindows).toEqual({ wed: [], sat: SABADO });
    const de_novo = draftDe(cfg);
    de_novo.week.forEach((l, i) => expect(sameSessions(l, d.week[i]!)).toBe(true));
  });

  it('o ritmo igual ao do card sai da sessão em qualquer dia', () => {
    const d = draftDe(DEFAULT_CFG);
    d.week[5] = [{ start: '10:00', end: '12:00', rhythm: { pomo: 25, shortBreak: 5, longBreak: 20 } }];
    const cfg = normalizeConfig(d, null);
    expect(cfg.weekWindows?.sat).toEqual([{ start: '10:00', end: '12:00' }]);
  });

  it('weekProblem: um dia com sessão sem nenhuma válida, ou a semana inteira de folga', () => {
    expect(weekProblem(semana(DIA, DIA, DIA, DIA, DIA, [], []))).toBeNull();
    expect(weekProblem(semana(DIA, [{ start: '18:00', end: '09:00' }], DIA, DIA, DIA, [], []))).toEqual({ kind: 'empty-day', day: 1 });
    expect(weekProblem(semana([], [], [], [], [], [], []))).toEqual({ kind: 'all-rest' });
  });
});

// ---------------------------------------------------------------- a história, dia a dia

/** `configAt` como era antes da semana editável — copiado ao pé da letra. */
function configAtAntes(cfg: UserConfig, history: ConfigHistory, dateKey: DateKey): UserConfig {
  for (const snap of history) {
    if (snap.until >= dateKey) {
      return {
        ...cfg,
        studyWindows: snap.studyWindows,
        pomo: snap.pomo,
        shortBreak: snap.shortBreak,
        longBreak: snap.longBreak,
        ...deriveStartEnd(snap.studyWindows),
      };
    }
  }
  return cfg;
}

const dias = (de: DateKey, n: number): DateKey[] => {
  const out: DateKey[] = [];
  const d = new Date(`${de}T12:00:00`);
  for (let i = 0; i < n; i++) {
    out.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
    d.setDate(d.getDate() + 1);
  }
  return out;
};

describe('configAt sem `weekWindows` — o passado não se mexe', () => {
  it('varredura: janelas × ritmos × histórias × dias, igual à de antes, chave por chave', () => {
    const janelas: StudyWindow[][] = [DIA, MANHA, [{ start: '19:00', end: '23:00' }], [{ start: '08:00', end: '18:00', rhythm: { pomo: 50, shortBreak: 10, longBreak: 30 } }]];
    const ritmos = [
      { pomo: 25, shortBreak: 5, longBreak: 20 },
      { pomo: 50, shortBreak: 10, longBreak: 30 },
    ];
    let comparados = 0;
    for (const atual of janelas) {
      for (const r of ritmos) {
        const cfg: UserConfig = { ...DEFAULT_CFG, ...r, studyWindows: atual, ...deriveStartEnd(atual) };
        for (const skip of [false, true]) {
          const c = { ...cfg, skipWeekends: skip };
          const historias: ConfigHistory[] = [
            [],
            [{ until: '2026-09-02', studyWindows: MANHA, pomo: 40, shortBreak: 8, longBreak: 15 }],
            [
              { until: '2026-08-25', studyWindows: DIA, pomo: 25, shortBreak: 5, longBreak: 20 },
              { until: '2026-09-04', studyWindows: [{ start: '07:00', end: '10:00' }], pomo: 30, shortBreak: 5, longBreak: 25 },
            ],
          ];
          for (const h of historias) {
            for (const dia of dias('2026-08-20', 30)) {
              const novo = configAt(c, h, dia);
              const velho = configAtAntes(c, h, dia);
              expect(novo).toEqual(velho);
              expect(Object.keys(novo)).toEqual(Object.keys(velho));
              if (h.length === 0) expect(novo).toBe(c);
              comparados++;
            }
          }
        }
      }
    }
    expect(comparados).toBe(1440);
  });
});

describe('configAt com a semana', () => {
  const cfg: UserConfig = { ...DEFAULT_CFG, studyWindows: DIA, ...deriveStartEnd(DIA), weekWindows: { wed: [], sat: SABADO } };

  it('cada dia ganha as sessões do dia da semana dele', () => {
    expect(configAt(cfg, [], '2026-09-01').studyWindows).toBe(DIA); // terça
    expect(configAt(cfg, [], '2026-09-02').studyWindows).toEqual([]); // quarta de folga
    expect(configAt(cfg, [], '2026-09-05').studyWindows).toBe(SABADO);
    // a folga não leva o início e o fim pro fallback 09–18 de uma lista vazia
    expect(configAt(cfg, [], '2026-09-02').start).toBe('09:00');
    expect(configAt(cfg, [], '2026-09-05').start).toBe('10:00');
  });

  it('a semana de uma versão antiga vale nos dias dela, e a atual nos de depois', () => {
    const h: ConfigHistory = [{ until: '2026-09-02', studyWindows: MANHA, pomo: 25, shortBreak: 5, longBreak: 20, weekWindows: { thu: [] } }];
    const atual: UserConfig = { ...cfg, weekWindows: { wed: [] } };
    expect(configAt(atual, h, '2026-09-02').studyWindows).toBe(MANHA); // a quarta de antes estudava
    expect(configAt(atual, h, '2026-08-27').studyWindows).toEqual([]); // a quinta de antes folgava
    expect(configAt(atual, h, '2026-09-09').studyWindows).toEqual([]); // a quarta de agora folga
    expect(configAt(atual, h, '2026-09-10').studyWindows).toBe(DIA); // a quinta de agora estuda
  });

  it('uma versão antiga SEM semana não herda a semana de hoje', () => {
    const h: ConfigHistory = [{ until: '2026-09-02', studyWindows: MANHA, pomo: 25, shortBreak: 5, longBreak: 20 }];
    const antes = configAt(cfg, h, '2026-09-02');
    expect(antes.studyWindows).toBe(MANHA);
    expect('weekWindows' in antes).toBe(false);
  });
});

describe('a história guarda a semana', () => {
  const base: UserConfig = { ...DEFAULT_CFG, studyWindows: DIA, ...deriveStartEnd(DIA) };

  it('a mesma semana escrita de outro jeito não é mudança', () => {
    const a = { ...base, weekWindows: { sat: SABADO } };
    const b = { ...base, studyWindows: DIA, weekWindows: { mon: DIA, sat: SABADO } };
    expect(sameGeneratorConfig(a, b)).toBe(true);
    expect(sameGeneratorConfig(base, { ...base, weekWindows: { wed: [] } })).toBe(false);
  });

  it('folgar a quarta a partir de hoje guarda a semana de antes, sem a chave quando não havia', () => {
    const r = recordConfigChange([], base, { ...base, weekWindows: { wed: [] } }, { today: '2026-09-02', todayHasFacts: true, periodStart: '2026-08-01' });
    expect(r!.appliesFrom).toBe('2026-09-03');
    expect(r!.history).toHaveLength(1);
    expect('weekWindows' in r!.history[0]!).toBe(false);
    const volta = recordConfigChange(r!.history, { ...base, weekWindows: { wed: [] } }, base, { today: '2026-09-10', todayHasFacts: false, periodStart: '2026-08-01' });
    expect(volta!.history[1]).toMatchObject({ until: '2026-09-09', weekWindows: { wed: [] } });
  });

  it('o documento: lê só os dias da semana com lista, e guarda o que leu', () => {
    expect(normalizeWeekWindows(undefined)).toBeUndefined();
    expect(normalizeWeekWindows({ foo: [] })).toBeUndefined();
    expect(normalizeWeekWindows({ wed: [], sat: [{ start: '10:00', end: '12:00', rhythm: { pomo: 50, shortBreak: 10, longBreak: 20 } }], tue: 'x' })).toEqual({ wed: [], sat: SABADO });
    const h = normalizeConfigHistory([{ until: '2026-09-02', studyWindows: DIA, pomo: 25, shortBreak: 5, longBreak: 20, weekWindows: { wed: [] } }]);
    expect(h[0]!.weekWindows).toEqual({ wed: [] });
  });

  it('hydrate e serialize: a semana vai e volta; doc antigo abre sem a chave', () => {
    const s = emptyPersistedState();
    s.config = { ...s.config, weekWindows: { wed: [], sat: SABADO } };
    const doc = JSON.parse(JSON.stringify(serializeState(s)));
    expect(doc.config.weekWindows).toEqual({ wed: [], sat: SABADO });
    const lido = hydrateUserDoc(doc);
    expect(lido.config.weekWindows).toEqual({ wed: [], sat: SABADO });
    const antigo = hydrateUserDoc({ config: { studyWindows: DIA, pomo: 25, shortBreak: 5, longBreak: 20 } });
    expect('weekWindows' in antigo.config).toBe(false);
    const lixo = hydrateUserDoc({ config: { studyWindows: DIA, pomo: 25, shortBreak: 5, longBreak: 20, weekWindows: { foo: 1 } } });
    expect('weekWindows' in lixo.config).toBe(false);
    expect(WEEKDAY_KEYS).toHaveLength(7);
  });
});
