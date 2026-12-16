import { useState } from 'react';
import { getEventsForDate } from '../../application/plan';
import type { RhythmDraft } from '../../domain/dayRhythm';
import { fitStudySuggestions, formatCompact, type FitSuggestion } from '../../domain/settings';
import { minsToTime } from '../../domain/time';
import type { DateKey, LiveRhythm, PlannerConfig } from '../../domain/types';
import { strings } from '../../shared/strings';

const t = strings.settings.fit;

interface Props {
  cfg: PlannerConfig;
  dayKey: DateKey;
  session?: number;
  values: RhythmDraft;
  onApply: (v: LiveRhythm) => void;
}

export function FitStudySuggestions({ cfg, dayKey, session, values, onApply }: Props) {
  const [flex, setFlex] = useState(10);
  const [top, setTop] = useState<FitSuggestion[] | null>(null);
  const run = () => {
    const ideal = { pomo: Number(values.pomo), short: Number(values.shortBreak), long: Number(values.longBreak), flex };
    setTop(fitStudySuggestions(cfg, getEventsForDate(dayKey), ideal, session));
  };

  return (
    <>
      <div className="field-group">
        <span>{t.flex}</span>
        <div className="freq-row">
          {[5, 10, 15].map((n) => (
            <label key={n}>
              <input type="radio" aria-label={t.flexOption(n)} name="fs-flex" value={n} checked={flex === n} onChange={() => { setFlex(n); setTop(null); }} /> {t.flexOption(n)}
            </label>
          ))}
        </div>
      </div>
      <div className="btn-row" style={{ marginTop: 20 }}>
        <button type="button" className="we-act" onClick={run}>{t.run}</button>
      </div>
      <div id="fs-suggestions" style={{ marginTop: 20 }}>
        {top && top.length === 0 && <p style={{ color: 'var(--muted)', fontSize: 13 }}>{t.none}</p>}
        {top?.map((s, i) => (
          <div className={'fs-card' + (i === 0 ? ' fs-best' : '')} key={`${s.pomo}-${s.short}-${s.long}`}>
            <div className="fs-head">{i === 0 ? t.best : t.option(i + 1)}</div>
            <div className="fs-stats">
              {t.stats.pomo} <strong>{s.pomo}</strong> · {t.stats.short} <strong>{s.short}</strong> · {t.stats.long} <strong>{s.long}</strong>
            </div>
            <div className="fs-meta">{t.meta(s.studyCount, formatCompact(s.studyTotal).replace(/(\d)h(\d+)$/, '$1h$2min'), minsToTime(s.lastEnd))}</div>
            <button type="button" className="fs-apply" onClick={() => onApply({ pomo: s.pomo, shortBreak: s.short, longBreak: s.long })}>{t.apply}</button>
          </div>
        ))}
      </div>
    </>
  );
}
