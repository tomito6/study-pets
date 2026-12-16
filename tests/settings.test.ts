import { describe, expect, it } from 'vitest';
import { DEFAULT_CFG } from '../src/domain/config';
import { generateBlocks } from '../src/domain/planner';
import { blockMins, timeToMins } from '../src/domain/time';
import type { PlannerConfig } from '../src/domain/types';
import {
  defaultDraft,
  deriveStartEnd,
  draftFromConfig,
  fitStudySuggestions,
  formatCompact,
  formatWindowDuration,
  nextWindowAfter,
  normalizeConfig,
  sanitizeDailyStudyMin,
  summarizeConfig,
} from '../src/domain/settings';

describe('rascunho ↔ config', () => {
  it('config vira rascunho com números em string e janelas copiadas', () => {
    const d = draftFromConfig({ ...DEFAULT_CFG, pomo: 50, periodEnd: '2026-12-31' });
    expect(d.pomo).toBe('50');
    expect(d.periodEnd).toBe('2026-12-31');
    expect(d.week).toEqual(Array.from({ length: 7 }, () => [{ start: '09:00', end: '18:00' }]));
    expect(d.week[0]).not.toBe(DEFAULT_CFG.studyWindows);
    expect(d.week[0]![0]).not.toBe(DEFAULT_CFG.studyWindows[0]);
  });

  it('o bloqueio de sites vai e volta: a lista vira texto no rascunho e domínios na config', () => {
    const d = draftFromConfig({ ...DEFAULT_CFG, hardcore: { enabled: true }, siteBlock: { enabled: true, mode: 'whitelist', sites: ['wikipedia.org', 'moodle.tum.de'] } });
    expect(d.hardcore).toBe(true);
    expect(d.siteBlock).toBe(true);
    expect(d.siteBlockMode).toBe('whitelist');
    expect(d.siteBlockSites).toBe('wikipedia.org\nmoodle.tum.de');
    const cfg = normalizeConfig({ ...d, siteBlockSites: 'https://www.YouTube.com/x, wikipedia.org\n\nwikipedia.org' }, null);
    expect(cfg.hardcore).toEqual({ enabled: true });
    expect(cfg.siteBlock).toEqual({ enabled: true, mode: 'whitelist', sites: ['youtube.com', 'wikipedia.org'] });
    // Config de antes do modo (sem o campo): desligado.
    const antiga = draftFromConfig({ ...DEFAULT_CFG, hardcore: undefined as never, siteBlock: undefined as never });
    expect(antiga.hardcore).toBe(false);
    expect(antiga.siteBlock).toBe(false);
    expect(antiga.siteBlockSites).toBe('');
    expect(defaultDraft().hardcore).toBe(false);
    expect(defaultDraft().siteBlock).toBe(false);
  });

  it('config antiga sem studyWindows vira uma janela start→end', () => {
    const d = draftFromConfig({ ...DEFAULT_CFG, studyWindows: [], start: '08:00', end: '12:00' });
    expect(d.week[3]).toEqual([{ start: '08:00', end: '12:00' }]);
  });

  it('normalizar preserva o periodStart passado e deriva start/end das janelas válidas', () => {
    const cfg = normalizeConfig(
      { ...defaultDraft(), week: Array.from({ length: 7 }, () => [{ start: '15:00', end: '18:00' }, { start: '09:00', end: '12:00' }, { start: '20:00', end: '19:00' }]) },
      '2026-09-01',
    );
    expect(cfg.periodStart).toBe('2026-09-01');
    expect(cfg.studyWindows).toHaveLength(2); // a inválida cai fora
    expect(cfg.start).toBe('09:00');
    expect(cfg.end).toBe('18:00');
    expect(cfg.periodEnd).toBeNull();
    expect('weekWindows' in cfg).toBe(false); // sete dias iguais: o documento de antes da semana
  });

  it('campo numérico vazio vira NaN (quem salva decide)', () => {
    expect(Number.isNaN(normalizeConfig({ ...defaultDraft(), pomo: '' }, null).pomo)).toBe(true);
  });

  it('meta diária é grampeada em 15–240 e cai em 60 se não for número', () => {
    expect(sanitizeDailyStudyMin(5)).toBe(15);
    expect(sanitizeDailyStudyMin(999)).toBe(240);
    expect(sanitizeDailyStudyMin(NaN)).toBe(60);
    expect(sanitizeDailyStudyMin(90)).toBe(90);
  });

  it('"↺ Padrão" volta tudo ao default, sem data de fim', () => {
    const d = defaultDraft();
    expect(d.pomo).toBe('25');
    expect(d.periodEnd).toBe('');
    expect(d.week).toEqual(Array.from({ length: 7 }, () => [{ start: '09:00', end: '18:00' }]));
  });
});

