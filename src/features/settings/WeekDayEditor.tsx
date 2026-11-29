// O dia aberto no editor da semana (Configurações → Estrutura da rotina; 2026-11-29, a 2A de
// prototypes/semana-e-ritmos.html, pedido do Tomi: "a brisa de ter cada dia da semana editável").
//
// As sessões do dia são as linhas da 1A, agora sempre com o pomodoro embaixo — com uma sessão
// só também, senão um sábado curto não teria como ter o ritmo dele. "+ Sessão", "🌴 Folga" (dia
// sem sessão) e "Copiar pra" os outros seis dias, um por um ou "Todos"; o dia que já está igual
// aparece marcado.

import type { RhythmDraft } from '../../domain/dayRhythm';
import type { ConfigDraft } from '../../domain/settings';
import type { LiveRhythm, StudyWindow } from '../../domain/types';
import { sameSessions } from '../../domain/weekRoutine';
import { strings } from '../../shared/strings';
import { showToast } from '../../shared/toast';
import { StudyWindowsEditor, appendWindow } from './StudyWindowsEditor';
import type { WindowRhythmRow } from './StudyWindowsEditor';

const t = strings.settings.week;

interface Props {
  /** O dia aberto: 0 = segunda … 6 = domingo. */
  day: number;
  draft: ConfigDraft;
  onWeek: (week: StudyWindow[][]) => void;
  /** O 🎯 de uma sessão do dia aberto. */
  onFit: (session: number) => void;
}

export function WeekDayEditor({ day, draft, onWeek, onFit }: Props) {
  const week = draft.week;
  const list = week[day] ?? [];
  const setDay = (l: StudyWindow[]) => onWeek(week.map((x, j) => (j === day ? l : x)));
  const copyTo = (j: number) => {
    onWeek(week.map((x, k) => (k === j ? list.map(copyWindow) : x)));
    showToast(t.copied(t.daysLong[j]!));
  };
  // A rotina de um dia só continua sendo o caso mais comum: mudar o fim pra 17h em todo dia
  // não pode custar seis toques.
  const allSame = week.every((l) => sameSessions(l, list));
  const copyAll = () => {
    onWeek(week.map((x, k) => (k === day ? x : list.map(copyWindow))));
    showToast(t.copiedAll);
  };

  return (
    <div className="we-panel" id="week-day-editor" data-day={day}>
      <StudyWindowsEditor
        windows={list}
        allowEmpty
        onChange={setDay}
        rhythms={list.map((w) => windowRhythmRow(w, draft))}
        onRhythm={(i, v) => setDay(list.map((w, j) => (j === i ? withWindowRhythm(w, v) : w)))}
        onFit={onFit}
      />
      <div className="we-acts">
        <button type="button" className="we-act" id="week-add-session" onClick={() => setDay(appendWindow(list))}>{t.addSession}</button>
        {list.length > 0 && (
          <button type="button" className="we-act rest" id="week-rest" onClick={() => setDay([])}>{t.restButton}</button>
        )}
      </div>
      <div className="we-copy" id="week-copy">
        <span>{t.copyTo}</span>
        {week.map((l, j) => {
          if (j === day) return null;
          const same = sameSessions(l, list);
          return (
            <button
              type="button"
              key={j}
              data-day={j}
              className={same ? 'same' : ''}
              aria-pressed={same}
              title={same ? t.copySame(t.daysLong[j]!) : undefined}
              onClick={() => { if (!same) copyTo(j); }}
            >
              {t.days[j]}{same && ' ✓'}
            </button>
          );
        })}
        <button
          type="button"
          data-day="all"
          className={'we-all' + (allSame ? ' same' : '')}
          aria-pressed={allSame}
          onClick={() => { if (!allSame) copyAll(); }}
        >
          {t.copyAll}{allSame && ' ✓'}
        </button>
      </div>
    </div>
  );
}

const copyWindow = (w: StudyWindow): StudyWindow => (w.rhythm ? { ...w, rhythm: { ...w.rhythm } } : { ...w });

// ---------------------------------------------------------------- o pomodoro de cada sessão

const asText = (n: number): string => (Number.isFinite(n) ? String(n) : '');
const asNumber = (s: string): number => (/^\d+$/.test(s.trim()) ? parseInt(s, 10) : NaN);

/** A linha de ritmo de uma sessão: o dela, ou o do card (apagado) enquanto ela segue o padrão. */
export function windowRhythmRow(w: StudyWindow, draft: ConfigDraft): WindowRhythmRow {
  if (!w.rhythm) return { value: { pomo: draft.pomo, shortBreak: draft.shortBreak, longBreak: draft.longBreak }, inherited: true };
  return { value: { pomo: asText(w.rhythm.pomo), shortBreak: asText(w.rhythm.shortBreak), longBreak: asText(w.rhythm.longBreak) }, inherited: false };
}

/** Mexer num número dá à sessão um ritmo só dela; o ↺ (`null`) a devolve pro card. */
export function withWindowRhythm(w: StudyWindow, v: RhythmDraft | null): StudyWindow {
  if (!v) {
    const { rhythm: _padrao, ...janela } = w;
    return janela;
  }
  const rhythm: LiveRhythm = { pomo: asNumber(v.pomo), shortBreak: asNumber(v.shortBreak), longBreak: asNumber(v.longBreak) };
  return { ...w, rhythm };
}
