import { Fragment, useEffect, useRef, useState } from 'react';
import { rhythmDraftOf, parseRhythmDraft, type RhythmDraft } from '../../domain/dayRhythm';
import type { DateKey, LiveRhythm, PlannerConfig, StudyWindow } from '../../domain/types';
import { FitStudySuggestions } from './FitStudySuggestions';
import { formatCompact, type ConfigDraft } from '../../domain/settings';
import { strings } from '../../shared/strings';

const fields = [
  { key: 'pomo', id: 'cfg-pomo', label: 'Foco', min: 10, max: 90, step: 5, color: 'focus' },
  { key: 'shortBreak', id: 'cfg-short', label: 'Pausa curta', min: 1, max: 30, step: 1, color: 'short' },
  { key: 'longBreak', id: 'cfg-long', label: 'Pausa longa', min: 5, max: 60, step: 5, color: 'long' },
] as const;

const paths = {
  calendar: 'M4 6h16v14H4z M8 3v5m8-5v5M4 11h16',
  shield: 'M12 3l8 3v6c0 4-4 7-8 9-4-2-8-5-8-9V6z M9 12l2 2 4-5',
  sun: 'M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0z M12 2v2m0 16v2M2 12h2m16 0h2M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2',
  box: 'M3 5h18v4H3z M5 9v11h14V9m-10 4h6',
  timer: 'M19 14a7 7 0 1 1-14 0 7 7 0 1 1 14 0z M12 10v4l2 1M9 3h6m-3 0v4m5 1 2-2',
  target: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0z M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0z M12 12h.01',
  layers: 'm12 3 9 5-9 5-9-5z M4 12l8 5 8-5M4 16l8 5 8-5',
  adjust: 'M4 7h6m4 0h6M4 17h10m4 0h2M14 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0z M18 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0z',
};

export function SettingsIcon({ name }: { name: keyof typeof paths }) {
  return <svg className="st-icon" viewBox="0 0 24 24" aria-hidden="true"><path d={paths[name]} /></svg>;
}

function fieldError(draft: RhythmDraft): string | undefined {
  for (const { key, min, max, label } of fields) {
    const value = Number(draft[key]);
    if (!/^\d+$/.test(draft[key]) || !Number.isInteger(value) || value < min || value > max) return label + ' deve ficar entre ' + min + ' e ' + max + ' min.';
  }
}

export function rhythmError(draft: ConfigDraft): string | undefined {
  const error = fieldError(draft);
  if (error) return error;
  // O pomodoro próprio de uma sessão segue as mesmas faixas do card — em qualquer dia da semana.
  for (const [d, dia] of draft.week.entries()) {
    for (const w of dia) {
      if (!w.rhythm) continue;
      for (const { key, min, max, label } of fields) {
        const value = w.rhythm[key];
        if (!Number.isInteger(value) || value < min || value > max) return `${label} da sessão de ${strings.settings.week.daysShort[d]} às ${w.start} deve ficar entre ${min} e ${max} min.`;
      }
    }
  }
}

interface EditorProps {
  draft: ConfigDraft;
  session?: StudyWindow;
  day: number;
  cfg: PlannerConfig;
  dayKey: DateKey;
  onApply: (v: LiveRhythm | null) => void;
  onClose: () => void;
}