describe('janelas', () => {
  it('formata a duração ao lado da janela', () => {
    expect(formatWindowDuration(90)).toBe('1h 30min');
    expect(formatWindowDuration(120)).toBe('2h');
    expect(formatWindowDuration(45)).toBe('45min');
  });

  it('a janela nova começa onde a última terminou, com 3h (até 23:59)', () => {
    expect(nextWindowAfter([{ start: '09:00', end: '12:00' }])).toEqual({ start: '12:00', end: '15:00' });
    expect(nextWindowAfter([{ start: '09:00', end: '22:00' }])).toEqual({ start: '22:00', end: '23:59' });
    expect(nextWindowAfter([])).toEqual({ start: '09:00', end: '12:00' });
  });

  describe('em hoje, a janela nova começa agora (2026-12-15)', () => {
    const rotina = [{ start: '09:00', end: '18:00' }];

    it('depois do plano: no minuto exato de agora, com 3h', () => {
      expect(nextWindowAfter(rotina, '19:07')).toEqual({ start: '19:07', end: '22:07' });
      expect(nextWindowAfter([], '14:32')).toEqual({ start: '14:32', end: '17:32' }); // a folga de hoje
    });

    it('agora dentro de uma janela: começa onde ela acaba, que é o livre mais perto', () => {
      expect(nextWindowAfter(rotina, '10:10')).toEqual({ start: '18:00', end: '21:00' });
      // Duas janelas coladas: o começo é empurrado pelas duas.
      expect(nextWindowAfter([{ start: '09:00', end: '12:00' }, { start: '12:00', end: '15:00' }], '10:00')).toEqual({ start: '15:00', end: '18:00' });
    });

    it('agora num buraco entre duas janelas: preenche o buraco, sem passar da seguinte', () => {
      const duas = [{ start: '09:00', end: '12:00' }, { start: '14:00', end: '18:00' }];
      expect(nextWindowAfter(duas, '12:20')).toEqual({ start: '12:20', end: '14:00' });
      expect(nextWindowAfter(duas, '10:00')).toEqual({ start: '12:00', end: '14:00' });
    });

    it('antes da primeira janela: termina onde ela começa — o Salvar aceita, nada sobrepõe', () => {
      expect(nextWindowAfter(rotina, '08:00')).toEqual({ start: '08:00', end: '09:00' });
    });

    it('perto da meia-noite: vai até 23:59; sem minuto livre, a regra de sempre', () => {
      expect(nextWindowAfter(rotina, '22:30')).toEqual({ start: '22:30', end: '23:59' });
      expect(nextWindowAfter([{ start: '09:00', end: '23:59' }], '23:00')).toEqual(nextWindowAfter([{ start: '09:00', end: '23:59' }]));
    });

    it('janela inválida no meio da edição não segura o começo', () => {
      expect(nextWindowAfter([{ start: '20:00', end: '19:00' }], '19:30')).toEqual({ start: '19:30', end: '22:30' });
    });
  });

  it('deriva start/end com defaults quando não há janela válida', () => {
    expect(deriveStartEnd([])).toEqual({ start: '09:00', end: '18:00' });
  });
});

