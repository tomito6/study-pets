// Configurações: a única tela do app que é página inteira, não modal. Ilha em
// #settings-root; renderiza também o botão ⚙️ flutuante (só na aba Plano), então
// "aberta ou fechada" é estado local daqui.
//
// O formulário é um rascunho (`ConfigDraft`) que só vira config ao Salvar. Mesmos
// ids/classes do markup antigo — CSS e smoke test dependem deles.

import { useEffect, useRef, useState } from 'react';
import { activeSafetyNet, discardSafetyNet, importBackupFile, restoreSafetyNet } from '../../application/backup';
import { safetyNetDaysLeft } from '../../domain/backup';
import { setDefaultDayMode } from '../../application/dayWindows';
import { exportMyData } from '../../application/export';
import { legalUrl } from '../../application/platform';
import { clearSettingsRequest, saveSettings } from '../../application/settings';
import { clearSetupTour, finishTour, restartTour } from '../../application/tutorial';
import { SETTINGS_TOUR } from '../../domain/tutorial';
import { defaultDraft, draftFromConfig, normalizeConfig } from '../../domain/settings';
import type { ConfigDraft } from '../../domain/settings';
import type { RhythmDraft } from '../../domain/dayRhythm';
import type { LiveRhythm, StudyWindow } from '../../domain/types';
import type { DayMode } from '../../domain/dayMode';
import { strings } from '../../shared/strings';
import { showToast } from '../../shared/toast';
import { state, useAppState } from '../../store/store';
import { ConfigPreview } from './ConfigPreview';
import { WeekPreview } from './WeekPreview';
import { CancelSessionModal, DeleteAccountModal } from './DangerModals';
import { FitStudyModal } from './FitStudyModal';
import { FocusCheckSection } from './FocusCheckSection';
import { CalendarImportSection } from './CalendarImportSection';
import { SiteBlockSection } from './SiteBlockSection';
import { StudyWindowsEditor, appendWindow } from './StudyWindowsEditor';
import { AvatarPicker } from './AvatarPicker';
import { SettingsTour } from './SettingsTour';
import { SoundSection } from './SoundSection';
import { ThemePicker } from './ThemePicker';
import { avatarSprites } from '../../infrastructure/avatar/sprite';
import { CyclePreview, RhythmSettings, rhythmError, SettingsIcon } from './RhythmSettings';
import './settings-page.css';

const t = strings.settings;
const th = strings.hardcore.settings;
const tabs = [
  ['day', 'calendar'], ['focus', 'shield'], ['ambient', 'sun'], ['account', 'box'],
] as const;
type SettingsTab = (typeof tabs)[number][0];
type SettingsModal = 'none' | 'fit' | 'cancel' | 'delete';

/**
 * Para onde um atalho de fora pede pra ir. O caminho era um
 * `getElementById('ics-import-btn')` cravado no efeito; virou mapa quando o
 * "🕘 Janelas do dia" passou a mandar abrir o ritmo do pomodoro. Essa segunda porta saiu em
 * 2026-10-01 (o modal do dia passou a editar o ritmo DELE, e o Tomi não quis caminho de um
 * pro outro); o mapa ficou, porque uma seção nova pedida de fora é uma linha aqui.
 */
export type SettingsFocus = 'calendar';
const FOCO: Record<SettingsFocus, { tab: SettingsTab; section: string }> = {
  calendar: { tab: 'day', section: 'st-sec-calendar' },
};

function Switch({ id, checked, onChange }: { id: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="st-switch">
      <input type="checkbox" id={id} checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="st-switch-track"><span className="st-switch-knob" /></span>
    </label>
  );
}

const tm = strings.settings.dayMode;

