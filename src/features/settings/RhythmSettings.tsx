import { Fragment } from 'react';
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

export function rhythmError(draft: ConfigDraft): string | undefined {
  for (const { key, min, max, label } of fields) {
    const value = Number(draft[key]);
    if (!Number.isInteger(value) || value < min || value > max) return label + ' deve ficar entre ' + min + ' e ' + max + ' min.';
  }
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

export function RhythmSettings({ draft, patch, onFit, className }: {
  draft: ConfigDraft;
  patch: (values: Partial<ConfigDraft>) => void;
  onFit: () => void;
  className: string;
}) {
  return <section id="st-sec-rhythm" className={className + ' paper'}>
    <header className="sectionhead"><span className="iconbox"><SettingsIcon name="timer" /></span>
      <div><h2>Ritmo Pomodoro</h2><p>Defina a duração do estudo e das pausas.</p></div>
    </header>
    <div className="durations">{fields.map(({ key, id, label, min, max, step, color }) => {
      const value = Number(draft[key]);
      return <div className={'duration ' + color} key={key}>
        <label htmlFor={id}><i />{label}</label>
        <div className="val"><input type="number" id={id} min={min} max={max} step="1" value={draft[key]}
          onChange={e => patch({ [key]: e.target.value })} /><span>min</span></div>
        <div className="steps">{([-1, 1] as const).map(dir => (
          <button key={dir} type="button" aria-label={(dir < 0 ? 'Diminuir ' : 'Aumentar ') + label.toLowerCase()}
            disabled={dir < 0 ? value <= min : value >= max}
            onClick={() => patch({ [key]: String(Math.max(min, Math.min(max, (value || min) + dir * step))) })}>
            {dir < 0 ? '−' : '+'}
          </button>
        ))}</div>
      </div>;
    })}</div>
    <button type="button" className="fit-study-btn quiet wide" title={strings.settings.rhythm.fitHint}
      onClick={onFit} disabled={!!rhythmError(draft)}><SettingsIcon name="adjust" />Encaixar estudo na minha janela</button>
  </section>;
}

export function CyclePreview({ draft }: { draft: ConfigDraft }) {
  const focus = Number(draft.pomo), short = Number(draft.shortBreak), long = Number(draft.longBreak);
  const valid = !rhythmError(draft);
  return <article className="cycle">
    <div className="cycle-top"><span className="smallcap">Prévia do ritmo</span><SettingsIcon name="layers" /></div>
    <h2>Um ciclo de estudo</h2>
    <div className="shelf" aria-hidden="true"><div className="sun" /><div className="books"><i /><i /><i /><img src="idle/pets/cat/0.png" alt="" /></div><div className="vase"><i /><i /><i /></div><div className="shelfline" /></div>
    <div className="cycle-total"><strong>{valid ? formatCompact(4 * focus + 3 * short + long) : '—'}</strong><span>por ciclo completo</span></div>
    {valid && <div className="bars" aria-hidden="true">{[1, 2, 3, 4].map(n => <Fragment key={n}>
      <i className="focus" style={{ flexGrow: focus }} /><i className={n === 4 ? 'long' : 'short'} style={{ flexGrow: n === 4 ? long : short }} />
    </Fragment>)}</div>}
    <p className="legend"><i />Foco <i />Pausa curta <i />Pausa longa</p>
    <p className="cycle-note">A pausa longa vem depois do quarto bloco de foco.</p>
  </article>;
}