describe('resumo do dia — a janela fecha no minuto que ela promete', () => {
  const base = { pomo: 25, shortBreak: 5, longBreak: 20, dailyStudyMin: 60 };
  const dia = (start: string, end: string, over: Partial<PlannerConfig> = {}) =>
    summarizeConfig({ ...base, ...over, start, end, studyWindows: [{ start, end }] } as PlannerConfig);

  it('o dia padrão fecha às 18:00 — não sobram mais os 20 min da pausa longa descartada', () => {
    const s = dia('09:00', '18:00');
    if (s.kind !== 'ok') throw new Error('devia gerar blocos');
    expect(s.actualEnd).toBe('18:00');
    expect(s.diffMins).toBe(0);
  });

  it('a sobra do tamanho da pausa curta também acabou', () => {
    for (const [ini, fim] of [['18:00', '23:00'], ['10:00', '16:00'], ['13:00', '19:00']] as const) {
      const s = dia(ini, fim);
      if (s.kind !== 'ok') throw new Error('devia gerar blocos');
      expect(s.diffMins, `${ini}-${fim}`).toBe(0);
    }
  });

  it('em ritmo nenhum sobra tempo sem bloco numa janela só', () => {
    const ritmos: Array<[number, number, number]> = [[25, 5, 20], [25, 5, 15], [50, 10, 30], [45, 5, 20], [90, 15, 60]];
    for (const [pomo, shortBreak, longBreak] of ritmos) {
      for (let d = 30; d <= 600; d += 5) {
        const fim = `${String(9 + Math.floor(d / 60)).padStart(2, '0')}:${String(d % 60).padStart(2, '0')}`;
        const s = dia('09:00', fim, { pomo, shortBreak, longBreak });
        if (s.kind !== 'ok') continue;
        expect(s.diffMins, `${pomo}/${shortBreak}/${longBreak} 09:00-${fim}`).toBe(0);
      }
    }
  });

  it('o aviso continua vivo pra sobra de verdade: uma segunda janela curta demais pro pomo', () => {
    const s = summarizeConfig({
      ...base, pomo: 50, shortBreak: 10, longBreak: 30, start: '09:00', end: '11:15',
      studyWindows: [{ start: '09:00', end: '10:00' }, { start: '11:00', end: '11:15' }],
    } as PlannerConfig);
    if (s.kind !== 'ok') throw new Error('devia gerar blocos');
    expect(s.diffMins).toBeLessThan(0); // 15 min não cabem num pomo de 50
  });
});

describe('resumo do dia', () => {
  it('avisa quando falta número, quando não há janela e quando não gera bloco', () => {
    expect(summarizeConfig({ ...DEFAULT_CFG, pomo: NaN })).toEqual({ kind: 'warn', reason: 'incomplete' });
    expect(summarizeConfig({ ...DEFAULT_CFG, studyWindows: [{ start: '12:00', end: '09:00' }] })).toEqual({ kind: 'warn', reason: 'no-windows' });
    expect(summarizeConfig({ ...DEFAULT_CFG, studyWindows: [{ start: '13:00', end: '13:10' }],  pomo: 25 })).toEqual({ kind: 'warn', reason: 'no-blocks' });
  });

  it('conta pomos, minutos, XP e diz onde o dia termina', () => {
    // 09:00–10:00 com pomo 25 + pausa 5: 25 + 5 + 25 e sobram 5 min, que esticam o
    // segundo estudo até as 10:00 em vez de morrer ali (mudança de 2026-09-10).
    const s = summarizeConfig({ ...DEFAULT_CFG,  studyWindows: [{ start: '09:00', end: '10:00' }], start: '09:00', end: '10:00' });
    expect(s.kind).toBe('ok');
    if (s.kind !== 'ok') return;
    expect(s.pomos).toBe(2);
    expect(s.studyMins).toBe(55);
    expect(s.pauseMins).toBe(5);
    expect(s.totalXP).toBe(115);
    expect(s.actualEnd).toBe('10:00');
    expect(s.diffMins).toBe(0); // a janela fecha no minuto que ela promete
  });

  it('formato compacto dos tiles', () => {
    expect(formatCompact(0)).toBe('0min');
    expect(formatCompact(45)).toBe('45min');
    expect(formatCompact(120)).toBe('2h');
    expect(formatCompact(90)).toBe('1h30');
  });
});