export function SettingsPage() {
  const tab = useAppState((s) => s.uiTab);
  // Durante o onboarding a engrenagem aparecia verde e viva por cima do escurecido:
  // não era clicável (o overlay cobre), mas convidava ao clique.
  const onboarding = useAppState((_s, d) => d.onboardingOpen);
  const [open, setOpen] = useState(false);
  const [stab, setStab] = useState<SettingsTab>('day');
  const [draft, setDraft] = useState<ConfigDraft>(() => draftFromConfig(state.config));
  const [modal, setModal] = useState<SettingsModal>('none');
  /** O 🎯 de uma sessão abre o Encaixar pra ela; o botão do card, pro ritmo padrão (`null`). */
  const [fitSession, setFitSession] = useState<number | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const patch = (p: Partial<ConfigDraft>) => setDraft((d) => ({ ...d, ...p }));

  const [tourSuspenso, setTourSuspenso] = useState(false);
  const openSettings = () => {
    setDraft(draftFromConfig(state.config));
    setStab('day');
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
    setOpen(true);
    setTourSuspenso(false);
  };
  // `setFocus(null)` junto: o timeout de 2,4 s que apaga o destaque é cancelado quando a
  // página fecha antes dele, e o `focus` ficava preso — a abertura seguinte, pelo ⚙️, já
  // nascia com a seção acesa e rolava pra lá sem ninguém ter pedido.
  const close = () => { setOpen(false); setFocus(null); setTourSuspenso(false); };
  // A barra do laptop (engrenagem, menu do avatar) pede pra abrir pelo store: atende com o mesmo openSettings.
  // O padrão do modo é lido e escrito DIRETO, fora do rascunho: `normalizeConfig` monta a
  // config campo a campo, então um campo novo lá sumiria no primeiro Salvar — em silêncio.
  const padraoSalvo = useAppState((s) => s.dayModeDefault);
  const padrao = padraoSalvo?.mode ?? 'rotina';
  const escolherPadrao = (m: DayMode): void => {
    if (m === padrao) return;
    setDefaultDayMode(m);
    showToast(tm.saved);
  };
  const settingsRequest = useAppState((_s, d) => d.settingsRequest);
  // Qual seção foi pedida (o "importe de um calendário" do Novo evento manda 'calendar').
  // Vive aqui e não no store porque só esta página precisa saber onde rolar.
  const [focus, setFocus] = useState<SettingsFocus | null>(null);
  useEffect(() => {
    if (!settingsRequest) return;
    const wanted = settingsRequest.focus;
    clearSettingsRequest();
    openSettings();
    setFocus(wanted);
    // Quem chegou por um atalho pediu UMA seção — o tour automático não sequestra a
    // visita. Ele volta na próxima abertura pela engrenagem.
    setTourSuspenso(!!wanted);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settingsRequest]);

  // Rolar até a seção pedida depois que a aba montou, e apagar o destaque em seguida.
  // O alvo saiu de um `getElementById('ics-import-btn')` cravado pra um mapa: agora o
  // "🕘 Janelas do dia" também consegue mandar abrir o ritmo do pomodoro.
  useEffect(() => {
    if (!open || !focus) return;
    const alvo = FOCO[focus];
    if (!alvo) return;
    setStab(alvo.tab); // a aba inativa é display:none — rolar antes mediria 0×0
    const r = setTimeout(() => {
      document.getElementById(alvo.section)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }, 0);
    const t = setTimeout(() => setFocus(null), 2400);
    return () => { clearTimeout(r); clearTimeout(t); };
  }, [open, focus]);

  // ---- o tour das Configurações (cartão no rodapé; ver domain/tutorial.ts) ----
  const tourVisto = useAppState((s2) => s2.tutorialSeen.settings === true);
  /** A corrida de setup: armada pelo `finishOnboarding`, some no último "Entendi". */
  const obrigatorio = useAppState((_s2, d) => d.setupTour);
  const [passoTour, setPassoTour] = useState(0);
  // Não roda por cima do onboarding nem de um modal desta página (o Encaixar estudo é
  // um `.panel-overlay` em z-200, o mesmo da página: o cartão ficaria por baixo dele).
  const tourAtivo = open && !tourVisto && !onboarding && modal === 'none' && (obrigatorio || !tourSuspenso);
  const passoAtual = tourAtivo ? SETTINGS_TOUR[passoTour] : undefined;

  useEffect(() => {
    if (!passoAtual) return;
    setStab(passoAtual.tab); // ANTES de rolar, pelo mesmo motivo do foco acima
    // `setStab` direto, nunca `switchTab`: ele zera o scrollTop, e zerar brigaria com
    // o `scrollIntoView` deste mesmo efeito.
    const r = setTimeout(() => {
      document.getElementById(passoAtual.section)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }, 0);
    return () => clearTimeout(r);
  }, [passoAtual?.id]);

  const encerrarTour = () => {
    const eraSetup = obrigatorio;
    finishTour('settings');
    clearSetupTour();
    setPassoTour(0);
    // A corrida de setup é a continuação do onboarding: terminando, a pessoa cai no
    // Plano dela. Quem abriu a página por conta própria fica onde estava.
    if (eraSetup) setOpen(false);
  };
  const avancarTour = () => {
    if (passoTour + 1 >= SETTINGS_TOUR.length) { encerrarTour(); return; }
    setPassoTour((i) => i + 1);
  };
  const pularTour = () => { if (obrigatorio) return; encerrarTour(); };

  /** A seção acesa agora: a do passo do tour, ou a que o atalho pediu. */
  const acesa = passoAtual?.section ?? (focus ? FOCO[focus]?.section : undefined);
  const secao = (id: string) => 'st-section' + (acesa === id ? ' st-section-lit' : '');
  const switchTab = (next: SettingsTab) => {
    setStab(next);
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
  };
  const save = () => {
    const r = saveSettings(draft);
    if (!r.ok) {
      showToast(t.incomplete);
      return;
    }
    // Hoje já tem fato (check, timer, pausa…): ritmo e janelas novos ficam pra amanhã, e a
    // pessoa precisa ouvir isso — o "Plano reajustado" do dia visível não dispara, porque
    // hoje não mudou.
    if (r.plan === 'from-tomorrow') showToast(t.savedFromTomorrow);
    close();
  };
  // "Ver o tour de novo": zera o visto e fecha — o ⚙️ só existe no Plano, então o balão 1/3 aparece embaixo.
  const restart = () => {
    restartTour();
    close();
  };

  const exportData = () => {
    showToast(exportMyData() ? t.data.done : t.data.failed);
  };

  // A rede de segurança do "Apagar todo o histórico": enquanto ela existe, o apagamento
  // não é definitivo. Lida a cada render porque o prazo corre — e some sozinha aos 30 dias.
  const rede = useAppState(() => activeSafetyNet());
  const arquivo = useRef<HTMLInputElement>(null);

  const escolherArquivo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0] ?? null;
    e.target.value = ''; // permite escolher o MESMO arquivo de novo depois de um erro
    const r = await importBackupFile(f);
    if (r.ok) setDraft(draftFromConfig(state.config));
    showToast(r.ok ? t.data.restoreDone : t.data.restoreErrors[r.reason]);
  };

  const desfazer = () => {
    const r = restoreSafetyNet();
    if (r.ok) setDraft(draftFromConfig(state.config));
    showToast(r.ok ? t.data.restoreDone : t.data.restoreErrors[r.reason]);
  };

  const cfgPreview = normalizeConfig(draft, state.config.periodStart);
  const periodStart = state.config.periodStart || '';
  const savedDraft = draftFromConfig(state.config);
  const dirty = JSON.stringify(draft) !== JSON.stringify(savedDraft);
  const invalidRhythm = rhythmError(draft);
  const janelaDoEncaixe = fitSession !== null && draft.studyWindows.length >= 2 ? draft.studyWindows[fitSession] : undefined;
  const sessaoDoEncaixe = janelaDoEncaixe && {
    start: janelaDoEncaixe.start,
    end: janelaDoEncaixe.end,
    rhythm: janelaDoEncaixe.rhythm ?? { pomo: Number(draft.pomo), shortBreak: Number(draft.shortBreak), longBreak: Number(draft.longBreak) },
  };
  const avatar = useAppState(s => s.avatar);

  return (
    <>
      <button
        id="fab-config"
        className={'fab-config' + (tab !== 'plano' || onboarding ? ' hidden' : '')}
        onClick={openSettings}
        aria-label={t.fab}
      >
        ⚙️
      </button>

      <div className={'settings-page' + (open ? ' open' : '')} id="settings-panel">
        <div className="st-scroll" ref={scrollRef}>
          <header className="mast"><div className="width mastin">
            <span className="wordmark"><img src="idle/pets/dog/0.png" alt="" />Study Pets</span>
            <div className="user">
              {!obrigatorio && <button type="button" className="st-back" onClick={close}>{t.back}</button>}
              {open && <img src={avatarSprites(avatar)[0]} alt="" />}
            </div>
          </div></header>
          <div className="width st-body">
            <h1>{t.title}</h1>
            <nav className="st-tabs" aria-label="Seções das configurações">
              {tabs.map(([key, icon]) => (
                <button type="button" key={key} data-tab={key}
                  className={'settings-tab' + (stab === key ? ' active' : '')}
                  aria-current={stab === key ? 'page' : undefined} onClick={() => switchTab(key)}>
                  <SettingsIcon name={icon} />{t.tabs[key]}
                </button>
              ))}
            </nav>
            <div className={'settings-tab-content' + (stab === 'day' ? ' active' : '')} data-tab-content="day">
              <div className="layout routine">
                <div className="stack">
                  <RhythmSettings className={secao('st-sec-rhythm')} draft={draft} patch={patch} onFit={() => { setFitSession(null); setModal('fit'); }} />
                  <section className="paper">
                    <header className="sectionhead"><span className="iconbox"><SettingsIcon name="calendar" /></span>
                      <div><h2>Horários de estudo</h2><p>Quando o Study Pets pode programar seus blocos.</p></div>
                    </header>
                    <div className={'row ' + secao('st-sec-daymode')} id="st-sec-daymode">
                      <div><b>Modo padrão</b><small>Aplicado na hora aos novos dias.</small></div>
                      <div className="seg" id="cfg-day-mode">
                        {(['rotina', 'live'] as const).map(mode => (
                          <button key={mode} type="button" id={'cfg-day-mode-' + mode}
                            aria-pressed={padrao === mode} title={mode === 'rotina' ? tm.rotinaSub : tm.liveSub}
                            onClick={() => escolherPadrao(mode)}>{mode === 'rotina' ? 'Rotina' : 'Ao vivo'}</button>
                        ))}
                      </div>
                    </div>
                    <div className={'row block ' + secao('st-sec-windows')} id="st-sec-windows">
                      <div className="between"><b>Janelas de estudo</b>
                        <button type="button" className="linkbtn" onClick={() => patch({ studyWindows: appendWindow(draft.studyWindows) })}>
                          {t.windows.add}
                        </button>
                      </div>
                      {/* Com duas sessões ou mais, cada uma mostra o pomodoro dela embaixo do horário:
                          apagado enquanto segue o card do Ritmo Pomodoro, cheio (com o ↺) quando tem um
                          próprio. Com uma só, o card já é o ritmo dela. */}
                      <StudyWindowsEditor
                        windows={draft.studyWindows}
                        onChange={studyWindows => patch({ studyWindows })}
                        rhythms={draft.studyWindows.length >= 2 ? draft.studyWindows.map(w => windowRhythmRow(w, draft)) : undefined}
                        onRhythm={(i, v) => patch({ studyWindows: draft.studyWindows.map((w, j) => (j === i ? withWindowRhythm(w, v) : w)) })}
                        onFit={i => { setFitSession(i); setModal('fit'); }}
                      />
                    </div>
                    <div className="row"><div>
                      <label htmlFor="cfg-skip-weekends"><b>Pausar nos fins de semana</b></label>
                      <small>{t.period.skipWeekendsSub}</small>
                    </div><Switch id="cfg-skip-weekends" checked={draft.skipWeekends} onChange={skipWeekends => patch({ skipWeekends })} /></div>
                  </section>
                  <div className={secao('st-sec-period')} id="st-sec-period">
                    <div className="st-section-head"><div className="st-section-title">{t.period.title}</div></div>
                    <div className="st-section-desc">{t.period.desc}</div>
                    <div className="st-card">
                      <div className="st-grid-2">
                        <div>
                          <div className="st-field-label">{t.period.start}</div>
                          <input type="date" id="cfg-period-start" value={periodStart} disabled title={t.period.startFixed} readOnly />
                        </div>
                        <div>
                          <div className="st-field-label">{t.period.end}</div>
                          <input type="date" id="cfg-period-end" value={draft.periodEnd} onChange={(e) => patch({ periodEnd: e.target.value })} />
                        </div>
                      </div>
                      <div className="st-hint">{t.period.hint}</div>
                      <button type="button" className="ghost-btn" onClick={() => patch({ periodEnd: '' })}>{t.period.clearEnd}</button>
                    </div>
                  </div>

                  <CalendarImportSection highlight={focus === 'calendar'} />

                  <div className={secao('st-sec-preview')} id="st-sec-preview">
                    <div className="st-section-head"><div className="st-section-title">{t.summary.title}</div></div>
                    <div className="st-section-desc">{t.summary.desc}</div>
                    <ConfigPreview cfg={cfgPreview} />
                  </div>
                  <WeekPreview cfg={cfgPreview} sectionClass={secao('st-sec-week')} />
                </div>
                <aside className="stack">
                  <CyclePreview draft={draft} />
                  <section className={'paper goal ' + secao('st-sec-goal')} id="st-sec-goal">
                    <header className="sectionhead"><span className="iconbox peach"><SettingsIcon name="target" /></span><h2>{t.goal.title}</h2></header>
                    <label htmlFor="cfg-daily-study-min">Tempo de estudo por dia</label>
                    <div className="numberline"><input type="number" id="cfg-daily-study-min" min="15" max="240" step="1"
                      value={draft.dailyStudyMin} onChange={e => patch({ dailyStudyMin: e.target.value })} /><span>min</span></div>
                    <small>{t.goal.desc}</small>
                  </section>
                </aside>
              </div>
            </div>
            <div className={'settings-tab-content st-single' + (stab === 'focus' ? ' active' : '')} data-tab-content="focus">
              <SiteBlockSection draft={draft} patch={patch} />

              <div className="st-section">
                <div className="st-section-head"><div className="st-section-title">{th.title}</div></div>
                <div className="st-section-desc">{th.desc}</div>
                <div className="st-card">
                  <div className="st-toggle-row">
                    <div>
                      <div className="st-toggle-txt">{th.toggle}</div>
                      <div className="st-toggle-sub">{th.toggleSub}</div>
                    </div>
                    <Switch id="cfg-hardcore" checked={draft.hardcore} onChange={(hardcore) => patch({ hardcore })} />
                  </div>
                  <div className="st-hint" id="hardcore-site-note">{th.siteNote}</div>
                </div>
              </div>

              <FocusCheckSection />

            </div>
            <div className={'settings-tab-content' + (stab === 'ambient' ? ' active' : '')} data-tab-content="ambient">
              <div className="layout">
                <div className="stack"><ThemePicker /><SoundSection /></div>
                <AvatarPicker active={open && stab === 'ambient'} />
              </div>
            </div>
            <div className={'settings-tab-content st-single' + (stab === 'account' ? ' active' : '')} data-tab-content="account">
              <div className="st-section">
                <div className="st-section-head"><div className="st-section-title">{t.tour.title}</div></div>
                <div className="st-section-desc">{t.tour.desc}</div>
                <div className="st-card">
                  <div className="st-action-row">
                    <div>
                      <div className="ar-title">{t.tour.rowTitle}</div>
                      <div className="ar-desc">{t.tour.rowDesc}</div>
                    </div>
                    <button type="button" className="st-action-btn" id="tour-restart" onClick={restart}>{t.tour.button}</button>
                  </div>
                </div>
              </div>


              <div className="st-section">
                <div className="st-section-head"><div className="st-section-title">{t.data.title}</div></div>
                <div className="st-section-desc">{t.data.desc}</div>
                <div className="st-card">
                  <div className="st-action-row">
                    <div>
                      <div className="ar-title">{t.data.rowTitle}</div>
                      <div className="ar-desc">{t.data.rowDesc}</div>
                    </div>
                    <button type="button" className="st-action-btn" id="export-data-btn" onClick={exportData}>{t.data.button}</button>
                  </div>
                  <div className="st-divider" />
                  <div className="st-action-row">
                    <div>
                      <div className="ar-title">{t.data.restoreTitle}</div>
                      <div className="ar-desc">{t.data.restoreDesc}</div>
                    </div>
                    <button type="button" className="st-action-btn" id="import-data-btn" onClick={() => arquivo.current?.click()}>
                      {t.data.restoreButton}
                    </button>
                    <input
                      ref={arquivo}
                      id="import-data-file"
                      type="file"
                      accept="application/json,.json"
                      hidden
                      onChange={(e) => void escolherArquivo(e)}
                    />
                  </div>
                  {rede && (
                    <>
                      <div className="st-divider" />
                      <div className="st-net-row" id="safety-net">
                        <div>
                          <div className="ar-title">{t.data.netTitle}</div>
                          <div className="ar-desc">
                            {t.data.netDesc(
                              new Date(rede.at).toLocaleDateString('pt-BR'),
                              safetyNetDaysLeft(rede, new Date()),
                            )}
                          </div>
                        </div>
                        <div className="st-net-actions">
                          <button type="button" className="st-action-btn primary" id="safety-net-restore" onClick={desfazer}>
                            {t.data.netRestore}
                          </button>
                          <button
                            type="button"
                            className="st-action-btn"
                            id="safety-net-discard"
                            onClick={() => { discardSafetyNet(); showToast(t.data.netDiscarded); }}
                          >
                            {t.data.netDiscard}
                          </button>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              </div>

              <div className="st-section">
                <div className="st-section-head"><div className="st-section-title">{t.legal.title}</div></div>
                <div className="st-section-desc">{t.legal.desc}</div>
                <div className="st-card">
                  {([
                    ['privacidade', t.legal.privacy, t.legal.privacyDesc],
                    ['termos', t.legal.terms, t.legal.termsDesc],
                    ['impressum', t.legal.imprint, t.legal.imprintDesc],
                  ] as const).map(([arquivo, titulo, desc], i) => (
                    <div key={arquivo}>
                      {i > 0 && <div className="st-divider" />}
                      <div className="st-legal-row">
                        <div>
                          <div className="dr-title">{titulo}</div>
                          <div className="dr-desc">{desc}</div>
                        </div>
                        <a
                          className="st-legal-link"
                          id={`legal-${arquivo}`}
                          href={legalUrl(arquivo)}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {t.legal.open}
                        </a>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="st-section">
                <div className="st-section-head"><div className="st-section-title danger">{t.danger.title}</div></div>
                <div className="st-card st-danger">
                  <div className="st-danger-row">
                    <div className="dr-txt">
                      <div className="dr-title">{t.danger.cancelTitle}</div>
                      <div className="dr-desc">{t.danger.cancelDesc}</div>
                    </div>
                    <button type="button" className="danger-btn" onClick={() => setModal('cancel')}>{t.danger.cancelBtn}</button>
                  </div>
                  <div className="st-divider" />
                  <div className="st-danger-row">
                    <div className="dr-txt">
                      <div className="dr-title">{t.danger.deleteTitle}</div>
                      <div className="dr-desc">{t.danger.deleteDesc}</div>
                    </div>
                    <button type="button" className="danger-btn" onClick={() => setModal('delete')}>{t.danger.deleteBtn}</button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
        {/* Acima da barra de ações, dentro da página: filho da `.settings-page`, então
            não disputa z-index com ela nem depende do `zoom` do `#app` da tela grande. */}
        {tourAtivo && <SettingsTour passo={passoTour} obrigatorio={obrigatorio} onNext={avancarTour} onSkip={pularTour} />}
        <div className="st-actions">
          <div className="st-actions-inner">
            <span className="st-save-state" role="status">{invalidRhythm || (dirty ? 'Alterações por salvar' : 'Tudo salvo')}</span>
            <button type="button" className="reset-btn" onClick={() => setDraft(defaultDraft())}>{t.reset}</button>
            {dirty && <button type="button" className="reset-btn" onClick={() => setDraft(savedDraft)}>Descartar</button>}
            <button type="button" className="save-btn" disabled={!dirty || !!invalidRhythm} onClick={save}>Salvar alterações</button>
          </div>
        </div>
      </div>

      <FitStudyModal
        open={modal === 'fit'}
        cfgBase={cfgPreview}
        session={sessaoDoEncaixe}
        onApply={(pomo, short, long) => {
          if (sessaoDoEncaixe && fitSession !== null) {
            const v = { pomo: String(pomo), shortBreak: String(short), longBreak: String(long) };
            patch({ studyWindows: draft.studyWindows.map((w, j) => (j === fitSession ? withWindowRhythm(w, v) : w)) });
          } else patch({ pomo: String(pomo), shortBreak: String(short), longBreak: String(long) });
        }}
        onClose={() => setModal('none')}
      />
      <CancelSessionModal open={modal === 'cancel'} onClose={() => setModal('none')} onDone={close} />
      <DeleteAccountModal open={modal === 'delete'} onClose={() => setModal('none')} onDone={close} />
    </>
  );
}

// ---------------------------------------------------------------- o pomodoro de cada sessão

const asText = (n: number): string => (Number.isFinite(n) ? String(n) : '');
const asNumber = (s: string): number => (/^\d+$/.test(s.trim()) ? parseInt(s, 10) : NaN);

/** A linha de ritmo de uma sessão: o dela, ou o do card (apagado) enquanto ela segue o padrão. */
function windowRhythmRow(w: StudyWindow, draft: ConfigDraft): { value: RhythmDraft; inherited: boolean } {
  if (!w.rhythm) return { value: { pomo: draft.pomo, shortBreak: draft.shortBreak, longBreak: draft.longBreak }, inherited: true };
  return { value: { pomo: asText(w.rhythm.pomo), shortBreak: asText(w.rhythm.shortBreak), longBreak: asText(w.rhythm.longBreak) }, inherited: false };
}

/** Mexer num número dá à sessão um ritmo só dela; o ↺ (`null`) a devolve pro card. */
function withWindowRhythm(w: StudyWindow, v: RhythmDraft | null): StudyWindow {
  if (!v) {
    const { rhythm: _padrao, ...janela } = w;
    return janela;
  }
  const rhythm: LiveRhythm = { pomo: asNumber(v.pomo), shortBreak: asNumber(v.shortBreak), longBreak: asNumber(v.longBreak) };
  return { ...w, rhythm };
}
