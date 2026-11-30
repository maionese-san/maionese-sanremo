/* =====================================================================
   Painel da loja — Maionese San Remo
   Marca produto como esgotado hoje / fora do cardápio e muda o preço.
   Fala direto com o Supabase (Auth + REST), sem biblioteca.
   Tabela e permissões: supabase/painel.sql
   ===================================================================== */
(function () {
  'use strict';

  const CFG = window.SANREMO_CONFIG || {};
  const CARDAPIO = window.SANREMO_CARDAPIO || [];
  const SB = CFG.supabase || {};
  const URL_SB = (SB.url || '').replace(/\/$/, '');
  const CHAVE = SB.chave || '';
  const CHAVE_SESSAO = 'sanremo:painel';

  const $ = (sel, el = document) => el.querySelector(sel);
  const $$ = (sel, el = document) => Array.from(el.querySelectorAll(sel));
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  const campoPreco = (n) => n.toFixed(2).replace('.', ',');
  /** Data de hoje em Curitiba (AAAA-MM-DD), igual à que o site compara. */
  const hoje = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

  const PRODUTOS = {};
  CARDAPIO.forEach((cat) => cat.itens.forEach((p) => { PRODUTOS[p.id] = p; }));

  /* ------------------------------------------------------------------
     Sessão e Supabase
     ------------------------------------------------------------------ */
  const memoria = {
    ler() { try { return JSON.parse(localStorage.getItem(CHAVE_SESSAO)) || null; } catch (e) { return null; } },
    gravar(v) { try { if (v) localStorage.setItem(CHAVE_SESSAO, JSON.stringify(v)); else localStorage.removeItem(CHAVE_SESSAO); } catch (e) { /* ok */ } },
  };
  let sessao = memoria.ler();

  class SemSessao extends Error {}

  function cabecalhos(token) {
    const h = { apikey: CHAVE, 'Content-Type': 'application/json' };
    const bearer = token || (CHAVE.startsWith('eyJ') ? CHAVE : ''); // chave "anon" antiga é JWT
    if (bearer) h.Authorization = `Bearer ${bearer}`;
    return h;
  }

  async function pedirToken(tipo, corpo) {
    const r = await fetch(`${URL_SB}/auth/v1/token?grant_type=${tipo}`, { method: 'POST', headers: cabecalhos(), body: JSON.stringify(corpo) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      const e = new Error(j.error_description || j.msg || j.message || `erro ${r.status}`);
      e.status = r.status;
      e.codigo = j.error_code || j.error || '';
      throw e;
    }
    return { token: j.access_token, refresh: j.refresh_token, expira: Date.now() + (j.expires_in || 3600) * 1000 };
  }

  async function tokenValido() {
    if (!sessao) throw new SemSessao();
    if (sessao.expira - Date.now() > 60 * 1000) return sessao.token;
    try {
      sessao = await pedirToken('refresh_token', { refresh_token: sessao.refresh });
      memoria.gravar(sessao);
      return sessao.token;
    } catch (e) {
      if (e.status && e.status < 500) { sair(); throw new SemSessao(); }
      throw e; // sem internet: mantém a sessão
    }
  }

  async function api(caminho, opcoes = {}) {
    const token = await tokenValido();
    const r = await fetch(`${URL_SB}/rest/v1/${caminho}`, {
      ...opcoes,
      headers: { ...cabecalhos(token), ...(opcoes.headers || {}) },
      cache: 'no-store',
    });
    if (r.status === 401) { sair(); throw new SemSessao(); }
    if (!r.ok) {
      const j = await r.json().catch(() => ({}));
      const e = new Error(j.message || `erro ${r.status}`);
      e.status = r.status;
      e.codigo = j.code || '';
      throw e;
    }
    return r.status === 204 ? null : r.json();
  }

  const lerEstado = () => api('produtos_estado?select=id,preco,fora,esgotado_em');
  const salvar = (id, campos) => api('produtos_estado?on_conflict=id', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
    body: JSON.stringify([{ id, ...campos }]),
  });

  /** Mensagem de erro em português para o toast. */
  function motivo(e) {
    if (e.codigo === '42501' || e.status === 403 || /row-level security/i.test(e.message)) return 'Este usuário não tem permissão para alterar.';
    if (e.codigo === '23514') return 'Preço fora do permitido.';
    if (e instanceof TypeError) return 'Sem conexão. Confira a internet e tente de novo.';
    return `Não deu para salvar (${e.message}).`;
  }

  /* ------------------------------------------------------------------
     Telas
     ------------------------------------------------------------------ */
  function mostrar(qual) {
    $$('[data-tela]').forEach((s) => { s.hidden = s.dataset.tela !== qual; });
    $('[data-sair]').hidden = qual !== 'produtos';
  }

  let timerToast;
  function avisar(texto, erro = false) {
    const t = $('[data-toast]');
    t.textContent = texto;
    t.classList.toggle('erro-toast', erro);
    t.classList.add('visivel');
    clearTimeout(timerToast);
    timerToast = setTimeout(() => t.classList.remove('visivel'), erro ? 4500 : 2200);
  }

  function sair() {
    const token = sessao && sessao.token;
    sessao = null;
    memoria.gravar(null);
    if (token) fetch(`${URL_SB}/auth/v1/logout`, { method: 'POST', headers: cabecalhos(token) }).catch(() => {});
    mostrar('login');
  }

  /* ------------------------------------------------------------------
     Produtos
     ------------------------------------------------------------------ */
  let estado = {};

  const statusDe = (id) => {
    const e = estado[id];
    if (e && e.fora) return 'fora';
    if (e && e.esgotado_em === hoje()) return 'esgotado';
    return 'ok';
  };
  const precoDe = (id) => {
    const e = estado[id];
    return e && e.preco != null && Number(e.preco) > 0 ? Number(e.preco) : PRODUTOS[id].preco;
  };

  const STATUS = [['ok', 'Disponível'], ['esgotado', 'Esgotado hoje'], ['fora', 'Fora do cardápio']];

  function htmlProduto(p) {
    const st = statusDe(p.id);
    return `<article class="prod" data-prod="${esc(p.id)}" data-status="${st}">
      <img class="prod__foto" src="../${esc(p.foto)}" alt="" width="56" height="56" loading="lazy">
      <div class="prod__info">
        <h3 class="prod__nome">${esc(p.nome)}</h3>
        <p class="prod__det">${esc(p.detalhe || '')}</p>
      </div>
      <fieldset class="status">
        <legend class="vo">Situação: ${esc(p.nome)}</legend>
        ${STATUS.map(([v, t]) => `<label><input type="radio" name="st-${esc(p.id)}" value="${v}"${st === v ? ' checked' : ''}><span>${t}</span></label>`).join('')}
      </fieldset>
      <form class="preco" data-form-preco="${esc(p.id)}" novalidate>
        <label>Preço R$ <input name="preco" inputmode="decimal" autocomplete="off" value="${campoPreco(precoDe(p.id))}" aria-label="Preço de ${esc(p.nome)} em reais"></label>
        <small>${p.unidade ? `por ${esc(p.unidade)}` : ''}</small>
        <button type="submit" class="btn" hidden>Salvar preço</button>
      </form>
    </article>`;
  }

  function render() {
    $('[data-lista]').innerHTML = CARDAPIO.map((cat) => `<section class="categoria">
        <h2>${esc(cat.titulo)}</h2>
        <div class="lista">${cat.itens.map(htmlProduto).join('')}</div>
      </section>`).join('');
  }

  async function carregar({ silencioso = false } = {}) {
    mostrar('produtos');
    const lista = $('[data-lista]');
    if (!silencioso) lista.innerHTML = '<p class="carregando">Carregando…</p>';
    try {
      const linhas = await lerEstado();
      estado = {};
      linhas.forEach((l) => { estado[l.id] = l; });
      render();
    } catch (e) {
      if (e instanceof SemSessao) return;
      if (silencioso) return;
      lista.innerHTML = `<div class="falha"><p>Não deu para carregar os produtos.</p><button type="button" class="btn" data-recarregar>Tentar de novo</button></div>`;
    }
  }

  async function mudarStatus(id, novo, input) {
    const card = input.closest('.prod');
    const antes = statusDe(id);
    const campos = novo === 'fora' ? { fora: true, esgotado_em: null }
      : novo === 'esgotado' ? { fora: false, esgotado_em: hoje() }
        : { fora: false, esgotado_em: null };
    card.dataset.status = novo;
    card.classList.add('salvando');
    try {
      const [linha] = await salvar(id, campos);
      estado[id] = linha || { ...estado[id], id, ...campos };
      const nome = PRODUTOS[id].nome;
      avisar(novo === 'ok' ? `${nome}: disponível` : novo === 'esgotado' ? `${nome}: esgotado hoje` : `${nome}: fora do cardápio`);
    } catch (e) {
      card.dataset.status = antes;
      const volta = $(`input[value="${antes}"]`, card);
      if (volta) volta.checked = true;
      if (!(e instanceof SemSessao)) avisar(motivo(e), true);
    } finally {
      card.classList.remove('salvando');
    }
  }

  /** "35,90", "35.9", "R$ 35" → 35.9 */
  function lerPreco(txt) {
    let s = String(txt).replace(/[^\d,.]/g, '');
    if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
    const n = Number(s);
    return s && Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN;
  }

  async function salvarPreco(form) {
    const id = form.dataset.formPreco;
    const input = form.elements.preco;
    const novo = lerPreco(input.value);
    const atual = precoDe(id);
    const nome = PRODUTOS[id].nome;
    if (!(novo > 0 && novo < 1000)) { avisar('Preço inválido. Use, por exemplo, 35,90.', true); input.focus(); return; }
    if (novo === atual) { input.value = campoPreco(atual); form.querySelector('button').hidden = true; return; }
    if (Math.abs(novo - atual) / atual > 0.5 && !window.confirm(`Mudar ${nome} de ${moeda.format(atual)} para ${moeda.format(novo)}?`)) {
      return;
    }
    const card = form.closest('.prod');
    card.classList.add('salvando');
    try {
      const [linha] = await salvar(id, { preco: novo });
      estado[id] = linha || { ...estado[id], id, preco: novo };
      input.value = campoPreco(novo);
      form.querySelector('button').hidden = true;
      avisar(`${nome}: ${moeda.format(novo)}`);
    } catch (e) {
      if (!(e instanceof SemSessao)) avisar(motivo(e), true);
    } finally {
      card.classList.remove('salvando');
    }
  }

  /* ------------------------------------------------------------------
     Eventos
     ------------------------------------------------------------------ */
  $('[data-form-login]').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const f = ev.target;
    const erro = $('[data-erro-login]');
    const botao = $('button[type="submit"]', f);
    const email = f.elements.email.value.trim().toLowerCase(); // o Supabase guarda o e-mail em minúsculas
    const senha = f.elements.senha.value;
    erro.textContent = '';
    if (!email || !senha) { erro.textContent = 'Preencha e-mail e senha.'; return; }
    botao.disabled = true;
    botao.textContent = 'Entrando…';
    try {
      sessao = await pedirToken('password', { email, password: senha });
      memoria.gravar(sessao);
      f.elements.senha.value = '';
      await carregar();
    } catch (e) {
      erro.textContent = e.codigo === 'invalid_credentials' || e.status === 400 ? 'E-mail ou senha incorretos.'
        : e instanceof TypeError ? 'Sem conexão. Confira a internet.' : `Não deu para entrar (${e.message}).`;
    } finally {
      botao.disabled = false;
      botao.textContent = 'Entrar';
    }
  });

  document.addEventListener('change', (ev) => {
    const el = ev.target;
    if (el.matches('.status input')) mudarStatus(el.closest('.prod').dataset.prod, el.value, el);
  });

  document.addEventListener('input', (ev) => {
    const el = ev.target;
    if (el.name !== 'preco') return;
    const form = el.closest('[data-form-preco]');
    const novo = lerPreco(el.value);
    form.querySelector('button').hidden = novo === precoDe(form.dataset.formPreco);
  });

  document.addEventListener('submit', (ev) => {
    const form = ev.target.closest('[data-form-preco]');
    if (!form) return;
    ev.preventDefault();
    salvarPreco(form);
  });

  document.addEventListener('click', (ev) => {
    if (ev.target.closest('[data-sair]')) sair();
    else if (ev.target.closest('[data-recarregar]')) carregar();
  });

  // Ao voltar para o painel (ex.: no dia seguinte), atualiza o "esgotado hoje".
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || !sessao || $('[data-tela="produtos"]').hidden) return;
    const editando = $$('[data-form-preco] button').some((b) => !b.hidden);
    if (!editando) carregar({ silencioso: true });
  });

  /* ------------------------------------------------------------------
     Início
     ------------------------------------------------------------------ */
  if (!URL_SB || !CHAVE) mostrar('config');
  else if (!sessao) mostrar('login');
  else carregar();
})();
