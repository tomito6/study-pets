// O bloqueio de sites: quando ele vale, e o que a extensão do navegador recebe.
//
// **A regra, em uma frase:** enquanto um ESTUDO está rodando no timer do app —
// foco aberto ou só a barra, com ou sem hardcore — os sites da lista mostram o
// pet em vez da página. Pausa não bloqueia (é a saída natural), bloco em espera
// também não (nada começou ainda). Estudo **pausado** continua bloqueando, com o
// fim deslizando minuto a minuto: se pausar liberasse, pausar seria o desbloqueio
// de um clique — quem quer navegar no meio do estudo tem o "✕ Parar", que é livre.
//
// O app é a única fonte: quem publica pra extensão é só este arquivo. O hardcore
// cuida de sessão e penalidade e não fala mais com a extensão.
//
// **Parar x não saber.** O timer do app não sobrevive a um reload (`derived` é
// runtime). Se ao carregar a página a gente dissesse "inativo", recarregar viraria
// a porta de escape: some com o bloqueio no meio do estudo. Então:
// - o app só diz `stopped` quando ELE encerrou (fim do bloco, ✕ Parar, desistir,
//   fim do dia) — e nesta carga da página ele precisa ter armado algo antes;
// - **sair da conta não encerra nada**: é o fim da sessão, não do estudo. Ali o app
//   se afasta (`abandonBlocking`) e a extensão segue com o que tem até o alarme;
// - à pergunta da extensão sem nada rodando, responde `unknown`, e a extensão
//   mantém o que tinha até o alarme do `until` vencer. Um pomodoro de 25 min nunca
//   deixa regra pendurada por mais que isso.

import { expandSites, normalizeSiteBlockConfig, siteBlockArmable } from '../domain/siteBlock';
import { petForm } from '../domain/pets';
import { cleanBlockName, formatClock, timerProgress, todayAt } from '../domain/timer';
import type { SiteBlockMode, StudyBlock } from '../domain/types';
import {
  extensionDetected,
  extensionVersion,
  onBlockingAck,
  onExtensionQuery,
  publishBlocking,
} from '../infrastructure/extensionBridge';
import type { BlockingPayload, BlockingPet } from '../infrastructure/extensionBridge';
import { isNativeApp } from '../infrastructure/platform';
import type { Unsubscribe } from '../infrastructure/ports';
import { derived, notify, state } from '../store/store';
import { activePet, petById } from './pets';

/** Quanto dura o "▶ Testar por 1 min" das Configurações. */
export const TEST_MS = 60_000;

const STOPPED: BlockingPayload = { v: 2, active: false, reason: 'stopped' };
const UNKNOWN: BlockingPayload = { v: 2, active: false, reason: 'unknown' };

/** A assinatura do último payload publicado NESTA carga da página. `null` = nunca publicamos nada. */
let published: string | null = null;

const appUrl = (): string => (typeof location !== 'undefined' ? location.origin : '');

/** O estudo que faz o bloqueio valer agora: de hoje, rodando ou pausado (nem em espera, nem pausa do pomodoro). */
function runningStudy(now: Date): StudyBlock | null {
  const b = derived.timerBlock;
  if (!b || b.type !== 'estudo') return null;
  const phase = timerProgress(b, now, derived.timerPausedAt).phase;
  return phase === 'running' || phase === 'paused' ? b : null;
}

/** Quando o estudo termina, visto de agora: pausado, o fim desliza (em minutos cheios, pra não republicar a cada segundo). */
function projectedEnd(block: StudyBlock, now: Date): Date {
  const end = todayAt(block.endTime, now).getTime();
  const pausedAt = derived.timerPausedAt;
  const pausedMs = pausedAt != null ? Math.max(0, Math.ceil((now.getTime() - pausedAt) / 60000) * 60000) : 0;
  return new Date(end + pausedMs);
}

function petPayload(): BlockingPet | null {
  const pet = petById(derived.hardcore?.pet ?? null) ?? activePet();
  const form = pet ? petForm(pet) : null;
  if (!pet || !form) return null;
  const base = appUrl();
  return {
    name: pet.name,
    form: form.name,
    emoji: form.emoji,
    sprites: Array.from({ length: form.frames }, (_, i) => `${base}/${form.sprite(i)}`),
  };
}

