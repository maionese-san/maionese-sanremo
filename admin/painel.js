/* =====================================================================
   Painel da loja — Maionese San Remo
   Marca produto como esgotado hoje / fora do cardápio e muda o preço.
   Fala direto com o Supabase (Auth + REST), sem biblioteca.
   Tabela e permissões: supabase/painel.sql

   Interface otimista: o toque muda a tela na hora e o salvamento segue em
   segundo plano. Se o banco recusar, o card volta sozinho para o que está
   salvo e um aviso diz o motivo. As alterações de um mesmo produto vão para
   o banco em fila, na ordem em que foram feitas.
   ===================================================================== */
(function () {
  'use strict';

  const CFG = window.SANREMO_CONFIG || {};
  const CARDAPIO = window.SANREMO_CARDAPIO || [];
  const SB = CFG.supabase || {};
  const URL_SB = (SB.url || '').replace(/\/$/, '');
  const CHAVE = SB.chave || '';
  const CHAVE_SESSAO = 'sanremo:painel';
  const CHAVE_CACHE = 'sanremo:painel-estado'; // última lista do banco: o painel abre na hora

  const $ = (sel, el = document) => el.querySelector(sel);
  const $$ = (sel, el = document) => Array.from(el.querySelectorAll(sel));
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  const campoPreco = (n) => n.toFixed(2).replace('.', ',');
  const fmtHoje = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' });
  /** Data de hoje em Curitiba (AAAA-MM-DD), igual à que o site compara. */
  const hoje = () => fmtHoje.format(new Date());

  const PRODUTOS = {};
  CARDAPIO.forEach((cat) => cat.itens.forEach((p) => { PRODUTOS[p.id] = p; }));

  /* ------------------------------------------------------------------
     Sessão e Supabase
     ------------------------------------------------------------------ */
  const guardado = {
    ler(chave) { try { return JSON.parse(localStorage.getItem(chave)) || null; } catch (e) { return null; } },
    gravar(chave, v) { try { if (v) localStorage.setItem(chave, JSON.stringify(v)); else localStorage.removeItem(chave); } catch (e) { /* ok */ } },
  };
  let sessao = guardado.ler(CHAVE_SESSAO);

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

  // Vários salvamentos ao mesmo tempo com o token vencendo pedem UMA renovação
  // só (o refresh token do Supabase é de uso único).
  let renovando = null;
  async function tokenValido() {
    if (!sessao) throw new SemSessao();
    if (sessao.expira - Date.now() > 60 * 1000) return sessao.token;
    if (!renovando) {
      renovando = pedirToken('refresh_token', { refresh_token: sessao.refresh })
        .then((nova) => {
          if (!sessao) throw new SemSessao(); // saiu enquanto renovava
          sessao = nova;
          guardado.gravar(CHAVE_SESSAO, nova);
          return nova.token;
        }, (e) => {
          if (e.status && e.status < 500) { sair(); throw new SemSessao(); }
          throw e; // sem internet: mantém a sessão
        })
        .finally(() => { renovando = null; });
    }
    return renovando;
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
    if (e instanceof TypeError) return 'Sem conexão, não salvou.';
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
    timerToast = setTimeout(() => t.classList.remove('visivel'), erro ? Math.max(4500, texto.length * 70) : 2200);
  }

  function sair() {
    const token = sessao && sessao.token;
    sessao = null;
    guardado.gravar(CHAVE_SESSAO, null);
    if (token) fetch(`${URL_SB}/auth/v1/logout`, { method: 'POST', headers: cabecalhos(token) }).catch(() => {});
    mostrar('login');
  }

  /* ------------------------------------------------------------------
     Produtos
     ------------------------------------------------------------------ */
  let estado = {};    // o que a tela mostra (já com as alterações em andamento)
  let servidor = {};  // o que o banco confirmou por último
  const filas = {};   // id -> Promise: salvamentos do mesmo produto, em ordem
  const ultima = {};  // "id.campo" -> nº da alteração mais recente desse campo
  const emVoo = {};   // id -> quantos salvamentos ainda não voltaram
  let seq = 0;
  const salvando = () => Object.values(emVoo).some((n) => n > 0);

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
  const ROTULO = { ok: 'disponível', esgotado: 'esgotado hoje', fora: 'fora do cardápio' };

  function htmlProduto(p) {
    const st = statusDe(p.id);
    return `<article class="prod${emVoo[p.id] ? ' salvando' : ''}" data-prod="${esc(p.id)}" data-status="${st}">
      ${p.foto ? `<img class="prod__foto" src="../${esc(p.foto)}" alt="" width="56" height="56" loading="lazy">` : '<span class="prod__foto" aria-hidden="true"></span>'}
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

  /** Atualiza um card no lugar, sem apagar o preço que a pessoa está digitando. */
  function pintarCard(id) {
    const card = $(`[data-prod="${CSS.escape(id)}"]`);
    if (!card) return;
    const st = statusDe(id);
    card.dataset.status = st;
    const radio = $(`input[value="${st}"]`, card);
    if (radio && !radio.checked) radio.checked = true;
    card.classList.toggle('salvando', (emVoo[id] || 0) > 0);
    const form = $('[data-form-preco]', card);
    const input = form.elements.preco;
    const botao = $('button', form);
    if (botao.hidden && document.activeElement !== input) input.value = campoPreco(precoDe(id));
    botao.hidden = lerPreco(input.value) === precoDe(id);
  }

  function usarLinhas(linhas) {
    servidor = {};
    estado = {};
    linhas.forEach((l) => { if (l && l.id) { servidor[l.id] = l; estado[l.id] = { ...l }; } });
  }
  const guardarCache = () => guardado.gravar(CHAVE_CACHE, Object.values(servidor));

  async function carregar({ silencioso = false } = {}) {
    mostrar('produtos');
    const lista = $('[data-lista]');
    if (!silencioso) lista.innerHTML = '<p class="carregando">Carregando…</p>';
    try {
      const linhas = await lerEstado();
      if (salvando()) return; // um toque está sendo salvo: a tela é mais nova que esta leitura
      usarLinhas(linhas);
      guardarCache();
      if ($('[data-prod]', lista)) Object.keys(PRODUTOS).forEach(pintarCard);
      else render();
    } catch (e) {
      if (e instanceof SemSessao) return;
      if (silencioso) { avisar('Sem conexão com o banco: mostrando a última lista salva neste aparelho.', true); return; }
      lista.innerHTML = `<div class="falha"><p>Não deu para carregar os produtos.</p><button type="button" class="btn" data-recarregar>Tentar de novo</button></div>`;
    }
  }

  /** Abre a lista na hora com a última versão salva e confere o banco em seguida. */
  function abrirProdutos() {
    const cache = guardado.ler(CHAVE_CACHE);
    if (!Array.isArray(cache) || !cache.length) { carregar(); return; }
    usarLinhas(cache);
    mostrar('produtos');
    render();
    carregar({ silencioso: true });
  }

  /**
   * Muda a tela na hora e salva em segundo plano (fila por produto).
   * Se falhar, volta para o que o banco tem só os campos que ninguém mudou
   * depois; a Promise rejeita para quem chamou avisar.
   */
  function salvarOtimista(id, campos) {
    const n = ++seq;
    Object.keys(campos).forEach((c) => { ultima[`${id}.${c}`] = n; });
    estado[id] = { ...(estado[id] || { id }), ...campos };
    emVoo[id] = (emVoo[id] || 0) + 1;
    pintarCard(id);
    const vez = (filas[id] || Promise.resolve()).then(() => salvar(id, campos));
    filas[id] = vez.catch(() => {}); // a falha de um não trava os próximos
    return vez.then((linhas) => {
      const linha = (linhas && linhas[0]) || { ...(servidor[id] || { id }), ...campos };
      servidor[id] = linha;
      Object.keys(campos).forEach((c) => { if (ultima[`${id}.${c}`] === n) estado[id][c] = linha[c]; });
      guardarCache();
    }, (e) => {
      const salvo = servidor[id] || {};
      Object.keys(campos).forEach((c) => { if (ultima[`${id}.${c}`] === n) estado[id][c] = c in salvo ? salvo[c] : null; });
      throw e;
    }).finally(() => {
      emVoo[id] -= 1;
      pintarCard(id);
    });
  }

  function mudarStatus(id, novo) {
    if (novo === statusDe(id)) return;
    const campos = novo === 'fora' ? { fora: true, esgotado_em: null }
      : novo === 'esgotado' ? { fora: false, esgotado_em: hoje() }
        : { fora: false, esgotado_em: null };
    const nome = PRODUTOS[id].nome;
    avisar(`${nome}: ${ROTULO[novo]}`);
    salvarOtimista(id, campos).catch((e) => {
      if (e instanceof SemSessao) return;
      avisar(`${motivo(e)} ${nome} voltou para "${ROTULO[statusDe(id)]}".`, true);
    });
  }

  /** "35,90", "35.9", "R$ 35" → 35.9 */
  function lerPreco(txt) {
    let s = String(txt).replace(/[^\d,.]/g, '');
    if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
    const n = Number(s);
    return s && Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN;
  }

  function salvarPreco(form) {
    const id = form.dataset.formPreco;
    const input = form.elements.preco;
    const botao = $('button', form);
    const novo = lerPreco(input.value);
    const atual = precoDe(id);
    const nome = PRODUTOS[id].nome;
    if (!(novo > 0 && novo < 1000)) { avisar('Preço inválido. Use, por exemplo, 35,90.', true); input.focus(); return; }
    if (novo === atual) { input.value = campoPreco(atual); botao.hidden = true; return; }
    if (Math.abs(novo - atual) / atual > 0.5 && !window.confirm(`Mudar ${nome} de ${moeda.format(atual)} para ${moeda.format(novo)}?`)) {
      return;
    }
    input.value = campoPreco(novo);
    botao.hidden = true;
    avisar(`${nome}: ${moeda.format(novo)}`);
    salvarOtimista(id, { preco: novo }).catch((e) => {
      if (e instanceof SemSessao) return;
      // deixa o valor digitado com o botão à mostra: um toque tenta de novo
      const v = lerPreco(input.value);
      if (v === novo || v === precoDe(id)) { input.value = campoPreco(novo); botao.hidden = false; }
      avisar(`${motivo(e)} O preço de ${nome} continua ${moeda.format(precoDe(id))}. Toque em "Salvar preço" para tentar de novo.`, true);
    });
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
      guardado.gravar(CHAVE_SESSAO, sessao);
      f.elements.senha.value = '';
      abrirProdutos();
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
    if (el.matches('.status input')) mudarStatus(el.closest('.prod').dataset.prod, el.value);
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

  // Ao voltar para o painel (ex.: no dia seguinte), confere o banco e atualiza
  // os cards no lugar ("esgotado hoje" de ontem volta para disponível).
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || !sessao || $('[data-tela="produtos"]').hidden || salvando()) return;
    carregar({ silencioso: true });
  });

  // Fechar a página com um toque ainda sendo salvo: o navegador pergunta antes.
  window.addEventListener('beforeunload', (ev) => {
    if (!salvando()) return;
    ev.preventDefault();
    ev.returnValue = '';
  });

  /* ------------------------------------------------------------------
     Início
     ------------------------------------------------------------------ */
  if (!URL_SB || !CHAVE) mostrar('config');
  else if (!sessao) mostrar('login');
  else abrirProdutos();
})();
