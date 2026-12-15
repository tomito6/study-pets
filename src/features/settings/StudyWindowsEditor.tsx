import type { RhythmDraft } from '../../domain/dayRhythm';
import { formatWindowDuration, nextWindowAfter, windowMinutes } from '../../domain/settings';
import type { StudyWindow, TimeString } from '../../domain/types';
import { strings } from '../../shared/strings';
import { showToast } from '../../shared/toast';

const t = strings.settings.windows;

/** O ritmo de uma janela no editor: os três campos como a pessoa digita. */
export interface WindowRhythmRow {
  value: RhythmDraft;
  /** Já é fato (a sessão de hoje que já acabou, ou uma corrida): só pra ler. */
  locked?: boolean;
}

interface Props {
  windows: StudyWindow[];
  onChange: (windows: StudyWindow[]) => void;
  /** Quem monta o editor dá o id: as Configurações e o onboarding coexistem no DOM. */
  id?: string;
  /** O ritmo de cada janela, alinhado com `windows`. Ausente = sem os três números. */
  rhythms?: WindowRhythmRow[];
  onRhythm?: (i: number, value: RhythmDraft) => void;
  onEditRhythm?: (i: number) => void;
  /** Apagar a última sessão deixa a lista vazia (no editor da semana, isso é folga). */
  allowEmpty?: boolean;
}

const RHYTHM_FIELDS = ['pomo', 'shortBreak', 'longBreak'] as const;

export function StudyWindowsEditor({ windows, onChange, id = 'cfg-windows', rhythms, onRhythm, onEditRhythm, allowEmpty }: Props) {
  const update = (i: number, patch: Partial<StudyWindow>) =>
    onChange(windows.map((w, j) => (j === i ? { ...w, ...patch } : w)));
  const remove = (i: number) => {
    if (!allowEmpty && windows.length <= 1) {
      showToast(t.atLeastOne);
      return;
    }
    onChange(windows.filter((_, j) => j !== i));
  };

  return (
    <div id={id}>
      {windows.map((w, i) => {
        const mins = windowMinutes(w);
        const bad = mins !== null && mins <= 0;
        return (
          <div className="sw-row" key={i}>
            <input type="time" value={w.start} className="swc-start" aria-label={t.startLabel} onChange={(e) => update(i, { start: e.target.value })} />
            <span className="sw-arrow">→</span>
            <input type="time" value={w.end} className="swc-end" aria-label={t.endLabel} onChange={(e) => update(i, { end: e.target.value })} />
            <span className={'swc-dur sw-dur' + (bad ? ' bad' : '')}>
              {mins === null ? '' : bad ? t.endBeforeStart : formatWindowDuration(mins)}
            </span>
            <button type="button" className="sw-del" title={t.remove} onClick={() => remove(i)}>✕</button>
            {onEditRhythm && (
              <button type="button" className="session-rhythm" aria-haspopup="dialog"
                aria-label={`Editar Pomodoro das ${w.start} às ${w.end}`} onClick={() => onEditRhythm(i)}>
                {w.rhythm ? `Ritmo próprio · ${w.rhythm.pomo}/${w.rhythm.shortBreak}/${w.rhythm.longBreak} min` : 'Pomodoro padrão'}
                <span aria-hidden="true">›</span>
              </button>
            )}
            {rhythms?.[i] && (
              <div className={'sw-rhythm' + (rhythms[i]!.locked ? ' locked' : '')} title={rhythms[i]!.locked ? t.rhythmLocked : undefined}>
                {RHYTHM_FIELDS.map((f) => (
                  <label className={'swr swr-' + f} key={f}>
                    <input
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={600}
                      aria-label={t.rhythmAria[f](w.start, w.end)}
                      value={rhythms[i]!.value[f]}
                      disabled={rhythms[i]!.locked}
                      onChange={(e) => onRhythm?.(i, { ...rhythms[i]!.value, [f]: e.target.value })}
                    />
                    <span>{t.rhythmField[f]}</span>
                  </label>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

/**
 * Botão "+ Adicionar" usa isto: propõe começar onde a última janela terminou — ou, com `now`
 * (o modal do dia de HOJE), no primeiro minuto livre a partir de agora (ver `nextWindowAfter`)
 * — e com o ritmo da última, se ela tinha um próprio ("sessão nova nasce com o ritmo da
 * anterior": quem quer um ritmo só não muda nada).
 */
export function appendWindow(windows: StudyWindow[], now: TimeString | null = null): StudyWindow[] {
  const ultima = windows[windows.length - 1];
  const nova = nextWindowAfter(windows, now);
  return [...windows, ultima?.rhythm ? { ...nova, rhythm: { ...ultima.rhythm } } : nova];
}