/** O que a extensão deveria estar aplicando neste instante. */
function desiredPayload(now: Date): BlockingPayload {
  const test = derived.siteBlock.test;
  if (test && test.until > now.getTime()) {
    return {
      v: 2,
      active: true,
      until: test.until,
      mode: test.mode,
      sites: expandSites(test.sites),
      block: null,
      pet: petPayload(),
      appUrl: appUrl(),
      hardcore: false,
      test: true,
    };
  }
  const block = runningStudy(now);
  const cfg = normalizeSiteBlockConfig(state.config.siteBlock);
  if (!block || !siteBlockArmable(cfg)) return STOPPED;
  const until = projectedEnd(block, now);
  return {
    v: 2,
    active: true,
    until: until.getTime(),
    mode: cfg.mode,
    sites: expandSites(cfg.sites),
    block: { name: cleanBlockName(block.name), endTime: formatClock(until) },
    pet: petPayload(),
    appUrl: appUrl(),
    hardcore: derived.hardcore?.armed === true,
    test: false,
  };
}

function send(payload: BlockingPayload): void {
  published = JSON.stringify(payload);
  publishBlocking(payload);
}

/**
 * Acerta a extensão com o estado de agora. Idempotente: só publica quando muda.
 * O timer chama a cada segundo (e ao voltar pra aba visível).
 */
export function syncBlocking(now: Date = new Date()): void {
  // Estudo de verdade vence o teste de 1 min — o teste é só uma prévia.
  if (derived.siteBlock.test && runningStudy(now)) clearTest();
  const payload = desiredPayload(now);
  // Esta carga da página nunca armou nada: ela não tem autoridade pra mandar parar
  // (pode ser um reload no meio de um estudo — ver o cabeçalho).
  if (!payload.active && published === null) return;
  const sig = JSON.stringify(payload);
  if (sig === published) return;
  send(payload);
  if (!payload.active) setAck(null);
}

/**
 * O app encerrou o que estava bloqueando: pode liberar. Fim do bloco, "✕ Parar",
 * desistir no hardcore, fim do dia.
 *
 * A guarda da autoridade vale aqui também: uma carga da página que nunca armou nada
 * não manda parar. Sem ela, recarregar no meio do estudo e sair da conta liberava o
 * site — dois cliques pra desfazer o que o próprio usuário pediu —, e era o mesmo
 * buraco que o `syncBlocking` já fechava pro tique do relógio.
 */
export function stopBlocking(): void {
  clearTest();
  if (published === null) return;
  if (published === JSON.stringify(STOPPED)) return;
  send(STOPPED);
  setAck(null);
}

/**
 * O app **se afasta** sem encerrar: sair da conta.
 *
 * Sair não é o fim do estudo — é o fim da sessão. Por isso nenhum `stopped` sai
 * daqui: a extensão fica com o que tinha e o bloqueio morre sozinho no alarme do
 * `until` (no máximo o resto do pomodoro). Esta carga da página perde a autoridade
 * (`published = null`), então nem um tique atrasado do relógio manda parar depois.
 *
 * O teste de 1 min é a exceção, e por ser o que é: prévia, não compromisso. Ele acaba
 * junto.
 */
export function abandonBlocking(): void {
  const testava = derived.siteBlock.test !== null;
  clearTest();
  if (testava) {
    send(STOPPED);
    setAck(null);
    return;
  }
  published = null;
  // O ack NÃO é apagado: ele é a última informação verdadeira que o app tem sobre um
  // bloqueio que ele deliberadamente deixou de pé, e ele vence sozinho no `until`. Apagar
  // aqui fazia as Configurações e a barra dizerem "nada bloqueado" enquanto estava.
}

/**
 * A extensão perguntou (recarregou, foi instalada agora, o navegador reabriu).
 * Sem estudo rodando a resposta é `unknown`, não `inactive`.
 */
export function answerExtensionQuery(now: Date = new Date()): void {
  const payload = desiredPayload(now);
  if (payload.active) send(payload);
  else publishBlocking(UNKNOWN);
}

// ---------------------------------------------------------------- a extensão está aí?

export interface ExtensionStatus {
  /** O content script rodou nesta página. */
  installed: boolean;
  /** A versão que ela anunciou ("0.2.0"); `null` na v1, que só escrevia "1". */
  version: string | null;
}

