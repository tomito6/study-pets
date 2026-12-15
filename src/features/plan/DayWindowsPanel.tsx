// "🕘 Estrutura do dia" (era "Janelas do dia" até 2026-09-17): as janelas de estudo e,
// desde 2026-10-01, o RITMO do pomodoro só deste dia (a rotina fica nas Configurações —
// são duas coisas diferentes, e o nome de cada tela diz qual é qual) — o mesmo editor
// das Configurações, num modal — e, desde o Arranjo 1 de
// prototypes/estrutura-da-rotina.html, o "Como fica o dia" DESTE dia, com os eventos de
// verdade, reagindo ao editor antes do Salvar (features/settings/DayPreview.tsx). Mais os atalhos: "Dia livre" (com confirmação curta) e
// "Restaurar rotina" quando o dia está editado. O "▶ Começar agora" saiu em 2026-09-14,
// a pedido do Tomi (era o item 1a do PENDENCIAS, pedido três vezes).

import { useEffect, useState } from 'react';
import {
  clearDayWindows,
  dayEdited,
  dayRhythmNow,
  previewDayPlan,
  restKindKey,
  routineRhythmOf,
  saveDayStructure,
  sessionRhythms,
  setDayOff,
  windowsInMode,
} from '../../application/dayWindows';
import type { DayStructureResult, DayWindowsRefusal } from '../../application/dayWindows';
import { dayModeOf } from '../../application/plan';
import { state, useAppState } from '../../store/store';
import type { DayMode } from '../../domain/dayMode';
import { parseRhythmDraft, rhythmDraftOf, sameRhythm } from '../../domain/dayRhythm';
import type { RhythmDraft } from '../../domain/dayRhythm';
import { formatClock } from '../../domain/timer';
import { dk } from '../../domain/time';
import type { DateKey, LiveRhythm, StudyWindow, TimeString } from '../../domain/types';
import { strings } from '../../shared/strings';
import { showToast } from '../../shared/toast';
import { DayPreview } from '../settings/DayPreview';
import { StudyWindowsEditor, appendWindow } from '../settings/StudyWindowsEditor';
import { Modal } from '../shell/Modal';
import { useMinuteTick } from './useMinuteTick';

const t = strings.dayWindows;

interface Props {
  /** Dia sendo editado; null = fechado. */
  dateKey: DateKey | null;
  onClose: () => void;
}

