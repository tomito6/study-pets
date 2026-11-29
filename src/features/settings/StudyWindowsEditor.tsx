// Uma linha por janela: início → fim, duração à direita, ✕ pra remover. Com `rhythms`, cada
// janela ganha embaixo do horário os três números do pomodoro dela (2026-11-29, a 1A de
// prototypes/semana-e-ritmos.html: "cada sessão carrega os três números logo embaixo do
// horário, na mesma caixa de campo que o ritmo já usa"). Quem monta decide quando mostrar:
// com uma janela só, o ritmo dela é o do card (Configurações) ou o do bloco "Ritmo do pomodoro"
// (Estrutura do dia), e três campos a mais só repetiriam os mesmos números.

import type { RhythmDraft } from '../../domain/dayRhythm';
import { formatWindowDuration, nextWindowAfter, windowMinutes } from '../../domain/settings';
import type { StudyWindow } from '../../domain/types';
import { strings } from '../../shared/strings';
import { showToast } from '../../shared/toast';

const t = strings.settings.windows;

/** O ritmo de uma janela no editor: os três campos como a pessoa digita. */
export interface WindowRhythmRow {
  value: RhythmDraft;
  /** `true`: a janela segue o ritmo padrão (os números aparecem apagados; mexer neles dá um ritmo só dela). `false`: tem um próprio, e ganha o ↺. Ausente: nenhum dos dois (o modal do dia). */
  inherited?: boolean;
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
  /** `null` = a janela volta a seguir o padrão (o ↺, só nas que têm ritmo próprio). */
  onRhythm?: (i: number, value: RhythmDraft | null) => void;
  /** O 🎯 de cada sessão: encaixar o pomodoro dela no horário dela. Só as Configurações dão. */
  onFit?: (i: number) => void;
  /** Apagar a última sessão deixa a lista vazia (no editor da semana, isso é folga). */
  allowEmpty?: boolean;
}

const RHYTHM_FIELDS = ['pomo', 'shortBreak', 'longBreak'] as const;

export function StudyWindowsEditor({ windows, onChange, id = 'cfg-windows', rhythms, onRhythm, onFit, allowEmpty }: Props) {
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
            {rhythms?.[i] && (
              <div className={'sw-rhythm' + (rhythms[i]!.inherited ? ' inherit' : '') + (rhythms[i]!.locked ? ' locked' : '')} title={rhythms[i]!.locked ? t.rhythmLocked : undefined}>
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
                {onFit && !rhythms[i]!.locked && (
                  <button type="button" className="swr-fit" title={t.rhythmFit(w.start, w.end)} aria-label={t.rhythmFit(w.start, w.end)} disabled={bad || mins === null} onClick={() => onFit(i)}>🎯</button>
                )}
                {rhythms[i]!.inherited === false && !rhythms[i]!.locked && onRhythm && (
                  <button type="button" className="swr-reset" title={t.rhythmReset} aria-label={t.rhythmReset} onClick={() => onRhythm(i, null)}>↺</button>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

/**
 * Botão "+ Adicionar" usa isto: propõe começar onde a última janela terminou — e com o ritmo
 * dela, se ela tinha um próprio ("sessão nova nasce com o ritmo da anterior": quem quer um
 * ritmo só não muda nada).
 */
export function appendWindow(windows: StudyWindow[]): StudyWindow[] {
  const ultima = windows[windows.length - 1];
  const nova = nextWindowAfter(windows);
  return [...windows, ultima?.rhythm ? { ...nova, rhythm: { ...ultima.rhythm } } : nova];
}