/**
 * O bloqueio de sites existe AQUI? Só no navegador. Quem bloqueia é a extensão, e ela
 * conversa com a ABA do app — a janela do app de computador e o WebView do iPhone ela não
 * enxerga. Dentro dos apps a seção das Configurações diria "extensão não encontrada" pra
 * sempre, e o consentimento do hardcore avisaria de um navegador que não existe ali; por
 * isso a tela pergunta isto e some com os três (2026-12-16). A config fica como está: ela
 * vem do documento, e continua valendo quando a mesma conta abre o site.
 */
export function siteBlockAvailable(): boolean {
  return !isNativeApp();
}

/**
 * Quem quer saber da extensão pergunta aqui (a UI não fala com a infra).
 *
 * É leitura **ao vivo**: o valor sai do atributo que o content script põe no
 * <html>, e ele pode aparecer com a página já aberta (instalar a extensão agora).
 * Por isso é função, chamada a cada render — nada de guardar o primeiro valor.
 */
export function extensionStatus(): ExtensionStatus {
  return { installed: extensionDetected(), version: extensionVersion() };
}

// ---------------------------------------------------------------- teste de 1 min

let testTimer: ReturnType<typeof setTimeout> | null = null;

function clearTest(): void {
  if (testTimer) clearTimeout(testTimer);
  testTimer = null;
  derived.siteBlock.test = null;
}

export type TestRefusal = 'no-extension' | 'no-sites' | 'blocking-now';

/**
 * "▶ Testar por 1 min": publica a lista **do rascunho** (dá pra testar antes de
 * Salvar) por 60 s. É a resposta ao "não funciona" — o usuário vê na hora.
 */
export function startSiteBlockTest(mode: SiteBlockMode, sites: string[], now: Date = new Date()): { ok: true } | { ok: false; reason: TestRefusal } {
  if (!extensionDetected()) return { ok: false, reason: 'no-extension' };
  if (mode === 'blacklist' && sites.length === 0) return { ok: false, reason: 'no-sites' };
  // Esta carga da página não armou nada e a extensão diz que tem bloqueio valendo: o teste
  // publicaria a lista do rascunho POR CIMA dele e, ao acabar o minuto, mandaria `stopped` —
  // liberando um estudo que ninguém encerrou. Era a última porta do "recarregar não é escapar".
  if (published === null && blockingNow(now)) return { ok: false, reason: 'blocking-now' };
  clearTest();
  derived.siteBlock.test = { until: now.getTime() + TEST_MS, mode, sites };
  testTimer = setTimeout(() => stopSiteBlockTest(), TEST_MS);
  syncBlocking(now);
  notify();
  return { ok: true };
}

/** "■ Parar teste" — e também o que roda sozinho quando o minuto acaba. */
export function stopSiteBlockTest(now: Date = new Date()): void {
  if (!derived.siteBlock.test) return;
  clearTest();
  syncBlocking(now);
  notify();
}

// ---------------------------------------------------------------- ack da extensão

function setAck(ack: typeof derived.siteBlock.ack): void {
  if (derived.siteBlock.ack === ack) return;
  derived.siteBlock.ack = ack;
  notify();
}

/** O bloqueio está valendo AGORA segundo a própria extensão. `null` sem confirmação. */
export function blockingNow(now: Date = new Date()): { sites: number; until: number; test: boolean } | null {
  const ack = derived.siteBlock.ack;
  if (!ack || !ack.applied || ack.until <= now.getTime()) return null;
  return { sites: ack.sites, until: ack.until, test: ack.test };
}

let watches: Unsubscribe[] = [];

/** Registra uma vez: a extensão pergunta o estado ao carregar, e confirma o que aplicou. */
export function watchExtension(): void {
  if (watches.length > 0) return;
  watches = [
    onExtensionQuery(() => answerExtensionQuery()),
    onBlockingAck((ack) => setAck(ack)),
  ];
}

/** Só pros testes: esquece o que foi publicado nesta "carga da página". */
export function resetBlockingForTests(): void {
  published = null;
  clearTest();
  derived.siteBlock.ack = null;
  for (const off of watches) off();
  watches = [];
}
