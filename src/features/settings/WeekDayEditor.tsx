import { sameSessions } from '../../domain/weekRoutine';
import type { StudyWindow } from '../../domain/types';
import { strings } from '../../shared/strings';
import { showToast } from '../../shared/toast';
import { StudyWindowsEditor, appendWindow } from './StudyWindowsEditor';

const t = strings.settings.week;

interface Props {
  day: number;
  week: StudyWindow[][];
  onDay: (day: number) => void;
  onWeek: (week: StudyWindow[][]) => void;
  onEditRhythm: (session: number) => void;
}

export function WeekDayEditor({ day, week, onDay, onWeek, onEditRhythm }: Props) {
  const sessions = week[day]!;
  const weekdays = [0, 1, 2, 3, 4];
  const allDays = week.map((_, i) => i);
  const setDay = (next: StudyWindow[]) => onWeek(week.map((s, i) => i === day ? next : s));
  const matches = (days: number[]) => days.every(i => sameSessions(week[i]!, sessions));
  const copyTo = (days: number[], message: string) => {
    onWeek(week.map((s, i) => i !== day && days.includes(i)
      ? sessions.map(w => w.rhythm ? { ...w, rhythm: { ...w.rhythm } } : { ...w })
      : s));
    showToast(message);
  };

  return <>
    <div className="week-days" role="group" aria-label="Dia da rotina">
      {week.map((s, i) => <button type="button" key={i} data-day={i}
        aria-label={t.daysLong[i] + (s.length ? '' : ', folga')} aria-pressed={day === i}
        aria-controls="week-day-editor" onClick={() => onDay(i)}>
        {t.days[i]}<i className={s.length ? 'scheduled' : ''} aria-hidden="true" />
      </button>)}
    </div>
    <div id="week-day-editor" key={day} data-day={day}>
      <div className="week-day-head">
        <h3>{t.daysLong[day]}</h3>
        {sessions.length > 0 && <button type="button" className="week-text-btn" id="week-rest"
          onClick={() => setDay([])}>Marcar folga</button>}
      </div>
      {sessions.length === 0 && <p className="week-rest-note">Dia de folga</p>}
      <StudyWindowsEditor id="cfg-windows" windows={sessions} allowEmpty onChange={setDay} onEditRhythm={onEditRhythm} />
      <button type="button" className="we-act" id="week-add-session" onClick={() => setDay(appendWindow(sessions))}>+ Adicionar horário</button>
      <details className="week-copy-panel">
        <summary>Repetir em outros dias</summary>
        <div id="week-copy" className="we-copy">
          <p>Copiar {sessions.length ? 'os horários e ritmos' : 'a folga'} de {t.daysLong[day]!.toLowerCase()} para</p>
          <div className="week-copy-groups">
            <button type="button" data-day="weekdays" disabled={matches(weekdays)}
              onClick={() => copyTo(weekdays, 'Rotina copiada de segunda a sexta')}>Segunda a sexta</button>
            <button type="button" data-day="all" disabled={matches(allDays)}
              onClick={() => copyTo(allDays, t.copiedAll)}>Todos os dias</button>
          </div>
          <div className="week-copy-days">
            {allDays.filter(i => i !== day).map(i => {
              const same = matches([i]);
              return <button type="button" key={i} data-day={i} disabled={same}
                aria-label={same ? t.copySame(t.daysLong[i]!) : 'Copiar para ' + t.daysLong[i]}
                onClick={() => copyTo([i], t.copied(t.daysLong[i]!))}>{t.days[i]}{same && ' ✓'}</button>;
            })}
          </div>
        </div>
      </details>
    </div>
  </>;
}
