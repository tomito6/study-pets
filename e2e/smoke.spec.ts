// Smoke test: os fluxos essenciais do Study Pets, de ponta a ponta, no modo teste.
//
// Cada teste abre uma aba nova (conta nova, onboarding aparece) e fixa o relógio
// no horário de que precisa — porque o plano do dia e o timer dependem de "agora".
// 2026-09-02 é uma quarta-feira.

import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

const DIA = '2026-09-02';

/** Minutos desde a meia-noite em "HH:MM". */
function minsParaHora(m: number): string {
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

test.describe('Plano aprovado no Sites', () => {
  test.use({ viewport: { width: 1484, height: 900 } });

  test('Agora fica acima dos ciclos e retoma a sessão real depois de recarregar', async ({ page }) => {
    const erros = vigiarErros(page);
    await abrirApp(page, '10:10');
    await page.locator('#tour-skip').click();
    await expect(page.locator('#plan-day-title')).toHaveText('Quarta, 2 de setembro');
    await expect(page.locator('.plan-day-head #day-windows-btn')).toHaveText('Estrutura do dia');
    await expect(page.locator('#timer-bar')).toHaveCount(1);
    await expect(page.locator('#timer-bar')).toContainText('Agora');
    await expect(page.locator('#timer-block-name')).toHaveText('Estudo 3');
    await expect(page.locator('.agora-dur')).toHaveText('10:00–10:25 · 25 min');
    const pos = await page.evaluate(() => {
      const r = (sel: string) => document.querySelector(sel)!.getBoundingClientRect();
      return { head: r('.plan-day-head').bottom, now: r('#timer-bar').top,
        nowBottom: r('#timer-bar').bottom, blocks: r('#blocks-list').top,
        sideHasTimer: !!document.querySelector('#plan-col #timer-bar'),
        overflow: document.documentElement.scrollWidth > innerWidth };
    });
    expect(pos.sideHasTimer).toBe(false);
    expect(pos.now).toBeGreaterThanOrEqual(pos.head);
    expect(pos.blocks).toBeGreaterThanOrEqual(pos.nowBottom);
    expect(pos.overflow).toBe(false);
    await checksDeEstudo(page).first().click();
    await expect(checksDeEstudo(page).first()).toHaveAttribute('aria-checked', 'true');
    await checksDeEstudo(page).nth(1).click();
    await page.screenshot({ path: test.info().outputPath('plano-aprovado.png') });
    const currentCheck = page.locator('.block-row', { hasText: '10:00–10:25' }).locator('.check');
    await currentCheck.click();
    await expect(page.locator('#timer-bar')).toContainText('A seguir');
    await expect(page.locator('#timer-block-name')).toHaveText('Pausa');
    await currentCheck.click();
    await expect(page.locator('#timer-block-name')).toHaveText('Estudo 3');
    await page.locator('#agora-start').click();
    await expect(page.locator('#focus-time-big')).toHaveText('15:00');
    await page.locator('#focus-pause').click();
    await page.locator('.focus-exit').click();
    await expect(page.locator('#timer-continue')).toBeVisible();
    await expect(page.locator('#save-indicator')).toContainText('Modo teste');
    await page.reload();
    await expect(page.locator('#timer-bar')).toHaveCount(1);
    await expect(page.locator('#timer-bar')).toContainText('Pausado');
    await expect(checksDeEstudo(page).first()).toHaveAttribute('aria-checked', 'true');
    await page.locator('#view-week').click();
    await expect(page.locator('#week-view')).toBeVisible();
    await expect(page.locator('#timer-continue')).toBeVisible();
    await page.locator('#timer-continue').click();
    await expect(page.locator('#focus-overlay')).toBeVisible();
    expect(erros).toEqual([]);
  });

  test('o cartão acompanha o dia escolhido e a largura sem duplicar o timer', async ({ page }) => {
    await abrirApp(page, '10:10');
    await page.locator('#tour-skip').click();
    await page.locator('#day-tabs .day-tab').nth(3).click();
    await expect(page.locator('#plan-day-title')).toHaveText('Quinta, 3 de setembro');
    await expect(page.locator('#agora-start')).toHaveCount(0);
    await page.locator('#other-day-go').click();
    await expect(page.locator('#agora-start')).toBeVisible();
    await page.locator('#view-week').click();
    await expect(page.locator('#agora-start')).toHaveCount(0);
    await page.locator('#view-day').click();
    await page.locator('#tab-perfil').click();
    await expect(page.locator('#timer-bar')).toHaveCount(1);
    await page.locator('#tab-plano').click();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.locator('#timer-bar')).toHaveCount(1);
    await page.locator('.block-row', { hasText: '10:00–10:25' }).locator('.block-name').click();
    await page.locator('#focus-pause').click();
    await page.locator('.focus-exit').click();
    await expect(page.locator('#timer-bar.active')).toBeVisible();
    await page.setViewportSize({ width: 1484, height: 900 });
    await expect(page.locator('.main #timer-bar.active')).toBeVisible();
    await expect(page.locator('#timer-bar')).toHaveCount(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
  });

  test('Ao vivo começa pelo cartão da agenda e mantém eventos e ritmo do dia', async ({ page }) => {
    await abrirApp(page, '10:10');
    await page.locator('#tour-skip').click();
    // Modo e ritmo na mesma visita ao modal: o chip só escolhe, e os dois valem no Salvar.
    await page.locator('#day-windows-btn').click();
    await page.locator('#day-mode-live').click();
    await page.locator('#day-rhythm-pomo').fill('35');
    await page.screenshot({ path: test.info().outputPath('estrutura-do-dia.png') });
    await page.locator('#day-windows-save').click();
    await expect(page.locator('.main #live-start.plan-live')).toBeVisible();
    await expect(page.locator('#agora-start')).toHaveCount(0);
    await expect(page.locator('#live-start')).toContainText('35 min');
    await page.locator('#add-event-btn').click();
    await page.locator('#ev-name').fill('Aula');
    await page.locator('#ev-start').fill('14:00');
    await page.locator('#ev-end').fill('15:00');
    await page.locator('#ev-save').click();
    await expect(page.locator('.block-row', { hasText: 'Aula' })).toBeVisible();
    await page.locator('#live-start-btn').click();
    await expect(page.locator('#focus-overlay')).toBeVisible();
    await expect(page.locator('#focus-time-big')).toHaveText('35:00');
  });

  // O "▶ Estudar agora" (o plano de hoje já passou) ocupa o lugar do cartão Agora e É o cartão Agora:
  // "Agora · Estudo 17 · 21:10–21:35 · 25 min · Iniciar", sem frase explicando (pedido do Tomi, 2026-11-27).
  // E com o relógio correndo e o foco fechado, o cartão acompanha a rolagem: sair do foco não pausa,
  // então é ali que a pessoa vê o tempo enquanto mexe no plano lá embaixo.
  test('Estudar agora mora no cartão da agenda, e o relógio correndo acompanha a rolagem', async ({ page }) => {
    const erros = vigiarErros(page);
    await abrirApp(page, '21:10');
    await page.locator('#tour-skip').click();
    await expect(page.locator('.main #study-now.plan-live')).toBeVisible();
    await expect(page.locator('#agora-start')).toHaveCount(0);
    await expect(page.locator('#study-now .agora-k')).toHaveText('Agora');
    await expect(page.locator('#study-now-name')).toHaveText('Estudo 17'); // o bloco que nasceria agora
    await expect(page.locator('#study-now .agora-dur')).toHaveText('21:10–21:35 · 25 min');
    await expect(page.locator('#study-now-btn')).toHaveText('Iniciar');
    // Nada além disso: kicker, nome, horário e o botão.
    await expect(page.locator('#study-now')).toHaveText('AgoraEstudo 1721:10–21:35 · 25 minIniciar');
    await dentroDaJanela(page, '#study-now-btn', 'ao abrir o Plano à noite');

    // Rolando, os botões da cabeceira passam por BAIXO das abas dos dias (eram item de flex com z-index).
    await page.evaluate(() => window.scrollTo(0, 120));
    const porCima = await page.evaluate(() => {
      const r = document.querySelector('#day-tabs .day-tab:last-child')!.getBoundingClientRect();
      const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return !!el && !!el.closest('#day-tabs');
    });
    expect(porCima, 'as abas dos dias ficaram atrás dos botões da cabeceira').toBe(true);
    await page.evaluate(() => window.scrollTo(0, 0));

    await page.locator('#study-now-btn').click();
    await expect(page.locator('#focus-overlay')).toBeVisible();
    await page.locator('.focus-exit').click();
    await expect(page.locator('.main #timer-bar.active')).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, 600));
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(300);
    await dentroDaJanela(page, '#timer-bar', 'com a lista rolada e o relógio correndo');
    const m = await page.evaluate(() => ({
      abas: document.querySelector('#day-tabs')!.getBoundingClientRect().bottom,
      relogio: document.querySelector('#timer-bar')!.getBoundingClientRect().top,
    }));
    expect(m.relogio, 'o cartão do relógio sobe por cima das abas dos dias').toBeGreaterThanOrEqual(m.abas - 2);
    expect(erros).toEqual([]);
  });
});

/** Passa pelo onboarding: o personagem padrão, o gato como pet inicial (com o nome
 *  sugerido) e o período padrão. */
async function passarOnboarding(page: Page, comSetup = true) {
  await expect(page.locator('#onboarding-panel')).toBeVisible();
  await page.locator('#onb-avatar-next').click();
  await page.locator('#starter-grid .starter-card[data-species="cat"]').click();
  await expect(page.locator('#starter-name')).not.toHaveValue('');
  await page.locator('#onb-next').click();
  // A declaração de idade destrava o botão que cria a conta (ver "Idade mínima" no CLAUDE.md).
  // Já vem marcada pra quem declarou antes — quem apagou o histórico não é interrogado de novo.
  if (!(await page.locator('#onb-age').isChecked())) {
    await expect(page.locator('#onb-begin')).toBeDisabled();
    await page.locator('#onb-age').check();
  }
  await page.locator('#onb-begin').click();
  await expect(page.locator('#onboarding-panel')).toBeHidden();
  if (comSetup) await passarSetup(page);
}

/**
 * A corrida de setup (2026-09-14): terminar o onboarding abre as Configurações com os
 * seis cartões SEM "Pular". Não dá pra dispensar por atalho de propósito — é a trava —,
 * então o helper faz o que a pessoa faz: seis cliques e volta pro Plano.
 * De quebra, todo teste que passa por aqui prova que a corrida tem fim.
 */
async function passarSetup(page: Page) {
  const cartao = page.locator('#settings-tour');
  if (!(await cartao.isVisible().catch(() => false))) return;
  await expect(page.locator('#settings-tour-once')).toBeVisible();
  await expect(page.locator('#settings-tour-skip')).toHaveCount(0);
  for (let i = 0; i < 6; i++) await page.locator('#settings-tour-next').click();
  await expect(cartao).toHaveCount(0);
  await expect(page.locator('#settings-panel')).not.toHaveClass(/open/);
}

/** Abre o app com o relógio fixo, espera o modo teste logar e passa pelo onboarding. */
async function abrirApp(page: Page, hora = '17:30', comSetup = true) {
  await page.clock.setFixedTime(new Date(`${DIA}T${hora}:00`));
  await page.goto('/');
  await expect(page.locator('#app')).toBeVisible();
  await passarOnboarding(page, comSetup);
}

/**
 * Coleta erros de console e exceções da página — o teste falha se aparecer qualquer um.
 * Exceção consciente: 404 de sprite de pet em `idle/pets/` — pets cadastrados sem
 * sprite caem no emoji por design (ver CLAUDE.md, "Sistema de pets").
 */
function vigiarErros(page: Page): string[] {
  const erros: string[] = [];
  page.on('pageerror', (e) => erros.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    try {
      if (m.type() !== 'error') return;
      const url = m.location()?.url ?? '';
      if (/\/idle\/pets\//.test(url)) return;
      erros.push(`console.error: ${m.text()}${url ? ` @ ${url}` : ''}`);
    } catch {
      // mensagem chegou no meio de uma navegação; não é erro do app
    }
  });
  return erros;
}

const checksDeEstudo = (page: Page) => page.locator('.block-row:not(.pausa-row) .check');

/** O parabéns da sequência contra o meio da janela: o desvio do centro (px inteiros) e se cabe inteiro nela. */
const meioDoParabens = (page: Page) =>
  page.evaluate(() => {
    const r = document.querySelector('#streak-pop')!.getBoundingClientRect();
    return {
      dx: Math.round((r.left + r.right) / 2 - window.innerWidth / 2),
      dy: Math.round((r.top + r.bottom) / 2 - window.innerHeight / 2),
      dentro: r.left >= 0 && r.top >= 0 && r.right <= window.innerWidth && r.bottom <= window.innerHeight,
    };
  });

/**
 * O balão do tour está de fato utilizável? `toBeVisible()` do Playwright olha CSS e
 * caixa — passa com o elemento atrás de uma barra fixa ou centenas de pixels abaixo
 * da dobra, que foi exatamente como dois bugs de posicionamento viveram verdes aqui.
 * Isto cobra o que o olho cobra: dentro da janela e fora de baixo da `.topbar`.
 */
async function balaoUtilizavel(page: Page) {
  // Medido dentro da página: `getBoundingClientRect` é relativo à janela, sem dúvida
  // de qual sistema de coordenadas está em jogo.
  const m = await page.evaluate(() => {
    const b = document.querySelector('#tour-balloon');
    const barra = document.querySelector('.topbar');
    if (!b || !barra) return null;
    const r = b.getBoundingClientRect();
    return {
      passo: b.getAttribute('data-step'),
      topo: Math.round(r.top),
      base: Math.round(r.bottom),
      barra: Math.round(barra.getBoundingClientRect().bottom),
      janela: window.innerHeight,
    };
  });
  expect(m, 'o balão do tour não está na tela').not.toBeNull();
  const { passo, topo, base, barra, janela } = m!;
  expect(topo, `${passo}: o balão começa acima da dobra`).toBeGreaterThanOrEqual(0);
  expect(base, `${passo}: o balão termina abaixo da dobra`).toBeLessThanOrEqual(janela);
  // A `.topbar` é sticky com z-index acima do balão: encostar nela é sumir atrás dela.
  expect(topo, `${passo}: o balão fica atrás da barra do topo`).toBeGreaterThanOrEqual(barra);
}

/**
 * O elemento está inteiro DENTRO da janela, sem rolar? `toBeVisible()` passa com o botão
 * abaixo da dobra — foi como o Pausar do foco viveu fora da tela de um laptop de 768px.
 */
async function dentroDaJanela(page: Page, seletor: string, quando = '') {
  const m = await page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { topo: Math.round(r.top), base: Math.round(r.bottom), esq: Math.round(r.left), dir: Math.round(r.right), w: window.innerWidth, h: window.innerHeight };
  }, seletor);
  expect(m, `${seletor} não existe ${quando}`).not.toBeNull();
  expect(m!.topo, `${seletor} começa acima da janela ${quando}`).toBeGreaterThanOrEqual(0);
  expect(m!.base, `${seletor} termina abaixo da dobra ${quando}`).toBeLessThanOrEqual(m!.h);
  expect(m!.esq, `${seletor} sai pela esquerda ${quando}`).toBeGreaterThanOrEqual(0);
  expect(m!.dir, `${seletor} sai pela direita ${quando}`).toBeLessThanOrEqual(m!.w);
}

/** Lê "175 / 370 min" de um card de realizado da Análise, pra comparar por valor. */
/** O card "Realizado": cumprido / META do período (o plano do dia é contexto, na linha de baixo). */
async function realizado(page: Page, id: string): Promise<{ done: number; goal: number }> {
  // O texto é "2h55 de 1h" desde 2026-11-26; os minutos crus viajam em data-done/data-goal.
  const val = page.locator(`#${id} .adh-val`);
  return { done: Number(await val.getAttribute('data-done')), goal: Number(await val.getAttribute('data-goal')) };
}