export function DayWindowsPanel({ dateKey, onClose }: Props) {
  const [windows, setWindows] = useState<StudyWindow[]>([]);
  // O ritmo SÓ deste dia, como a pessoa digita (texto, pra permitir campo vazio no meio da edição).
  const [rhythm, setRhythm] = useState<RhythmDraft>({ pomo: '', shortBreak: '', longBreak: '' });
  const [confirmOff, setConfirmOff] = useState(false);
  // O modo ESCOLHIDO no modal (2026-11-28, pedido do Tomi: "se a gente bota ao vivo, pelo
  // menos dê a opção de marcar quanto de estudo pomodoro o user quer — ele tem que apertar
  // salvar"). Até aqui tocar em "⏱ Ao vivo" trocava o modo na hora e FECHAVA o modal: não
  // dava pra dizer o ritmo antes, só reabrindo. Agora o chip só escolhe; quem troca é o Salvar.
  const [modoRascunho, setModoRascunho] = useState<DayMode>('rotina');
  // A pessoa mexeu nas janelas? Num dia ao vivo com corrida, as janelas "pela rotina" que o
  // editor mostra dependem do MINUTO (a rotina volta de agora em diante): sem esta marca, abrir
  // às 10:23 e salvar às 10:25 parecia uma edição, e a corrida era regravada sem o carimbo dela.
  const [janelasMexidas, setJanelasMexidas] = useState(false);
  // O pomodoro de CADA sessão (2026-11-29, a 1A de prototypes/semana-e-ritmos.html), alinhado
  // com `windows`: com duas sessões ou mais, os três números vão pra baixo do horário de cada
  // uma, e o bloco "Ritmo do pomodoro" sai (ele seria o ritmo de qual delas?). Com uma sessão
  // só, ele volta — e `rhythm` e `ritmos` passam um pro outro na troca, pra ninguém perder o
  // que digitou.
  const [ritmos, setRitmos] = useState<RhythmDraft[]>([]);
  const mexerJanelas = (w: StudyWindow[]) => {
    if (w.length > windows.length) {
      // Sessão nova nasce com o ritmo da anterior.
      const ultimo = windows.length === 1 ? rhythm : ritmos[windows.length - 1] ?? rhythm;
      const base = windows.length === 1 ? [rhythm] : ritmos.slice(0, windows.length);
      setRitmos([...base, ...w.slice(windows.length).map(() => ({ ...ultimo }))]);
    } else if (w.length < windows.length) {
      const fora = windows.findIndex((x, i) => w[i] !== x);
      const resto = ritmos.filter((_, i) => i !== (fora < 0 ? windows.length - 1 : fora));
      setRitmos(resto);
      if (w.length === 1 && resto[0]) setRhythm(resto[0]);
    }
    setWindows(w);
    setJanelasMexidas(true);
  };

  useEffect(() => {
    if (!dateKey) return;
    // As janelas do editor são sempre as do dia PELA ROTINA: num dia ao vivo ele fica
    // escondido, e escolher "Pela rotina" mostra as janelas que a troca deixaria.
    const janelas = windowsInMode(dateKey, 'rotina').map((w) => ({ ...w }));
    const porSessao = sessionRhythms(dateKey, janelas);
    setWindows(janelas);
    setModoRascunho(dayModeOf(dateKey));
    setJanelasMexidas(false);
    setRitmos(porSessao.map((r) => rhythmDraftOf(r.rhythm)));
    // Uma sessão só com ritmo próprio: o bloco mostra o dela, não o do dia.
    const sozinha = janelas.length === 1 && janelas[0]!.rhythm ? porSessao[0]!.rhythm : null;
    setRhythm(rhythmDraftOf(sozinha ?? dayRhythmNow(dateKey)));
    setConfirmOff(false);
  }, [dateKey]);

  const key = dateKey ?? '';
  const rest = key ? restKindKey(key) : null; // fim de semana pausado ou dia livre
  const off = rest !== null;
  useAppState((s2) => s2.config); // a rotina (e o ritmo do dia, que mora no estado) mudando redesenha
  const edited = key ? dayEdited(key) : false;
  const refuse = (reason: DayWindowsRefusal) => showToast(t.refusal[reason]);
  // O ritmo da rotina neste dia (pra onde "Restaurar rotina" volta) e o que está nos campos.
  const ritmoDaRotina = key ? routineRhythmOf(key) : null;
  const ritmoRascunho = parseRhythmDraft(rhythm); // null = campo vazio ou fora da faixa

  const aoVivo = modoRascunho === 'live';
  // Duas sessões ou mais, pela rotina: cada uma com os três números dela.
  const porSessao = !aoVivo && windows.length >= 2;
  useMinuteTick();
  const agora = new Date();
  const sessoes = key && porSessao ? sessionRhythms(key, windows, agora) : [];
  const linhas = sessoes.map((r, i) => ({ value: r.locked ? rhythmDraftOf(r.rhythm) : ritmos[i] ?? rhythmDraftOf(r.rhythm), locked: r.locked }));
  // O ritmo pedido de cada sessão (`null` = trancada, ou campo vazio no meio da edição).
  const ritmosRascunho: (LiveRhythm | null)[] = linhas.map((l) => (l.locked ? null : parseRhythmDraft(l.value)));
  const ritmoSessao = (i: number, v: RhythmDraft | null) => {
    if (!v) return;
    setRitmos((rs) => windows.map((_, j) => (j === i ? v : rs[j] ?? linhas[j]!.value)));
  };

  /** Modo, janelas e ritmo numa escrita só (`saveDayStructure` grava apenas o que mudou). */
  const save = () => {
    const quando = new Date();
    const daRotina = windowsInMode(key, 'rotina', quando);
    const janelas = janelasMexidas || (porSessao && daRotina.length !== windows.length) ? windows : daRotina;
    const invalido = porSessao ? linhas.some((l, i) => !l.locked && !ritmosRascunho[i]) : !ritmoRascunho;
    const r: DayStructureResult = invalido
      ? { ok: false, reason: 'invalid-rhythm' }
      : porSessao
        ? saveDayStructure(key, { windows: janelas, rhythm: null, rhythms: ritmosRascunho, mode: modoRascunho }, quando)
        : saveDayStructure(key, { windows: janelas, rhythm: ritmoRascunho, mode: modoRascunho }, quando);
    if (!r.ok) {
      refuse(r.reason);
      return;
    }
    // O ritmo que só vale do próximo bloco em diante é o que mais precisa ser dito.
    if (r.rhythm === 'from-now') showToast(t.rhythm.savedFromNow);
    else if (r.mode) showToast(t.mode.changed);
    else if (r.rhythm === 'whole-day') showToast(r.windows ? t.savedBoth : t.rhythm.savedWhole);
    else showToast(t.saved);
    onClose();
  };
  const doOff = () => {
    const r = setDayOff(key);
    setConfirmOff(false);
    if (!r.ok) {
      refuse(r.reason);
      return;
    }
    showToast(t.dayOffSet);
    onClose();
  };
  const modo = key ? dayModeOf(key) : 'rotina'; // o modo SALVO; o escolhido é `modoRascunho`
  // "Como fica o dia": o plano deste dia com as janelas que o editor tem AGORA — a
  // prévia reage antes de salvar (mudar o início pra 10:00 já mostra os pomos que cabem).
  // O "agora" só existe se o dia é hoje, e o tique do minuto o move pela régua.
  const hoje = key !== '' && key === dk(agora);
  // A sessão nova de HOJE começa agora (2026-12-15): é pra estudar já que se abre uma sessão
  // no dia de hoje. Dia futuro não tem "agora" e segue a regra de sempre (onde a última acaba).
  // O relógio é lido no clique, não no render — o tique do minuto pode estar um minuto atrás.
  const agoraSeHoje = (): TimeString | null => {
    const n = new Date();
    return key !== '' && key === dk(n) ? formatClock(n) : null;
  };
  // A prévia reage também ao ritmo do rascunho: 50 · 10 nos campos já mostra os pomos que
  // cabem — o dia inteiro se ele não começou, do próximo bloco em diante se já começou. Com
  // uma sessão por ritmo, cada uma pelo dela.
  const previewBlocks = key
    ? previewDayPlan(key, windows, porSessao ? null : ritmoRascunho, agora, modoRascunho, porSessao ? ritmosRascunho : null)
    : [];
  // Num dia que já tem corrida, a primeira delas diz desde quando o dia é ao vivo — é a
  // linha que uma barra de dois botões nunca poderia carregar.
  const desde = key ? (state.windowOverrides[key]?.studyWindows.find((w) => w.live && !w.live.whole)?.start ?? null) : null;
  const restore = () => {
    const r = clearDayWindows(key);
    if (!r.ok) {
      refuse(r.reason);
      return;
    }
    showToast(t.restored);
    onClose();
  };

  // TUDO NA TELA, SEM ROLAR (2026-11-27, pedido do Tomi: "a gente precisa dar scroll pra
  // baixo pra salvar… deveria sempre mostrar tudo"). Três partes: o cabeçalho do Modal, o
  // corpo (`.dw-body`: o que se edita e a prévia) e o pé (`.dw-foot`: as ações do dia e o
  // Salvar). No laptop o corpo são DUAS colunas — editar à esquerda, "Como fica o dia" à
  // direita —; no celular é uma coluna só, compacta. O pé fica sempre à vista: se um dia
  // tiver janelas demais pra altura da tela, quem rola é só o corpo, nunca o Salvar.
  // Pra caber, saíram duas frases: a introdução ("Só pra este dia…", que o título já diz)
  // e a linha genérica de cada modo. A linha do modo só existe quando é FATO deste dia.
  return (
    <Modal id="day-windows-panel" open={!!dateKey} title={t.title} onClose={onClose}>
      <div className="dw-body">
        <div className="dw-edit">
          {/* O seletor de modo mora AQUI e não numa barra própria: este modal já é onde o app
              decide as outras coisas de um dia só, e num dia misto a pergunta "e a manhã?"
              cabe numa linha de texto — numa barra de dois botões, não caberia. */}
          <div className="dw-mode" id="day-mode">
            <button type="button" className={'dm-btn' + (!aoVivo ? ' on' : '')} id="day-mode-rotina" aria-pressed={!aoVivo} onClick={() => setModoRascunho('rotina')}>
              {t.mode.rotina}
            </button>
            <button type="button" className={'dm-btn' + (aoVivo ? ' on' : '')} id="day-mode-live" aria-pressed={aoVivo} onClick={() => setModoRascunho('live')}>
              {t.mode.live}
            </button>
          </div>
          {aoVivo && modo === 'live' && desde && (
            <p className="dw-mode-sub" id="day-mode-sub">{t.mode.liveSince(desde)}</p>
          )}
          {/* Ao vivo não tem janelas — o dia começa quando a pessoa aperta Começar —, então o
              editor delas some e sobra o que o modo tem pra decidir: o ritmo. */}
          {aoVivo ? null : windows.length > 0 ? (
            <div className="field-group">
              <div className="dw-head">
                <label>{t.windowsLabel}</label>
                <button type="button" className="add-block-btn" id="day-windows-add" onClick={() => mexerJanelas(appendWindow(windows, agoraSeHoje()))}>{t.add}</button>
              </div>
              <StudyWindowsEditor windows={windows} onChange={mexerJanelas} rhythms={porSessao ? linhas : undefined} onRhythm={ritmoSessao} />
            </div>
          ) : (
            <div className="field-group">
              <div className="dw-off-note" id="day-windows-off-note">{rest === 'weekend' ? t.weekendNote : t.offNote}</div>
              <button type="button" className="ghost-btn" id="day-windows-add" onClick={() => mexerJanelas(appendWindow([], agoraSeHoje()))}>{t.add}</button>
            </div>
          )}
          {/* O ritmo SÓ DESTE DIA (2026-10-01, pedido do Tomi: "deveria ser 2 coisas separadas —
              pelo próprio nome já deveríamos saber a diferença"). Até então os três números eram
              só uma vitrine do ritmo da rotina com um "Mudar →" pras Configurações: tudo no modal
              era do dia, menos isto. Agora se edita aqui e vale pra este dia; a rotina continua na
              seção de mesmo nome das Configurações. **Sem porta de um pro outro** (a primeira versão
              deixou um "Mudar na rotina →" ao lado, e o Tomi tinha desistido justamente disso: com
              um botão dizendo "mudar" do lado, os campos não se leem como o lugar de mudar). E os
              três são CAMPOS com cara de campo — a mesma caixa das janelas logo acima —, não tiles
              com um traço embaixo, que se liam como números parados.
              Em hoje com algo já vivido a troca vale do próximo bloco em diante (ver
              application/dayWindows.ts) — a prévia mostra isso antes do Salvar. */}
          {!porSessao && (
          <div className="dw-rhythm" id="day-windows-rhythm">
            <div className="dw-head">
              <label>{t.rhythm.label}</label>
              {/* Só quando o dia não está no ritmo da rotina: diz pra onde o "Restaurar rotina" volta.
                  No cabeçalho da seção, e não numa linha própria embaixo dos campos (2026-11-27). */}
              {ritmoDaRotina && (!ritmoRascunho || !sameRhythm(ritmoRascunho, ritmoDaRotina)) && (
                <div className="dw-rhythm-note" id="day-rhythm-note">{t.rhythm.routine(ritmoDaRotina.pomo, ritmoDaRotina.shortBreak, ritmoDaRotina.longBreak)}</div>
              )}
            </div>
            <div className="dw-rhythm-tiles field-group">
              <div className="dw-rt accent">
                <input type="number" inputMode="numeric" id="day-rhythm-pomo" min={1} max={600} aria-label={t.rhythm.study} value={rhythm.pomo} onChange={(e) => setRhythm({ ...rhythm, pomo: e.target.value })} />
                <span>{t.rhythm.study}</span>
              </div>
              <div className="dw-rt">
                <input type="number" inputMode="numeric" id="day-rhythm-short" min={1} max={600} aria-label={t.rhythm.short} value={rhythm.shortBreak} onChange={(e) => setRhythm({ ...rhythm, shortBreak: e.target.value })} />
                <span>{t.rhythm.short}</span>
              </div>
              <div className="dw-rt">
                <input type="number" inputMode="numeric" id="day-rhythm-long" min={1} max={600} aria-label={t.rhythm.long} value={rhythm.longBreak} onChange={(e) => setRhythm({ ...rhythm, longBreak: e.target.value })} />
                <span>{t.rhythm.long}</span>
              </div>
            </div>
          </div>
          )}
        </div>
        <DayPreview blocks={previewBlocks} nowMins={hoje ? agora.getHours() * 60 + agora.getMinutes() : null} live={aoVivo} />
      </div>
      {/* O pé. A confirmação do dia livre OCUPA o pé inteiro enquanto está aberta (antes ela
          crescia em cima dos botões e empurrava o Salvar pra fora): é uma pergunta, e a
          resposta são os dois botões dela. */}
      <div className="dw-foot">
        {confirmOff ? (
          <div className="dw-confirm" id="day-windows-off-confirm-box">
            <span>{t.dayOffConfirm}</span>
            <div className="btn-row">
              <button type="button" className="reset-btn" onClick={() => setConfirmOff(false)}>{t.back}</button>
              <button type="button" className="save-btn" id="day-windows-off-confirm" onClick={doOff}>{t.dayOffYes}</button>
            </div>
          </div>
        ) : (
          <>
            {(!off || edited) && (
              <div className="dw-actions">
                {!off && (
                  <button type="button" className="ghost-btn" id="day-windows-off" onClick={() => setConfirmOff(true)}>{t.dayOff}</button>
                )}
                {edited && (
                  <button type="button" className="ghost-btn" id="day-windows-restore" onClick={restore}>{t.restore}</button>
                )}
              </div>
            )}
            <div className="btn-row">
              <button type="button" className="reset-btn" onClick={onClose}>{t.cancel}</button>
              <button type="button" className="save-btn" id="day-windows-save" onClick={save} disabled={!aoVivo && windows.length === 0 && modoRascunho === modo}>{t.save}</button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