export function RhythmEditor({ draft, session, day, cfg, dayKey, onApply, onClose }: EditorProps) {
  const [values, setValues] = useState<RhythmDraft>(() => session?.rhythm ? rhythmDraftOf(session.rhythm) : {
    pomo: draft.pomo, shortBreak: draft.shortBreak, longBreak: draft.longBreak,
  });
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  const error = fieldError(values);
  const parsed = parseRhythmDraft(values);
  const sessionIndex = session ? cfg.studyWindows?.findIndex(w => w.start === session.start && w.end === session.end) : undefined;
  const canFit = session ? sessionIndex !== undefined && sessionIndex >= 0 : cfg.studyWindows?.some(w => !w.rhythm);
  const dayName = strings.settings.week.daysLong[day];

  return <dialog ref={ref} className="rhythm-dialog" aria-labelledby="rhythm-title" aria-describedby="rhythm-scope"
    onCancel={onClose}>
    <header className="sectionhead"><span className="iconbox"><SettingsIcon name="timer" /></span>
      <div><h2 id="rhythm-title">{session ? 'Pomodoro desta sessão' : 'Pomodoro padrão'}</h2>
        <p id="rhythm-scope">{session ? `${dayName} · ${session.start}–${session.end}` : 'Vale para todos os horários que seguem o padrão.'}</p>
      </div>
    </header>
    <div className="durations">{fields.map(({ key, id, label, min, max, step, color }) => {
      const value = Number(values[key]);
      return <div className={'duration ' + color} key={key}>
        <label htmlFor={id}><i />{label}</label>
        <div className="val"><input type="number" id={id} min={min} max={max} step="1" value={values[key]}
          onChange={e => setValues({ ...values, [key]: e.target.value })} /><span>min</span></div>
        <div className="steps">{([-1, 1] as const).map(dir => (
          <button key={dir} type="button" aria-label={(dir < 0 ? 'Diminuir ' : 'Aumentar ') + label.toLowerCase()}
            disabled={dir < 0 ? value <= min : value >= max}
            onClick={() => setValues({ ...values, [key]: String(Math.max(min, Math.min(max, (value || min) + dir * step))) })}>
            {dir < 0 ? '−' : '+'}
          </button>
        ))}</div>
      </div>;
    })}</div>
    {error && <p role="status" className="rhythm-error">{error}</p>}
    {canFit && !error && <details className="week-copy-panel rhythm-fit">
      <summary>Encaixar blocos no horário</summary>
      <p>{session ? `Sugestões para ${session.start}–${session.end}.` : `Sugestões para o padrão com base nos horários de ${dayName!.toLowerCase()}.`}</p>
      <FitStudySuggestions key={JSON.stringify(values)} cfg={cfg} dayKey={dayKey}
        session={sessionIndex} values={values} onApply={onApply} />
    </details>}
    {session?.rhythm && <button type="button" className="week-text-btn rhythm-reset"
      onClick={() => onApply(null)}>Voltar ao Pomodoro padrão</button>}
    <footer>
      <button type="button" className="reset-btn" onClick={onClose}>Cancelar</button>
      <button type="button" id="apply-rhythm" className="save-btn" disabled={!!error || !parsed} onClick={() => { if (parsed) onApply(parsed); }}>Aplicar</button>
    </footer>
  </dialog>;
}

export function CyclePreview({ draft, className, onEdit }: { draft: ConfigDraft; className: string; onEdit: () => void }) {
  const focus = Number(draft.pomo), short = Number(draft.shortBreak), long = Number(draft.longBreak);
  const valid = !fieldError(draft);
  return <article className={className + ' cycle paper'} id="st-sec-rhythm">
    <h2>Pomodoro padrão</h2>
    <div className="shelf" aria-hidden="true"><div className="sun" /><div className="books"><i /><i /><i /><img src="idle/pets/cat/0.png" alt="" /></div><div className="vase"><i /><i /><i /></div><div className="shelfline" /></div>
    <div className="cycle-total"><strong>{valid ? formatCompact(4 * focus + 3 * short + long) : '—'}</strong><span>por ciclo de 4 blocos</span></div>
    {valid && <div className="bars" aria-hidden="true">{[1, 2, 3, 4].map(n => <Fragment key={n}>
      <i className="focus" style={{ flexGrow: focus }} /><i className={n === 4 ? 'long' : 'short'} style={{ flexGrow: n === 4 ? long : short }} />
    </Fragment>)}</div>}
    <dl className="rhythm-legend">{fields.map(f => <div key={f.key} className={f.color}>
      <dt>{f.label}</dt><dd>{draft[f.key]} min</dd></div>)}</dl>
    <button type="button" id="edit-default-rhythm" className="we-act" aria-haspopup="dialog" onClick={onEdit}>Editar padrão</button>
  </article>;
}