test.describe('Study Pets — smoke', () => {
  let erros: string[];

  test.beforeEach(async ({ page }) => {
    erros = vigiarErros(page);
  });

  test.afterEach(() => {
    expect(erros, 'sem erros de console nem exceções na página').toEqual([]);
  });

  test('1. abre o app e entra em modo teste sem login', async ({ page }) => {
    await page.clock.setFixedTime(new Date(`${DIA}T17:30:00`));
    await page.goto('/');
    await expect(page.locator('#app')).toBeVisible();
    await expect(page.locator('#login-screen')).toBeHidden();
    await expect(page.locator('#onboarding-panel')).toBeVisible();
    await expect(page.locator('#onb-avatar')).toBeVisible(); // o primeiro passo é o personagem
    await page.locator('#onb-avatar-next').click();
    await expect(page.locator('#starter-grid .starter-card')).toHaveCount(5);
    await expect(page.locator('#today-label')).toContainText('quarta-feira');
  });

  test('16. o pet inicial: escolhe a cobra, dá nome, e ela já aparece no perfil de graça', async ({ page }) => {
    await page.clock.setFixedTime(new Date(`${DIA}T17:30:00`));
    await page.goto('/');
    await expect(page.locator('#onboarding-panel')).toBeVisible();
    await page.locator('#onb-avatar-next').click();
    await expect(page.locator('.starter-notice')).toContainText('todos os outros');
    await expect(page.locator('#onb-next')).toBeDisabled(); // sem escolher, não passa

    await page.locator('#starter-grid .starter-card[data-species="snake"]').click();
    await expect(page.locator('#starter-grid .starter-card[data-species="snake"]')).toHaveClass(/selected/);
    await page.locator('#starter-name').fill('Sibila');
    await page.locator('#onb-next').click();
    await page.locator('#onb-age').check(); // a declaração de idade destrava o botão
    await page.getByRole('button', { name: 'Começar' }).click();
    await expect(page.locator('#onboarding-panel')).toBeHidden();
    await passarSetup(page); // a corrida de setup abre no fim do onboarding

    await page.locator('#tab-perfil').click();
    await expect(page.locator('#ap-name')).toHaveText('Sibila');
    await expect(page.locator('#ap-species')).toHaveText('Cobra');
    await expect(page.locator('#pet-sprite')).toHaveAttribute('src', /idle\/pets\/snake\//);
    await expect(page.locator('#char-coins')).toHaveText('0'); // de graça
    await expect(page.locator('#my-pets-count')).toContainText('1/5');
  });

  test('2. sair volta pra tela de login, e entrar volta pro app', async ({ page }) => {
    await abrirApp(page);
    await page.getByRole('button', { name: 'Sair' }).click();
    await expect(page.locator('#login-screen')).toBeVisible();
    await expect(page.locator('#app')).toBeHidden();
    await page.locator('.ls-google-btn').click();
    await expect(page.locator('#app')).toBeVisible();
  });

  test('21. criar conta por e-mail abre o app com onboarding, como conta nova', async ({ page }) => {
    await abrirApp(page);
    await page.getByRole('button', { name: 'Sair' }).click();
    await expect(page.locator('#login-screen')).toBeVisible();

    await expect(page.locator('#login-form')).toBeHidden();
    await page.getByRole('button', { name: 'Entrar com e-mail' }).click();
    await page.locator('#login-toggle-mode').click(); // "Criar conta"
    await expect(page.locator('#login-submit')).toHaveText('Criar conta');
    await page.locator('#login-email').fill('tomi@example.com');
    await page.locator('#login-password').fill('senhaboa123');
    await page.locator('#login-submit').click();

    await expect(page.locator('#app')).toBeVisible();
    await expect(page.locator('#onboarding-panel')).toBeVisible();
  });

  test('22. entrar por e-mail: senha errada mostra erro inline, senha certa abre o app', async ({ page }) => {
    await abrirApp(page);
    await page.getByRole('button', { name: 'Sair' }).click();
    await expect(page.locator('#login-screen')).toBeVisible();

    // Cria a conta primeiro, pra ter o que entrar depois.
    await page.getByRole('button', { name: 'Entrar com e-mail' }).click();
    await page.locator('#login-toggle-mode').click();
    await page.locator('#login-email').fill('senha-teste@example.com');
    await page.locator('#login-password').fill('senhacerta1');
    await page.locator('#login-submit').click();
    await expect(page.locator('#app')).toBeVisible();
    await passarOnboarding(page);
    // O save tem debounce: espera o onboarding chegar no storage antes de sair,
    // senão o próximo login acha a conta "nova" de novo (mesmo problema do teste 15).
    await expect
      .poll(() => page.evaluate(() => sessionStorage.getItem('study-pets:teste:email:senha-teste@example.com') !== null))
      .toBe(true);

    await page.getByRole('button', { name: 'Sair' }).click();
    await expect(page.locator('#login-screen')).toBeVisible();

    await page.getByRole('button', { name: 'Entrar com e-mail' }).click();
    await page.locator('#login-email').fill('senha-teste@example.com');
    await page.locator('#login-password').fill('senhaerrada');
    await page.locator('#login-submit').click();
    await expect(page.locator('#login-error')).toContainText('incorretos');
    await expect(page.locator('#app')).toBeHidden();
    // Quem nunca criou conta cai exatamente neste erro: a saída fica ao lado dele, e não
    // num link pequeno lá embaixo. Ela só troca o modo — o e-mail e a senha digitados ficam.
    await expect(page.locator('#login-error-signup')).toContainText('Primeira vez por aqui?');
    await page.locator('#login-error-signup').click();
    await expect(page.locator('#login-submit')).toHaveText('Criar conta');
    await expect(page.locator('#login-email')).toHaveValue('senha-teste@example.com');
    await expect(page.locator('#login-error-signup')).toHaveCount(0);
    await page.locator('#login-toggle-mode').click(); // de volta pro "Entrar"

    await page.locator('#login-password').fill('senhacerta1');
    await page.locator('#login-submit').click();
    await expect(page.locator('#app')).toBeVisible();
    await expect(page.locator('#onboarding-panel')).toBeHidden(); // conta já passou pelo onboarding
  });

  test('23. esqueci a senha mostra confirmação inline', async ({ page }) => {
    await abrirApp(page);
    await page.getByRole('button', { name: 'Sair' }).click();
    await expect(page.locator('#login-screen')).toBeVisible();

    await page.getByRole('button', { name: 'Entrar com e-mail' }).click();
    await page.locator('#login-email').fill('esqueci@example.com');
    await page.locator('#login-forgot').click();
    await expect(page.locator('#login-reset-sent')).toContainText('esqueci@example.com');
  });

  test('3. configurar rotina muda o plano do dia', async ({ page }) => {
    await abrirApp(page);
    await expect(page.locator('.block-row').first()).toContainText('09:00–09:25');

    await page.getByRole('button', { name: 'Configurações' }).click();
    await expect(page.locator('#settings-panel')).toBeVisible();
    await page.locator('#settings-panel .settings-tab[data-tab="day"]').click();
    await expect(page.locator('#config-preview #day-timeline')).toBeVisible();
    await page.locator('#edit-default-rhythm').click();
    await page.locator('#cfg-pomo').fill('50');
    await page.locator('#apply-rhythm').click();
    await page.locator('#settings-panel').getByRole('button', { name: 'Salvar' }).click();
    await expect(page.locator('#settings-panel')).toBeHidden();

    await expect(page.locator('.block-row').first()).toContainText('09:00–09:50');
  });

  test('25. janelas do dia: "Dia livre" esvazia, "Restaurar rotina" volta, e editar à mão marca o dia', async ({ page }) => {
    await abrirApp(page, '10:07');
    await expect(page.locator('.block-row').first()).toContainText('09:00–09:25');

    // O modal abre com a janela da rotina — e SEM "Começar agora" (saiu em 2026-09-14,
    // a pedido do Tomi; o dia se ajusta editando a janela ou pelo modo ao vivo).
    await page.locator('#day-windows-btn').click();
    await expect(page.locator('#day-windows-panel')).toBeVisible();
    await expect(page.locator('#day-windows-panel .sw-row')).toHaveCount(1); // a janela da rotina, 09:00 → 18:00
    await expect(page.locator('#day-windows-start-now')).toHaveCount(0);
    await expect(page.locator('#day-windows-panel')).not.toContainText('Começar agora');

    // "Dia livre" pede confirmação e esvazia o dia.
    await page.locator('#day-windows-off').click();
    await expect(page.locator('#day-windows-off-confirm-box')).toBeVisible();
    await page.locator('#day-windows-off-confirm').click();
    await expect(page.locator('#day-windows-panel')).toBeHidden();
    await expect(page.locator('.empty-day')).toContainText('Dia livre');
    await expect(page.locator('.block-row')).toHaveCount(0);

    // Sobrevive ao reload; "Restaurar rotina" traz o plano normal de volta.
    await expect(page.locator('#save-indicator')).toContainText('Modo teste');
    await page.reload();
    await expect(page.locator('#app')).toBeVisible();
    await expect(page.locator('.empty-day')).toContainText('Dia livre');
    await page.locator('#day-windows-btn').click();
    await expect(page.locator('#day-windows-off-note')).toBeVisible();
    await page.locator('#day-windows-restore').click();
    await expect(page.locator('#day-windows-panel')).toBeHidden();
    await expect(page.locator('.block-row').first()).toContainText('09:00–09:25');
    await expect(page.locator('#day-windows-btn')).not.toContainText('editado');

    // Editar as janelas à mão: hoje só das 14:00 às 16:00.
    await page.locator('#day-windows-btn').click();
    await page.locator('#day-windows-panel .swc-start').fill('14:00');
    await page.locator('#day-windows-panel .swc-end').fill('16:00');
    await page.locator('#day-windows-save').click();
    await expect(page.locator('#day-windows-panel')).toBeHidden();
    await expect(page.locator('#day-windows-btn')).toContainText('editado');
    // O almoço (13:00) continua aparecendo antes da janela; os estudos vão das 14:00 até 16:00.
    await expect(page.locator('.block-row').first()).toContainText('Almoço');
    await expect(page.locator('.block-row.cycle-block').first()).toContainText('14:00–14:25');
    // A janela fecha no minuto que ela promete: os 5 min que sobravam esticam o último estudo.
    await expect(page.locator('.block-row.cycle-block').last()).toContainText('15:30–16:00');
  });

  test('91. a sessão nova de hoje começa agora; a de outro dia, onde a última acaba', async ({ page }) => {
    const erros = vigiarErros(page);
    // 19:07, o plano de 09:00–18:00 já passou: quem abre uma sessão agora quer estudar já.
    await abrirApp(page, '19:07');
    await page.locator('#tour-skip').click();
    await page.locator('#day-windows-btn').click();
    await page.locator('#day-windows-add').click();
    const nova = page.locator('#day-windows-panel .sw-row').nth(1);
    await expect(nova.locator('.swc-start')).toHaveValue('19:07'); // o minuto exato, sem arredondar
    await expect(nova.locator('.swc-end')).toHaveValue('22:07');
    await page.locator('#day-windows-save').click();
    await expect(page.locator('#day-windows-panel')).toBeHidden();
    // O primeiro estudo da sessão nova é o bloco de agora: a linha oferece o "▶ Iniciar".
    const primeiro = page.locator('.block-row', { hasText: '19:07–19:32' });
    await expect(primeiro).toContainText('Estudo');
    await expect(primeiro.locator('.block-action[data-action="iniciar"]')).toBeVisible();

    // Amanhã não tem "agora": a sessão nova começa onde a última acaba, como sempre.
    await page.locator('.day-tab', { hasText: 'Qui' }).click();
    await page.locator('#day-windows-btn').click();
    await page.locator('#day-windows-add').click();
    await expect(page.locator('#day-windows-panel .sw-row').nth(1).locator('.swc-start')).toHaveValue('18:00');
    expect(erros).toEqual([]);
  });

  // Arranjo 1 + Direção A dos esboços de 2026-09-16 (prototypes/estrutura-da-rotina.html):
  // o modal do dia ("🕘 Estrutura do dia", era "Janelas do dia") mostra COMO FICA o dia
  // visível, com os eventos de verdade e reagindo ao editor antes de salvar; e a aba das
  // Configurações ("Estrutura da rotina", era "Estrutura do dia") ganha a semana inteira.
  test('73. estrutura do dia no modal (reage ao editor antes de salvar) e a semana na aba da rotina', async ({ page }) => {
    const erros = vigiarErros(page);
    await abrirApp(page, '10:07');
    await page.locator('#tour-skip').click();

    await page.locator('#day-windows-btn').click();
    await expect(page.locator('#day-windows-panel')).toContainText('Estrutura do dia');
    const previa = page.locator('#day-preview');
    await expect(previa.locator('#day-preview-timeline')).toBeVisible();
    // A rotina padrão com o almoço das 13h: 16 pomos, 6h25 de estudo, termina às 18:00 — e o
    // "agora" está na régua, porque é hoje.
    await expect(previa.locator('.sts-tile').first()).toContainText('16');
    await expect(previa).toContainText('6h25');
    await expect(previa.locator('#day-preview-note')).toContainText('Termina às 18:00');
    await expect(previa.locator('.dtl-now')).toHaveCount(1);
    // Editar o início pra 14:00 muda a prévia ANTES de salvar.
    await page.locator('#day-windows-panel .swc-start').fill('14:00');
    await expect(previa.locator('.sts-tile').first()).not.toContainText('16');
    await expect(previa.locator('#day-preview-note')).toContainText('Termina às 18:00');
    // Fechar sem salvar: o dia continua o de sempre.
    await page.locator('#day-windows-panel .panel-close').click();
    await expect(page.locator('#day-windows-panel')).not.toHaveClass(/open/);
    await expect(page.locator('#day-windows-btn')).not.toContainText('editado');

    // A semana, na aba renomeada.
    await page.locator('#fab-config').click();
    await page.locator('#settings-panel .settings-tab[data-tab="day"]').click();
    await expect(page.locator('.settings-tab.active')).toContainText('Rotina');
    const saveSettings = page.locator('#settings-panel .save-btn');
    await expect(saveSettings).toBeDisabled();
    await page.locator('#edit-default-rhythm').click();
    await page.getByRole('button', { name: 'Aumentar foco', exact: true }).click();
    await page.locator('#apply-rhythm').click();
    await expect(page.locator('.cycle-total')).toContainText('2h35');
    await expect(saveSettings).toBeEnabled();
    await page.getByRole('button', { name: 'Descartar', exact: true }).click();
    await expect(page.locator('.cycle-total')).toContainText('2h15');
    await expect(saveSettings).toBeDisabled();
    const semana = page.locator('#week-preview');
    await expect(semana.locator('.wk-row[data-day]')).toHaveCount(7);
    await expect(semana.locator('.wk-row[data-day="0"] .wk-total')).toContainText('6h25');
    // O almoço de todo dia entra na legenda pelo nome, sem depender de emoji.
    await expect(semana.locator('#week-legend')).toContainText('Almoço');
    await expect(semana.locator('#week-legend')).toContainText('todo dia');
    await expect(semana.locator('#week-total')).toContainText('pomos');
    // "Esta semana": nada foi editado, então a quarta (hoje) continua igual à rotina.
    await page.locator('#week-mode-semana').click();
    await expect(semana.locator('.wk-row[data-day]')).toHaveCount(7);
    await expect(semana.locator('.wk-row[data-day="2"] .wk-total')).toContainText('6h25');
    // O rascunho manda na rotina: mudar o pomo pra 50 muda a semana antes de salvar.
    await page.locator('#week-mode-rotina').click();
    await page.locator('#edit-default-rhythm').click();
    await page.locator('#cfg-pomo').fill('50');
    await page.locator('#apply-rhythm').click();
    await expect(semana.locator('.wk-row[data-day="0"] .wk-total')).not.toContainText('6h25');
    expect(erros).toEqual([]);
  });

  // 2026-10-01, pedido do Tomi: "o treco de mudar pomodoro deveria ser diferente no estrutura
  // do dia e na estrutura da rotina — 2 coisas separadas; pelo próprio nome já deveríamos saber
  // a diferença". Até aqui o modal do dia só MOSTRAVA o ritmo da rotina. Agora os três campos
  // valem só praquele dia: o dia inteiro se ele não começou, do próximo bloco em diante se já
  // tem bloco marcado — e a rotina, nas Configurações, não se mexe.
  test('75. o ritmo do modal é só daquele dia: amanhã inteiro, hoje do próximo bloco em diante, e a rotina fica como está', async ({ page }) => {
    const erros = vigiarErros(page);
    await abrirApp(page, '10:07');
    await page.locator('#tour-skip').click();
    await expect(page.locator('#tour-balloon')).toBeHidden();

    // AMANHÃ (quinta) ainda não começou: o ritmo novo vale o dia inteiro. A prévia reage
    // antes do Salvar, e uma linha diz qual é o ritmo da rotina (pra onde "Restaurar" volta).
    await page.locator('.day-tab', { hasText: 'Qui' }).click();
    await page.locator('#day-windows-btn').click();
    await expect(page.locator('#day-rhythm-note')).toHaveCount(0);
    await expect(page.locator('#day-windows-rhythm button')).toHaveCount(0); // sem porta pras Configurações: muda-se AQUI
    // Campo com cara de campo: tem caixa (borda), não é um número solto num tile.
    expect(await page.locator('#day-rhythm-pomo').evaluate((el) => parseFloat(getComputedStyle(el).borderTopWidth))).toBeGreaterThan(0);
    await expect(page.locator('#day-preview .sts-tile').first()).toContainText('16');
    await page.locator('#day-rhythm-pomo').fill('50');
    await page.locator('#day-rhythm-short').fill('10');
    await expect(page.locator('#day-preview .sts-tile').first()).not.toContainText('16');
    await expect(page.locator('#day-rhythm-note')).toContainText('Na rotina: 25 · 5 · 20');
    await page.locator('#day-windows-save').click();
    await expect(page.locator('#day-windows-panel')).toBeHidden();
    await expect(page.locator('#toast')).toContainText('Ritmo deste dia ajustado');
    await expect(page.locator('.block-row').first()).toContainText('09:00–09:50');
    await expect(page.locator('#day-windows-btn')).toContainText('editado');
    // Sexta segue a rotina — o ritmo era só da quinta.
    await page.locator('.day-tab', { hasText: 'Sex' }).click();
    await expect(page.locator('.block-row').first()).toContainText('09:00–09:25');
    await expect(page.locator('#day-windows-btn')).not.toContainText('editado');

    // HOJE (quarta, 10:07) com um bloco já marcado: o ritmo novo entra depois do bloco em
    // andamento (10:00–10:25) e da pausa dele. O que já foi vivido não se mexe.
    await page.locator('.day-tab', { hasText: 'Qua' }).click();
    const primeiro = page.locator('.block-row').first();
    await primeiro.locator('.check').click();
    await expect(primeiro.locator('.check')).toHaveClass(/checked/);
    await page.locator('#day-windows-btn').click();
    await expect(page.locator('#day-rhythm-pomo')).toHaveValue('25'); // hoje ainda está na rotina
    await page.locator('#day-rhythm-pomo').fill('50');
    await page.locator('#day-windows-save').click();
    await expect(page.locator('#day-windows-panel')).toBeHidden();
    await expect(page.locator('#toast')).toContainText('a partir do próximo bloco');
    await expect(page.locator('.block-row').first()).toContainText('09:00–09:25');
    await expect(page.locator('.block-row').first().locator('.check')).toHaveClass(/checked/);
    await expect(page.locator('.block-row', { hasText: '10:00–10:25' })).toHaveCount(1);
    await expect(page.locator('.block-row', { hasText: '10:25–10:30' })).toHaveCount(1);
    await expect(page.locator('.block-row', { hasText: '10:30–11:20' })).toHaveCount(1);

    // A ROTINA não foi tocada: nas Configurações o pomodoro continua 25.
    await page.locator('#fab-config').click();
    await page.locator('#settings-panel .settings-tab[data-tab="day"]').click();
    await expect(page.locator('#st-sec-rhythm .focus dd')).toHaveText('25 min');
    await page.locator('#settings-panel .st-back').click();
    await expect(page.locator('#settings-panel')).toBeHidden();

    // Sobrevive ao reload: o ritmo do dia vai no documento.
    await expect(page.locator('#save-indicator')).toContainText('Modo teste');
    await page.reload();
    await expect(page.locator('#app')).toBeVisible();
    await expect(page.locator('.block-row', { hasText: '10:30–11:20' })).toHaveCount(1);
    await page.locator('.day-tab', { hasText: 'Qui' }).click();
    await expect(page.locator('.block-row').first()).toContainText('09:00–09:50');

    // "Restaurar rotina" na quinta (que não começou) devolve o ritmo da rotina ao dia inteiro.
    await page.locator('#day-windows-btn').click();
    await expect(page.locator('#day-rhythm-pomo')).toHaveValue('50');
    await page.locator('#day-windows-restore').click();
    await expect(page.locator('#day-windows-panel')).toBeHidden();
    await expect(page.locator('.block-row').first()).toContainText('09:00–09:25');
    await expect(page.locator('#day-windows-btn')).not.toContainText('editado');
    expect(erros).toEqual([]);
  });

  // 2026-11-29, pedido do Tomi: "permitir o usuário ter pomodoros com horários diferentes em
  // um dia — sessões com tipos de pomodoro diferentes".
  test('88. cada sessão com o pomodoro dela: a manhã em 25 e a tarde em 50, na rotina e só num dia', async ({ page }) => {
    const erros = vigiarErros(page);
    await abrirApp(page, '10:10');
    await page.locator('#tour-skip').click();
    await expect(page.locator('#tour-balloon')).toBeHidden();

    // O editor abre na quarta. Os períodos herdam o padrão até receber um ritmo próprio.
    await page.locator('#fab-config').click();
    await page.locator('#settings-panel .settings-tab[data-tab="day"]').click();
    await expect(page.locator('#week-day-editor')).toHaveAttribute('data-day', '2');
    const linhas = page.locator('#cfg-windows .sw-row');
    await expect(linhas).toHaveCount(1);
    await expect(linhas.first().locator('.session-rhythm')).toContainText('Pomodoro padrão');
    await expect(page.locator('#cfg-windows input[type=number]')).toHaveCount(0);
    await linhas.first().locator('.swc-end').fill('12:00');
    await page.locator('#week-add-session').click();
    await expect(linhas).toHaveCount(2);
    // Duas sessões: cada uma com a linha dela, seguindo o card até alguém mexer.
    await expect(linhas.nth(1).locator('.session-rhythm')).toContainText('Pomodoro padrão');
    await linhas.nth(1).locator('.swc-start').fill('14:00');
    await linhas.nth(1).locator('.swc-end').fill('18:00');
    await linhas.nth(1).locator('.session-rhythm').click();
    await page.locator('#cfg-pomo').fill('50');
    await page.locator('#cfg-short').fill('10');
    await page.locator('#cfg-long').fill('30');
    await page.locator('#apply-rhythm').click();
    await expect(linhas.nth(1).locator('.session-rhythm')).toContainText('50/10/30');
    await expect(linhas.first().locator('.session-rhythm')).toContainText('padrão');
    await page.locator('.week-copy-panel summary').first().click();
    // A quarta pra semana inteira.
    await page.locator('#week-copy button[data-day="all"]').click();
    await expect(page.locator('#week-copy button[data-day="all"]')).toBeDisabled();
    await page.locator('#settings-panel').getByRole('button', { name: 'Salvar' }).click();
    await expect(page.locator('#settings-panel')).toBeHidden();
    // Hoje ainda não tem nada marcado: vale de hoje. A manhã no card, a tarde no dela.
    await expect(page.locator('.block-row', { hasText: '09:00–09:25' })).toHaveCount(1);
    await expect(page.locator('.block-row', { hasText: '14:00–14:50' })).toHaveCount(1);
    await expect(page.locator('.block-row', { hasText: '14:50–15:00' })).toHaveCount(1);

    // SÓ NUM DIA: na quinta, a manhã em 40. O modal mostra as duas linhas, sem o bloco único.
    await page.locator('.day-tab', { hasText: 'Qui' }).click();
    await page.locator('#day-windows-btn').click();
    const doDia = page.locator('#day-windows-panel .sw-row');
    await expect(doDia).toHaveCount(2);
    await expect(page.locator('#day-windows-rhythm')).toHaveCount(0);
    await expect(doDia.nth(0).locator('.swr-pomo input')).toHaveValue('25');
    await expect(doDia.nth(1).locator('.swr-pomo input')).toHaveValue('50');
    await doDia.nth(0).locator('.swr-pomo input').fill('40');
    await page.locator('#day-windows-save').click();
    await expect(page.locator('#day-windows-panel')).toBeHidden();
    await expect(page.locator('.block-row', { hasText: '09:00–09:40' })).toHaveCount(1);
    await expect(page.locator('.block-row', { hasText: '14:00–14:50' })).toHaveCount(1);
    await expect(page.locator('#day-windows-btn')).toContainText('editado');
    // A quarta não ouviu a quinta.
    await page.locator('.day-tab', { hasText: 'Qua' }).click();
    await expect(page.locator('.block-row', { hasText: '09:00–09:25' })).toHaveCount(1);

    // HOJE com a manhã marcada: mudar a tarde não mexe no que já foi vivido.
    const primeiro = page.locator('.block-row').first();
    await primeiro.locator('.check').click();
    await expect(primeiro.locator('.check')).toHaveClass(/checked/);
    await page.locator('#day-windows-btn').click();
    await doDia.nth(1).locator('.swr-pomo input').fill('40');
    await page.locator('#day-windows-save').click();
    await expect(page.locator('#day-windows-panel')).toBeHidden();
    await expect(page.locator('.block-row').first()).toContainText('09:00–09:25');
    await expect(page.locator('.block-row').first().locator('.check')).toHaveClass(/checked/);
    await expect(page.locator('.block-row', { hasText: '14:00–14:40' })).toHaveCount(1);

    // Sobrevive ao reload: o ritmo de cada sessão vai no documento.
    await expect(page.locator('#save-indicator')).toContainText('Modo teste');
    await page.reload();
    await expect(page.locator('#app')).toBeVisible();
    await expect(page.locator('.block-row', { hasText: '14:00–14:40' })).toHaveCount(1);
    await page.locator('.day-tab', { hasText: 'Sex' }).click();
    await expect(page.locator('.block-row', { hasText: '14:00–14:50' })).toHaveCount(1);
    expect(erros).toEqual([]);
  });

  test('89. Configurações nas cores do tema, e o 🎯 de cada sessão encaixa o pomodoro dela', async ({ page }) => {
    const erros = vigiarErros(page);
    await abrirApp(page, '10:10');
    await page.locator('#tour-skip').click();
    await expect(page.locator('#tour-balloon')).toBeHidden();
    await page.locator('#fab-config').click();
    await page.locator('#settings-panel .settings-tab[data-tab="day"]').click();

    // As cores são as do tema do app (o Café de casa, o padrão), não uma paleta própria.
    const cores = await page.evaluate(() => {
      const raiz = getComputedStyle(document.documentElement);
      const tom = (v: string) => { const d = document.createElement('div'); d.style.color = raiz.getPropertyValue(v); document.body.appendChild(d); const c = getComputedStyle(d).color; d.remove(); return c; };
      return {
        pagina: getComputedStyle(document.querySelector('#settings-panel')!).backgroundColor,
        papel: getComputedStyle(document.querySelector('#settings-panel .mast')!).backgroundColor,
        bg: tom('--bg'),
        bg2: tom('--bg2'),
      };
    });
    expect(cores.pagina).toBe(cores.bg);
    expect(cores.papel).toBe(cores.bg2);

    // O mesmo editor permite encaixar uma sessão individual.
    const linhas = page.locator('#cfg-windows .sw-row');
    await expect(page.locator('#cfg-windows .session-rhythm')).toHaveCount(1);
    await linhas.first().locator('.swc-end').fill('12:00');
    await page.locator('#week-add-session').click();
    await linhas.nth(1).locator('.swc-start').fill('14:00');
    await linhas.nth(1).locator('.swc-end').fill('17:50');
    await expect(page.locator('#cfg-windows .session-rhythm')).toHaveCount(2);

    // O 🎯 da tarde: o modal é dela, os ideais partem do ritmo dela (o do card, por enquanto).
    await linhas.nth(1).locator('.session-rhythm').click();
    const modal = page.getByRole('dialog');
    await expect(modal).toContainText('14:00–17:50');
    await expect(modal.locator('#cfg-pomo')).toHaveValue('25');
    await modal.locator('#cfg-pomo').fill('45');
    await modal.locator('summary').click();
    await modal.getByRole('button', { name: 'Calcular sugestões' }).click();
    const melhor = page.locator('#fs-suggestions .fs-card.fs-best');
    await expect(melhor).toBeVisible();
    const [pomo, pausa, longa] = await melhor.locator('.fs-stats strong').allTextContents();
    await melhor.locator('.fs-apply').click();
    await expect(modal).toBeHidden();
    // Os números entram na tarde; o card e a manhã ficam como estavam.
    await expect(linhas.nth(1).locator('.session-rhythm')).toContainText(`${pomo}/${pausa}/${longa}`);
    await expect(linhas.first().locator('.session-rhythm')).toContainText('Pomodoro padrão');
    await expect(page.locator('#st-sec-rhythm .focus dd')).toHaveText('25 min');

    await page.locator('#edit-default-rhythm').click();
    await expect(modal).toHaveAccessibleName('Pomodoro padrão');
    await expect(modal).not.toContainText('14:00–17:50');
    await modal.getByRole('button', { name: 'Cancelar' }).click();

    await page.locator('#settings-panel').getByRole('button', { name: 'Salvar' }).click();
    await expect(page.locator('#settings-panel')).toBeHidden();
    await expect(page.locator('.block-row', { hasText: `14:00–${minsParaHora(14 * 60 + Number(pomo))}` })).toHaveCount(1);
    await expect(page.locator('.block-row', { hasText: '09:00–09:25' })).toHaveCount(1);
    expect(erros).toEqual([]);
  });

  test('89b. no celular a semana e o editor cabem na tela e a sessão pode voltar ao padrão', async ({ page }) => {
    await abrirApp(page, '10:10');
    await page.locator('#tour-skip').click();
    await page.locator('#fab-config').click();
    const linha = page.locator('#cfg-windows .sw-row').first();
    await linha.locator('.swc-end').fill('12:50');
    for (const width of [320, 360, 390]) {
      await page.setViewportSize({ width, height: 740 });
      for (const el of [page.locator('.week-days'), linha]) {
        expect(await el.evaluate(e => e.scrollWidth <= e.clientWidth + 1)).toBe(true);
      }
      await linha.locator('.session-rhythm').click();
      const dialog = page.getByRole('dialog');
      expect(await dialog.evaluate(e => e.scrollWidth <= e.clientWidth + 1)).toBe(true);
      await dialog.locator('#cfg-pomo').fill('100');
      await expect(dialog.locator('#apply-rhythm')).toBeDisabled();
      await dialog.locator('#cfg-pomo').fill('40');
      await dialog.locator('#apply-rhythm').click();
      await expect(linha.locator('.session-rhythm')).toContainText('40/');
      await linha.locator('.session-rhythm').click();
      await dialog.getByRole('button', { name: 'Voltar ao Pomodoro padrão' }).click();
      await expect(linha.locator('.session-rhythm')).toContainText('Pomodoro padrão');
    }
    await page.locator('.week-copy-panel summary').first().click();
    await page.locator('#week-copy button[data-day="weekdays"]').click();
    await page.locator('.week-days button[data-day="4"]').click();
    await expect(linha.locator('.swc-end')).toHaveValue('12:50');
    await page.locator('.week-days button[data-day="5"]').click();
    await expect(linha.locator('.swc-end')).toHaveValue('18:00');
  });

  // 2026-11-29, a 2A (pedido do Tomi: "a brisa de ter cada dia da semana editável"): a semana
  // das Configurações é o editor — cada régua é um botão, o dia tocado abre com as sessões dele.
  test('90. cada dia da semana editável: o sábado curto em 50, a quarta de folga, a quinta copiada pra sexta, e o passado fica', async ({ page }) => {
    const erros = vigiarErros(page);
    await abrirApp(page, '10:10');
    await page.locator('#tour-skip').click();
    await expect(page.locator('#tour-balloon')).toBeHidden();
    // Hoje (quarta) já começou: o primeiro estudo está marcado.
    const primeiro = page.locator('.block-row').first();
    await primeiro.locator('.check').click();
    await expect(primeiro.locator('.check')).toHaveClass(/checked/);

    await page.locator('#fab-config').click();
    await page.locator('#settings-panel .settings-tab[data-tab="day"]').click();
    // Abre no dia de hoje, e o "Como fica" é o dele.
    await expect(page.locator('#week-day-editor')).toHaveAttribute('data-day', '2');
    await expect(page.locator('.week-days button[data-day="2"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#st-sec-preview')).toContainText('Como fica a quarta');

    // SÁBADO: das 10h ao meio-dia, em pomodoros de 50.
    await page.locator('.week-days button[data-day="5"]').click();
    await expect(page.locator('#week-day-editor')).toHaveAttribute('data-day', '5');
    await expect(page.locator('#st-sec-preview')).toContainText('Como fica o sábado');
    const sessao = page.locator('#cfg-windows .sw-row').first();
    await sessao.locator('.swc-start').fill('10:00');
    await sessao.locator('.swc-end').fill('12:00');
    await sessao.locator('.session-rhythm').click();
    await page.locator('#cfg-pomo').fill('50');
    await page.locator('#apply-rhythm').click();
    await expect(page.locator('.wk-row[data-day="5"] .wk-total')).not.toContainText('6h25');

    // QUARTA de folga.
    await page.locator('.week-days button[data-day="2"]').click();
    await page.locator('#week-rest').click();
    await expect(page.locator('.wk-row.rest[data-day="2"]')).toHaveCount(1);
    await expect(page.locator('#st-sec-preview')).toContainText('Folga');
    await expect(page.locator('#week-add-session')).toBeVisible();

    // QUINTA só de manhã, e a sexta igual a ela.
    await page.locator('.week-days button[data-day="3"]').click();
    await page.locator('#cfg-windows .sw-row').first().locator('.swc-end').fill('12:00');
    await page.locator('.week-copy-panel summary').first().click();
    const sexta = page.locator('#week-copy button[data-day="4"]');
    await expect(sexta).toBeEnabled();
    await sexta.click();
    await expect(sexta).toBeDisabled();
    await expect(page.locator('#week-copy button[data-day="2"]')).toBeEnabled();

    await page.locator('#settings-panel').getByRole('button', { name: 'Salvar' }).click();
    await expect(page.locator('#settings-panel')).toBeHidden();

    // A quarta de HOJE já tinha começado: fica como estava, com o check.
    await expect(page.locator('.block-row').first()).toContainText('09:00–09:25');
    await expect(page.locator('.block-row').first().locator('.check')).toHaveClass(/checked/);
    // Quinta e sexta param ao meio-dia; o sábado é o dele.
    for (const dia of ['Qui', 'Sex']) {
      await page.locator('.day-tab', { hasText: dia }).click();
      await expect(page.locator('.block-row', { hasText: '11:45–12:00' })).toHaveCount(1);
      await expect(page.locator('.block-row', { hasText: '14:00–14:25' })).toHaveCount(0);
    }
    await page.locator('.day-tab', { hasText: 'Sáb' }).click();
    await expect(page.locator('.block-row', { hasText: '10:00–10:50' })).toHaveCount(1);
    // A segunda nunca foi mexida.
    await page.locator('.day-tab', { hasText: 'Seg' }).click();
    await expect(page.locator('.block-row', { hasText: '14:00–14:25' })).toHaveCount(1);
    // A próxima quarta folga.
    const semanaAtual = Number(await page.locator('#week-select').inputValue());
    await page.locator('#week-select').selectOption(String(semanaAtual + 1));
    await page.locator('.day-tab', { hasText: 'Qua' }).click();
    await expect(page.locator('.empty-day')).toContainText('Folga');
    await expect(page.locator('.block-row')).toHaveCount(0);

    // Sobrevive ao reload: a semana vai no documento.
    await expect(page.locator('#save-indicator')).toContainText('Modo teste');
    await page.reload();
    await expect(page.locator('#app')).toBeVisible();
    await page.locator('#fab-config').click();
    await page.locator('#settings-panel .settings-tab[data-tab="day"]').click();
    await expect(page.locator('.wk-row.rest[data-day="2"]')).toHaveCount(1);
    await page.locator('.week-days button[data-day="5"]').click();
    await expect(page.locator('#cfg-windows .sw-row').first().locator('.session-rhythm')).toContainText('50/');
    expect(erros).toEqual([]);
  });

  test('30. folga na rotina: dá pra abrir janelas só naquele sábado, e "Restaurar rotina" devolve a folga', async ({ page }) => {
    await abrirApp(page);
    await page.locator('#tour-skip').click(); // o balão do tour cobre as abas dos dias de propósito
    await expect(page.locator('#tour-balloon')).toBeHidden();
    // Sábado e domingo de folga, pelo editor da semana (o "Pular finais de semana" virou isso).
    await page.getByRole('button', { name: 'Configurações' }).click();
    await page.locator('#settings-panel .settings-tab[data-tab="day"]').click();
    for (const dia of ['5', '6']) {
      await page.locator(`.week-days button[data-day="${dia}"]`).click();
      await expect(page.locator('#week-day-editor')).toHaveAttribute('data-day', dia);
      await page.locator('#week-rest').click();
      await expect(page.locator(`.wk-row.rest[data-day="${dia}"]`)).toHaveCount(1);
    }
    await page.locator('#settings-panel').getByRole('button', { name: 'Salvar' }).click();
    await expect(page.locator('#settings-panel')).toBeHidden();

    // Sábado: sem blocos, com a dica de como estudar mesmo assim.
    await page.locator('.day-tab', { hasText: 'Sáb' }).click();
    await expect(page.locator('.empty-day')).toContainText('Folga');
    await expect(page.locator('.empty-day-hint')).toContainText('Estrutura do dia');
    await expect(page.locator('.block-row')).toHaveCount(0);

    // Abre uma janela só neste sábado.
    await page.locator('#day-windows-btn').click();
    await expect(page.locator('#day-windows-off-note')).toContainText('Folga');
    await page.locator('#day-windows-add').click();
    await page.locator('#day-windows-panel .swc-start').fill('10:00');
    await page.locator('#day-windows-panel .swc-end').fill('12:00');
    await page.locator('#day-windows-save').click();
    await expect(page.locator('#day-windows-panel')).toBeHidden();
    await expect(page.locator('.block-row.cycle-block').first()).toContainText('10:00–10:25');
    await expect(page.locator('#day-windows-btn')).toContainText('editado');

    // O domingo continua livre.
    await page.locator('.day-tab', { hasText: 'Dom' }).click();
    await expect(page.locator('.empty-day')).toContainText('Folga');
    await expect(page.locator('#day-windows-btn')).not.toContainText('editado');

    // "Restaurar rotina" devolve a folga do sábado.
    await page.locator('.day-tab', { hasText: 'Sáb' }).click();
    await page.locator('#day-windows-btn').click();
    await page.locator('#day-windows-restore').click();
    await expect(page.locator('#day-windows-panel')).toBeHidden();
    await expect(page.locator('.empty-day')).toContainText('Folga');
    await expect(page.locator('.block-row')).toHaveCount(0);
  });

  test('33. bloqueio de sites sem hardcore: a lista vira chips, o que não é domínio aparece, e o estudo publica pra extensão', async ({ page }) => {
    await abrirApp(page, '10:10');
    await page.locator('#tour-skip').click();

    await page.getByRole('button', { name: 'Configurações' }).click();
    await page.locator('#settings-panel .settings-tab[data-tab="focus"]').click();
    await page.locator('.st-switch', { has: page.locator('#cfg-siteblock') }).click(); // o input do switch é invisível
    await expect(page.locator('#siteblock-fields')).toBeVisible();
    await page.locator('#cfg-siteblock-sites').fill('chess.com\nhttps://www.youtube.com/watch?v=x\nchess');

    // O que o app entendeu: um chip por domínio, com o apelido junto.
    const chips = page.locator('#siteblock-preview .sb-chip');
    await expect(chips).toHaveCount(2);
    await expect(chips.nth(0)).toHaveText('chess.com');
    await expect(chips.nth(1)).toHaveText('youtube.com (+ youtu.be)');
    // E o que ele NÃO entendeu não some em silêncio.
    await expect(page.locator('#siteblock-invalid')).toHaveText('Não entendi: chess');

    // Sem extensão neste navegador: o status diz QUE extensão é (o Tomi perguntou
    // "mano que extensão é essa?"), como instalar, e que ela não manda nada pra fora.
    await expect(page.locator('#siteblock-ext-status')).toHaveClass(/missing/);
    await expect(page.locator('#siteblock-ext-status')).toContainText('vem junto com o Study Pets');
    await expect(page.locator('#siteblock-ext-status .sb-ext-steps li')).toHaveCount(3);
    await expect(page.locator('#siteblock-ext-status .sb-ext-privacy')).toContainText('não guarda seu histórico');
    await expect(page.locator('#siteblock-test')).toHaveCount(0); // sem extensão não há o que testar

    await page.locator('#settings-panel').getByRole('button', { name: 'Salvar' }).click();
    await expect(page.locator('#settings-panel')).toBeHidden();

    // Escuta o que o app publica pra extensão antes de tocar no bloco.
    await page.evaluate(() => {
      const w = window as unknown as { __sp: unknown[] };
      w.__sp = [];
      window.addEventListener('study-pets:blocking', (e) => w.__sp.push(JSON.parse((e as CustomEvent).detail)));
    });

    // Bloqueio ligado NÃO é hardcore: o foco abre direto, sem consentimento.
    await page.locator('.block-row', { hasText: '10:00–10:25' }).locator('.block-name').click();
    await expect(page.locator('#hardcore-start-confirm')).toBeHidden();
    await expect(page.locator('#focus-overlay')).toBeVisible();

    const publicado = await page.evaluate(() => (window as unknown as { __sp: Record<string, unknown>[] }).__sp.at(-1));
    expect(publicado).toMatchObject({ v: 2, active: true, mode: 'blacklist', hardcore: false, test: false });
    // A lista vai expandida: a extensão é burra, quem conhece os apelidos é o app.
    expect(publicado?.sites).toEqual(['chess.com', 'youtube.com', 'youtu.be']);
    expect((publicado?.block as { name: string }).name).toBe('Estudo 3');
  });

  test('31. atalhos do evento: "Refeição" preenche o formulário e repete todo dia; editar só este dia não mexe nos outros', async ({ page }) => {
    await abrirApp(page);
    await page.locator('#tour-skip').click(); // o balão do tour cobre as abas dos dias
    await expect(page.locator('#tour-balloon')).toBeHidden();
    // A refeição padrão das 13h já está no plano (conta nova).
    await expect(page.locator('.block-row.almoco-row')).toContainText('Almoço');

    await page.locator('#add-event-btn').click();
    await expect(page.locator('#event-panel')).toBeVisible();
    await page.locator('#ev-presets [data-preset="meal"]').click();
    await expect(page.locator('#ev-name')).toHaveValue('🍽️ Refeição');
    await expect(page.locator('#ev-start')).toHaveValue('13:00');
    await expect(page.locator('#ev-end')).toHaveValue('14:00');
    await expect(page.locator('#ev-counts')).not.toBeChecked();
    await expect(page.locator('#ev-repeat')).toBeChecked();
    await expect(page.locator('#ev-weekdays .weekday-chip.selected')).toHaveCount(7);
    // Janta: 19:00–20:00, todo dia.
    await page.locator('#ev-start').fill('19:00');
    await page.locator('#ev-end').fill('20:00');
    await page.locator('#ev-save').click();
    await expect(page.locator('#event-panel')).toBeHidden();
    const janta = page.locator('.block-row.almoco-row', { hasText: 'Refeição' });
    await expect(janta).toContainText('19:00–20:00');
    await expect(janta).not.toContainText('📅'); // o nome já traz o ícone

    // "Só este dia": hoje a refeição da noite é 19:30–20:15; amanhã continua 19:00.
    await janta.click();
    await expect(page.locator('#event-delete-confirm')).toBeVisible();
    await page.locator('#event-edit-btn').click();
    await expect(page.locator('#event-panel')).toContainText('Editar evento');
    await expect(page.locator('#ev-scope [data-scope="day"]')).toHaveClass(/selected/);
    await expect(page.locator('#ev-repeat-section')).not.toHaveClass(/show/); // só este dia: sem recorrência pra mexer
    await page.locator('#ev-start').fill('19:30');
    await page.locator('#ev-end').fill('20:15');
    await page.locator('#ev-save').click();
    await expect(page.locator('#event-panel')).toBeHidden();
    await expect(page.locator('.block-row.almoco-row', { hasText: 'Refeição' })).toContainText('19:30–20:15');
    await page.locator('.day-tab', { hasText: 'Qui' }).click();
    await expect(page.locator('.block-row.almoco-row', { hasText: 'Refeição' })).toContainText('19:00–20:00');
  });

  test('26. baixar meus dados gera um JSON com o documento do usuário', async ({ page }) => {
    await abrirApp(page);
    await checksDeEstudo(page).first().click();

    await page.getByRole('button', { name: 'Configurações' }).click();
    await page.locator('#settings-panel').getByRole('button', { name: 'Conta e dados' }).click();
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('#export-data-btn').click(),
    ]);
    expect(download.suggestedFilename()).toBe(`study-pets-${DIA}.json`);
    const caminho = await download.path();
    const doc = JSON.parse(readFileSync(caminho, 'utf8'));
    expect(doc.schemaVersion).toBeGreaterThanOrEqual(2);
    expect(doc.checks[DIA]['09:00']).toBeTruthy();
    expect(doc.pets.owned[0].species).toBe('cat');
    expect(typeof doc.exportedAt).toBe('string');
    expect(doc).not.toHaveProperty('uid');
    expect(doc).not.toHaveProperty('email');
    await expect(page.locator('#toast')).toContainText('Arquivo gerado');
  });

  test('39. importar um .ics: revisar, escolher o que dá XP, e reimportar sem duplicar', async ({ page }) => {
    await abrirApp(page);
    await page.locator('#tour-skip').click();

    // Uma aula semanal (série), um compromisso avulso e um feriado de dia inteiro.
    const ics = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'X-WR-CALNAME:Faculdade',
      'BEGIN:VEVENT',
      'UID:aula@fac',
      'SUMMARY:Análise II',
      'DTSTART:20260903T100000',
      'DTEND:20260903T113000',
      'RRULE:FREQ=WEEKLY;BYDAY=TH',
      'END:VEVENT',
      'BEGIN:VEVENT',
      'UID:dentista@pessoal',
      'SUMMARY:Dentista',
      'DTSTART:20260903T150000',
      'DTEND:20260903T160000',
      'END:VEVENT',
      'BEGIN:VEVENT',
      'UID:feriado@br',
      'SUMMARY:Feriado',
      'DTSTART;VALUE=DATE:20260907',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n');
    const arquivo = { name: 'faculdade.ics', mimeType: 'text/calendar', buffer: Buffer.from(ics, 'utf8') };

    const abrirRevisao = async () => {
      await page.getByRole('button', { name: 'Configurações' }).click();
      await page.locator('#settings-panel .settings-tab[data-tab="day"]').click();
      await page.locator('#ics-file').setInputFiles(arquivo);
      await expect(page.locator('#ics-review-panel')).toBeVisible();
    };

    await abrirRevisao();
    // A aula virou série e o avulso virou uma data; o feriado de dia inteiro ficou de fora.
    await expect(page.locator('.ics-item')).toHaveCount(2);
    await expect(page.locator('.ics-item').first()).toContainText('Análise II');
    await expect(page.locator('.ics-skipped')).toContainText('1 ficou de fora');

    // XP é escolha: só a aula conta como estudo.
    await page.locator('.ics-item').first().locator('.ics-xp').click();
    await expect(page.locator('.ics-item').first().locator('.ics-xp')).toHaveClass(/on/);
    await page.locator('#ics-import-confirm').click();
    await expect(page.locator('#ics-review-panel')).toBeHidden();
    await expect(page.locator('#toast')).toContainText('no plano');

    // No plano de amanhã (quinta): a aula dá XP, o dentista só reserva o tempo.
    await page.getByRole('button', { name: /Voltar/ }).click();
    await page.locator('.day-tab', { hasText: 'Qui' }).click();
    const aula = page.locator('.block-row', { hasText: 'Análise II' });
    await expect(aula).toContainText('XP');
    await expect(page.locator('.block-row', { hasText: 'Dentista' })).toHaveCount(1);

    // Reimportar o mesmo arquivo substitui em vez de duplicar.
    await abrirRevisao();
    await page.locator('#ics-import-confirm').click();
    await expect(page.locator('#ics-review-panel')).toBeHidden();
    await page.getByRole('button', { name: /Voltar/ }).click();
    await expect(page.locator('.block-row', { hasText: 'Análise II' })).toHaveCount(1);
    await expect(page.locator('.block-row', { hasText: 'Dentista' })).toHaveCount(1);
  });

  test('50. apagar o histórico deixou de ser definitivo: a rede de segurança traz tudo de volta', async ({ page }) => {
    await abrirApp(page);
    await page.locator('#tour-skip').click();
    await checksDeEstudo(page).first().click();
    const marcados = () => page.locator('.block-row:not(.pausa-row) .check.checked').count();
    await expect.poll(marcados).toBeGreaterThan(0);

    await page.getByRole('button', { name: 'Configurações' }).click();
    await page.locator('#settings-panel .settings-tab[data-tab="account"]').click();
    await page.locator('#settings-panel').getByRole('button', { name: 'Apagar todo o histórico' }).click();
    await expect(page.locator('#cancel-confirm-panel')).toBeVisible();
    // O modal agora promete a marcha a ré em vez de dizer que não dá pra desfazer.
    await expect(page.locator('#cancel-confirm-panel')).toContainText('30 dias');
    await page.locator('#cancel-confirm-panel').getByRole('button', { name: 'Sim, apagar tudo' }).click();

    // Apagou mesmo: o onboarding volta, como numa conta nova.
    await expect(page.locator('#onboarding-panel')).toBeVisible();
    await passarOnboarding(page);
    await expect.poll(marcados).toBe(0);

    // E dá pra voltar atrás.
    await page.getByRole('button', { name: 'Configurações' }).click();
    await page.locator('#settings-panel .settings-tab[data-tab="account"]').click();
    await expect(page.locator('#safety-net')).toBeVisible();
    await page.locator('#safety-net-restore').click();
    await expect(page.locator('#safety-net')).toBeHidden(); // restaurar consome a rede
    await page.locator('#settings-panel').getByRole('button', { name: '← Voltar' }).click();
    await expect.poll(marcados).toBeGreaterThan(0);
  });

  test('35. apagar a conta só destrava depois de digitar APAGAR, e leva os dados junto', async ({ page }) => {
    await abrirApp(page);
    await page.locator('#tour-skip').click();
    await checksDeEstudo(page).first().click();
    // O save tem debounce: espera o documento existir, pra provar depois que ele sumiu.
    const doc = () => page.evaluate(() => sessionStorage.getItem('study-pets:teste:usuario-teste'));
    await expect.poll(doc).not.toBeNull();

    await page.getByRole('button', { name: 'Configurações' }).click();
    await page.locator('#settings-panel .settings-tab[data-tab="account"]').click();
    await page.locator('#settings-panel').getByRole('button', { name: 'Apagar conta' }).click();
    await expect(page.locator('#delete-account-panel')).toBeVisible();
    // Conta do Google (o modo teste é uma): sem campo de senha.
    await expect(page.locator('#del-acc-password')).toHaveCount(0);
    await expect(page.locator('#del-acc-btn')).toBeDisabled();

    // Qualquer outra palavra não serve.
    await page.locator('#del-acc-input').fill('APAGA');
    await expect(page.locator('#del-acc-btn')).toBeDisabled();
    // A palavra certa serve em minúscula — é case-insensitive de propósito.
    await page.locator('#del-acc-input').fill('apagar');
    await expect(page.locator('#del-acc-btn')).toBeEnabled();

    await page.locator('#del-acc-btn').click();
    await expect(page.locator('#delete-account-panel')).toBeHidden();
    await expect(page.locator('#settings-panel')).toBeHidden();
    await expect(page.locator('#login-screen')).toBeVisible();
    await expect(page.locator('#app')).toBeHidden();
    await expect(page.locator('#toast')).toContainText('Conta apagada');
    expect(await doc()).toBeNull(); // o documento foi embora junto

    // Entrar de novo é uma conta nova: o onboarding volta, sem o check de antes.
    await page.locator('.ls-google-btn').click();
    await expect(page.locator('#app')).toBeVisible();
    await passarOnboarding(page);
    await expect(checksDeEstudo(page).first()).not.toHaveClass(/checked/);
    await expect(page.locator('#today-xp-val')).not.toContainText('XP');
  });

  test('4. clicar no bloco do momento inicia o pomodoro em modo foco', async ({ page }) => {
    await abrirApp(page, '10:10');
    // Com pomo 25 / pausa 5, o bloco das 10:00–10:25 é o que está rolando às 10:10.
    const blocoAtual = page.locator('.block-row', { hasText: '10:00–10:25' });
    await expect(blocoAtual).toBeVisible();
    await blocoAtual.locator('.block-name').click();

    await expect(page.locator('#focus-overlay')).toBeVisible();
    await expect(page.locator('#timer-bar')).toHaveClass(/active/);
    await expect(page.locator('#timer-display')).toHaveText(/^1[45]:\d\d$/); // ~15 min restantes

    // Sair do foco é só sair (2026-11-03): não precisa pausar antes, e o relógio segue na barra.
    // (O que acontece lá fora — o fim do bloco, a volta — é o teste 76.)
    await page.locator('.focus-exit').click();
    await expect(page.locator('#focus-overlay')).toBeHidden();
    await expect(page.locator('#timer-bar')).toHaveClass(/active/); // sair do foco não para o timer
    await expect(page.locator('#timer-bar')).toContainText('Em andamento'); // nem pausa

    await page.locator('#timer-bar').getByRole('button', { name: /Parar/ }).click();
    await expect(page.locator('#timer-bar')).not.toHaveClass(/active/);
  });

  test('19. bloco futuro abre o foco em espera e começa sozinho na hora', async ({ page }) => {
    await abrirApp(page, '10:10');
    // Estudo 4 (10:30–10:55) ainda não começou: o foco abre em espera, contando até o início.
    await page.locator('.block-row', { hasText: '10:30–10:55' }).locator('.block-name').click();
    await expect(page.locator('#focus-overlay')).toBeVisible();
    await expect(page.locator('#focus-time-big')).toHaveText('20:00');
    await expect(page.locator('#focus-time-sub')).toHaveText('começa às 10:30');
    await expect(page.locator('#timer-bar')).toContainText('Começa em');

    // Chegou a hora: vira o pomodoro normal, sem clique nenhum.
    await page.clock.setFixedTime(new Date(`${DIA}T10:30:01`));
    await expect(page.locator('#focus-time-big')).toHaveText('24:59');
    await expect(page.locator('#focus-time-sub')).toContainText('concluído');
    await expect(page.locator('#timer-bar')).toContainText('Em andamento');
  });

  test('20. bloco que acaba no foco é marcado sozinho e emenda na pausa', async ({ page }) => {
    await abrirApp(page, '10:10');
    const estudo3 = page.locator('.block-row', { hasText: '10:00–10:25' });
    await estudo3.locator('.block-name').click();
    await expect(page.locator('#focus-overlay')).toBeVisible();

    await page.clock.setFixedTime(new Date(`${DIA}T10:25:01`));
    await expect(page.locator('#focus-block-name')).toHaveText('Pausa'); // emendou na pausa 10:25–10:30
    await expect(page.locator('#focus-done')).toHaveText('✓ Estudo 3 concluído · +50 XP · +25 🪙');
    await expect(page.locator('#focus-overlay')).toBeVisible();

    // Emendou numa pausa: dali dá pra sair do foco SEM pausar (2026-09-16) — o relógio segue.
    await page.locator('.focus-exit').click();
    await expect(page.locator('#focus-overlay')).toBeHidden();
    await expect(estudo3.locator('.check')).toHaveClass(/checked/);
    await expect(page.locator('#timer-bar')).toContainText('Em andamento');
    await expect(page.locator('#timer-block-name')).toHaveText('Pausa');
  });

  test('38. pausar o bloco congela o relógio; retomar estica o bloco, empurra o dia, e sobrevive a um reload', async ({ page }) => {
    await abrirApp(page, '10:10');
    await page.locator('.block-row', { hasText: '10:00–10:25' }).locator('.block-name').click();
    await expect(page.locator('#focus-overlay')).toBeVisible();
    await expect(page.locator('#focus-time-big')).toHaveText('15:00');

    // Pausar: o restante congela, e o app diz há quanto tempo.
    await page.locator('#focus-pause').click();
    await expect(page.locator('#focus-time-sub')).toContainText('pausado');
    await expect(page.locator('#timer-bar')).toContainText('Pausado');
    await page.clock.setFixedTime(new Date(`${DIA}T10:12:30`));
    await expect(page.locator('#focus-time-sub')).toContainText('pausado · 02:30');
    await expect(page.locator('#focus-time-big')).toHaveText('15:00'); // não andou
    // Enquanto pausado, o foco já diz o que retomar faz: aqui há espaço, então é o dia que anda (a 74 cobre a parede).
    await expect(page.locator('#focus-pause-outlook')).toContainText('Ao retomar, o dia anda 3 min');
    await expect(page.locator('#focus-pause-outlook')).not.toHaveClass(/warn/);

    // Retomar às 10:13: a pausa vira 3 min, o bloco vai até 10:28 (com o mesmo XP), a pausa seguinte começa às 10:28.
    await page.clock.setFixedTime(new Date(`${DIA}T10:13:00`));
    await page.locator('#focus-pause').click();
    await expect(page.locator('#focus-time-sub')).toContainText('concluído');
    await expect(page.locator('#focus-time-big')).toHaveText('15:00');
    await expect(page.locator('#toast')).toContainText('Pausa de 3 min');
    await expect(page.locator('.focus-scene-xp')).toHaveText('+50 XP'); // esticar pela pausa não muda o que o bloco vale

    // Sair do foco PAUSADO continua existindo (sair não pausa nem despausa). Pausar de novo às
    // 10:15 não registra nada por si — só retomar registra —, então a conta segue igual.
    await page.clock.setFixedTime(new Date(`${DIA}T10:15:00`));
    await page.locator('#focus-pause').click();
    await page.locator('.focus-exit').click();
    await expect(page.locator('#timer-bar')).toContainText('Pausado');
    const esticado = page.locator('.block-row', { hasText: '10:00–10:28' });
    await expect(esticado).toBeVisible();
    await expect(esticado.locator('.block-paused')).toHaveText('⏸ 3 min');
    // O XP deste bloco vive no foco enquanto ele é o bloco do timer (a linha mostra o botão
    // no lugar do selo): esticar pela pausa não muda o que ele vale.
    await expect(esticado.locator('.block-action')).toHaveText('▶ Continuar');
    await expect(page.locator('.block-row', { hasText: '10:28–10:33' })).toContainText('Pausa');

    await expect
      .poll(() => page.evaluate(() => JSON.parse(sessionStorage.getItem('study-pets:teste:usuario-teste') ?? '{}').pauses?.['2026-09-02']))
      .toEqual([{ at: '10:10', secs: 180 }]); // em segundos, e salvo na hora, sem debounce

    // Recarregar com a pausa aberta: ela fica no dispositivo, e o timer volta pausado na barra.
    await page.clock.setFixedTime(new Date(`${DIA}T10:20:00`));
    await page.reload();
    await expect(page.locator('#app')).toBeVisible();
    await expect(page.locator('#focus-overlay')).toBeHidden();
    await expect(page.locator('#timer-bar')).toHaveClass(/active/);
    await expect(page.locator('#timer-bar')).toContainText('Pausado · 05:00');
    await expect(page.locator('#timer-display')).toHaveText('13:00');
    await page.locator('#timer-pause').click(); // ▶ Retomar: mais 5 min no bloco, que agora vai até 10:33
    // Retomar traz o foco de volta — relógio correndo implica foco aberto.
    await expect(page.locator('#focus-overlay')).toBeVisible();
    await page.locator('#focus-pause').click(); // pausa de novo (sem retomar, nada é registrado) pra ver a lista
    await page.locator('.focus-exit').click();
    await expect(page.locator('.block-row', { hasText: '10:00–10:33' }).locator('.block-paused')).toHaveText('⏸ 8 min');
    await expect
      .poll(() => page.evaluate(() => JSON.parse(sessionStorage.getItem('study-pets:teste:usuario-teste') ?? '{}').pauses?.['2026-09-02']))
      .toEqual([{ at: '10:10', secs: 180 }, { at: '10:15', secs: 300 }]);
  });

  test('74. pausar colado num compromisso: o bloco encolhe, o foco e a barra dizem isso, e o toast conta a verdade', async ({ page }) => {
    await abrirApp(page, '10:10');
    // Uma reunião às 10:25, colada no Estudo 3 (10:00–10:25): o estudo não tem pra onde crescer.
    await page.locator('#add-event-btn').click();
    await page.locator('#ev-name').fill('Reunião');
    await page.locator('#ev-start').fill('10:25');
    await page.locator('#ev-end').fill('11:00');
    await page.locator('#ev-save').click();
    await expect(page.locator('#event-panel')).toBeHidden();
    await expect(page.locator('.block-row.event-row', { hasText: 'Reunião' })).toContainText('10:25–11:00');

    await page.locator('.block-row', { hasText: '10:00–10:25' }).locator('.block-name').click();
    await expect(page.locator('#focus-overlay')).toBeVisible();
    await expect(page.locator('#focus-time-big')).toHaveText('15:00');
    await expect(page.locator('#focus-pause-outlook')).toHaveCount(0); // rodando, nada a prever

    // Pausar: a linha aparece na hora e acompanha o minuto — o bloco já vale menos, e o ganho no pé da cena também.
    await page.locator('#focus-pause').click();
    const linha = page.locator('#focus-pause-outlook');
    await expect(linha).toHaveClass(/warn/);
    await expect(linha).toContainText('Estudo 3 encolhe enquanto pausado');
    await expect(linha).toContainText('agora vale 24 min'); // 1 s pausado já é 1 min pro plano (arredonda pra cima)
    await expect(linha).toContainText('Reunião das 10:25 não espera');
    await page.clock.setFixedTime(new Date(`${DIA}T10:13:00`));
    await expect(linha).toContainText('agora vale 22 min'); // 10 estudados + 12 que restam
    await expect(page.locator('.focus-scene-xp')).toHaveText('+44 XP');
    await expect(page.locator('#focus-time-big')).toHaveText('15:00'); // o congelado continua congelado; a linha é que conta a perda

    // Fora do foco, a barra diz o mesmo, curto.
    await page.locator('.focus-exit').click();
    await expect(page.locator('#timer-pause-outlook')).toContainText('Reunião às 10:25');
    await expect(page.locator('#timer-pause-outlook')).toContainText('Estudo 3 vale 22 min');

    // Retomar: o toast diz que o estudo encolheu — não que o dia andou —, e o relógio volta com 12:00.
    await page.locator('#timer-pause').click();
    await expect(page.locator('#focus-overlay')).toBeVisible();
    await expect(page.locator('#toast')).toContainText('Pausa de 3 min · Estudo 3 fica com 22 min · a Reunião das 10:25 não espera');
    await expect(page.locator('#toast')).not.toContainText('o dia anda');
    await expect(page.locator('#focus-time-big')).toHaveText('12:00');
    await expect(page.locator('#focus-pause-outlook')).toHaveCount(0);

    // A pausa que atravessa a reunião: o bloco acaba pausado, e o toast diz com quantos minutos ele ficou.
    await page.clock.setFixedTime(new Date(`${DIA}T10:14:00`));
    await page.locator('#focus-pause').click();
    await page.clock.setFixedTime(new Date(`${DIA}T10:30:00`));
    await expect(linha).toContainText('agora vale 11 min');
    await page.locator('#focus-pause').click(); // ▶ Retomar, já depois das 10:25
    await expect(page.locator('#focus-overlay')).toBeHidden();
    await expect(page.locator('#toast')).toContainText('Estudo 3 ficou com 11 min');
    await expect(page.locator('.block-row', { hasText: '10:00–10:25' }).locator('.block-paused')).toHaveText('⏸ 14 min');
  });

  test('53. o botão da linha: "Iniciar" leva pro foco e "Continuar" traz de volta, sem comer a pausa', async ({ page }) => {
    await abrirApp(page, '10:10');
    await page.locator('#tour-skip').click();

    // A ida deixou de ser segredo: o bloco de agora mostra o botão, em vez de só ser clicável.
    const agora = page.locator('.block-row', { hasText: '10:00–10:25' });
    const botao = agora.locator('.block-action');
    await expect(botao).toHaveText('▶ Iniciar');
    await expect(botao).toHaveAttribute('data-action', 'iniciar');
    await botao.click();
    await expect(page.locator('#focus-overlay')).toBeVisible();

    // Pausar e sair: o mesmo botão, no mesmo lugar, vira a volta.
    await page.locator('#focus-pause').click();
    await page.locator('.focus-exit').click();
    await expect(botao).toHaveText('▶ Continuar');
    await expect(botao).toHaveAttribute('data-action', 'continuar');
    // O botão fica no lugar do selo de XP. Desde o Plano aprovado (2026-11-26) o selo existe na linha
    // pro laptop, onde o botão mora no cartão Agora — no celular ele não pode aparecer.
    await expect(agora.locator('.block-xp')).toBeHidden();

    // E "Continuar" registra a pausa em vez de reiniciar o bloco (que a jogaria fora).
    await page.clock.setFixedTime(new Date(`${DIA}T10:14:00`));
    await botao.click();
    await expect(page.locator('#focus-overlay')).toBeVisible();
    await expect(page.locator('#toast')).toContainText('Pausa de 4 min');
    await expect
      .poll(() => page.evaluate(() => JSON.parse(sessionStorage.getItem('study-pets:teste:usuario-teste') ?? '{}').pauses?.['2026-09-02']))
      .toEqual([{ at: '10:10', secs: 240 }]);
    await expect(page.locator('#focus-time-big')).toHaveText('15:00'); // o relógio voltou de onde parou
  });

  // 2026-09-16, pedido do Tomi: "sair do modo foco durante a pausa sem ter que pausar a pausa".
  // O compromisso é com o estudo; a pausa é a vida entrando — congelá-la pra olhar o plano era o
  // app cobrando por um café. E sair não pode custar a emenda: a pausa que acaba com o foco
  // fechado marca, emenda no estudo e o foco volta com ele.
  test('72. na pausa dá pra sair do foco sem pausar: o relógio segue, e o fim da pausa traz o foco de volta com o estudo', async ({ page }) => {
    await abrirApp(page, '10:26');
    await page.locator('#tour-skip').click();
    // A pausa das 10:25–10:30 é o bloco de agora: o "▶ Iniciar" dela abre o foco na pausa.
    const pausa = page.locator('.block-row', { hasText: '10:25–10:30' });
    await pausa.locator('.block-action').click();
    await expect(page.locator('#focus-overlay')).toBeVisible();
    await expect(page.locator('#focus-block-name')).toHaveText('Pausa');

    // "← Sair do foco" está lá com o relógio CORRENDO (num estudo também, desde 2026-11-03 — teste 76).
    await page.locator('.focus-exit').click();
    await expect(page.locator('#focus-overlay')).toBeHidden();
    await expect(page.locator('#timer-bar')).toHaveClass(/active/);
    await expect(page.locator('#timer-bar')).toContainText('Em andamento'); // e não "Pausado": sair não congelou nada
    await expect(page.locator('#timer-display')).toHaveText(/^0[34]:\d\d$/);
    await expect(pausa.locator('.block-action')).toHaveText('▶ Continuar'); // a volta continua sendo a linha
    await expect(page.locator('#timer-pause')).toHaveText(/Pausar/); // pausar a pausa continua existindo, só não é obrigatório

    // A pausa acaba com o foco fechado: marca, emenda no Estudo 4 e o foco volta junto com ele.
    await page.clock.setFixedTime(new Date(`${DIA}T10:30:01`));
    await expect(page.locator('#focus-overlay')).toBeVisible();
    await expect(page.locator('#focus-block-name')).toHaveText('Estudo 4');
    await expect(page.locator('#focus-done')).toHaveText('✓ Pausa concluída · +5 XP');
    await expect(pausa.locator('.check')).toHaveClass(/checked/);
  });

  // 2026-11-03, decisão do Tomi: "pausar mexe em tudo e me deixa meio aflito, sendo que só quero
  // sair, botar uma tarefa e voltar a estudar". Sair do foco num ESTUDO não pausa: o relógio segue,
  // nada é registrado, o dia não desliza — e sair não custa o check nem a emenda.
  test('76. num estudo dá pra sair do foco sem pausar: o relógio segue, nada é registrado, e o fim do bloco marca e traz o foco de volta', async ({ page }) => {
    await abrirApp(page, '10:10');
    await page.locator('#tour-skip').click();
    const estudo = page.locator('.block-row', { hasText: '10:00–10:25' });
    await estudo.locator('.block-action').click();
    await expect(page.locator('#focus-overlay')).toBeVisible();

    await page.locator('.focus-exit').click();
    await expect(page.locator('#focus-overlay')).toBeHidden();
    await expect(page.locator('#timer-bar')).toContainText('Em andamento'); // e não "Pausado"
    await expect(page.locator('#timer-display')).toHaveText(/^1[45]:\d\d$/);
    await expect(estudo.locator('.block-action')).toHaveText('▶ Continuar');
    await expect(page.locator('#timer-pause')).toHaveText(/Pausar/); // pausar continua existindo, só não é o preço de sair

    // Lá fora o relógio anda, e o plano não se mexeu: o bloco continua 10:00–10:25, sem pausa nenhuma.
    await page.clock.setFixedTime(new Date(`${DIA}T10:20:00`));
    await expect(page.locator('#timer-display')).toHaveText(/^0[45]:\d\d$/);
    await expect(estudo.locator('.block-paused')).toHaveCount(0);
    expect(await page.evaluate(() => JSON.parse(sessionStorage.getItem('study-pets:teste:usuario-teste') ?? '{}').pauses ?? {})).toEqual({});

    // "▶ Continuar" volta pro mesmo bloco, sem reiniciar nada.
    await estudo.locator('.block-action').click();
    await expect(page.locator('#focus-overlay')).toBeVisible();
    await expect(page.locator('#focus-time-big')).toHaveText(/^0[45]:\d\d$/);
    await page.locator('.focus-exit').click();

    // O estudo acaba com o foco fechado: marca, emenda na pausa e o foco volta junto.
    await page.clock.setFixedTime(new Date(`${DIA}T10:25:01`));
    await expect(page.locator('#focus-overlay')).toBeVisible();
    await expect(page.locator('#focus-block-name')).toHaveText('Pausa');
    await expect(page.locator('#focus-done')).toContainText('✓ Estudo 3 concluído · +50 XP');
    await expect(estudo.locator('.check')).toHaveClass(/checked/);
  });

  // 2026-11-26, da avaliação "como usuário novo": quem cria a conta às 21h nascia com o dia
  // inteiro no passado — tocar num bloco dizia "Este bloco já terminou" e não havia por onde
  // estudar (o caminho era 🕘 Estrutura do dia → ⏱ Ao vivo → ▶ Começar, que ninguém acha).
  test('77. o plano de hoje já passou: "▶ Estudar agora" abre um pomodoro, e o que passou continua lá', async ({ page }) => {
    await abrirApp(page, '21:10');
    await page.locator('#tour-skip').click();

    const cartao = page.locator('#study-now');
    await expect(cartao).toBeVisible();
    await expect(cartao).toHaveText('▶ Estudar agora25 min'); // só o botão: sem frase em volta
    await expect(page.locator('#study-now-routine')).toHaveCount(0); // não há rotina pela frente pra remontar
    await dentroDaJanela(page, '#study-now-btn', 'ao abrir o Plano'); // em cima da lista, não depois de 30 linhas
    const linhasAntes = await page.locator('.block-row').count();

    await page.locator('#study-now-btn').click();
    await expect(page.locator('#focus-overlay')).toBeVisible();
    await expect(page.locator('#focus-block-name')).toHaveText('Estudo 17'); // os 16 do plano, mais este
    await expect(page.locator('#focus-time-big')).toHaveText(/^2[45]:\d\d$/);

    await page.locator('.focus-exit').click();
    await expect(cartao).toHaveCount(0); // com o bloco rodando, a porta é o timer
    await expect(page.locator('.block-row', { hasText: '21:10–21:35' })).toBeVisible();
    // Nada do dia saiu da tela: quem estudou longe do computador ainda marca a manhã.
    await expect(page.locator('.block-row')).toHaveCount(linhasAntes + 1);
    await expect(page.locator('.block-row', { hasText: '09:00–09:25' })).toBeVisible();
    await expect(page.locator('#day-windows-btn')).toContainText('Ao vivo'); // dali em diante o dia é ao vivo
    await page.locator('.block-row', { hasText: '09:00–09:25' }).locator('.check').click();
    await expect(page.locator('.block-row', { hasText: '09:00–09:25' }).locator('.check')).toHaveClass(/checked/);
  });

  // A folha do "■ Parar por aqui" diz "Dá pra voltar mais tarde" — e a volta era
  // 🕘 Estrutura · editado → ↺ Restaurar rotina, que ninguém acha. Agora ela fica onde o
  // resto do dia estava.
  test('78. depois de "Parar por aqui" a volta está na tela: voltar à rotina, ou estudar agora', async ({ page }) => {
    await abrirApp(page, '10:12');
    await page.locator('#tour-skip').click();
    await page.locator('.block-row', { hasText: '10:00–10:25' }).locator('.block-name').click();
    await page.locator('#focus-stop').click();
    await page.locator('#stop-here-btn').click();
    await expect(page.locator('#focus-overlay')).toBeHidden();
    await expect(page.locator('.block-row', { hasText: '10:30–10:55' })).toHaveCount(0);

    await expect(page.locator('#study-now-btn')).toBeVisible();
    await expect(page.locator('#study-now-routine')).toHaveText('↺ Voltar à rotina');

    // Meia hora depois: a rotina volta DE AGORA em diante, e o bloco parcial fica do tamanho que foi.
    await page.clock.setFixedTime(new Date(`${DIA}T10:40:00`));
    await page.locator('#study-now-routine').click();
    await expect(page.locator('#toast')).toContainText('Rotina de volta');
    await expect(page.locator('.block-row', { hasText: '10:00–10:12' })).toBeVisible();
    await expect(page.locator('.block-row', { hasText: '10:40–11:05' })).toBeVisible();
    await expect(page.locator('#study-now')).toHaveCount(0); // a porta volta a ser a linha do bloco
    await expect(page.locator('.block-row', { hasText: '10:40–11:05' }).locator('.block-action')).toHaveText('▶ Iniciar');
  });

  test('78b. depois de "Parar por aqui", "▶ Estudar agora" começa um pomodoro no minuto de agora', async ({ page }) => {
    await abrirApp(page, '10:12');
    await page.locator('#tour-skip').click();
    await page.locator('.block-row', { hasText: '10:00–10:25' }).locator('.block-name').click();
    await page.locator('#focus-stop').click();
    await page.locator('#stop-here-btn').click();
    await expect(page.locator('#focus-overlay')).toBeHidden();

    await page.clock.setFixedTime(new Date(`${DIA}T10:40:00`));
    await page.locator('#study-now-btn').click();
    await expect(page.locator('#focus-overlay')).toBeVisible();
    await expect(page.locator('#focus-block-name')).toHaveText('Estudo 4');
    await page.locator('.focus-exit').click();
    await expect(page.locator('.block-row', { hasText: '10:00–10:12' }).locator('.check')).toHaveClass(/checked/); // o parcial continua creditado
    await expect(page.locator('.block-row', { hasText: '10:40–11:05' })).toBeVisible();
  });

  /**
   * Dia 1 fechado com 7 estudos (350 XP; o gato inicial vai pro Lv. 5), dia 2 às 10:10 com o
   * modo hardcore ligado em Configurações → Geral. O que os testes 28 e 29 precisam pra ter
   * XP a perder — numa conta nova o total é 0 e a penalidade seria 0.
   */
  async function diaComXPEHardcore(page: Page) {
    await abrirApp(page);
    for (let i = 0; i < 7; i++) await checksDeEstudo(page).nth(i).click();
    await page.locator('.finish-day-btn').click();
    await page.locator('#finish-day-confirm').getByRole('button', { name: 'Encerrar dia' }).click();
    await page.locator('#day-summary-panel').getByRole('button', { name: 'Continuar' }).click();
    await expect(page.locator('#xp-total')).toHaveText('350');
    await expect
      .poll(() => page.evaluate(() => JSON.parse(sessionStorage.getItem('study-pets:teste:usuario-teste') ?? '{}').closedDays?.['2026-09-02'] === true))
      .toBe(true);

    await page.clock.setFixedTime(new Date('2026-09-03T10:10:00'));
    await page.reload();
    await expect(page.locator('#app')).toBeVisible();
    await expect(page.locator('#onboarding-panel')).toBeHidden();
    await page.getByRole('button', { name: 'Configurações' }).click();
    await page.locator('#settings-panel .settings-tab[data-tab="focus"]').click();
    await page.locator('.st-switch', { has: page.locator('#cfg-hardcore') }).click(); // o input do switch é invisível: clica no trilho
    await expect(page.locator('#cfg-hardcore')).toBeChecked();
    // O bloqueio de sites é outra seção desde 2026-09-08 — ligar o hardcore não liga a lista.
    await page.locator('.st-switch', { has: page.locator('#cfg-siteblock') }).click();
    await expect(page.locator('#siteblock-fields')).toBeVisible();
    await page.locator('#cfg-siteblock-sites').fill('youtube.com\nhttps://www.instagram.com/');
    await page.locator('#settings-panel').getByRole('button', { name: 'Salvar' }).click();
    await expect(page.locator('#settings-panel')).toBeHidden();
  }

  test('28. modo hardcore: entrar pede consentimento, desistir custa XP do usuário e do pet, e o bloco fica abandonado', async ({ page }) => {
    test.slow();
    await diaComXPEHardcore(page);

    // Tocar no bloco do momento não abre o foco direto: o custo vem escrito antes.
    const estudo3 = page.locator('.block-row', { hasText: '10:00–10:25' });
    await estudo3.locator('.block-name').click();
    await expect(page.locator('#hardcore-start-confirm')).toBeVisible();
    await expect(page.locator('#hardcore-start-block')).toHaveText('Estudo 3 · 25 min');
    await expect(page.locator('#hardcore-start-cost')).toContainText('−100 XP pra você e −100 XP pro');
    // Sem extensão neste navegador, o consentimento avisa que a lista não vai bloquear nada.
    await expect(page.locator('#hardcore-start-sites')).toContainText('Extensão não encontrada');
    await page.locator('#hardcore-start-btn').click();
    await expect(page.locator('#hardcore-start-confirm')).toBeHidden();
    await expect(page.locator('#focus-overlay')).toBeVisible();
    await expect(page.locator('#focus-hardcore')).toBeVisible();
    // O hardcore é o único foco sem "Sair do foco" (fora dele, sair é livre desde 2026-11-03),
    // e também não tem NEM pausa NEM parar: a saída é só "Desistir…", e custa.
    await expect(page.locator('#focus-pause')).toHaveCount(0); // sem "Pausar"
    await expect(page.locator('.focus-exit')).toHaveCount(0); // sem "Sair do foco"
    await expect(page.locator('#timer-bar .timer-stop')).toHaveCount(0); // nem "Parar"

    // Desistir mostra a conta exata; confirmar cobra na hora.
    await page.locator('#hardcore-quit').click();
    await expect(page.locator('#hardcore-quit-confirm')).toBeVisible();
    await expect(page.locator('#hardcore-quit-confirm')).toContainText('Desistir de Estudo 3?');
    await expect(page.locator('#hardcore-quit-confirm')).toContainText('Você perde 100 XP.');
    await expect(page.locator('#hardcore-quit-confirm')).toContainText('perde 100 XP e cai do Lv. 5 pro Lv. 4.');
    await page.locator('#hardcore-quit-btn').click();
    await expect(page.locator('#focus-overlay')).toBeHidden();
    await expect(page.locator('#timer-bar')).not.toHaveClass(/active/);
    await expect(page.locator('#toast')).toContainText('Desistiu de Estudo 3 · −100 XP');
    await expect(page.locator('#xp-total')).toHaveText('250');

    // O bloco fica abandonado: sem check, e não aceita clique.
    await expect(estudo3).toHaveClass(/forfeited/);
    await expect(estudo3.locator('.block-xp')).toHaveText('desistiu');
    await estudo3.locator('.check').click();
    await expect(estudo3.locator('.check')).not.toHaveClass(/checked/);
    await expect(page.locator('#toast')).toContainText('Você desistiu deste bloco');
    await estudo3.locator('.block-name').click();
    await expect(page.locator('#hardcore-start-confirm')).toBeHidden();

    // O pet desceu de nível na hora (a forma fica).
    await page.locator('#tab-perfil').click();
    await expect(page.locator('#ap-lv')).toHaveText('Lv. 4');
    await expect(page.locator('#ap-species')).toHaveText('Gato');
  });

  test('29. hardcore: fechar o app no meio do estudo e voltar depois do fim cobra o abandono', async ({ page }) => {
    test.slow();
    await diaComXPEHardcore(page);
    await page.locator('.block-row', { hasText: '10:00–10:25' }).locator('.block-name').click();
    await page.locator('#hardcore-start-btn').click();
    await expect(page.locator('#focus-hardcore')).toBeVisible();

    // Recarregar no meio do bloco não é sair: o foco volta em hardcore.
    page.on('dialog', (d) => void d.accept()); // o "certeza que quer sair?" do navegador
    await page.clock.setFixedTime(new Date('2026-09-03T10:15:00'));
    await page.reload();
    await expect(page.locator('#app')).toBeVisible();
    await expect(page.locator('#focus-overlay')).toBeVisible();
    await expect(page.locator('#focus-hardcore')).toBeVisible();
    await expect(page.locator('#focus-time-big')).toHaveText(/^(09|10):\d\d$/);
    await expect(page.locator('#xp-total')).toHaveText('350');

    // Fechou e só voltou depois que o bloco acabou: abandono, cobrado ao abrir. O relógio só anda com
    // a página fora do ar — com o app aberto, o tick do timer veria o fim e emendaria (não é abandono).
    await page.goto('about:blank');
    await page.clock.setFixedTime(new Date('2026-09-03T10:40:00'));
    await page.goto('/');
    await expect(page.locator('#app')).toBeVisible();
    await expect(page.locator('#focus-overlay')).toBeHidden();
    await expect(page.locator('#toast')).toContainText('O app fechou no meio de Estudo 3 · −100 XP');
    await expect(page.locator('#xp-total')).toHaveText('250');
    await expect(page.locator('.block-row', { hasText: '10:00–10:25' })).toHaveClass(/forfeited/);
    await expect
      .poll(() => page.evaluate(() => (JSON.parse(sessionStorage.getItem('study-pets:teste:usuario-teste') ?? '{}').penalties?.['2026-09-03'] ?? []).length))
      .toBe(1);

    // Abrir de novo não cobra duas vezes.
    await page.reload();
    await expect(page.locator('#app')).toBeVisible();
    await expect(page.locator('#xp-total')).toHaveText('250');
  });

  test('5. concluir um bloco mostra XP e moedas pendentes de hoje', async ({ page }) => {
    await abrirApp(page);
    await expect(page.locator('#today-xp-val')).not.toContainText('XP');

    await checksDeEstudo(page).first().click();

    await expect(checksDeEstudo(page).first()).toHaveClass(/checked/);
    await expect(page.locator('#today-xp-val')).toContainText('+50 XP');
    await expect(page.locator('#today-xp-val')).toContainText('+25');
    await expect(page.locator('#xp-total')).toHaveText('0'); // só entra no total quando o dia fecha
  });

  test('6 e 7. encerrar o dia consolida o progresso', async ({ page }) => {
    await abrirApp(page);
    await checksDeEstudo(page).first().click();

    await page.locator('.finish-day-btn').click();
    await expect(page.locator('#finish-day-confirm')).toBeVisible();
    await page.locator('#finish-day-confirm').getByRole('button', { name: 'Encerrar dia' }).click();

    await expect(page.locator('#day-summary-panel')).toBeVisible();
    await expect(page.locator('#day-summary-panel')).toContainText('+50');
    await page.locator('#day-summary-panel').getByRole('button', { name: 'Continuar' }).click();

    await expect(page.locator('#xp-total')).toHaveText('50');
    await expect(page.locator('#today-xp-val')).toContainText('Hoje encerrado');

    // Dia encerrado é somente leitura.
    await checksDeEstudo(page).nth(1).click();
    await expect(checksDeEstudo(page).nth(1)).not.toHaveClass(/checked/);

    await page.locator('#tab-perfil').click();
    await expect(page.locator('#char-coins')).toHaveText('25');
  });

  test('71. reabrir o dia desfaz o encerramento — e o pet não paga duas vezes', async ({ page }) => {
    await abrirApp(page);
    await page.locator('#tour-skip').click();
    await checksDeEstudo(page).first().click();
    await page.locator('.finish-day-btn').click();
    await page.locator('#finish-day-confirm').getByRole('button', { name: 'Encerrar dia' }).click();
    await page.locator('#day-summary-panel').getByRole('button', { name: 'Continuar' }).click();
    await expect(page.locator('#xp-total')).toHaveText('50');

    // O desfazer mora no banner do dia encerrado.
    await page.locator('#reopen-day-btn').click();
    await expect(page.locator('#toast')).toContainText('Dia reaberto');
    await expect(page.locator('.finish-day-btn')).toBeVisible();
    await expect(page.locator('#xp-total'), 'o XP volta a ser pendente').toHaveText('0');
    await expect(page.locator('#today-xp-val')).toContainText('+50 XP');
    // O check de antes fica; o dia volta a aceitar toque.
    await expect(checksDeEstudo(page).first()).toHaveClass(/checked/);
    await checksDeEstudo(page).nth(1).click();
    await expect(checksDeEstudo(page).nth(1)).toHaveClass(/checked/);

    await page.locator('.finish-day-btn').click();
    await page.locator('#finish-day-confirm').getByRole('button', { name: 'Encerrar dia' }).click();
    await page.locator('#day-summary-panel').getByRole('button', { name: 'Continuar' }).click();
    await expect(page.locator('#xp-total')).toHaveText('100');
    // O XP do pet é o único acumulado: dois estudos de 25 min valem 100, nem em dobro nem de graça.
    await expect
      .poll(() => page.evaluate(() => JSON.parse(sessionStorage.getItem('study-pets:teste:usuario-teste') ?? '{}').pets?.owned?.[0]?.xp))
      .toBe(100);
    // E a linha do sininho conta o dia como ele ficou, não como estava no primeiro encerramento.
    await page.locator('#notif-btn').click();
    await expect(page.locator('#notif-list')).toContainText('+100 XP');
    await expect(page.locator('#notif-list')).not.toContainText('+50 XP');
  });

  test('48. o sininho guarda o que o dia deixou, e o selo apaga depois de aberto', async ({ page }) => {
    await abrirApp(page);
    await page.locator('#tour-skip').click();

    // Conta nova: nada aconteceu ainda, então nem selo nem lista — só a frase do vazio.
    await expect(page.locator('#notif-badge')).toHaveCount(0);
    await page.locator('#notif-btn').click();
    await expect(page.locator('#notif-empty')).toBeVisible();
    await page.locator('#notif-btn').click();
    await expect(page.locator('#notif-panel')).toHaveCount(0);

    await checksDeEstudo(page).first().click();
    await page.locator('.finish-day-btn').click();
    await page.locator('#finish-day-confirm').getByRole('button', { name: 'Encerrar dia' }).click();
    await page.locator('#day-summary-panel').getByRole('button', { name: 'Continuar' }).click();

    // O resumo é um modal que some; o sininho é o que fica. Um estudo de 25 min
    // deixa duas linhas: o dia encerrado e o pet que chegou no Lv. 2 com os 50 XP.
    await expect(page.locator('#notif-badge')).toHaveText('2');
    await page.locator('#notif-btn').click();
    const linhas = page.locator('#notif-list .notif-item');
    await expect(linhas).toHaveCount(2);
    await expect(linhas.first()).toContainText('Dia encerrado');
    await expect(linhas.first()).toContainText('+50 XP');
    await expect(linhas.nth(1)).toContainText('Lv. 2');
    // Com o painel aberto elas ainda são as novidades — e o selo continua lá.
    await expect(linhas.first()).toHaveClass(/unread/);
    await expect(page.locator('#notif-badge')).toHaveText('2');

    // Fechar é que marca como visto.
    await page.keyboard.press('Escape');
    await expect(page.locator('#notif-panel')).toHaveCount(0);
    await expect(page.locator('#notif-badge')).toHaveCount(0);

    // A lista é salva: sobrevive ao reload, e continua lida (senão o selo voltaria a
    // acender toda vez que o app abrisse). O save é debounced — esperar o indicador
    // é o que o teste 10 já faz.
    await expect(page.locator('#save-indicator')).toContainText('Modo teste');
    await page.reload();
    await expect(page.locator('#app')).toBeVisible();
    await expect(page.locator('#notif-badge')).toHaveCount(0);
    await page.locator('#notif-btn').click();
    await expect(page.locator('#notif-list .notif-item')).toHaveCount(2);

    // "Limpar" zera o diário — e o dia encerrado não gera a linha de novo no boot
    // seguinte: o id vem do dia, não do relógio.
    await page.locator('#notif-clear').click();
    await expect(page.locator('#notif-empty')).toBeVisible();
    await expect(page.locator('#save-indicator')).toContainText('Modo teste');
    await page.reload();
    await expect(page.locator('#app')).toBeVisible();
    await expect(page.locator('#notif-badge')).toHaveCount(0);
  });

  test('51. o dia que passou sozinho enquanto o app estava fechado aparece no sininho', async ({ page }) => {
    await abrirApp(page);
    await page.locator('#tour-skip').click();
    await checksDeEstudo(page).first().click();
    await expect(page.locator('#save-indicator')).toContainText('Modo teste');

    // Ninguém apertou "Encerrar o dia": o app fechou e o dia virou. É o caso comum,
    // e era o único em que nada no app contava o que tinha entrado na conta.
    await expect(page.locator('#notif-badge')).toHaveCount(0);
    await page.clock.setFixedTime(new Date('2026-09-03T09:00:00'));
    await page.reload();
    await expect(page.locator('#app')).toBeVisible();

    await expect(page.locator('#notif-badge')).toHaveText('2');
    await page.locator('#notif-btn').click();
    const linhas = page.locator('#notif-list .notif-item');
    await expect(linhas.first()).toContainText('Dia encerrado');
    await expect(linhas.first()).toContainText('+50 XP');
    await expect(linhas.nth(1)).toContainText('Lv. 2'); // o pet foi creditado no mesmo boot

    // E abrir o app de novo no dia seguinte não recria as mesmas linhas.
    await page.keyboard.press('Escape');
    await expect(page.locator('#save-indicator')).toContainText('Modo teste');
    await page.reload();
    await expect(page.locator('#app')).toBeVisible();
    await expect(page.locator('#notif-badge')).toHaveCount(0);
    await page.locator('#notif-btn').click();
    await expect(page.locator('#notif-list .notif-item')).toHaveCount(2);
  });

  test('52. o sininho responde ao teclado, e o painel não cobre a barra do timer', async ({ page }) => {
    await abrirApp(page, '10:10');
    await page.locator('#tour-skip').click();

    // O sininho precisa de linhas (o dia de ontem) E da barra do timer na tela — e encerrar
    // o dia para um timer pausado, então o bloco vem depois, no dia seguinte.
    await checksDeEstudo(page).first().click();
    await page.locator('.finish-day-btn').click();
    await page.locator('#finish-day-confirm').getByRole('button', { name: 'Encerrar dia' }).click();
    await page.locator('#day-summary-panel').getByRole('button', { name: 'Continuar' }).click();
    // O save tem 800 ms de debounce, e este teste recarrega a página logo em seguida: sem
    // esperar o documento chegar no sessionStorage, o app volta como CONTA NOVA e o
    // onboarding cobre a lista. Não era teoria — falhou assim numa rodada rápida da suíte
    // (5,9 min contra 10,3), e é o mesmo motivo pelo qual os outros dez testes que
    // recarregam esperam por esta linha antes.
    await expect(page.locator('#save-indicator')).toContainText('Modo teste');
    await page.clock.setFixedTime(new Date('2026-09-03T09:10:00'));
    await page.reload();
    await expect(page.locator('#app')).toBeVisible();

    // Um bloco na barra: ela gruda abaixo da barra do topo, e o painel tem que começar
    // ABAIXO dela — senão o relógio do estudo some atrás dele.
    await page.locator('.block-row', { hasText: '09:00–09:25' }).locator('.block-name').click();
    await page.locator('#focus-pause').click(); // sair do foco só existe pausado
    await page.locator('.focus-exit').click();
    await expect(page.locator('#timer-bar')).toHaveClass(/active/);

    await page.locator('#notif-btn').click();
    const geo = await page.evaluate(() => ({
      painel: Math.round(document.querySelector('#notif-panel')!.getBoundingClientRect().top),
      timer: Math.round(document.querySelector('#timer-bar')!.getBoundingClientRect().bottom),
      larg: Math.round(document.querySelector('#notif-panel')!.getBoundingClientRect().width),
    }));
    expect(geo.painel, 'o painel cobre a barra do timer').toBeGreaterThanOrEqual(geo.timer);
    expect(geo.larg, 'o painel não pode esticar além de 340px').toBeLessThanOrEqual(340);

    // A lista é uma lista de verdade: o papel de botão vai no <button> de dentro,
    // porque `role="button"` no <li> apaga o `listitem` do leitor de tela.
    const estrutura = await page.evaluate(() => {
      const li = document.querySelector('#notif-list')!.firstElementChild!;
      return { tag: li.tagName, role: li.getAttribute('role'), filho: li.firstElementChild!.tagName };
    });
    expect(estrutura).toEqual({ tag: 'LI', role: null, filho: 'BUTTON' });

    // Teclado: Tab entra no painel e Esc devolve o foco pro sininho (e não pro <body>).
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await expect(page.locator('#notif-list .notif-item').first()).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.locator('#notif-panel')).toHaveCount(0);
    await expect(page.locator('#notif-btn')).toBeFocused();
  });

  test('34. a aba Análise mostra, nas quatro sub-abas, o que o dia encerrado deixou', async ({ page }) => {
    test.slow(); // 7 checks, fechar o dia e percorrer as quatro vistas
    await abrirApp(page);
    await page.locator('#tour-skip').click(); // o balão do Plano cobre as abas dos dias

    // O dia padrão tem 16 estudos (385 min planejados; o almoço das 13h corta o 8º, e a sobra de 15 min
    // antes das 18h vira um mini — desde 2026-09-10). Marcar os 7 primeiros = 175 min cumpridos, e encerrar consolida tudo.
    for (let i = 0; i < 7; i++) await checksDeEstudo(page).nth(i).click();
    await page.locator('.finish-day-btn').click();
    await page.locator('#finish-day-confirm').getByRole('button', { name: 'Encerrar dia' }).click();
    await page.locator('#day-summary-panel').getByRole('button', { name: 'Continuar' }).click();
    await expect(page.locator('#xp-total')).toHaveText('350');

    await page.locator('#tab-analise').click();
    await expect(page.locator('#analytics-page')).toHaveClass(/visible/);
    await page.locator('#tour-skip').click(); // o balão da Análise fica em cima da sub-nav (teste 36 cobre ele)
    await expect(page.locator('#tour-balloon')).toHaveCount(0);

    // Cartão de perfil e sparkline: sempre visíveis, com o XP do dia fechado.
    await expect(page.locator('#an-level-name')).toHaveText('Iniciante'); // 350 XP
    await expect(page.locator('#an-level-sub')).toHaveText('Faltam 400 XP para Focado');
    await expect(page.locator('#an-xp-label')).toHaveText('350 XP');
    await expect(page.locator('#an-xp-next')).toHaveText('750 XP');
    await expect(page.locator('#an-sparkline polyline')).toHaveAttribute('points', /\d/);

    // Hoje é a vista padrão: 175 min contra a META de 60 — não contra o plano cheio do dia.
    // Medir contra os 385 planejados fazia bater a meta aparecer como 45%, com o dot verde ao lado.
    await expect(page.locator('#an-subnav .subnav-chip.active')).toHaveText('Hoje');
    expect(await realizado(page, 'adherence-today')).toEqual({ done: 175, goal: 60 });
    await expect(page.locator('#adherence-today')).toHaveClass(/adh-big/);
    await expect(page.locator('#adherence-today')).toHaveClass(/met/);
    await expect(page.locator('#adherence-today .adh-val')).toHaveText('2h55 de 1h'); // horas e minutos, não "175 / 60 min"
    await expect(page.locator('#adherence-today .adh-sub')).toHaveText('2h55 de estudo · 6h25 no plano'); // horas e minutos, não "2.9h"
    await expect(page.locator('#adherence-today .adh-pct')).toHaveText('292% ✓'); // 175/60
    // Meta de 60 min: só hoje bateu. Seg e ter são ANTES da conta existir (ela nasceu hoje),
    // então são neutros — nem falha nem descanso —, e a semana cobra 5 dias, não 7.
    await expect(page.locator('#goal-week-headline-h')).toContainText('1 de 5 dias');
    await expect(page.locator('#goal-week-dots-h .goal-dot.before')).toHaveCount(2);
    await expect(page.locator('#goal-week-dots-h .goal-dot')).toHaveCount(7);
    await expect(page.locator('#goal-week-dots-h .goal-dot.met')).toHaveCount(1);
    await expect(page.locator('#goal-week-dots-h .goal-dot.today')).toHaveClass(/met/);
    await expect(page.locator('#goal-week-headline-h')).toContainText('a meta de 1h em');
    // O detalhe de um dia aparece no TOQUE (no celular não há "passar o mouse"), e some no segundo toque.
    await expect(page.locator('#goal-week-detail-h')).toHaveText('');
    await page.locator('#goal-week-dots-h .goal-dot.today').click();
    await expect(page.locator('#goal-week-detail-h')).toHaveText('Qua: 2h55 ✓');
    await expect(page.locator('#goal-week-dots-h .goal-dot.today')).toHaveAttribute('aria-pressed', 'true');
    await page.locator('#goal-week-dots-h .goal-dot').first().focus();
    await page.keyboard.press('Enter'); // e pelo teclado
    await expect(page.locator('#goal-week-detail-h')).toHaveText('Seg — antes de você começar');
    await page.keyboard.press('Enter');
    await expect(page.locator('#goal-week-detail-h')).toHaveText('');

    // Semana: o mesmo cumprido, sobre um planejado maior (a semana inteira).
    await page.locator('#an-subnav .subnav-chip[data-view="semana"]').click();
    await expect(page.locator('.subview[data-view="semana"]')).toHaveClass(/active/);
    // A semana cobra só os dias que já chegaram e contam: hoje (seg e ter são antes da conta).
    const semana = await realizado(page, 'adherence-week');
    expect(semana.done).toBe(175);
    expect(semana.goal).toBe(60);
    await expect(page.locator('#adherence-week .adh-sub')).toContainText('no plano');
    await expect(page.locator('#goal-week-dots .goal-dot.today')).toHaveCount(0); // o anel é só na vista Hoje
    // Conclusão por ciclo: os quatro ciclos do dia, com o que foi marcado em cada uma —
    // a 1ª inteira (4 estudos), a 2ª parou no 3º, e as duas da tarde ficaram zeradas.
    // O denominador conta os dias JÁ FECHADOS da semana (seg, ter e hoje, que foi
    // encerrado): 3 × 4 estudos em cada ciclo (a última ganhou o mini das 17:45). Dia
    // futuro NÃO entra — era o bug do `isPast`, que inflava isto pro período inteiro.
    const ciclos = page.locator('#dropoff-chart .dropoff-row');
    await expect(ciclos).toHaveCount(4);
    await expect(ciclos.nth(0)).toContainText('Ciclo 1');
    await expect(ciclos.nth(0).locator('.do-count')).toHaveText('4/12');
    await expect(ciclos.nth(1).locator('.do-count')).toHaveText('3/12');
    await expect(ciclos.nth(2).locator('.do-count')).toHaveText('0/12');
    await expect(ciclos.nth(3).locator('.do-count')).toHaveText('0/12');

    // Geral: agrega todos os dias com dados até hoje; heatmap 7×16 e as horas da rotina (9h–17h).
    await page.locator('#an-subnav .subnav-chip[data-view="geral"]').click();
    const geral = await realizado(page, 'adherence-geral');
    expect(geral.done).toBe(175);
    expect(geral.goal).toBe(60);
    await expect(page.locator('#heatmap-grid-gh .heatmap-cell')).toHaveCount(7 * 16);
    await expect(page.locator('#heatmap-grid-gh .heatmap-cell[title^="02/09"]')).toHaveAttribute('title', '02/09 (hoje): 2h55 de 1h (292%)');
    await page.locator('#heatmap-grid-gh .heatmap-cell[title^="02/09"]').click();
    await expect(page.locator('#heatmap-detail')).toHaveText('02/09 (hoje): 2h55 de 1h (292%)');
    await expect(page.locator('#heatmap-grid-gh .heatmap-cell.sel')).toHaveCount(1);
    // Dia futuro e dia de antes da conta não têm o que contar: ficam fora do toque e do Tab.
    await expect(page.locator('#heatmap-grid-gh .heatmap-cell.future[role="button"]')).toHaveCount(0);
    // Horários: uma barra por hora da janela (09:00–18:00 = 9h…17h), em TEMPO de estudo — eram
    // blocos, com a pausa contando como bloco, e uma segunda régua cravada em 09h·12h·15h·18h.
    const horas = page.locator('#hour-bar-chart .bar-wrap');
    await expect(horas).toHaveCount(9);
    await expect(horas.first().locator('.bar-label')).toHaveText('9h');
    await expect(horas.last().locator('.bar-label')).toHaveText('17h');
    // 7 estudos de 25 min a partir das 09:00: 09:00 e 09:30 inteiros na hora das 9h.
    await expect(horas.first()).toHaveAttribute('title', '9h às 10h: 50min de estudo');
    await expect(horas.last()).toHaveAttribute('title', '17h às 18h: nenhum estudo');
    await expect(page.locator('#hour-detail')).toHaveText('');
    await horas.first().click();
    await expect(page.locator('#hour-detail')).toHaveText('9h às 10h: 50min de estudo');
    await expect(page.locator('.subview[data-view="geral"] .chart-card').last()).not.toContainText('09h');

    // Recordes: 7 blocos marcados, 1 dia de sequência, 350 XP no melhor dia.
    await page.locator('#an-subnav .subnav-chip[data-view="recordes"]').click();
    await expect(page.locator('#an-total-checks')).toHaveText('7');
    await expect(page.locator('#an-streak')).toHaveText('1');
    await expect(page.locator('#an-best-week')).toHaveText('7');
    await expect(page.locator('#an-cur-streak')).toHaveText('1 dia');
    await expect(page.locator('#an-best-streak')).toHaveText('1 dia');
    await expect(page.locator('#an-streak-open')).toHaveCount(0); // hoje foi encerrado: nada em aberto
    await expect(page.locator('#an-best-day')).toHaveText('02/09 (7)');
    await expect(page.locator('#an-best-xp')).toHaveText('350 XP');
  });

  test('82. a sequência não zera enquanto hoje está em aberto: vale a de ontem até a meta de hoje fechar', async ({ page }) => {
    await abrirApp(page);
    await page.locator('#tour-skip').click();
    // Ontem: três estudos de 25 min = 1h15, acima da meta de 1h. Ninguém encerra o dia.
    for (let i = 0; i < 3; i++) await checksDeEstudo(page).nth(i).click();
    await expect(page.locator('#save-indicator')).toContainText('Modo teste');

    // Hoje de manhã, sem nada estudado ainda. A tela dizia "0 dias seguidos" até a meta fechar.
    await page.clock.setFixedTime(new Date('2026-09-03T11:00:00'));
    await page.reload();
    await expect(page.locator('#app')).toBeVisible();
    await page.locator('#tab-analise').click();
    await page.locator('#tour-skip').click();
    await page.locator('#an-subnav .subnav-chip[data-view="recordes"]').click();
    await expect(page.locator('#an-streak')).toHaveText('1');
    await expect(page.locator('#an-cur-streak')).toHaveText('1 dia');
    await expect(page.locator('#an-streak-open')).toHaveText('hoje em aberto');

    // Bater a meta de hoje soma o dia, e o aviso some.
    await page.locator('#tab-plano').click();
    for (let i = 0; i < 3; i++) await checksDeEstudo(page).nth(i).click();
    await page.locator('#tab-analise').click();
    await expect(page.locator('#an-streak')).toHaveText('2');
    await expect(page.locator('#an-cur-streak')).toHaveText('2 dias');
    await expect(page.locator('#an-streak-open')).toHaveCount(0);
  });

  test('8. comprar e equipar um pet', async ({ page }) => {
    await abrirApp(page);
    // 7 pomos de 25 min = 175 moedas (+5 de bônus de streak por bater a meta de 60 min).
    for (let i = 0; i < 7; i++) await checksDeEstudo(page).nth(i).click();
    await page.locator('.finish-day-btn').click();
    await page.locator('#finish-day-confirm').getByRole('button', { name: 'Encerrar dia' }).click();
    await page.locator('#day-summary-panel').getByRole('button', { name: 'Continuar' }).click();

    await page.locator('#tab-perfil').click();
    await expect(page.locator('#char-coins')).toHaveText('180');

    await page.getByRole('button', { name: /Loja de pets/ }).click();
    await expect(page.locator('#pets-shop-panel')).toBeVisible();
    const gato = page.locator('#pets-shop-panel .shop-item', { hasText: 'Gato' });
    await gato.locator('.shop-btn').click();
    await expect(page.locator('#pet-buy-confirm')).toBeVisible();
    await page.locator('#pet-buy-confirm').getByRole('button', { name: 'Adotar' }).click();
    await expect(page.locator('#pet-buy-confirm')).toBeHidden();

    await expect(page.locator('#char-coins')).toHaveText('30'); // 180 − 150
    await page.locator('#pets-shop-panel .panel-close').click();

    await page.getByRole('button', { name: /Meus pets/ }).click();
    await expect(page.locator('#my-pets-panel')).toBeVisible();
    await expect(page.locator('#my-pets-grid')).toContainText('Gato');
    await expect(page.locator('#my-pets-grid .shop-btn.active')).toHaveText(/Em uso/);
  });

  test('15. o pet ganha nome ao adotar, XP ao fechar o dia, e evolui escolhendo o caminho', async ({ page }) => {
    test.slow(); // dois dias, adoção, resumo, modal do pet e evolução: passa de 30s com a suíte em paralelo
    await abrirApp(page);
    for (let i = 0; i < 7; i++) await checksDeEstudo(page).nth(i).click();
    await page.locator('.finish-day-btn').click();
    await page.locator('#finish-day-confirm').getByRole('button', { name: 'Encerrar dia' }).click();
    await page.locator('#day-summary-panel').getByRole('button', { name: 'Continuar' }).click();

    // Adota o cachorro com nome próprio (o campo já vem com uma sugestão).
    await page.locator('#tab-perfil').click();
    await page.getByRole('button', { name: /Loja de pets/ }).click();
    await page.locator('#pets-shop-panel .shop-item', { hasText: 'Cachorro' }).locator('.shop-btn').click();
    await expect(page.locator('#pet-name-input')).not.toHaveValue('');
    await page.locator('#pet-name-input').fill('Bolt');
    await page.locator('#pet-buy-confirm').getByRole('button', { name: 'Adotar' }).click();
    await expect(page.locator('#pet-buy-confirm')).toBeHidden();
    await page.locator('#pets-shop-panel .panel-close').click();
    await expect(page.locator('#ap-name')).toHaveText('Bolt');
    await expect(page.locator('#ap-species')).toHaveText('Cachorro');
    // O save tem debounce: espera a adoção chegar no storage antes de recarregar.
    await expect
      .poll(() => page.evaluate(() => {
        const doc = JSON.parse(sessionStorage.getItem('study-pets:teste:usuario-teste') ?? '{}');
        return (doc.pets?.owned ?? []).some((p: { name?: string }) => p.name === 'Bolt');
      }))
      .toBe(true);

    // Dia seguinte: 7 estudos com o Bolt equipado e o dia fechado → 350 XP = Lv. 5, o nível da evolução.
    await page.clock.setFixedTime(new Date('2026-09-03T17:30:00'));
    await page.reload();
    await expect(page.locator('#app')).toBeVisible();
    await expect(page.locator('#onboarding-panel')).toBeHidden();
    for (let i = 0; i < 7; i++) await checksDeEstudo(page).nth(i).click();
    await page.locator('.finish-day-btn').click();
    await page.locator('#finish-day-confirm').getByRole('button', { name: 'Encerrar dia' }).click();
    await expect(page.locator('#day-summary-panel')).toContainText('Bolt');
    await expect(page.locator('#day-summary-panel')).toContainText('Lv. 1 → 5');
    await expect(page.locator('#day-summary-panel .ds-pet-evo')).toBeVisible(); // chegou no nível da escolha
    await page.locator('#day-summary-panel').getByRole('button', { name: 'Continuar' }).click();

    // O Perfil sinaliza (selo no card do pet ativo, contagem em "Meus pets"); tocar no card abre o pet.
    // O pet inicial também chegou no Lv. 5 no dia 1 — toda espécie evolui —, então são dois.
    await page.locator('#tab-perfil').click();
    await expect(page.locator('#ap-lv')).toHaveText('Lv. 5');
    await expect(page.locator('#ap-evo-badge')).toBeVisible();
    await expect(page.locator('#my-pets-evo')).toHaveText('2 podem evoluir');
    await page.locator('#active-pet-card').click();
    await expect(page.locator('#pet-detail-panel')).toBeVisible();
    await expect(page.locator('#pet-detail-panel')).toContainText('Bolt');

    // Escolhe o caminho selvagem dali mesmo: vira lobo e continua sendo o Bolt.
    await page.locator('#pet-detail-panel .shop-btn.evolve').click();
    await expect(page.locator('#pet-evolve-panel')).toBeVisible();
    await page.locator('#pet-evolve-panel .evo-path', { hasText: 'Lobo' }).click();
    await page.locator('#pet-evolve-panel').getByRole('button', { name: 'Evoluir', exact: true }).click();
    await expect(page.locator('#pet-evolve-panel')).toBeHidden();
    await expect(page.locator('#pet-detail-panel')).toBeVisible(); // volta pro modal do pet, não pro "Meus pets"
    await expect(page.locator('#pet-detail-panel')).toContainText('Lobo');
    await expect(page.locator('#pet-detail-panel .shop-btn.evolve')).toHaveCount(0);
    await expect(page.locator('#pet-detail-panel .shop-item-evo-hint')).toHaveText('Evolui no Lv. 15'); // o lobo lunar vem depois
    await page.locator('#pet-detail-all').click();
    await expect(page.locator('#pet-detail-panel')).toBeHidden();
    await expect(page.locator('#my-pets-panel')).toBeVisible();
    await expect(page.locator('#my-pets-grid')).toContainText('Bolt');
    await expect(page.locator('#my-pets-grid')).toContainText('Lobo');
    await page.locator('#my-pets-panel .panel-close').click();
    await expect(page.locator('#ap-evo-badge')).toHaveCount(0); // o Bolt evoluiu: o selo some sozinho
    await expect(page.locator('#my-pets-evo')).toHaveText('1 pode evoluir'); // o pet inicial ainda pode
    await expect(page.locator('#pet-sprite')).toHaveAttribute('src', /idle\/pets\/wolf\//);
  });

  test('9. criar um evento encaixa ele no plano', async ({ page }) => {
    await abrirApp(page);
    await page.getByRole('button', { name: '+ Evento' }).click();
    await expect(page.locator('#event-panel')).toBeVisible();
    await page.locator('#ev-name').fill('Aula de Cálculo');
    await page.locator('#ev-start').fill('14:00');
    await page.locator('#ev-end').fill('15:30');
    await page.locator('#event-panel').getByRole('button', { name: 'Adicionar' }).click();
    await expect(page.locator('#event-panel')).toBeHidden();

    const evento = page.locator('.block-row.event-row', { hasText: 'Aula de Cálculo' });
    await expect(evento).toBeVisible();
    await expect(evento).toContainText('14:00–15:30');
    await expect(evento).toContainText('+180 XP');
    // Nenhum estudo em cima do evento.
    await expect(page.locator('.block-row', { hasText: '14:30–' })).toHaveCount(0);
  });

  test('24. editar um evento muda nome e horário no plano', async ({ page }) => {
    await abrirApp(page);
    await page.getByRole('button', { name: '+ Evento' }).click();
    await page.locator('#ev-name').fill('Aula de Cálculo');
    await page.locator('#ev-start').fill('14:00');
    await page.locator('#ev-end').fill('15:30');
    await page.locator('#event-panel').getByRole('button', { name: 'Adicionar' }).click();
    await expect(page.locator('#event-panel')).toBeHidden();

    // Tocar no evento abre o modal dele; "Editar" abre o painel já preenchido.
    await page.locator('.block-row.event-row', { hasText: 'Aula de Cálculo' }).locator('.block-name').click();
    await expect(page.locator('#event-delete-confirm')).toBeVisible();
    await page.locator('#event-edit-btn').click();
    await expect(page.locator('#event-delete-confirm')).toBeHidden();
    await expect(page.locator('#event-panel')).toBeVisible();
    await expect(page.locator('#event-panel')).toContainText('Editar evento');
    await expect(page.locator('#ev-name')).toHaveValue('Aula de Cálculo');
    await expect(page.locator('#ev-start')).toHaveValue('14:00');
    await expect(page.locator('#ev-end')).toHaveValue('15:30');
    await expect(page.locator('#ev-repeat')).toHaveCount(0); // avulso não vira série ao editar

    await page.locator('#ev-name').fill('Aula de Álgebra');
    await page.locator('#ev-end').fill('16:00');
    await page.locator('#ev-save').click();
    await expect(page.locator('#event-panel')).toBeHidden();

    const editado = page.locator('.block-row.event-row', { hasText: 'Aula de Álgebra' });
    await expect(editado).toBeVisible();
    await expect(editado).toContainText('14:00–16:00');
    await expect(page.locator('.block-row.event-row', { hasText: 'Aula de Cálculo' })).toHaveCount(0);
    await expect(page.locator('.block-row.event-row')).toHaveCount(1); // editou, não duplicou
  });

  test('41. arrastar um evento pela alça muda o horário dele, e o plano se refaz em volta', async ({ page }) => {
    await abrirApp(page);
    await page.getByRole('button', { name: '+ Evento' }).click();
    await page.locator('#ev-name').fill('Aula de Cálculo');
    await page.locator('#ev-start').fill('14:00');
    await page.locator('#ev-end').fill('15:30');
    await page.locator('#event-panel').getByRole('button', { name: 'Adicionar' }).click();
    await expect(page.locator('#event-panel')).toBeHidden();

    const evento = page.locator('.block-row.event-row', { hasText: 'Aula de Cálculo' });
    await expect(evento).toContainText('14:00–15:30');

    // Pega na alça e sobe até a linha das 10:30 — o fantasma mostra onde vai cair.
    await evento.scrollIntoViewIfNeeded();
    const alca = await evento.locator('.ev-grip').boundingBox();
    const alvo = await page.locator('.block-row', { hasText: '11:45–12:10' }).boundingBox();
    if (!alca || !alvo) throw new Error('sem posição na tela');
    await page.mouse.move(alca.x + alca.width / 2, alca.y + alca.height / 2);
    await page.mouse.down();
    await page.mouse.move(alvo.x + alvo.width / 2, alvo.y + alvo.height / 2, { steps: 8 });
    const fantasma = page.locator('#drag-ghost');
    await expect(fantasma).toBeVisible();
    await expect(evento).toHaveClass(/dragging/);
    const horario = (await fantasma.locator('.dg-time').textContent())!.replace(/\s/g, '');
    await page.mouse.up();

    // Onde o fantasma estava é onde o evento ficou — e o modal do evento não abriu.
    await expect(fantasma).toBeHidden();
    await expect(page.locator('#event-delete-confirm')).toBeHidden();
    const movido = page.locator('.block-row.event-row', { hasText: 'Aula de Cálculo' });
    await expect(movido).toContainText(horario.replace('–', '–'));
    await expect(page.locator('.block-row.event-row')).toHaveCount(1); // moveu, não duplicou
    // O plano se refez: nenhum estudo por cima do evento, e sobrou estudo às 14h.
    const inicio = horario.split('–')[0]!;
    await expect(page.locator('.block-row', { hasText: `${inicio}–` })).toHaveCount(1);
    await expect(page.locator('.blocks-list')).toContainText('14:');
  });

  test('42. arrastar a refeição pergunta se é só hoje; "só este dia" não mexe nos outros', async ({ page }) => {
    await abrirApp(page);
    await page.locator('#tour-skip').click(); // o balão do tour cobre as abas dos dias
    const refeicao = page.locator('.block-row.almoco-row');
    await expect(refeicao).toContainText('13:00–14:00');

    await refeicao.scrollIntoViewIfNeeded();
    const alca = await refeicao.locator('.ev-grip').boundingBox();
    const alvo = await page.locator('.block-row', { hasText: '11:45–12:10' }).boundingBox();
    if (!alca || !alvo) throw new Error('sem posição na tela');
    await page.mouse.move(alca.x + alca.width / 2, alca.y + alca.height / 2);
    await page.mouse.down();
    await page.mouse.move(alvo.x + alvo.width / 2, alvo.y + alvo.height / 2, { steps: 8 });
    const horario = (await page.locator('#drag-ghost .dg-time').textContent())!.replace(/\s/g, '');
    await page.mouse.up();

    // É uma série: a pergunta vem antes de mexer em qualquer coisa.
    await expect(page.locator('#event-move-scope')).toBeVisible();
    await expect(page.locator('.block-row.almoco-row')).toContainText('13:00–14:00'); // ainda no lugar
    await page.locator('#event-move-day').click();
    await expect(page.locator('#event-move-scope')).toBeHidden();
    await expect(page.locator('.block-row.almoco-row')).toContainText(horario);

    // Amanhã continua almoçando às 13:00.
    await page.locator('.day-tab', { hasText: 'Qui' }).click();
    await expect(page.locator('.block-row.almoco-row')).toContainText('13:00–14:00');
  });

  // A Semana só existe a partir de 1100px — é lá que arrastar muda o evento de dia.
  test.describe('na Semana', () => {
    test.use({ viewport: { width: 1280, height: 900 } });

    test('43. arrastar um evento na Semana leva ele pra outro dia', async ({ page }) => {
      await abrirApp(page);
      await page.getByRole('button', { name: '+ Evento' }).click();
      await page.locator('#ev-name').fill('Aula de Cálculo');
      await page.locator('#ev-start').fill('14:00');
      await page.locator('#ev-end').fill('15:30');
      await page.locator('#event-panel').getByRole('button', { name: 'Adicionar' }).click();
      await expect(page.locator('#event-panel')).toBeHidden();

      await page.locator('#view-week').click();
      await expect(page.locator('#week-view')).toBeVisible();
      const quarta = page.locator('.wv-col[data-day-key="2026-09-02"]');
      const quinta = page.locator('.wv-col[data-day-key="2026-09-03"]');
      await expect(quarta.locator('.wv-blk.event')).toHaveCount(1);
      await expect(quinta.locator('.wv-blk.event')).toHaveCount(0);

      // Pega o evento na quarta e leva pra quinta, na mesma altura (mesmo horário).
      const bloco = await quarta.locator('.wv-blk.event').boundingBox();
      const col = await quinta.boundingBox();
      if (!bloco || !col) throw new Error('sem posição na tela');
      const y = bloco.y + bloco.height / 2;
      await page.mouse.move(bloco.x + bloco.width / 2, y);
      await page.mouse.down();
      await page.mouse.move(col.x + col.width / 2, y, { steps: 10 });
      await expect(page.locator('#wv-ghost')).toBeVisible();
      await expect(quinta.locator('#wv-ghost')).toHaveCount(1); // o fantasma já está na quinta
      await page.mouse.up();

      // Mudou de coluna, e o clique que fecha o arrasto não abriu o Dia.
      await expect(page.locator('#week-view')).toBeVisible();
      await expect(quarta.locator('.wv-blk.event')).toHaveCount(0);
      await expect(quinta.locator('.wv-blk.event')).toHaveCount(1);
      await expect(quinta.locator('.wv-blk.event')).toHaveAttribute('title', /Arraste/);

      // E o Dia da quinta mostra o evento no horário de sempre.
      await page.locator('.wv-day', { hasText: 'Qui' }).click();
      await expect(page.locator('.block-row.event-row', { hasText: 'Aula de Cálculo' })).toContainText('14:00–15:30');
    });
  });

  test('10. recarregar a página preserva o que foi salvo', async ({ page }) => {
    await abrirApp(page);
    await checksDeEstudo(page).first().click();
    await expect(page.locator('#save-indicator')).toContainText('Modo teste');

    await page.reload();
    await expect(page.locator('#app')).toBeVisible();
    await expect(page.locator('#onboarding-panel')).toBeHidden(); // conta já existe
    await expect(checksDeEstudo(page).first()).toHaveClass(/checked/);
    await expect(page.locator('#today-xp-val')).toContainText('+50 XP');
  });

  test('11. agrupar blocos dá nome e objetivo a um trecho do dia', async ({ page }) => {
    await abrirApp(page);
    const linhas = page.locator('.block-row');

    // Pelo botão: toca no primeiro bloco, depois no último.
    await page.getByRole('button', { name: 'Agrupar' }).click();
    await expect(page.locator('#group-hint')).toContainText('primeiro bloco');
    await linhas.nth(0).locator('.block-name').click();
    await expect(page.locator('#group-hint')).toContainText('último bloco');
    await linhas.nth(4).locator('.block-name').click(); // 10:00–10:25

    await expect(page.locator('#group-panel')).toBeVisible();
    await expect(page.locator('#group-summary')).toContainText('09:00 – 10:25');
    // "blocos", não "estudos": o contador soma estudo E evento (`countsForGroup`), e a
    // palavra antiga negava o evento que ele conta.
    await expect(page.locator('#group-summary')).toContainText('3 blocos');
    await expect(page.locator('#group-summary')).not.toContainText('estudos');
    await page.locator('#grp-name').fill('Análise II');
    await page.locator('#grp-goal').fill('terminar a lista 3');
    await page.locator('#grp-save').click();
    await expect(page.locator('#group-panel')).toBeHidden();

    const cabecalho = page.locator('.group-header');
    await expect(cabecalho).toHaveCount(1);
    await expect(cabecalho).toContainText('Análise II');
    await expect(cabecalho).toContainText('terminar a lista 3');
    await expect(cabecalho).toContainText('0/3');
    await expect(page.locator('.block-row.in-group')).toHaveCount(5); // 3 estudos + 2 pausas

    // O progresso acompanha os checks.
    await checksDeEstudo(page).first().click();
    await expect(cabecalho).toContainText('1/3');

    // Tocar no cabeçalho edita.
    await cabecalho.click();
    await expect(page.locator('#group-panel')).toContainText('Editar grupo');
    await expect(page.locator('#grp-name')).toHaveValue('Análise II');
    await page.locator('#grp-name').fill('Análise II · revisão');
    await page.locator('#grp-save').click();
    await expect(cabecalho).toContainText('Análise II · revisão');

    // Sobrevive ao reload (depois que o save com debounce terminou, como no teste 10).
    await expect(page.locator('#save-indicator')).toContainText('Modo teste');
    await page.reload();
    await expect(page.locator('#app')).toBeVisible();
    await expect(page.locator('.group-header')).toContainText('Análise II · revisão');
  });

  test('27. o tour contextual: três balões no Plano, um no Perfil, e "Ver o tour de novo"', async ({ page }) => {
    await abrirApp(page);
    const balao = page.locator('#tour-balloon');
    await expect(balao).toBeVisible();
    await expect(balao).toContainText('Seu dia já está montado');
    await expect(balao).toContainText('1/3');
    await expect(page.locator('.tour-ring')).toBeVisible(); // o anel na primeira linha do plano
    await expect(balao).toHaveClass(/tour-above/);
    // Não bloqueia a tela: o check embaixo continua clicável com o balão aberto.
    await checksDeEstudo(page).first().click();
    await expect(checksDeEstudo(page).first()).toHaveClass(/checked/);
    await expect(balao).toContainText('1/3');

    await page.locator('#tour-next').click();
    await expect(balao).toContainText('A vida muda, o plano acompanha');
    await expect(balao).toContainText('2/3');
    await page.locator('#tour-next').click();
    await expect(balao).toContainText('No fim do dia, encerre');
    await expect(balao).toContainText('3/3');
    await expect(page.locator('#tour-next')).toHaveText('Entendi');
    await page.locator('#tour-next').click();
    await expect(balao).toHaveCount(0);

    // Visto fica salvo: recarregar não traz o balão de volta.
    await expect(page.locator('#save-indicator')).toContainText('Modo teste');
    await page.reload();
    await expect(page.locator('#app')).toBeVisible();
    await expect(page.locator('.block-row').first()).toBeVisible();
    await expect(balao).toHaveCount(0);

    // Cada aba tem o seu, na primeira visita. "Pular" marca a aba inteira.
    await page.locator('#tab-perfil').click();
    await expect(balao).toContainText('Pets são horas estudadas');
    await expect(balao).not.toContainText('1/1'); // balão único não tem contador
    await page.locator('#tour-skip').click();
    await expect(balao).toHaveCount(0);
    await page.locator('#tab-plano').click();
    await expect(balao).toHaveCount(0);

    // Configurações → Geral → "Ver o tour de novo": fecha e o 1/3 volta.
    await page.getByRole('button', { name: 'Configurações' }).click();
    await page.locator('#settings-panel').getByRole('button', { name: 'Conta e dados' }).click();
    await page.locator('#tour-restart').click();
    await expect(page.locator('#settings-panel')).toBeHidden();
    await expect(balao).toContainText('Seu dia já está montado');
    await expect(balao).toContainText('1/3');
  });

  test('36. o quinto balão do tour: a Análise, ancorada na sub-nav', async ({ page }) => {
    await abrirApp(page);
    const balao = page.locator('#tour-balloon');
    await page.locator('#tour-skip').click(); // o Plano fica visto
    await expect(balao).toHaveCount(0);

    await page.locator('#tab-analise').click();
    await expect(balao).toHaveAttribute('data-step', 'analytics-subnav');
    await expect(balao).toContainText('Tô fazendo o que planejei?');
    await expect(balao).not.toContainText('1/1'); // balão único não tem contador
    await expect(page.locator('.tour-ring')).toBeVisible(); // o anel cai na própria sub-nav
    await expect(page.locator('#tour-next')).toHaveText('Entendi');

    // Não bloqueia a tela: a sub-nav que ele aponta continua clicável com o balão aberto.
    await page.locator('#an-subnav .subnav-chip[data-view="recordes"]').click();
    await expect(page.locator('.subview[data-view="recordes"]')).toHaveClass(/active/);
    await expect(balao).toBeVisible();

    await page.locator('#tour-next').click();
    await expect(balao).toHaveCount(0);

    // Visto fica salvo: recarregar e voltar na aba não traz o balão de volta.
    await expect(page.locator('#save-indicator')).toContainText('Modo teste');
    await page.reload();
    await expect(page.locator('#app')).toBeVisible();
    await page.locator('#tab-analise').click();
    await expect(page.locator('#analytics-page')).toHaveClass(/visible/);
    await expect(balao).toHaveCount(0);
  });

  // O tour em tela grande. O layout B7 pôs uma `.topbar` sticky de z-index 100 acima do
  // balão (z-index 80), e a barra do dia é sticky logo abaixo dela: "acima do elemento"
  // virou "atrás da barra". Só aparece a partir de 1100px, e o resto da suíte roda em 480.
  test.describe('no laptop', () => {
    test.use({ viewport: { width: 1280, height: 800 } });

    test('45. os balões do Plano ficam inteiros na tela, sem sumir atrás da barra do topo', async ({ page }) => {
      await abrirApp(page);
      const balao = page.locator('#tour-balloon');

      await expect(balao).toContainText('Seu dia já está montado');
      await balaoUtilizavel(page);
      // Sem espaço acima da barra do dia, o balão vira pra baixo em vez de encostar na barra.
      await expect(balao).toHaveClass(/tour-below/);

      await page.locator('#tour-next').click();
      await expect(balao).toContainText('A vida muda, o plano acompanha');
      await balaoUtilizavel(page);

      // O último aponta pro "Encerrar o dia", no fim da lista: a página tem que ir até ele.
      await page.locator('#tour-next').click();
      await expect(balao).toContainText('No fim do dia, encerre');
      await balaoUtilizavel(page);
      await expect(page.locator('#finish-day-wrap .finish-day-btn')).toBeInViewport();

      await expect(page.locator('#tour-next')).toHaveText('Entendi');
      await page.locator('#tour-next').click();
      await expect(balao).toHaveCount(0);
    });

    test('46. o balão do Perfil e o da Análise também ficam inteiros no laptop', async ({ page }) => {
      await abrirApp(page);
      await page.locator('#tour-skip').click();

      await page.locator('#tab-perfil').click();
      await expect(page.locator('#tour-balloon')).toContainText('Pets são horas estudadas');
      await balaoUtilizavel(page);
      await page.locator('#tour-skip').click();

      await page.locator('#tab-analise').click();
      await expect(page.locator('#tour-balloon')).toContainText('Tô fazendo o que planejei?');
      await balaoUtilizavel(page);
    });

    // Da avaliação de 2026-11-26: em 1366×768, 1280×720 e 1536×864 o "⏸ Pausar" e o
    // "■ Parar por aqui" ficavam abaixo da dobra — o overlay rola, mas nada avisava.
    test('79. no foco, Pausar e Parar cabem na tela de um laptop comum, rodando e pausado', async ({ page }) => {
      await abrirApp(page, '10:10');
      await page.locator('#tour-skip').click();
      await page.locator('#agora-start').click();
      await expect(page.locator('#focus-overlay')).toBeVisible();

      for (const [w, h] of [[1366, 768], [1280, 720], [1536, 864], [1280, 600], [1920, 1080]] as const) {
        await page.setViewportSize({ width: w, height: h });
        const em = `em ${w}×${h}`;
        await dentroDaJanela(page, '#focus-pause', em);
        await dentroDaJanela(page, '#focus-stop', em);
        await dentroDaJanela(page, '#focus-time-big', em);
        // E sem depender de rolagem: a tela inteira do foco cabe.
        const sobra = await page.evaluate(() => {
          const o = document.querySelector('#focus-overlay')!;
          return o.scrollHeight - o.clientHeight;
        });
        expect(sobra, `o foco rola ${em}`).toBeLessThanOrEqual(1);
      }

      await page.setViewportSize({ width: 1366, height: 768 });
      await page.locator('#focus-pause').click();
      await expect(page.locator('#focus-pause')).toHaveText(/Retomar/);
      await dentroDaJanela(page, '#focus-pause', 'pausado em 1366×768');
      await dentroDaJanela(page, '#focus-stop', 'pausado em 1366×768');
    });

    test('49. no laptop o sininho fica ao lado da engrenagem, e o painel cabe na tela', async ({ page }) => {
      await abrirApp(page);
      await page.locator('#tour-skip').click();

      // A ordem da barra é contrato: XP · sininho · engrenagem · avatar.
      const ordem = await page.evaluate(() => {
        const direita = document.querySelector('.topbar-wide .topbar-right');
        return [...direita!.children].map((e) => e.id || e.className.split(' ')[0]);
      });
      expect(ordem).toEqual(['today-label', 'xp-badge', 'notif-wrap', 'gear-btn', 'avatar-wrap']);

      await page.locator('#notif-btn').click();
      const painel = page.locator('#notif-panel');
      await expect(painel).toBeVisible();
      // Pendurado no botão e inteiro dentro da janela — nada de sangrar pela beirada.
      const m = await page.evaluate(() => {
        const p = document.querySelector('#notif-panel')!.getBoundingClientRect();
        const b = document.querySelector('#notif-btn')!.getBoundingClientRect();
        return { esq: Math.round(p.left), dir: Math.round(p.right), base: Math.round(p.bottom), botao: Math.round(b.bottom), largura: window.innerWidth, altura: window.innerHeight };
      });
      expect(m.esq).toBeGreaterThanOrEqual(0);
      expect(m.dir).toBeLessThanOrEqual(m.largura);
      expect(m.base).toBeLessThanOrEqual(m.altura);
      expect(m.esq, 'o painel nasce abaixo do sininho').toBeGreaterThan(0);

      // Clicar fora fecha.
      await page.locator('.brand').click();
      await expect(painel).toHaveCount(0);
    });

    // PENDENCIAS "o chão do hero": o chão que o tema café desenha sob os sprites do Perfil nasceu de
    // beirada a beirada. No celular isso é 1,8 vezes o par de sprites e lê como chão;
    // no laptop o hero tem ~980px e a faixa vira uma linha dura atravessando o cartão,
    // com os dois personagens perdidos no meio. Agora ele é um pedestal de 300px
    // centrado — os mesmos 300 do `.room-stage` da coluna, que já resolveu isto.
    test('61. no laptop o chão do hero é do tamanho de quem está nele, não do cartão', async ({ page }) => {
      await abrirApp(page);
      await page.locator('#tour-skip').click();
      await page.locator('#tab-perfil').click();

      // Medido no MESMO sistema de coordenadas (o do elemento, antes do zoom da página):
      // misturar com getBoundingClientRect dá uma razão constante e o teste passa sempre.
      const m = await page.evaluate(() => {
        const st = document.querySelector('.profile-hero-stage')!;
        const chao = parseFloat(getComputedStyle(st, '::after').width);
        const palco = parseFloat(getComputedStyle(st).width);
        return { chao, palco };
      });
      expect(m.palco).toBeGreaterThan(600); // confere que a medida é a do laptop
      expect(m.chao, 'o chão voltou a atravessar o cartão inteiro').toBeLessThan(m.palco * 0.6);
    });

    test('83. no laptop o parabéns da sequência fica no meio da janela, e um toque nele (ou o ✕) o tira dali', async ({ page }) => {
      await abrirApp(page, '10:40');
      await page.locator('#tour-skip').click();
      for (const i of [0, 1, 2]) await checksDeEstudo(page).nth(i).click();
      const pop = page.locator('#streak-pop');
      await expect(pop).toBeVisible();
      await expect(pop).toHaveAttribute('data-n', '1');

      // No MEIO da janela (a entrada é uma mola: espera ela assentar antes de medir).
      await expect.poll(() => meioDoParabens(page)).toEqual({ dx: 0, dy: 0, dentro: true });

      // Um toque em qualquer lugar do cartão fecha — é o que devolve a agenda que ele cobre.
      await pop.locator('.sp-body').click();
      await expect(pop).toHaveCount(0);

      // Bater a meta de ontem DEPOIS de hoje junta os dois dias: número maior, parabéns de novo.
      await page.locator('#day-tabs .day-tab').nth(1).click();
      for (const i of [0, 1, 2]) await checksDeEstudo(page).nth(i).click();
      await expect(pop).toBeVisible();
      await expect(pop).toHaveAttribute('data-n', '2');
      await page.locator('#streak-pop-close').click();
      await expect(pop).toHaveCount(0);
      await page.locator('#add-event-btn').click();
      await expect(page.locator('#event-panel')).toBeVisible();
    });
  });

  test.describe('num celular estreito', () => {
    // 360px, um iPhone SE: a largura em que tudo disputava espaço na barra do topo.
    test.use({ viewport: { width: 360, height: 850 } });

    // Da avaliação de 2026-11-26: a 375px a barra do timer media mais que a janela — o
    // "✕ Parar" saía cortado pela direita e a página inteira rolava de lado.
    test('80. a barra do timer cabe na largura do celular: nada cortado, nada rolando de lado', async ({ page }) => {
      for (const w of [360, 375, 390]) {
        await page.setViewportSize({ width: w, height: 800 });
        await abrirApp(page, '10:10');
        await page.locator('#tour-skip').click();
        await page.locator('.block-row', { hasText: '10:00–10:25' }).locator('.block-action').click();
        await page.locator('.focus-exit').click();
        await expect(page.locator('#timer-bar')).toHaveClass(/active/);
        await dentroDaJanela(page, '#timer-stop', `a ${w}px`);
        await dentroDaJanela(page, '#timer-pause', `a ${w}px`);
        await dentroDaJanela(page, '#timer-display', `a ${w}px`);
        const sobra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        expect(sobra, `a página rola de lado a ${w}px`).toBeLessThanOrEqual(0);
        await page.evaluate(() => sessionStorage.clear()); // a próxima largura começa como conta nova
      }
    });

    // Idem: escolher o pet abria o campo de nome e empurrava o "Continuar" pra fora do modal.
    test('81. no onboarding, "Continuar" continua na tela depois de escolher o pet', async ({ page }) => {
      await page.setViewportSize({ width: 375, height: 667 });
      await page.clock.setFixedTime(new Date(`${DIA}T17:30:00`));
      await page.goto('/');
      await expect(page.locator('#onboarding-panel')).toBeVisible();
      await page.locator('#onb-avatar-next').click();
      await page.locator('#starter-grid .starter-card[data-species="cat"]').click();
      await expect(page.locator('#starter-name')).not.toHaveValue('');
      await dentroDaJanela(page, '#onb-next', 'com o pet escolhido');
      // E o botão não tapa o que a pessoa precisa alcançar: o campo do nome rola até ficar à vista.
      await page.locator('#starter-name').scrollIntoViewIfNeeded();
      await dentroDaJanela(page, '#starter-name', 'depois de rolar até ele');
      await page.locator('#onb-next').click();
      await expect(page.locator('#onb-step')).toHaveText('Passo 3 de 3');
    });

    test('50. a barra do topo tem altura fixa, e a barra do timer gruda abaixo dela', async ({ page }) => {
      await abrirApp(page, '10:10');
      await page.locator('#tour-skip').click();

      // O nome do nível ("Zero", "Mestre") não existe no celular. Continua no Perfil
      // e na Análise; aqui ele só empurrava o conteúdo da direita.
      await expect(page.locator('#top-level')).toBeHidden();
      await expect(page.locator('#top-xp')).toBeVisible();

      await page.locator('.block-row', { hasText: '10:00–10:25' }).locator('.block-name').click();
      await page.locator('#focus-pause').click(); // sair do foco só existe pausado
      await page.locator('.focus-exit').click();
      await expect(page.locator('#timer-bar')).toHaveClass(/active/);

      const medir = () => page.evaluate(() => {
        const topo = document.querySelector('.topbar')!.getBoundingClientRect();
        const timer = document.querySelector('#timer-bar')!.getBoundingClientRect();
        const varH = document.getElementById('app')!.style.getPropertyValue('--topbar-h');
        return { base: Math.round(topo.bottom), topoTimer: Math.round(timer.top), altura: Math.round(topo.height), varH };
      });

      // `--topbar-h` é a altura MEDIDA: com o 76px que estava cravado no CSS, a barra
      // do timer subia pra debaixo da do topo em qualquer tela estreita.
      const antes = await medir();
      expect(antes.varH).toBe(`${antes.altura}px`);
      expect(antes.topoTimer, 'a barra do timer some atrás da barra do topo').toBeGreaterThanOrEqual(antes.base);

      // E a altura não depende mais do tamanho do número: as abas têm faixa própria,
      // então um XP de cinco dígitos não empurra mais nada pra uma linha a mais.
      await page.evaluate(() => { document.querySelector('#top-xp')!.textContent = '12480 XP'; });
      const depois = await medir();
      expect(depois.altura, 'a barra mudou de altura por causa do número de XP').toBe(antes.altura);
    });
  });

  test('37. o personagem: trocar tom de pele, cor e cabelo muda o sprite na hora e sobrevive ao reload', async ({ page }) => {
    await abrirApp(page);
    await page.locator('#tour-skip').click();

    await page.getByRole('button', { name: 'Configurações' }).click();
    await page.locator('#settings-panel .settings-tab[data-tab="ambient"]').click();
    const preview = page.locator('#avatar-preview');
    await expect(preview).toBeVisible();

    // O personagem é desenhado na hora (data: URI), não é arquivo — e cada escolha redesenha.
    const antes = await preview.getAttribute('src');
    expect(antes).toMatch(/^data:image\/png/);

    await page.locator('#avatar-picker [data-swatch="ebano"]').click();
    await expect(page.locator('#avatar-picker [data-swatch="ebano"]')).toHaveClass(/selected/);
    const compele = await preview.getAttribute('src');
    expect(compele).not.toBe(antes);

    await page.locator('#avatar-picker [data-style="cacheado"]').click();
    await expect(page.locator('#avatar-picker [data-style="cacheado"]')).toHaveClass(/selected/);
    const comCabelo = await preview.getAttribute('src');
    expect(comCabelo).not.toBe(compele);

    // Vale na hora, sem "Salvar" — o mesmo sprite já está no Perfil.
    await page.getByRole('button', { name: /Voltar/ }).click();
    await page.locator('#tab-perfil').click();
    await expect(page.locator('#char-sprite')).toHaveAttribute('src', comCabelo!);

    // E é salvo: recarregar traz a mesma aparência de volta.
    await expect(page.locator('#save-indicator')).toContainText('Modo teste');
    await page.reload();
    await expect(page.locator('#app')).toBeVisible();
    await page.locator('#tab-perfil').click();
    await expect(page.locator('#char-sprite')).toHaveAttribute('src', comCabelo!);
  });

  test('47. o onboarding pergunta o horário: a janela escolhida é a que vira o plano', async ({ page }) => {
    await page.clock.setFixedTime(new Date(`${DIA}T17:30:00`));
    await page.goto('/');
    await expect(page.locator('#onb-avatar')).toBeVisible();
    await expect(page.locator('#onb-step')).toHaveText('Passo 1 de 3');
    await page.locator('#onb-avatar-next').click();
    await page.locator('#starter-grid .starter-card[data-species="cat"]').click();
    await page.locator('#onb-next').click();

    // O passo 3 é o horário — e diz na hora o que ele vira.
    await expect(page.locator('#onb-step')).toHaveText('Passo 3 de 3');
    await expect(page.locator('#onb-windows .sw-row')).toHaveCount(1);
    // 16, o mesmo número que a primeira tela do Plano vai mostrar: a prévia conta com a
    // refeição das 13h com que a conta nasce. Sem ela dizia 17, e o Plano abria com 16.
    await expect(page.locator('#onb-windows-preview')).toContainText('16 pomodoros');

    // Quem estuda de noite não deveria herdar 09:00–18:00 sem ter escolhido.
    await page.locator('#onb-windows .sw-row .swc-start').fill('19:00');
    await page.locator('#onb-windows .sw-row .swc-end').fill('22:00');
    await expect(page.locator('#onb-windows-preview')).toContainText('6 pomodoros');

    await page.locator('#onb-windows-add').click();
    await expect(page.locator('#onb-windows .sw-row')).toHaveCount(2);
    await page.locator('#onb-windows .sw-row').nth(1).locator('.swc-start').fill('09:00');
    await page.locator('#onb-windows .sw-row').nth(1).locator('.swc-end').fill('11:00');

    await page.locator('#onb-age').check(); // a declaração de idade destrava o botão
    await page.getByRole('button', { name: 'Começar' }).click();
    await expect(page.locator('#onboarding-panel')).toBeHidden();

    // O plano do dia sai das faixas escolhidas, não do padrão.
    const linhas = page.locator('.block-row.cycle-block');
    await expect(linhas.first()).toContainText('09:00');
    await expect(linhas.last()).toContainText('22:00');
    await expect(page.locator('.block-row', { hasText: '12:00' })).toHaveCount(0);
  });

  test('48. a leva fecha na lista: marcar o último estudo do ciclo comemora e carimba o divisor', async ({ page }) => {
    // 10:40 e não 10:10: desde 2026-09-13 bloco que ainda não começou não aceita check,
    // e o quarto estudo da leva é 10:30–10:55. O que o teste mede é a leva, não o relógio.
    await abrirApp(page, '10:40');
    await page.locator('#tour-skip').click();
    const checks = checksDeEstudo(page);
    const divisor = page.locator('.cycle-divider').first();
    await expect(divisor).toContainText('Ciclo 1');

    // Três dos quatro estudos da leva: ainda não fechou nada.
    for (const i of [0, 1, 2]) await checks.nth(i).click();
    await expect(page.locator('#cycle-cheer')).toHaveCount(0);
    await expect(divisor).not.toHaveClass(/done/);

    // O quarto fecha a leva: faixa com a conta do ciclo, e o divisor vira o carimbo.
    await checks.nth(3).click();
    const faixa = page.locator('#cycle-cheer');
    await expect(faixa).toBeVisible();
    await expect(faixa).toContainText('Ciclo 1 completo');
    await expect(faixa).toContainText('4 blocos · 1h40 · +200 XP no fim do dia');
    await expect(divisor).toHaveClass(/done/);
    await expect(divisor).toContainText('Ciclo 1 ✓ · 1h40');

    // Nada foi travado nem creditado: desmarcar continua valendo, e o dia segue aberto.
    await checks.nth(3).click();
    await expect(divisor).not.toHaveClass(/done/);
    await expect(page.locator('.finish-day-btn')).toBeVisible();
  });

  test('49. a leva que fecha dentro do foco vira a faixa grande, com o pet', async ({ page }) => {
    await abrirApp(page, '10:10');
    await page.locator('#tour-skip').click();
    const checks = checksDeEstudo(page);
    for (const i of [0, 1, 2]) await checks.nth(i).click();
    await expect(page.locator('#cycle-cheer')).toHaveCount(0);

    // O último da leva termina no foco: a faixa de bloco dá lugar à do ciclo.
    await page.locator('.block-row', { hasText: '10:30–10:55' }).locator('.block-name').click();
    await expect(page.locator('#focus-overlay')).toBeVisible();
    await page.clock.setFixedTime(new Date(`${DIA}T10:55:01`));

    const faixa = page.locator('#focus-done');
    await expect(faixa).toHaveClass(/cycle/);
    await expect(faixa).toContainText('Ciclo 1 completo');
    await expect(faixa).toContainText('4 blocos · 1h40 · +200 XP no fim do dia');
    await expect(faixa.locator('.fd-pet')).toHaveAttribute('src', /idle\/pets\/cat\//);
    // E o foco seguiu no plano: emendou na pausa longa.
    await expect(page.locator('#focus-block-name')).toHaveText('Pausa longa');
  });

  test('40. o personagem no onboarding: a escolha do primeiro passo é a que vale depois', async ({ page }) => {
    await page.clock.setFixedTime(new Date(`${DIA}T17:30:00`));
    await page.goto('/');
    await expect(page.locator('#onb-avatar')).toBeVisible();

    const preview = page.locator('#onb-avatar-preview');
    const antes = await preview.getAttribute('src');
    expect(antes).toMatch(/^data:image\/png/);

    await page.locator('#onb-avatar [data-swatch="ebano"]').click();
    await page.locator('#onb-avatar [data-style="longo"]').click();
    await page.locator('#onb-avatar [data-body="curvo"]').click();
    const escolhido = await preview.getAttribute('src');
    expect(escolhido).not.toBe(antes);

    // Ir pro pet e voltar não perde a escolha.
    await page.locator('#onb-avatar-next').click();
    await page.locator('#onb-avatar-back').click();
    await expect(page.locator('#onb-avatar [data-body="curvo"]')).toHaveClass(/selected/);
    await expect(preview).toHaveAttribute('src', escolhido!);

    await page.locator('#onb-avatar-next').click();
    await page.locator('#starter-grid .starter-card[data-species="cat"]').click();
    await page.locator('#onb-next').click();
    await page.locator('#onb-age').check(); // a declaração de idade destrava o botão
    await page.getByRole('button', { name: 'Começar' }).click();
    await expect(page.locator('#onboarding-panel')).toBeHidden();
    await passarSetup(page); // a corrida de setup abre no fim do onboarding

    // É a mesma aparência no Perfil…
    await page.locator('#tour-skip').click();
    await page.locator('#tab-perfil').click();
    await expect(page.locator('#char-sprite')).toHaveAttribute('src', escolhido!);

    // …e as Configurações abrem com ela selecionada.
    await page.locator('#tab-plano').click();
    await page.getByRole('button', { name: 'Configurações' }).click();
    await page.locator('#settings-panel .settings-tab[data-tab="ambient"]').click();
    await expect(page.locator('#avatar-picker [data-swatch="ebano"]')).toHaveClass(/selected/);
    await expect(page.locator('#avatar-picker [data-body="curvo"]')).toHaveClass(/selected/);
  });

  test('12. o botão direito numa linha abre a folha do bloco, sem o menu do navegador; o grupo é só pelo botão', async ({ page }) => {
    // O menu de contexto do browser nunca pode aparecer — nem em cima da folha que abre.
    await page.addInitScript(() => {
      const w = window as unknown as { __ctx: boolean[] };
      w.__ctx = [];
      document.addEventListener('contextmenu', (e) => w.__ctx.push(e.defaultPrevented));
    });
    await abrirApp(page);
    const linhas = page.locator('.block-row');

    // Botão direito no Estudo 1: a folha, com os fatos do bloco — e nenhuma seleção.
    await linhas.nth(0).click({ button: 'right' });
    await expect(page.locator('#block-sheet')).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as { __ctx: boolean[] }).__ctx)).toEqual([true]);
    await expect(page.locator('#block-sheet h2')).toContainText('Estudo 1');
    await expect(page.locator('#bs-time')).toContainText('09:00 – 09:25');
    await expect(page.locator('#bs-duration')).toContainText('25 min');
    await expect(page.locator('#bs-gain')).toContainText('+50 XP · +25');
    await expect(page.locator('#bs-group')).toHaveCount(0);
    await expect(page.locator('.block-row.selecting')).toHaveCount(0);
    await page.locator('#bs-close').click();
    await expect(page.locator('#block-sheet')).toBeHidden();

    // Arrastar com o botão direito não seleciona mais nada (o soltar ainda abre a folha da linha de baixo).
    const de = await linhas.nth(0).boundingBox();
    const ate = await linhas.nth(2).boundingBox();
    if (!de || !ate) throw new Error('linhas sem posição na tela');
    await page.mouse.move(de.x + de.width / 2, de.y + de.height / 2);
    await page.mouse.down({ button: 'right' });
    await page.mouse.move(ate.x + ate.width / 2, ate.y + ate.height / 2, { steps: 6 });
    await expect(page.locator('.block-row.selecting')).toHaveCount(0);
    await page.mouse.up({ button: 'right' });
    await expect(page.locator('#group-panel')).toBeHidden();
    await expect(page.locator('#block-sheet')).toBeVisible();
    await page.locator('#bs-close').click();

    // O grupo é pelo botão: toca no primeiro, toca no último.
    await page.getByRole('button', { name: 'Agrupar' }).click();
    await linhas.nth(0).locator('.block-name').click();
    await linhas.nth(2).locator('.block-name').click();
    await expect(page.locator('#group-panel')).toBeVisible();
    await expect(page.locator('#group-summary')).toContainText('09:00 – 09:55');
    await expect(page.locator('#group-summary')).toContainText('2 blocos');
    await page.locator('#grp-save').click(); // sem nome → "Grupo"
    await expect(page.locator('.group-header')).toContainText('Grupo');

    // O mesmo bloco duas vezes não vira grupo de um bloco: o aviso ensina onde mora a nota.
    await page.getByRole('button', { name: 'Agrupar' }).click();
    await linhas.nth(4).locator('.block-name').click();
    await linhas.nth(4).locator('.block-name').click();
    await expect(page.locator('#toast')).toContainText('dois blocos ou mais');
    await expect(page.locator('#group-panel')).toBeHidden();

    // Trecho já ocupado por um grupo: recusa com aviso, sem abrir o painel.
    await page.getByRole('button', { name: 'Agrupar' }).click();
    await linhas.nth(1).locator('.block-name').click();
    await linhas.nth(3).locator('.block-name').click();
    await expect(page.locator('#toast')).toContainText('Já existe um grupo');
    await expect(page.locator('#group-panel')).toBeHidden();

    // E a folha de um bloco dentro do grupo diz o grupo.
    await linhas.nth(0).click({ button: 'right' });
    await expect(page.locator('#bs-group')).toContainText('Grupo');
  });

  // Tela alta: a linha alvo precisa ficar longe da faixa de rolagem automática (64px do fundo),
  // senão a página rola durante o arrasto e a alça vai parar uma linha além — de propósito.
  test.describe('em tela alta', () => {
    test.use({ viewport: { width: 480, height: 1400 } });

  test('17. a alça de baixo estica e encolhe o trecho, e não invade outro grupo', async ({ page }) => {
    await abrirApp(page);
    const linhas = page.locator('.block-row');
    await page.getByRole('button', { name: 'Agrupar' }).click();
    await linhas.nth(0).locator('.block-name').click();
    await linhas.nth(4).locator('.block-name').click();
    await page.locator('#grp-save').click();
    const cabecalho = page.locator('.group-header');
    await expect(cabecalho).toContainText('0/3');

    // Alça de baixo até a linha 6 (10:30–10:55): 4 estudos, 7 linhas.
    const alca = await page.locator('.gb-grip-bottom').boundingBox();
    const alvo = await linhas.nth(6).boundingBox();
    if (!alca || !alvo) throw new Error('sem posição na tela');
    await page.mouse.move(alca.x + alca.width / 2, alca.y + alca.height / 2);
    await page.mouse.down();
    await page.mouse.move(alvo.x + alvo.width / 2, alvo.y + alvo.height / 2, { steps: 8 });
    await expect(page.locator('#group-hint')).toContainText('ajustar');
    await expect(page.locator('.selection-rect')).toBeVisible();
    await page.mouse.up();
    await expect(cabecalho).toContainText('0/4');
    await expect(page.locator('.block-row.in-group')).toHaveCount(7);

    // De volta até a linha 2 (09:30–09:55): encolhe pra 2 estudos.
    const alca2 = await page.locator('.gb-grip-bottom').boundingBox();
    const volta = await linhas.nth(2).boundingBox();
    if (!alca2 || !volta) throw new Error('sem posição na tela');
    await page.mouse.move(alca2.x + alca2.width / 2, alca2.y + alca2.height / 2);
    await page.mouse.down();
    await page.mouse.move(volta.x + volta.width / 2, volta.y + volta.height / 2, { steps: 8 });
    await page.mouse.up();
    await expect(cabecalho).toContainText('0/2');
    await expect(page.locator('.block-row.in-group')).toHaveCount(3);

    // Um segundo grupo logo abaixo; a alça do primeiro não passa por cima dele.
    await page.getByRole('button', { name: 'Agrupar' }).click();
    await linhas.nth(4).locator('.block-name').click();
    await linhas.nth(6).locator('.block-name').click();
    await page.locator('#grp-save').click();
    await expect(page.locator('.group-header')).toHaveCount(2);
    const alca1 = await page.locator('.group-box.gc-0 .gb-grip-bottom').boundingBox();
    const dentro = await linhas.nth(5).boundingBox();
    if (!alca1 || !dentro) throw new Error('sem posição na tela');
    await page.mouse.move(alca1.x + alca1.width / 2, alca1.y + alca1.height / 2);
    await page.mouse.down();
    await page.mouse.move(dentro.x + dentro.width / 2, dentro.y + dentro.height / 2, { steps: 6 });
    await page.mouse.up();
    await expect(page.locator('#toast')).toContainText('Já existe um grupo');
    await expect(page.locator('.group-box.gc-0 .group-header')).toContainText('0/2'); // ficou como estava
  });
  });

  test.describe('no celular', () => {
    test.use({ hasTouch: true });

    /** Toque de verdade pelo CDP: passa pelo gesto do Chromium, inclusive a decisão de rolar. */
    const centro = async (page: Page, i: number) => {
      const b = await page.locator('.block-row').nth(i).boundingBox();
      if (!b) throw new Error(`linha ${i} sem posição`);
      return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    };

    test('13. o dedo segurado abre a folha do bloco; a seleção de grupo é só pelo botão, toque no primeiro e no último', async ({ page }) => {
      await abrirApp(page);
      const cdp = await page.context().newCDPSession(page);
      const toque = (type: 'touchStart' | 'touchMove' | 'touchEnd', p?: { x: number; y: number }) =>
        cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [p] : [] });

      // Segura na linha 0: a folha do Estudo 1 abre no toque longo, e soltar não a fecha nem abre o foco.
      const a = await centro(page, 0);
      await toque('touchStart', a);
      await page.waitForTimeout(600);
      await expect(page.locator('#block-sheet')).toBeVisible();
      await toque('touchEnd');
      await page.waitForTimeout(300);
      await expect(page.locator('#block-sheet')).toBeVisible();
      await expect(page.locator('#focus-overlay')).toBeHidden();
      await expect(page.locator('.block-row.selecting')).toHaveCount(0);
      await expect(page.locator('#bs-time')).toContainText('09:00 – 09:25');
      await page.locator('#bs-close').tap();
      await expect(page.locator('#block-sheet')).toBeHidden();

      // Segura e escorrega o dedo: era scroll — nada abre, nada seleciona.
      const b = await centro(page, 2);
      await toque('touchStart', a);
      await page.waitForTimeout(150);
      for (let s = 1; s <= 6; s++) await toque('touchMove', { x: a.x, y: a.y + ((b.y - a.y) * s) / 6 });
      await page.waitForTimeout(500);
      await toque('touchEnd');
      await expect(page.locator('#block-sheet')).toBeHidden();
      await expect(page.locator('.block-row.selecting')).toHaveCount(0);

      // O grupo é pelo botão: toque no primeiro, toque no último.
      await page.getByRole('button', { name: 'Agrupar' }).tap();
      await expect(page.locator('#group-hint')).toContainText('primeiro bloco');
      await page.locator('.block-row').nth(6).locator('.block-name').tap();
      await expect(page.locator('#group-hint')).toContainText('último bloco');
      await page.locator('.block-row').nth(8).locator('.block-name').tap();
      await expect(page.locator('#group-panel')).toBeVisible();
      await expect(page.locator('#group-summary')).toContainText('10:30 – 11:40');
    });

    test('14. arrastando a alça até a borda de baixo, a página rola sozinha', async ({ page }) => {
      await abrirApp(page);
      await page.getByRole('button', { name: 'Agrupar' }).tap();
      await page.locator('.block-row').nth(0).locator('.block-name').tap();
      await page.locator('.block-row').nth(2).locator('.block-name').tap();
      await page.locator('#grp-save').tap();
      await expect(page.locator('.group-header')).toContainText('0/2');
      const alca = await page.locator('.gb-grip-bottom').boundingBox();
      if (!alca) throw new Error('alça sem posição na tela');
      const cdp = await page.context().newCDPSession(page);
      const a = { x: alca.x + alca.width / 2, y: alca.y + alca.height / 2 };
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [a] });
      const antes = await page.evaluate(() => window.scrollY);
      const h = page.viewportSize()!.height;
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: a.x, y: h - 20 }] });
      await page.waitForTimeout(400);
      expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(antes + 50);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await expect(page.locator('.group-header')).not.toContainText('0/2'); // o trecho cresceu com o arrasto
    });

    test('44. a alça do evento arrasta com o dedo, sem virar seleção de grupo', async ({ page }) => {
      await abrirApp(page);
      const refeicao = page.locator('.block-row.almoco-row');
      await expect(refeicao).toContainText('13:00–14:00');
      await refeicao.scrollIntoViewIfNeeded();

      const cdp = await page.context().newCDPSession(page);
      const toque = (type: 'touchStart' | 'touchMove' | 'touchEnd', p?: { x: number; y: number }) =>
        cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [p] : [] });
      const alca = (await refeicao.locator('.ev-grip').boundingBox())!;
      const alvo = (await page.locator('.block-row', { hasText: '11:45–12:10' }).boundingBox())!;
      const a = { x: alca.x + alca.width / 2, y: alca.y + alca.height / 2 };

      await toque('touchStart', a);
      for (let i = 1; i <= 6; i++) await toque('touchMove', { x: a.x, y: a.y + ((alvo.y + alvo.height / 2 - a.y) * i) / 6 });
      // É arrasto de evento, não seleção de trecho: nada de linha selecionada.
      await expect(page.locator('#drag-ghost')).toBeVisible();
      await expect(page.locator('.block-row.selecting')).toHaveCount(0);
      const horario = (await page.locator('#drag-ghost .dg-time').textContent())!.replace(/\s/g, '');
      await toque('touchEnd');

      await expect(page.locator('#event-move-scope')).toBeVisible();
      await page.locator('#event-move-day').click();
      await expect(page.locator('.block-row.almoco-row')).toContainText(horario);
    });

    test('18. a alça da caixa responde ao dedo', async ({ page }) => {
      await abrirApp(page);
      const linhas = page.locator('.block-row');
      await page.getByRole('button', { name: 'Agrupar' }).tap();
      await linhas.nth(0).locator('.block-name').tap();
      await linhas.nth(2).locator('.block-name').tap();
      await page.locator('#grp-save').tap();
      await expect(page.locator('.group-header')).toContainText('0/2');

      const cdp = await page.context().newCDPSession(page);
      const alca = await page.locator('.gb-grip-bottom').boundingBox();
      if (!alca) throw new Error('alça sem posição');
      const a = { x: alca.x + alca.width / 2, y: alca.y + alca.height / 2 };
      const alvo = await centro(page, 4);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [a] });
      for (let s = 1; s <= 6; s++) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: a.x, y: a.y + ((alvo.y - a.y) * s) / 6 }] });
      }
      await expect(page.locator('.block-row.selecting')).toHaveCount(5);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await expect(page.locator('.group-header')).toContainText('0/3');
    });
  });

  // "■ Parar por aqui" (2026-09-13): até então sair no meio de um bloco não rendia nada —
  // o bloco ficava inteiro no plano, sem check, e os minutos estudados sumiam.
  test('54. parar por aqui: o bloco entra com os minutos que passaram, e o dia acaba ali', async ({ page }) => {
    await abrirApp(page, '10:12');
    await page.locator('#tour-skip').click();
    await page.locator('.block-row', { hasText: '10:00–10:25' }).locator('.block-name').click();
    await expect(page.locator('#focus-overlay')).toBeVisible();

    // Pausar e Parar têm o mesmo peso: nenhum é "o certo".
    await expect(page.locator('#focus-pause')).toBeVisible();
    await page.locator('#focus-stop').click();
    await expect(page.locator('#stop-here-confirm')).toBeVisible();
    await expect(page.locator('#stop-here-count')).toContainText('12 min');
    await expect(page.locator('#stop-here-count')).toContainText('+24 XP'); // 12 min × 2

    await page.locator('#stop-here-btn').click();
    await expect(page.locator('#focus-overlay')).toBeHidden();

    // O bloco vira o parcial, e o resto do dia some: não aconteceu.
    await expect(page.locator('.block-row', { hasText: '10:00–10:12' })).toBeVisible();
    await expect(page.locator('.block-row', { hasText: '10:30–10:55' })).toHaveCount(0);
    // E o que já tinha acontecido continua lá, intacto.
    await expect(page.locator('.block-row', { hasText: '09:00–09:25' })).toBeVisible();

    // O parcial vale os 12 minutos, não os 25 do plano — e já sai creditado, sem ninguém
    // marcar nada: a folha acabou de prometer "+24 XP" (2026-09-14).
    await expect(page.locator('.block-row', { hasText: '10:00–10:12' }).locator('.check')).toHaveClass(/checked/);
    await expect(page.locator('#today-xp-val')).toContainText('+24 XP');

    // "Voltar ao padrão" devolve o resto do dia e NÃO cura o bloco parcial.
    await page.locator('#day-windows-btn').click();
    await page.locator('#day-windows-restore').click();
    await expect(page.locator('.block-row', { hasText: '10:00–10:12' })).toBeVisible();
    await expect(page.locator('#today-xp-val')).toContainText('+24 XP');
  });

  // O modo AO VIVO (2026-09-13): o dia começa quando você aperta Começar, e um pomodoro
  // emenda no outro. Nada é montado antes.
  test('55. modo ao vivo: o dia nasce vazio, Começar abre a corrida e a emenda cresce sozinha', async ({ page }) => {
    await abrirApp(page, '09:12');
    await page.locator('#tour-skip').click();
    // Dia de rotina: o plano vem montado.
    await expect(page.locator('.block-row').first()).toBeVisible();

    await page.locator('#day-windows-btn').click();
    await page.locator('#day-mode-live').click();
    await page.locator('#day-windows-save').click(); // o chip só escolhe; quem troca o modo é o Salvar

    // O dia ao vivo nasce SEM plano — e não pode dizer "Dia livre", que é folga.
    // Mas os compromissos ficam: a refeição das 13h existe mesmo sem plano nenhum, e
    // some-los até o primeiro Começar fazia o compromisso piscar na tela (pendência 11).
    await expect(page.locator('.empty-day')).toHaveCount(0);
    await expect(page.locator('.block-row')).toHaveCount(1);
    await expect(page.locator('.block-row', { hasText: 'Almoço' })).toContainText('13:00–14:00');
    await expect(page.locator('.block-row', { hasText: 'Estudo' })).toHaveCount(0);
    await expect(page.locator('#live-start')).toBeVisible();
    await expect(page.locator('#day-windows-btn')).toContainText('Ao vivo');
    await expect(page.locator('#live-rhythm')).toHaveText('25 min'); // o selo: só a duração, sem a palavra
    // O dia NÃO começou: o convite é "Começar", e o kicker não conta pomodoro nenhum.
    // A refeição das 13h existe aqui (é compromisso, não corrida) e já fez o cartão
    // dizer "▶ Voltar · 0 pomodoros" quando a régua era "tem bloco" em vez de "tem estudo".
    await expect(page.locator('#live-start-btn')).toContainText('Começar');
    await expect(page.locator('#live-tally')).toHaveCount(0); // nada rolou: à esquerda só o ritmo
    // E sem "Encerrar o dia": num dia ao vivo ele só existe depois de um estudo feito.
    await expect(page.locator('.finish-day-btn')).toHaveCount(0);

    // Começar abre a corrida: um bloco só, do minuto de agora até o fim do pomodoro.
    // (a lista continua no DOM, atrás do overlay)
    await page.locator('#live-start-btn').click();
    await expect(page.locator('#focus-overlay')).toBeVisible();
    await expect(page.locator('#focus-block-name')).toContainText('Estudo 1');
    await expect(page.locator('.block-row', { hasText: '09:12–09:37' })).toHaveCount(1);
    // E nada de estudo além dele: o resto do dia não aconteceu. A refeição continua no
    // mesmo lugar em que já estava antes de começar — ela não pisca.
    await expect(page.locator('.block-row')).toHaveCount(2);
    await expect(page.locator('.block-row', { hasText: 'Almoço' })).toContainText('13:00–14:00');
    // Rodando ainda não é feito: o Encerrar continua escondido (a lista está no DOM atrás do foco).
    await expect(page.locator('.finish-day-btn')).toHaveCount(0);
  });

  test('55b. voltar pra rotina devolve o resto do dia, e a corrida fica', async ({ page }) => {
    await abrirApp(page, '09:12');
    await page.locator('#tour-skip').click();
    await page.locator('#day-windows-btn').click();
    await page.locator('#day-mode-live').click();
    await page.locator('#day-windows-save').click(); // o chip só escolhe; quem troca o modo é o Salvar
    // O tour do modo ao vivo acende (área própria) e o balão, ancorado na faixa, cobre a
    // barra do dia — como um dia que não começou é onde ele nasce, ele volta depois da
    // parada no primeiro minuto (que desfaz a corrida). Pula, como os outros testes do modo.
    await page.locator('#tour-skip').click();
    await page.locator('#live-start-btn').click();
    await expect(page.locator('#focus-overlay')).toBeVisible();

    // Para no meio: o bloco entra com os minutos que passaram (aqui, o primeiro minuto).
    await page.locator('#focus-stop').click();
    await page.locator('#stop-here-btn').click();
    await expect(page.locator('#focus-overlay')).toBeHidden();

    await page.locator('#day-windows-btn').click();
    await page.locator('#day-mode-rotina').click();
    await page.locator('#day-windows-save').click(); // o chip só escolhe; quem troca o modo é o Salvar
    // O dia volta a ter plano, e o começo continua sendo o da corrida.
    await expect(page.locator('#day-windows-btn')).not.toContainText('Ao vivo');
    expect(await page.locator('.block-row').count()).toBeGreaterThan(1);
  });

  test('56. o tour do modo ao vivo é área própria, e o do Plano não aparece lá', async ({ page }) => {
    await abrirApp(page, '09:12');
    await page.locator('#tour-skip').click(); // pula o tour do Plano
    await expect(page.locator('#tour-balloon')).toBeHidden();

    await page.locator('#day-windows-btn').click();
    await page.locator('#day-mode-live').click();
    await page.locator('#day-windows-save').click(); // o chip só escolhe; quem troca o modo é o Salvar

    // O tour do ao vivo acende sozinho, porque é OUTRA área — se fosse balão empilhado no
    // Plano, ele nasceria invisível pra quem já pulou aquele.
    const balao = page.locator('#tour-balloon');
    await expect(balao).toBeVisible();
    await expect(balao).toContainText('Aqui o dia começa quando você começa');
    await page.locator('#tour-next').click();
    await expect(balao).toContainText('A lista é o que já aconteceu');
    await page.locator('#tour-next').click(); // "Entendi" no último
    await expect(balao).toBeHidden();

    // Visto uma vez, não volta.
    await page.locator('#tab-perfil').click();
    await page.locator('#tab-plano').click();
    await expect(balao).toBeHidden();
  });

  test('57. o padrão do modo vale de hoje em diante, e não reescreve o passado', async ({ page }) => {
    await abrirApp(page, '09:12');
    await page.locator('#tour-skip').click();
    // Ontem tem plano (é o dia 01 da semana; o app abre na segunda).
    await page.locator('#fab-config').click();
    await page.locator('#settings-panel').locator('.settings-tab[data-tab="day"]').click();
    await page.locator('#cfg-day-mode-live').click();
    await page.locator('#settings-panel').getByRole('button', { name: '← Voltar' }).click();

    // Hoje passou a ser ao vivo — o cartão Começar ocupa a tela, e o Encerrar espera um estudo feito.
    await expect(page.locator('#live-start')).toBeVisible();
    await expect(page.locator('#day-windows-btn')).toContainText('Ao vivo');
    await expect(page.locator('.finish-day-btn')).toHaveCount(0);
    // O tour do modo acende junto (é área nova); pula, senão ele cobre as abas dos dias.
    await page.locator('#tour-skip').click();
    await expect(page.locator('#tour-balloon')).toBeHidden();

    // E o dia ANTERIOR continua com o plano da rotina: o histórico não se mexe.
    await page.locator('#day-tabs button').first().click();
    await expect(page.locator('#live-start')).toHaveCount(0);
    expect(await page.locator('.block-row').count()).toBeGreaterThan(1);
  });
  // PENDENCIAS "a meia-noite": com o app aberto atravessando a meia-noite, `uiWeek`/`uiDay`
  // ficavam onde o boot os deixou. A tela continuava em ONTEM e, como "🕘 Janelas
  // do dia" e "✓ Encerrar o dia" só existem no dia de hoje, os dois sumiam sem
  // uma palavra. O gatilho aqui é o `pageshow` — o mesmo que o app já escuta pra
  // quando a aba volta do bfcache ou o celular é destravado.
  test('58. a meia-noite com o app aberto: a tela segue o dia, e o "Encerrar o dia" não some', async ({ page }) => {
    const erros = vigiarErros(page);
    await abrirApp(page, '23:58');
    await page.locator('#tour-skip').click();
    await expect(page.locator('#today-label')).toContainText('quarta-feira');
    await expect(page.locator('.day-tab.active')).toContainText('Qua');
    await expect(page.locator('.finish-day-btn')).toBeVisible();

    // Passa da meia-noite com a aba aberta e a página volta a ficar visível.
    await page.clock.setFixedTime(new Date('2026-09-03T00:05:00'));
    await page.evaluate(() => window.dispatchEvent(new Event('pageshow')));

    await expect(page.locator('.day-tab.active')).toContainText('Qui');
    await expect(page.locator('#today-label')).toContainText('quinta-feira');
    // O que sumia: os dois botões que só existem no dia de hoje.
    await expect(page.locator('.finish-day-btn')).toBeVisible();
    await expect(page.locator('#day-windows-btn')).toBeVisible();
    expect(erros).toEqual([]);
  });

  // PENDENCIAS "qual aba é hoje" (a metade que sobrou da meia-noite): as abas dos dias diziam qual está
  // SELECIONADA, nunca qual é HOJE. Quem clicava numa aba antiga e esquecia via um
  // plano que parecia o de hoje — sem "🕘 Janelas do dia", sem "✓ Encerrar o dia" e
  // sem nada explicando a ausência. Agora a aba de hoje tem marca (dentro da semana
  // visível) e, quando o dia visível não é hoje, uma linha diz isso e oferece a volta
  // (que é a única metade que funciona também em OUTRA semana, onde aba de hoje não há).
  test('63. a aba de hoje tem marca, e quem está olhando outro dia tem o caminho de volta', async ({ page }) => {
    const erros = vigiarErros(page);
    await abrirApp(page);
    await page.locator('#tour-skip').click();
    await expect(page.locator('#tour-balloon')).toBeHidden();

    // Em hoje: a marca está na mesma aba que está selecionada, e a linha não existe.
    await expect(page.locator('.day-tab.today')).toContainText('Qua');
    await expect(page.locator('.day-tab.today')).toHaveClass(/active/);
    await expect(page.locator('#other-day')).toHaveCount(0);

    // Outro dia da mesma semana: a linha aparece com o dia que está na tela, e a
    // marca de hoje continua na quarta — agora sem o preenchimento da selecionada.
    await page.locator('.day-tab', { hasText: 'Sex' }).click();
    await expect(page.locator('#other-day')).toContainText('Sex');
    await expect(page.locator('.day-tab.today')).toContainText('Qua');
    await expect(page.locator('.day-tab.today')).not.toHaveClass(/active/);

    // A volta, que antes não existia em lugar nenhum.
    await page.locator('#other-day-go').click();
    await expect(page.locator('#other-day')).toHaveCount(0);
    await expect(page.locator('.day-tab.active')).toContainText('Qua');

    // Em OUTRA semana nenhuma aba é hoje — e é exatamente aí que só a linha resolve.
    const semanas = page.locator('#week-select option');
    if (await semanas.count() > 1) {
      const outra = await semanas.nth(1).getAttribute('value');
      await page.locator('#week-select').selectOption(outra!);
      await expect(page.locator('.day-tab.today')).toHaveCount(0);
      await expect(page.locator('#other-day')).toBeVisible();
      await page.locator('#other-day-go').click();
      await expect(page.locator('.day-tab.today')).toHaveClass(/active/);
    }
    expect(erros).toEqual([]);
  });

  // Era "a porta do ritmo centra a seção no scroll": o modal do dia levava até o ritmo das
  // Configurações. Desde 2026-10-01 o ritmo se edita no próprio modal e a porta NÃO existe
  // (o Tomi desistiu dela: são duas coisas diferentes, em dois lugares diferentes). O que
  // sobra aqui é cobrar que ela não volte, e a porta do calendário, que não tinha outro teste.
  test('60b. o modal do dia não tem porta pro ritmo da rotina, e a porta do calendário continua indo pro lugar dela', async ({ page }) => {
    const erros = vigiarErros(page);
    await abrirApp(page);
    await page.locator('#tour-skip').click();
    await expect(page.locator('#tour-balloon')).toBeHidden();

    // O bloco do ritmo mostra o ritmo em vigor NESTE dia, em três campos (ver o 75), e nada ali leva às Configurações.
    await page.locator('#day-windows-btn').click();
    await expect(page.locator('#day-windows-rhythm')).toContainText('Ritmo do pomodoro');
    await expect(page.locator('#day-windows-rhythm .dw-rt')).toHaveText([/min de estudo/, /min de pausa/, /min de pausa longa/]);
    await expect(page.locator('#day-rhythm-pomo')).toHaveValue('25');
    await expect(page.locator('#day-rhythm-short')).toHaveValue('5');
    await expect(page.locator('#day-rhythm-long')).toHaveValue('20');
    await expect(page.locator('#day-windows-rhythm-btn')).toHaveCount(0);
    await expect(page.locator('#day-windows-rhythm button')).toHaveCount(0);
    await page.locator('#day-windows-panel .panel-close').click();
    await expect(page.locator('#day-windows-panel')).not.toHaveClass(/open/);

    // A porta do calendário continua indo pro lugar dela — o alvo do scroll virou
    // uma variável, e era exatamente o que podia quebrar em silêncio (ela não tinha teste).
    await page.locator('#add-event-btn').click();
    await page.locator('#ev-import').click();
    await expect(page.locator('#event-panel')).toBeHidden();
    await expect(page.locator('.settings-tab.active')).toContainText('Rotina');
    await expect(page.locator('#ics-import-btn')).toBeInViewport();
    expect(erros).toEqual([]);
  });

  // PENDENCIAS "a Semana no celular": ela existia só acima de 1100px. O Tomi escolheu a
  // direção C dos cinco esboços — um cartão por dia numa faixa que desliza, com o dia
  // condensado em texto (uma linha por ciclo, uma por compromisso). As abas dos dias,
  // que somiam no modo Semana, ficam: são elas que pilotam a faixa, nos dois sentidos.
  test('62. a Semana no celular: cartões que deslizam, e a aba do dia anda junto', async ({ page }) => {
    const erros = vigiarErros(page);
    await abrirApp(page);
    await page.locator('#tour-skip').click();
    await expect(page.locator('#tour-balloon')).toBeHidden();

    // O toggle agora existe nesta largura (antes era montado só no laptop).
    await page.locator('#view-week').click();
    await expect(page.locator('#week-cards')).toBeVisible();
    await expect(page.locator('.wk-card')).toHaveCount(7);
    // A lista do Dia sai de cena; as abas dos dias ficam.
    await expect(page.locator('.block-row')).toHaveCount(0);
    await expect(page.locator('#day-tabs')).toBeVisible();

    // O cartão de hoje: o dia condensado, sem rolar por dentro. Um dia padrão são os
    // quatro ciclos e a refeição — a pausa longa não ganha linha de propósito.
    const hoje = page.locator('.wk-card.today');
    await expect(hoje).toContainText('hoje');
    await expect(hoje).toContainText('no plano');
    await expect(hoje.locator('.wk-line')).toHaveCount(5);
    await expect(hoje.locator('.wk-line').first()).toContainText('Ciclo 1');
    await expect(hoje.locator('.wk-line.evento')).toContainText('Almoço');

    // Tocar numa aba centra o cartão daquele dia (a régua é a do snap, não um offset).
    await page.locator('.day-tab', { hasText: 'Qui' }).click();
    const centrado = await page.evaluate(() => {
      const s = document.querySelector('#week-cards')!.getBoundingClientRect();
      const c = document.querySelector('#week-cards')!.children[3].getBoundingClientRect();
      return Math.abs(c.left + c.width / 2 - (s.left + s.width / 2));
    });
    expect(centrado, 'o cartão de quinta não ficou no meio da faixa').toBeLessThan(20);

    // ...e deslizar muda a aba.
    await page.evaluate(() => {
      const s = document.querySelector('#week-cards')!;
      const c = s.children[4] as HTMLElement;
      s.scrollTo({ left: c.offsetLeft - (s as HTMLElement).offsetLeft, behavior: 'auto' });
      s.dispatchEvent(new Event('scroll'));
    });
    await expect(page.locator('.day-tab.active')).toContainText('Sex');

    // "Abrir o dia" volta pro Dia, naquele dia.
    await page.locator('.wk-card').nth(4).locator('.wk-open').click();
    await expect(page.locator('#week-cards')).toHaveCount(0);
    await expect(page.locator('.day-tab.active')).toContainText('Sex');
    await expect(page.locator('.block-row').first()).toBeVisible();
    expect(erros).toEqual([]);
  });

  // O tutorial das Configurações (2026-09-14): um cartão no rodapé da própria página,
  // porque nenhum balão do tour renderiza lá (z-80 contra os z-200 da .settings-page).
  // Ele troca de aba sozinho e acende a seção de que está falando.
  // A corrida de setup (2026-09-14): terminar o onboarding abre as Configurações com os
  // seis cartões e SEM "Pular". A trava mora na corrida, não na tela — por isso o mesmo
  // tutorial, aberto por qualquer outra porta, continua tendo saída.
  test('59. o tutorial das Configurações é obrigatório uma vez, e depois tem saída', async ({ page }) => {
    const erros = vigiarErros(page);
    await abrirApp(page, '09:12', false); // sem atravessar a corrida: é ela que este teste mede

    // Ela abre sozinha, no fim do onboarding — ninguém pediu as Configurações.
    await expect(page.locator('#settings-panel')).toHaveClass(/open/);
    await expect(page.locator('#settings-tour')).toBeVisible();
    await expect(page.locator('#settings-tour-count')).toHaveText('1/6');
    // Sem "Pular", e sem "← Voltar": com qualquer um dos dois a trava não travaria.
    await expect(page.locator('#settings-tour-skip')).toHaveCount(0);
    await expect(page.locator('#settings-panel .st-back')).toHaveCount(0);
    await expect(page.locator('#settings-tour-once')).toBeVisible();

    // Passo 1 mora na "Estrutura do dia": a aba troca sozinha e a seção acende.
    await expect(page.locator('#settings-panel .settings-tab[data-tab="day"]')).toHaveClass(/active/);
    await expect(page.locator('#st-sec-windows')).toHaveClass(/st-section-lit/);
    await page.locator('#settings-tour-next').click();
    await expect(page.locator('#st-sec-rhythm')).toHaveClass(/st-section-lit/);
    await expect(page.locator('#st-sec-windows')).not.toHaveClass(/st-section-lit/);

    // Até o passo 5, que vive na OUTRA aba — ela troca sozinha.
    for (let i = 0; i < 3; i++) await page.locator('#settings-tour-next').click();
    await expect(page.locator('#settings-tour-count')).toHaveText('5/6');
    await expect(page.locator('#settings-panel .settings-tab[data-tab="day"]')).toHaveClass(/active/);
    await expect(page.locator('#st-sec-goal')).toHaveClass(/st-section-lit/);

    // O último "Entendi" acaba a corrida E devolve a pessoa pro Plano dela.
    await page.locator('#settings-tour-next').click();
    await expect(page.locator('#settings-tour-next')).toHaveText('Entendi');
    await page.locator('#settings-tour-next').click();
    await expect(page.locator('#settings-tour')).toHaveCount(0);
    await expect(page.locator('#settings-panel')).not.toHaveClass(/open/);
    await expect(page.locator('#blocks-list')).toBeVisible();

    // E não volta: abrir as Configurações de novo não traz cartão nenhum.
    await page.locator('#tour-skip').click(); // o tour do Plano, que estava esperando
    await page.locator('#fab-config').click();
    await expect(page.locator('#settings-tour')).toHaveCount(0);
    await expect(page.locator('#settings-panel .st-back')).toBeVisible();
    expect(erros).toEqual([]);
  });

  // A trava não pode pertencer à TELA: quem manda ver o tour de novo por curiosidade
  // não pode ficar preso em seis cartões sem saída. É o mesmo tutorial, com Pular.
  test('59b. pela porta lateral o mesmo tutorial tem "Pular" e "← Voltar"', async ({ page }) => {
    await abrirApp(page, '09:12'); // atravessa a corrida obrigatória normalmente
    await page.locator('#tour-skip').click();

    // "Ver o tour de novo" zera o `tutorialSeen` inteiro — inclusive o das Configurações.
    await page.locator('#fab-config').click();
    await page.locator('#settings-panel').getByRole('button', { name: 'Conta e dados' }).click();
    await page.locator('#tour-restart').click();
    await page.locator('#tour-skip').click(); // o balão do Plano volta junto

    await page.locator('#fab-config').click();
    await expect(page.locator('#settings-tour')).toBeVisible();
    // Desta vez COM saída — as duas.
    await expect(page.locator('#settings-tour-skip')).toBeVisible();
    await expect(page.locator('#settings-panel .st-back')).toBeVisible();
    await expect(page.locator('#settings-tour-once')).toHaveCount(0);
    await page.locator('#settings-tour-skip').click();
    await expect(page.locator('#settings-tour')).toHaveCount(0);
    await expect(page.locator('#settings-panel')).toHaveClass(/open/); // pular não fecha a página
  });

  // (O 60 era a porta do modal do dia pro ritmo das Configurações. Ela saiu em 2026-10-01 — ver o 60b e o 75.)

  // Item 6 da revisão de 2026-09-14: com o hardcore ligado, "▶ Começar" gravava a corrida
  // ANTES do consentimento, e "Cancelar" deixava um bloco fantasma no plano (sem timer,
  // sem check) — e o cartão contava mais um pomodoro. Agora o consentimento mostra uma
  // prévia, e a corrida só é gravada ao confirmar.
  test('64. modo ao vivo com hardcore: cancelar o consentimento não deixa bloco nenhum no plano', async ({ page }) => {
    const erros = vigiarErros(page);
    await abrirApp(page, '09:12');
    await page.locator('#tour-skip').click();
    await page.locator('#fab-config').click();
    await page.locator('#settings-panel').getByRole('button', { name: 'Foco', exact: true }).click();
    await page.locator('.st-switch', { has: page.locator('#cfg-hardcore') }).click(); // o input do switch é invisível: clica no trilho
    await expect(page.locator('#cfg-hardcore')).toBeChecked();
    await page.locator('#settings-panel .save-btn', { hasText: 'Salvar' }).click(); // salvar fecha a página
    await expect(page.locator('#settings-panel')).not.toHaveClass(/open/);
    await page.locator('#day-windows-btn').click();
    await page.locator('#day-mode-live').click();
    await page.locator('#day-windows-save').click(); // o chip só escolhe; quem troca o modo é o Salvar
    await page.locator('#tour-skip').click(); // o tour do modo ao vivo

    await page.locator('#live-start-btn').click();
    await expect(page.locator('#hardcore-start-confirm')).toBeVisible();
    await expect(page.locator('#hardcore-start-block')).toContainText('Estudo 1');
    await page.locator('#hardcore-start-confirm').getByRole('button', { name: 'Cancelar' }).click();
    await expect(page.locator('#hardcore-start-confirm')).toBeHidden();

    // Nada foi gravado: sem estudo na lista, o cartão continua dizendo "Começar", e o
    // kicker é o de um dia que não começou.
    await expect(page.locator('.block-row', { hasText: 'Estudo' })).toHaveCount(0);
    await expect(page.locator('#live-start-btn')).toContainText('Começar');
    await expect(page.locator('#live-tally')).toHaveCount(0);
    await expect(page.locator('#focus-overlay')).toBeHidden();

    // E confirmar grava exatamente o que a prévia mostrou.
    await page.locator('#live-start-btn').click();
    await page.locator('#hardcore-start-btn').click();
    await expect(page.locator('#focus-overlay')).toBeVisible();
    await expect(page.locator('#focus-block-name')).toContainText('Estudo 1');
    await expect(page.locator('.block-row', { hasText: '09:12–09:37' })).toHaveCount(1);
    expect(erros).toEqual([]);
  });
  // Item 7 da revisão de 2026-09-14: o ✕ da barra num dia ao vivo deixava o bloco INTEIRO no
  // plano, sem check (a janela da corrida já tinha sido esticada até o fim dele) — o oposto do
  // "Parar por aqui". Agora o ✕ ali é o mesmo corte: o bloco entra com os minutos que passaram,
  // marcado, e a faixa diz quando parou.
  test('65. o ✕ da barra num dia ao vivo corta em agora, como o "Parar por aqui"', async ({ page }) => {
    const erros = vigiarErros(page);
    await abrirApp(page, '09:12');
    await page.locator('#tour-skip').click();
    await page.locator('#day-windows-btn').click();
    await page.locator('#day-mode-live').click();
    await page.locator('#day-windows-save').click(); // o chip só escolhe; quem troca o modo é o Salvar
    await page.locator('#tour-skip').click(); // o tour do modo ao vivo
    await page.locator('#live-start-btn').click();
    await expect(page.locator('#focus-overlay')).toBeVisible();

    // Oito minutos depois, pausa e sai do foco: a barra aparece, pausada.
    await page.clock.setFixedTime(new Date('2026-09-02T09:20:00'));
    await page.locator('#focus-pause').click();
    await page.getByRole('button', { name: /Sair do foco/ }).click();
    await expect(page.locator('#focus-overlay')).toBeHidden();
    await expect(page.locator('#timer-stop')).toHaveText('■ Parar');

    await page.locator('#timer-stop').click();
    // O bloco ficou com os minutos vividos, marcado — não com os 25 do pomodoro.
    await expect(page.locator('.block-row', { hasText: '09:12–09:37' })).toHaveCount(0);
    const parcial = page.locator('.block-row', { hasText: '09:12–09:2' });
    await expect(parcial).toHaveCount(1);
    await expect(parcial.locator('.check')).toHaveAttribute('aria-checked', 'true');
    // E a faixa volta, dizendo o que já rolou — o QUANTO, nunca o QUANDO. A hora da parada já é
    // o fim do último bloco da lista, logo acima; o Tomi pediu pra tirá-la do placar em 2026-09-13
    // e ela voltou de carona duas vezes (b976416 como título, depois herdada pelo esboço 1b). Esta
    // asserção NEGATIVA existe pra travar a decisão, não só pra deixar de contradizê-la.
    await expect(page.locator('#live-tally')).toContainText('1 pomodoro');
    await expect(page.locator('#live-tally')).not.toContainText('parou às');
    await expect(page.locator('#live-start-btn')).toContainText('Voltar');
    // Com um estudo feito, o "Encerrar o dia" passa a existir.
    await expect(page.locator('.finish-day-btn')).toBeVisible();
    expect(erros).toEqual([]);
  });

  // O único controle de volume morava na barra do timer — e desde que o foco fica aberto
  // enquanto o relógio corre (2026-09-12), a barra só aparece pausada: quem queria baixar o som
  // não achava onde, e achou que os sons tinham sido desligados (pedido do Tomi, 2026-09-15).
  test('66. sons e notificações: o volume tem casa nas Configurações, toca na hora, e sobrevive ao reload', async ({ page }) => {
    // Um espião no Web Audio ANTES do app carregar: conta os osciladores (um som = várias
    // notas) e registra em que estado cada contexto nasceu — `suspended` é o silêncio calado
    // que o `primeAudio` existe pra evitar.
    await page.addInitScript(() => {
      type Espia = { ctxs: number; osc: number; states: string[] };
      const w = window as unknown as { __spAudio: Espia };
      w.__spAudio = { ctxs: 0, osc: 0, states: [] };
      const Original = window.AudioContext;
      window.AudioContext = class extends Original {
        constructor(opts?: AudioContextOptions) {
          super(opts);
          w.__spAudio.ctxs++;
          w.__spAudio.states.push(this.state);
        }
        override createOscillator(): OscillatorNode {
          w.__spAudio.osc++;
          return super.createOscillator();
        }
      };
    });
    const audio = () => page.evaluate(() => (window as unknown as { __spAudio: { ctxs: number; osc: number; states: string[] } }).__spAudio);
    const gravado = () => page.evaluate(() => JSON.parse(localStorage.getItem('sp-audio') ?? 'null'));
    await abrirApp(page, '10:10');
    await page.locator('#tour-skip').click();

    await page.getByRole('button', { name: 'Configurações' }).click();
    await page.locator('#settings-panel .settings-tab[data-tab="ambient"]').click();
    const secao = page.locator('#st-sec-sound');
    await secao.scrollIntoViewIfNeeded();
    await expect(secao).toBeVisible();
    await expect(page.locator('#sound-volume')).toHaveValue('0.7');
    await expect(page.locator('#sound-volume-val')).toHaveText('70%');

    // "▶ Ouvir" toca o "deu certo" (quatro notas), num contexto criado no clique: rodando, não suspenso.
    await page.locator('#sound-test').click();
    await expect.poll(async () => (await audio()).osc).toBe(4);
    expect((await audio()).states).toEqual(['running']);

    // Oito passos pra baixo no slider: 30%. Cada tecla solta toca um check (duas notas), pra ouvir o volume novo.
    await page.locator('#sound-volume').focus();
    for (let i = 0; i < 8; i++) await page.keyboard.press('ArrowLeft');
    await expect(page.locator('#sound-volume')).toHaveValue('0.3');
    await expect(page.locator('#sound-volume-val')).toHaveText('30%');
    await expect.poll(async () => (await audio()).osc).toBe(4 + 8 * 2);
    // Gravado NESTE dispositivo, não no documento.
    expect(await gravado()).toEqual({ volume: 0.3, muted: false });

    // Desligado: "Ouvir" não toca nada, o slider apaga, e o mudo também fica gravado.
    await page.locator('.st-switch', { has: page.locator('#cfg-sound') }).click(); // o input do switch é invisível: clica no trilho
    await expect(page.locator('#cfg-sound')).not.toBeChecked();
    await expect(page.locator('#sound-volume')).toBeDisabled();
    const antes = (await audio()).osc;
    await page.locator('#sound-test').click();
    await expect.poll(() => gravado()).toEqual({ volume: 0.3, muted: true });
    expect((await audio()).osc).toBe(antes);
    await page.locator('.st-switch', { has: page.locator('#cfg-sound') }).click();
    await expect(page.locator('#cfg-sound')).toBeChecked();

    // A notificação do navegador: o status é dito com todas as letras.
    await expect(page.locator('#notif-perm-status')).toHaveAttribute('data-status', /^(default|denied|granted)$/);

    // Sobrevive ao reload — e a barra do timer lê o MESMO valor: dois controles, uma preferência.
    await expect(page.locator('#save-indicator')).toContainText('Modo teste');
    await page.reload();
    await expect(page.locator('#app')).toBeVisible();
    await page.locator('.block-row', { hasText: '10:00–10:25' }).locator('.block-name').click();
    await expect(page.locator('#focus-overlay')).toBeVisible();
    await page.locator('.focus-exit').click(); // a barra aparece com o relógio correndo: sair não pede pausa (2026-11-03)
    await expect(page.locator('#timer-bar')).toContainText('Em andamento');
    await expect(page.locator('#vol-slider')).toHaveValue('0.3');
    await page.getByRole('button', { name: 'Configurações' }).click();
    await page.locator('#settings-panel .settings-tab[data-tab="ambient"]').click();
    await expect(page.locator('#sound-volume')).toHaveValue('0.3');
    expect(erros).toEqual([]);
  });

  test('67. o ciclo que já passou recolhe num toque no divisor; o de agora e o que vem, não', async ({ page }) => {
    const erros = vigiarErros(page);
    await abrirApp(page, '12:00');
    await page.locator('#tour-skip').click(); // o balão do tour cobre a barra do dia de propósito
    await expect(page.locator('#tour-balloon')).toBeHidden();
    // Ao meio-dia o ciclo 1 (09:00–11:15, pausa longa inclusive) já passou; o ciclo 2 está acontecendo.
    const c1 = page.locator('.cycle-divider').nth(0);
    const c2 = page.locator('.cycle-divider').nth(1);
    await expect(c1).toHaveClass(/collapsible/);
    await expect(c1).toHaveAttribute('aria-expanded', 'true');
    await expect(c2).toHaveClass(/now-cycle/);
    await expect(c2).not.toHaveClass(/collapsible/);
    await expect(page.locator('.block-row').first()).toContainText('09:00–09:25');

    // Um toque recolhe: as linhas somem e o divisor diz o que ficou lá dentro.
    await c1.click();
    await expect(c1).toHaveClass(/collapsed/);
    await expect(c1).toHaveAttribute('aria-expanded', 'false');
    await expect(c1).toContainText('Ciclo 1 · 0/4');
    await expect(page.locator('.block-row', { hasText: '09:00–09:25' })).toHaveCount(0);
    await expect(page.locator('.block-row').first()).toContainText('10:55–11:15'); // a pausa longa já abre o ciclo 2

    // Trocar de aba e voltar não desdobra. Ontem todo ciclo já passou e todos recolhem — cada dia com o seu.
    await page.locator('#tab-perfil').click();
    await page.locator('#tab-plano').click();
    await expect(c1).toHaveClass(/collapsed/);
    await page.locator('.day-tab', { hasText: 'Ter' }).click();
    await expect(page.locator('.cycle-divider').first()).toHaveClass(/collapsible/);
    await expect(page.locator('.cycle-divider').last()).toHaveClass(/collapsible/);
    await expect(page.locator('.cycle-divider').first()).not.toHaveClass(/collapsed/);
    await page.locator('.day-tab', { hasText: 'Qua' }).click();
    await expect(c1).toHaveClass(/collapsed/);

    // Pelo teclado também — e o segundo toque desdobra.
    await c1.focus();
    await page.keyboard.press('Enter');
    await expect(c1).not.toHaveClass(/collapsed/);
    await expect(page.locator('.block-row').first()).toContainText('09:00–09:25');
    expect(erros).toEqual([]);
  });

  test('68. mudar o ritmo com um bloco de hoje já marcado vale só de amanhã — o passado não se mexe', async ({ page }) => {
    const erros = vigiarErros(page);
    await abrirApp(page, '10:30');
    await page.locator('#tour-skip').click();
    await expect(page.locator('#tour-balloon')).toBeHidden();
    const primeiro = page.locator('.block-row').first();
    await expect(primeiro).toContainText('09:00–09:25');
    await primeiro.locator('.check').click();
    await expect(primeiro.locator('.check')).toHaveClass(/checked/);

    await page.getByRole('button', { name: 'Configurações' }).click();
    await page.locator('#settings-panel .settings-tab[data-tab="day"]').click();
    await page.locator('#edit-default-rhythm').click();
    await page.locator('#cfg-pomo').fill('50');
    await page.locator('#apply-rhythm').click();
    await page.locator('#settings-panel').getByRole('button', { name: 'Salvar' }).click();
    await expect(page.locator('#settings-panel')).toBeHidden();
    await expect(page.locator('#toast')).toContainText('Vale a partir de amanhã');
    await expect(page.locator('#toast')).toContainText('Estrutura do dia'); // e diz onde se muda o ritmo de HOJE

    // Hoje continua como estava, com o check no lugar. Amanhã já nasce com o pomodoro novo.
    await expect(page.locator('.block-row').first()).toContainText('09:00–09:25');
    await expect(page.locator('.block-row').first().locator('.check')).toHaveClass(/checked/);
    await page.locator('.day-tab', { hasText: 'Qui' }).click();
    await expect(page.locator('.block-row').first()).toContainText('09:00–09:50');
    // E o "Janelas do dia" de hoje mostra o ritmo que vale HOJE, não o da config.
    await page.locator('.day-tab', { hasText: 'Qua' }).click();
    await page.locator('#day-windows-btn').click();
    await expect(page.locator('#day-rhythm-pomo')).toHaveValue('25');

    // Sobrevive ao reload: a história vai no documento. (O save tem 800 ms de debounce: sem
    // esperar o indicador, o reload chegava antes dele numa máquina rápida.)
    await expect(page.locator('#save-indicator')).toContainText('Modo teste');
    await page.reload();
    await expect(page.locator('#app')).toBeVisible();
    await expect(page.locator('.block-row').first()).toContainText('09:00–09:25');
    await page.locator('.day-tab', { hasText: 'Qui' }).click();
    await expect(page.locator('.block-row').first()).toContainText('09:00–09:50');
    expect(erros).toEqual([]);
  });

  test('69. uma linha só é uma nota: "lavar roupa" na pausa longa, e ela vai junto pro foco', async ({ page }) => {
    const erros = vigiarErros(page);
    await abrirApp(page, '10:30');
    await page.locator('#tour-skip').click();
    await expect(page.locator('#tour-balloon')).toBeHidden();
    const pausaLonga = page.locator('.block-row', { hasText: '10:55–11:15' });

    // Botão direito na pausa longa: a folha do bloco, e a nota dentro dela.
    await pausaLonga.click({ button: 'right' });
    await expect(page.locator('#block-sheet')).toBeVisible();
    await expect(page.locator('#block-sheet h2')).toContainText('Pausa longa');
    await expect(page.locator('#bs-time')).toContainText('10:55 – 11:15');
    await expect(page.locator('#bs-gain')).toContainText('+20 XP');
    await page.locator('#note-text').fill('lavar roupa');
    await page.locator('#note-save').click();
    await expect(page.locator('#block-sheet')).toBeHidden();
    await expect(pausaLonga).toContainText('lavar roupa');
    await expect(page.locator('.group-box')).toHaveCount(0); // nota não é caixa

    // O foco mostra a nota no "Em seguida" (o Estudo 4 emenda na pausa longa).
    await page.locator('.block-row', { hasText: '10:30–10:55' }).locator('.block-name').click();
    await expect(page.locator('#focus-overlay')).toBeVisible();
    await expect(page.locator('#focus-next-name')).toContainText('Pausa longa · lavar roupa');
    await page.locator('.focus-exit').click(); // sair não pede mais pausa (2026-11-03)
    await expect(page.locator('#focus-overlay')).toBeHidden();
    await page.locator('#timer-stop').click();

    // Sobrevive ao reload; tocar na nota edita; Apagar tira.
    // O save da nota tem debounce de 800 ms: sem esperar o indicador, o reload às vezes
    // ganhava a corrida e a nota não estava lá (1 em 4, medido em 2026-11-26).
    await expect(page.locator('#save-indicator')).toContainText('Modo teste');
    await page.reload();
    await expect(page.locator('#app')).toBeVisible();
    await expect(pausaLonga).toContainText('lavar roupa');
    await pausaLonga.locator('.block-note').click();
    await expect(page.locator('#block-sheet')).toBeVisible();
    await expect(page.locator('#note-text')).toHaveValue('lavar roupa');
    await page.locator('#note-delete').click();
    await expect(page.locator('#block-sheet')).toBeHidden();
    await expect(pausaLonga).not.toContainText('lavar roupa');
    expect(erros).toEqual([]);
  });

  test('70. o fim do bloco pela extensão: o app publica o timer, e com o ack dela e a aba sem foco ele se cala', async ({ page }) => {
    // O espião do 66: conta os osciladores — som do app = notas; a extensão toca as dela fora daqui.
    await page.addInitScript(() => {
      const w = window as unknown as { __spOsc: number; __spTimer: unknown[] };
      w.__spOsc = 0;
      w.__spTimer = [];
      const Original = window.AudioContext;
      window.AudioContext = class extends Original {
        override createOscillator(): OscillatorNode {
          w.__spOsc++;
          return super.createOscillator();
        }
      };
      window.addEventListener('study-pets:timer', (e) => w.__spTimer.push(JSON.parse((e as CustomEvent).detail)));
    });
    const osc = () => page.evaluate(() => (window as unknown as { __spOsc: number }).__spOsc);
    const publicado = () => page.evaluate(() => (window as unknown as { __spTimer: Record<string, unknown>[] }).__spTimer.at(-1));
    const ack = (endsAt: number) =>
      page.evaluate((endsAt) => window.dispatchEvent(new CustomEvent('study-pets:timer-ack', { detail: JSON.stringify({ armed: true, endsAt }) })), endsAt);
    const emFoco = (sim: boolean) => page.evaluate((sim) => Object.defineProperty(document, 'hasFocus', { value: () => sim, configurable: true }), sim);
    const ms = (hms: string) => new Date(`${DIA}T${hms}`).getTime();

    await abrirApp(page, '10:10');
    await page.locator('#tour-skip').click();
    expect(await publicado()).toBeUndefined(); // uma carga que nunca armou nada não desarma

    // Iniciar: o aviso pronto — quando, o texto, o som do foco, o volume deste dispositivo.
    await page.locator('.block-row', { hasText: '10:00–10:25' }).locator('.block-name').click();
    await expect(page.locator('#focus-overlay')).toBeVisible();
    expect(await publicado()).toEqual({
      v: 1,
      running: true,
      endsAt: ms('10:25:00'),
      title: '📖 Estudo concluído! Hora da pausa.',
      body: 'Estudo 3',
      sound: 'sucesso',
      audio: { volume: 0.7, muted: false },
      appUrl: 'http://localhost:' + new URL(page.url()).port,
    });

    // Pausar desarma; retomar 3 min depois rearma com o fim ajustado (10:28).
    await page.locator('#focus-pause').click();
    await expect(page.locator('#focus-time-sub')).toContainText('pausado');
    expect(await publicado()).toEqual({ v: 1, running: false });
    await page.clock.setFixedTime(new Date(`${DIA}T10:13:00`));
    await page.locator('#focus-pause').click();
    await expect(page.locator('#toast')).toContainText('Pausa de 3 min');
    expect(await publicado()).toMatchObject({ running: true, endsAt: ms('10:28:00'), body: 'Estudo 3' });

    // A extensão confirma o alarme pras 10:28, e a aba não está em frente: no fim do bloco o app
    // marca o check e emenda na pausa, mas NÃO toca — a extensão avisou na hora exata.
    await ack(ms('10:28:00'));
    await emFoco(false);
    const antes = await osc();
    await page.clock.setFixedTime(new Date(`${DIA}T10:28:01`));
    await expect(page.locator('#focus-overlay')).toContainText('Pausa');
    await expect(page.locator('#focus-done')).toContainText('Estudo 3 concluído');
    expect(await osc()).toBe(antes);
    expect(await publicado()).toMatchObject({ running: true, endsAt: ms('10:33:00'), title: '🧘 Pausa concluída! Hora de estudar.', body: 'Pausa' });

    // Com a aba em frente é o app que avisa, ack ou não: o fim da pausa toca aqui.
    await ack(ms('10:33:00'));
    await emFoco(true);
    await page.clock.setFixedTime(new Date(`${DIA}T10:33:01`));
    // O overlay já dizia "Em seguida · Estudo 4" durante a pausa: o fim é a faixa "concluída".
    await expect(page.locator('#focus-done')).toContainText('Pausa concluída');
    await expect.poll(() => osc()).toBeGreaterThan(antes);
  });

  test('82. a sequência cresceu: um cartão no meio da tela comemora uma vez, não prende e sai do caminho', async ({ page }) => {
    await abrirApp(page, '10:40');
    await page.locator('#tour-skip').click();
    const checks = checksDeEstudo(page);
    const pop = page.locator('#streak-pop');
    // A região viva existe antes do conteúdo (é assim que o leitor de tela anuncia o que entra).
    await expect(page.locator('.streak-slot')).toHaveAttribute('role', 'status');

    // Segunda e terça com a meta batida: marcar dia passado não comemora nada — a sequência
    // se conta a partir de HOJE, e hoje ainda não bateu.
    for (const d of [0, 1]) {
      await page.locator('#day-tabs .day-tab').nth(d).click();
      for (const i of [0, 1, 2]) await checks.nth(i).click();
    }
    await page.locator('#day-tabs .day-tab').nth(2).click();
    for (const i of [0, 1]) await checks.nth(i).click(); // 50 min: ainda não é a meta de 60
    await page.waitForTimeout(1200);
    await expect(pop).toHaveCount(0);

    // O check que bate a meta de hoje junta os três dias.
    await checks.nth(2).click();
    await expect(pop).toBeVisible();
    await expect(pop).toHaveAttribute('data-n', '3');
    await expect(page.locator('#streak-pop-title')).toContainText('3 dias seguidos');
    // É um parabéns pela SEQUÊNCIA: a frase fala dela, não da meta do dia.
    await expect(page.locator('#streak-pop .sp-kicker')).toHaveText('Parabéns!');
    await expect(page.locator('#streak-pop-sub')).toContainText('Sua sequência cresceu mais um dia');
    await expect(page.locator('#streak-pop-sub')).not.toContainText(/meta/i);
    await expect(page.locator('#streak-pop-sub')).not.toContainText(/perd|amanh|quebr/i); // comemora, nunca cobra
    await expect(page.locator('#streak-pop-trail .sp-dot')).toHaveCount(3);
    await expect(page.locator('#streak-pop-bonus')).toHaveText('+8 🪙 no fim do dia');

    // No MEIO da tela, inteiro dentro dela (a entrada é uma mola: espera ela assentar antes de medir).
    await expect.poll(() => meioDoParabens(page)).toEqual({ dx: 0, dy: 0, dentro: true });
    // O véu atrás dele é só luz: não segura clique.
    expect(await page.locator('.sp-veil').evaluate((e) => getComputedStyle(e).pointerEvents)).toBe('none');

    // Não é modal: o toque FORA dele vale pro que estava embaixo — o check marca — e o cartão
    // sai do caminho no mesmo gesto. Estudar a mais não comemora de novo.
    await checks.nth(3).click();
    await expect(checks.nth(3)).toHaveAttribute('aria-checked', 'true');
    await expect(pop).toHaveCount(0);
    await page.waitForTimeout(1200);
    await expect(pop).toHaveCount(0);

    // Desfazer e bater a meta de novo no mesmo dia não repete o parabéns.
    await checks.nth(3).click();
    await checks.nth(2).click();
    await checks.nth(2).click();
    await expect(checks.nth(2)).toHaveAttribute('aria-checked', 'true');
    await page.waitForTimeout(1200);
    await expect(pop).toHaveCount(0);
  });

  test('82b. no foco o parabéns espera a faixa "concluído", aparece no meio e some sozinho', async ({ page }) => {
    await abrirApp(page, '10:10');
    await page.locator('#tour-skip').click();
    const checks = checksDeEstudo(page);
    for (const i of [0, 1]) await checks.nth(i).click();

    // O bloco que bate a meta termina dentro do foco: o check é do app.
    await page.locator('.block-row', { hasText: '10:00–10:25' }).locator('.block-name').click();
    await expect(page.locator('#focus-overlay')).toBeVisible();
    await page.clock.setFixedTime(new Date(`${DIA}T10:25:01`));
    await expect(page.locator('#focus-done')).toContainText('Estudo 3 concluído');
    const pop = page.locator('#streak-pop');
    await expect(pop, 'uma comemoração de cada vez: a faixa do bloco vem antes').toHaveCount(0);

    await expect(pop).toBeVisible({ timeout: 8000 });
    await expect(pop).toHaveAttribute('data-n', '1');
    await expect(page.locator('#streak-pop-title')).toContainText('Dia 1');
    await expect.poll(() => meioDoParabens(page), { message: 'no foco ele fica no meio da tela, como fora dele' }).toEqual({ dx: 0, dy: 0, dentro: true });

    // Vai embora sozinho, sem ninguém tocar — e o foco continua onde estava.
    await expect(pop).toHaveCount(0, { timeout: 14000 });
    await expect(page.locator('#focus-overlay')).toBeVisible();
    await expect(page.locator('#focus-block-name')).toHaveText('Pausa');
  });

  test('82c. Esc fecha o parabéns, e com movimento reduzido ele entra sem animação nenhuma', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await abrirApp(page, '10:40');
    await page.locator('#tour-skip').click();
    for (const i of [0, 1, 2]) await checksDeEstudo(page).nth(i).click();
    const pop = page.locator('#streak-pop');
    await expect(pop).toBeVisible();
    const animadas = await page.evaluate(() =>
      [...document.querySelectorAll('#streak-pop, #streak-pop *')].filter((e) => getComputedStyle(e).animationName !== 'none').length,
    );
    expect(animadas).toBe(0);
    await expect(pop.locator('.sp-old')).toBeHidden(); // o número não "vira"
    await page.keyboard.press('Escape');
    await expect(pop).toHaveCount(0);
  });

  // 2026-11-28, pedido do Tomi: uma versão de TESTE da decisão "o check só existe pelo foco"
  // (PENDENCIAS 6) — "aí seria sem o botãozinho de check". É um interruptor deste dispositivo,
  // desligado por padrão: todos os outros testes daqui rodam com ele desligado, e é por isso
  // que continuam clicando no check.
  test('86. check só pelo foco (teste): ligado, estudo e pausa não têm botão de check e o relógio marca; desligado, o botão volta', async ({ page }) => {
    const erros = vigiarErros(page);
    await abrirApp(page, '10:10');
    await page.locator('#tour-skip').click();
    const estudo = page.locator('.block-row', { hasText: '10:00–10:25' });
    const pausa = page.locator('.block-row', { hasText: '10:25–10:30' });
    await expect(estudo.locator('[role="checkbox"]'), 'o padrão continua sendo o check à mão').toHaveCount(1);

    // Uma aula que conta como estudo: o timer não roda evento, então o check dela fica.
    await page.locator('#add-event-btn').click();
    await page.locator('#ev-name').fill('Aula');
    await page.locator('#ev-start').fill('14:00');
    await page.locator('#ev-end').fill('15:00');
    await page.locator('#ev-save').click();
    const aula = page.locator('.block-row', { hasText: 'Aula' });
    await expect(aula).toBeVisible();

    // Liga em Configurações → Foco. É do dispositivo: aplica na hora, sem Salvar.
    await page.locator('#fab-config').click();
    await page.locator('#settings-panel .settings-tab[data-tab="focus"]').click();
    await page.locator('.st-switch', { has: page.locator('#cfg-focus-check') }).click(); // o input do switch é invisível: clica no trilho
    await expect(page.locator('#cfg-focus-check')).toBeChecked();
    await page.locator('#settings-panel .st-back').click();

    // Sem botão de check em estudo e pausa — só a marca de estado, que não é botão. A aula mantém o dela.
    await expect(estudo.locator('[role="checkbox"]')).toHaveCount(0);
    await expect(pausa.locator('[role="checkbox"]')).toHaveCount(0);
    await expect(estudo.locator('.check-state')).toHaveCount(1);
    await expect(aula.locator('[role="checkbox"]')).toHaveCount(1);

    // Tocar onde o check ficava é tocar na linha: abre o foco. Nada é marcado.
    await estudo.locator('.check-state').click();
    await expect(page.locator('#focus-overlay')).toBeVisible();
    await expect(estudo.locator('.check-state')).not.toHaveClass(/checked/);

    // Sair do foco não custa o check: o relógio do app fecha o bloco e ele aparece marcado.
    await page.locator('.focus-exit').click();
    await page.clock.setFixedTime(new Date(`${DIA}T10:25:01`));
    await expect(page.locator('#focus-done')).toContainText('✓ Estudo 3 concluído');
    await expect(estudo.locator('.check-state')).toHaveClass(/checked/);
    await expect(estudo).toHaveAttribute('aria-label', /concluído/);

    // O que o relógio marcou não se desmarca à mão: tocar na marca não muda nada.
    await page.locator('#focus-stop').click();
    await page.locator('#stop-here-btn').click();
    await expect(page.locator('#focus-overlay')).toBeHidden();
    await estudo.locator('.check-state').click();
    await expect(estudo.locator('.check-state')).toHaveClass(/checked/);

    // Recarregar lembra (a preferência é do dispositivo) e `?check=manual` desliga: o botão volta.
    await page.reload();
    await expect(estudo.locator('.check-state')).toHaveCount(1);
    await page.goto('/?check=manual');
    await expect(estudo.locator('[role="checkbox"]')).toHaveCount(1);
    await expect(estudo.locator('.check-state')).toHaveCount(0);
    await expect(estudo.locator('.check')).toHaveClass(/checked/);
    expect(erros).toEqual([]);
  });
});