describe('encaixar estudo', () => {
  const base = { ...DEFAULT_CFG,  studyWindows: [{ start: '09:00', end: '12:00' }], start: '09:00', end: '12:00' };

  it('devolve até 3 sugestões, a melhor primeiro, dentro da flexibilidade', () => {
    const top = fitStudySuggestions(base, [], { pomo: 25, short: 5, long: 20, flex: 10 });
    expect(top.length).toBeGreaterThan(0);
    expect(top.length).toBeLessThanOrEqual(3);
    for (let i = 1; i < top.length; i++) expect(top[i - 1]!.score).toBeGreaterThanOrEqual(top[i]!.score);
    for (const s of top) {
      expect(s.pomo).toBeGreaterThanOrEqual(15);
      expect(s.pomo).toBeLessThanOrEqual(35);
      expect(s.short).toBeGreaterThanOrEqual(3);
      expect(s.short).toBeLessThanOrEqual(15);
    }
  });

  it('respeita os eventos do dia', () => {
    const semEvento = fitStudySuggestions(base, [], { pomo: 25, short: 5, long: 20, flex: 5 })[0]!;
    const comEvento = fitStudySuggestions(base, [{ name: 'Aula', start: '10:00', end: '11:00', countsAsStudy: false }], { pomo: 25, short: 5, long: 20, flex: 5 })[0]!;
    expect(comEvento.studyTotal).toBeLessThan(semEvento.studyTotal);
  });

  describe('o pomodoro de uma sessão (o 🎯 da linha dela)', () => {
    const manha = { start: '09:00', end: '12:00', rhythm: { pomo: 50, shortBreak: 10, longBreak: 30 } };
    const tarde = { start: '14:00', end: '17:50' };
    const duas = { ...DEFAULT_CFG, studyWindows: [manha, tarde], start: '09:00', end: '17:50' };
    const ideal = { pomo: 25, short: 5, long: 20, flex: 10 };

    it('mede só o horário da sessão, e a manhã não se mexe', () => {
      const top = fitStudySuggestions(duas, [], ideal, 1);
      expect(top.length).toBeGreaterThan(0);
      const manhaAntes = generateBlocks(duas, []).filter((b) => b.time < '12:00');
      for (const s of top) {
        // Nada passa do fim da tarde, e o estudo contado cabe nela (3h50).
        expect(s.lastEnd).toBeLessThanOrEqual(timeToMins('17:50'));
        expect(s.lastEnd).toBeGreaterThan(timeToMins('14:00'));
        expect(s.studyTotal).toBeLessThanOrEqual(230);
        const aplicada = { ...duas, studyWindows: [manha, { ...tarde, rhythm: { pomo: s.pomo, shortBreak: s.short, longBreak: s.long } }] };
        expect(generateBlocks(aplicada, []).filter((b) => b.time < '12:00')).toEqual(manhaAntes);
      }
    });

    it('com todas as sessões no ritmo delas o card não encaixa nada — o 🎯 de cada uma, sim', () => {
      const proprias = { ...duas, studyWindows: [manha, { ...tarde, rhythm: { pomo: 25, shortBreak: 5, longBreak: 20 } }] };
      // O card varia e o plano não: todas as sugestões dele dão o mesmo estudo.
      const peloCard = fitStudySuggestions(proprias, [], ideal);
      expect(new Set(peloCard.map((s) => s.studyTotal)).size).toBe(1);
      // A manhã encaixada pelo 🎯 dela: o estudo muda com o ritmo, e tudo fica antes do meio-dia.
      const pelaManha = fitStudySuggestions(proprias, [], { pomo: 50, short: 10, long: 30, flex: 10 }, 0);
      expect(pelaManha.length).toBeGreaterThan(0);
      for (const s of pelaManha) expect(s.lastEnd).toBeLessThanOrEqual(timeToMins('12:00'));
      expect(pelaManha[0]!.studyTotal).toBeGreaterThanOrEqual(generateBlocks(proprias, []).filter((b) => b.type === 'estudo' && b.time < '12:00').reduce((t, b) => t + blockMins(b), 0));
    });

    it('sem a sessão, é o encaixe de sempre; sessão que não existe não sugere nada', () => {
      expect(fitStudySuggestions(base, [], ideal, undefined)).toEqual(fitStudySuggestions(base, [], ideal));
      expect(fitStudySuggestions(duas, [], ideal, 5)).toEqual([]);
    });
  });
});
