// "Como fica o dia": a linha do tempo da rotina, 4 tiles e uma frase dizendo o que
// acontece no fim do dia. Só janelas e ritmo — refeições e eventos entram pelo Plano.

import { generateBlocks } from '../../domain/planner';
import { formatCompact, summarizeConfig } from '../../domain/settings';
import type { PlannerConfig } from '../../domain/types';
import { strings } from '../../shared/strings';
import { DayTimeline } from './DayTimeline';

const t = strings.settings.summary;

/** `rest`: o dia é folga na rotina (o editor da semana abre qualquer dia, inclusive esse). */
export function ConfigPreview({ cfg, rest = false }: { cfg: PlannerConfig; rest?: boolean }) {
  if (rest) {
    return (
      <div className="st-card" id="config-preview">
        <div className="sts-note ok">{t.rest}</div>
      </div>
    );
  }
  const s = summarizeConfig(cfg);
  if (s.kind === 'warn') {
    return (
      <div className="st-card" id="config-preview">
        <div className="sts-note warn">{t.warn[s.reason]}</div>
      </div>
    );
  }
  const note =
    s.diffMins > 0
      ? { cls: 'warn', text: t.noteOver(s.diffMins, s.end) }
      : s.diffMins < 0
        ? { cls: 'warn', text: t.noteUnder(s.actualEnd, Math.abs(s.diffMins), s.end) }
        : { cls: 'ok', text: t.noteOk(s.actualEnd) };

  const tile = (num: string | number, lbl: string, cls = '') => (
    <div className={'sts-tile ' + cls}>
      <div className="sts-num">{num}</div>
      <div className="sts-lbl">{lbl}</div>
    </div>
  );

  return (
    <div className="st-card" id="config-preview">
      <DayTimeline blocks={generateBlocks(cfg, [])} />
      <div className="st-summary">
        {tile(s.pomos, t.tiles.pomos)}
        {tile(formatCompact(s.studyMins), t.tiles.study)}
        {tile(formatCompact(s.pauseMins), t.tiles.pauses)}
        {tile(t.xpApprox(s.totalXP), t.tiles.xp, 'accent')}
      </div>
      {s.windowsCount > 1 && <div className="st-hint">{t.windows(s.windowsCount)}</div>}
      <div className={'sts-note ' + note.cls}>{note.text}</div>
    </div>
  );
}