// A "🕘 Estrutura do dia" cabe na tela (2026-11-27, pedido do Tomi: "a gente precisa dar
// scroll pra baixo pra salvar… deveria sempre mostrar tudo"). Em 1366×768 o Salvar ficava
// abaixo da dobra já no estado padrão, e num celular faltavam 290px. Como no foco (e2e 79),
// `toBeVisible()` passaria com o botão lá embaixo: aqui se mede dentro da janela, e se cobra
// que NADA role — nem a folha, nem o corpo.
test.describe('a Estrutura do dia cabe na tela', () => {
  /** O que a pessoa precisa alcançar sem rolar: o modo, o ritmo, a prévia e o pé inteiro. */
  const tudoNaTela = async (page: Page, em: string) => {
    // Com duas sessões ou mais o ritmo mora embaixo de cada uma (2026-11-29): o último campo a
    // alcançar é a pausa longa da última sessão. Com uma só, é o bloco "Ritmo do pomodoro".
    const sessoes = await page.locator('#day-windows-panel .sw-row').count();
    const ritmo = sessoes >= 2 ? '#day-windows-panel .sw-row:last-child .swr-longBreak input' : '#day-rhythm-long';
    for (const sel of ['#day-mode', '#day-windows-add', ritmo, '#day-preview .st-summary', '#day-windows-off', '#day-windows-save']) {
      await dentroDaJanela(page, sel, em);
    }
    const sobra = await page.evaluate(() => {
      const folha = document.querySelector('#day-windows-panel .panel-sheet')!;
      const corpo = document.querySelector('#day-windows-panel .dw-body')!;
      return { folha: folha.scrollHeight - folha.clientHeight, corpo: corpo.scrollHeight - corpo.clientHeight, lado: document.documentElement.scrollWidth - innerWidth };
    });
    expect(sobra.folha, `a folha rola ${em}`).toBeLessThanOrEqual(1);
    expect(sobra.corpo, `o corpo do modal rola ${em}`).toBeLessThanOrEqual(1);
    expect(sobra.lado, `a página rola de lado ${em}`).toBeLessThanOrEqual(0);
  };
  const abrirModal = async (page: Page) => {
    await page.locator('#day-windows-btn').click();
    await expect(page.locator('#day-windows-panel')).toBeVisible();
  };
  /** O caso que mais ocupa e ainda é comum: duas sessões, a segunda com o pomodoro dela. */
  const duasJanelas = async (page: Page) => {
    await page.locator('#day-windows-add').click();
    await expect(page.locator('#day-windows-panel .sw-row')).toHaveCount(2);
    await expect(page.locator('#day-windows-panel .sw-rhythm')).toHaveCount(2);
    await expect(page.locator('#day-windows-rhythm')).toHaveCount(0);
    await page.locator('#day-windows-panel .sw-row').nth(1).locator('.swr-pomo input').fill('50');
  };

  test.describe('no laptop', () => {
    test.use({ viewport: { width: 1366, height: 768 } });

    test('84. no laptop o modal são duas colunas e tudo cabe, até com quatro janelas', async ({ page }) => {
      const erros = vigiarErros(page);
      await abrirApp(page, '10:10');
      await page.locator('#tour-skip').click();
      await abrirModal(page);
      await tudoNaTela(page, 'no estado padrão em 1366×768');
      // Duas colunas: a prévia fica AO LADO do editor, não embaixo dele.
      const lado = await page.evaluate(() => {
        const r = (sel: string) => document.querySelector(sel)!.getBoundingClientRect();
        return { editor: r('#day-windows-panel .dw-edit'), previa: r('#day-preview') };
      });
      expect(lado.previa.left).toBeGreaterThanOrEqual(lado.editor.right - 1);
      expect(Math.abs(lado.previa.top - lado.editor.top)).toBeLessThanOrEqual(2);

      await duasJanelas(page);
      await page.locator('#day-windows-add').click();
      await page.locator('#day-windows-add').click();
      for (const [w, h] of [[1366, 768], [1280, 720], [1536, 864], [1920, 1080]] as const) {
        await page.setViewportSize({ width: w, height: h });
        await tudoNaTela(page, `com quatro janelas em ${w}×${h}`);
      }

      // A confirmação do dia livre ocupa o pé — e os dois botões dela também estão na tela.
      await page.setViewportSize({ width: 1366, height: 768 });
      await page.locator('#day-windows-off').click();
      await dentroDaJanela(page, '#day-windows-off-confirm', 'na confirmação do dia livre');
      await dentroDaJanela(page, '#day-windows-off-confirm-box .reset-btn', 'na confirmação do dia livre');
      await page.locator('#day-windows-off-confirm-box .reset-btn').click();
      await dentroDaJanela(page, '#day-windows-save', 'depois de voltar da confirmação');
      expect(erros).toEqual([]);
    });
  });

  test.describe('no celular', () => {
    // `isMobile` faz o `(pointer: coarse)` valer: no dedo os campos e botões têm 44px, e é
    // com essa altura que a conta tem de fechar.
    test.use({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true });

    test('85. no celular tudo cabe com duas janelas, e o Salvar nunca sai da tela', async ({ page }) => {
      const erros = vigiarErros(page);
      await abrirApp(page, '10:10');
      await page.locator('#tour-skip').click();
      await abrirModal(page);
      await tudoNaTela(page, 'no estado padrão em 375×667');
      await duasJanelas(page);
      for (const [w, h] of [[375, 667], [360, 740], [390, 844], [412, 915]] as const) {
        await page.setViewportSize({ width: w, height: h });
        await tudoNaTela(page, `com duas janelas em ${w}×${h}`);
      }

      // Dia editado: "Restaurar rotina" divide a linha com "Dia livre" em vez de empurrar o Salvar.
      await page.setViewportSize({ width: 375, height: 667 });
      await page.locator('#day-windows-save').click();
      await expect(page.locator('#day-windows-panel')).toBeHidden();
      await abrirModal(page);
      await dentroDaJanela(page, '#day-windows-restore', 'num dia editado');
      await tudoNaTela(page, 'num dia editado em 375×667');

      // A rede: janelas demais pra altura da tela. Aí quem rola é SÓ o corpo — o pé fica.
      for (let i = 0; i < 3; i++) await page.locator('#day-windows-add').click();
      await expect(page.locator('#day-windows-panel .sw-row')).toHaveCount(5);
      await dentroDaJanela(page, '#day-windows-save', 'com cinco janelas');
      await dentroDaJanela(page, '#day-windows-off', 'com cinco janelas');
      const rola = await page.evaluate(() => {
        const folha = document.querySelector('#day-windows-panel .panel-sheet')!;
        const corpo = document.querySelector('#day-windows-panel .dw-body')!;
        return { folha: folha.scrollHeight - folha.clientHeight, corpo: corpo.scrollHeight - corpo.clientHeight };
      });
      expect(rola.folha).toBeLessThanOrEqual(1);
      expect(rola.corpo).toBeGreaterThan(1);
      await page.locator('#day-windows-off').click();
      await dentroDaJanela(page, '#day-windows-off-confirm', 'na confirmação do dia livre, com cinco janelas');
      expect(erros).toEqual([]);
    });

    // 2026-11-28, pedido do Tomi: "se a gente bota ao vivo, pelo menos dê a opção de marcar
    // quanto de estudo pomodoro o user quer — ele tem que apertar salvar". Tocar em "⏱ Ao vivo"
    // trocava o modo na hora e fechava o modal; o ritmo só reabrindo. Agora o chip só escolhe.
    test('87. escolher Ao vivo não fecha o modal: dá pra dizer os minutos, e só vale no Salvar', async ({ page }) => {
      const erros = vigiarErros(page);
      await abrirApp(page, '10:10');
      await page.locator('#tour-skip').click();
      await abrirModal(page);
      await page.locator('#day-mode-live').click();

      // O modal continua aberto, com o chip escolhido; as janelas somem (ao vivo não tem
      // janela) e fica o ritmo. Nada rola, e o Salvar está na tela.
      await expect(page.locator('#day-windows-panel')).toBeVisible();
      await expect(page.locator('#day-mode-live')).toHaveClass(/on/);
      await expect(page.locator('#day-mode-rotina')).not.toHaveClass(/on/);
      await expect(page.locator('#day-windows-panel .sw-row')).toHaveCount(0);
      await expect(page.locator('#day-windows-add')).toHaveCount(0);
      for (const sel of ['#day-mode', '#day-rhythm-pomo', '#day-rhythm-long', '#day-preview-note', '#day-windows-save']) {
        await dentroDaJanela(page, sel, 'com Ao vivo escolhido em 375×667');
      }
      const corpo = await page.evaluate(() => {
        const c = document.querySelector('#day-windows-panel .dw-body')!;
        return c.scrollHeight - c.clientHeight;
      });
      expect(corpo, 'o corpo do modal rola com Ao vivo escolhido').toBeLessThanOrEqual(1);

      // Cancelar: nada mudou. O dia continua pela rotina, com o plano inteiro.
      await page.locator('#day-rhythm-pomo').fill('40');
      await page.locator('#day-windows-panel').getByRole('button', { name: 'Cancelar' }).click();
      await expect(page.locator('#day-windows-panel')).toBeHidden();
      await expect(page.locator('#live-start')).toHaveCount(0);
      await expect(page.locator('#day-windows-btn')).not.toContainText('Ao vivo');
      expect(await page.locator('.block-row').count()).toBeGreaterThan(10);

      // De novo, agora salvando: o dia vira ao vivo e o Começar já nasce com 40 min.
      await abrirModal(page);
      await expect(page.locator('#day-mode-rotina')).toHaveClass(/on/); // o rascunho de antes não ficou
      await page.locator('#day-mode-live').click();
      await page.locator('#day-rhythm-pomo').fill('40');
      await page.locator('#day-windows-save').click();
      await expect(page.locator('#day-windows-panel')).toBeHidden();
      await expect(page.locator('#live-start')).toBeVisible();
      await expect(page.locator('#live-rhythm')).toHaveText('40 min');
      await expect(page.locator('.block-row', { hasText: 'Estudo' })).toHaveCount(0);
      await page.locator('#tour-skip').click(); // o tour do modo ao vivo

      // No dia ao vivo o modal abre no ritmo, sem janelas, e dá pra mudar os minutos de novo.
      await abrirModal(page);
      await expect(page.locator('#day-mode-live')).toHaveClass(/on/);
      await expect(page.locator('#day-windows-panel .sw-row')).toHaveCount(0);
      await expect(page.locator('#day-rhythm-pomo')).toHaveValue('40');
      await page.locator('#day-rhythm-pomo').fill('50');
      await page.locator('#day-windows-save').click();
      await expect(page.locator('#live-rhythm')).toHaveText('50 min');

      // E a volta pela rotina é pelo mesmo Salvar: as janelas reaparecem com a prévia do plano.
      await abrirModal(page);
      await page.locator('#day-mode-rotina').click();
      await expect(page.locator('#day-windows-panel .sw-row')).toHaveCount(1);
      await expect(page.locator('#day-preview .st-summary')).toBeVisible();
      await expect(page.locator('#live-start')).toBeVisible(); // ainda não salvou: o dia segue ao vivo
      await page.locator('#day-windows-save').click();
      await expect(page.locator('#live-start')).toHaveCount(0);
      expect(await page.locator('.block-row').count()).toBeGreaterThan(5);
      expect(erros).toEqual([]);
    });
  });
});
