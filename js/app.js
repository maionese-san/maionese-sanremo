/* =====================================================================
   Maionese San Remo — pedido em etapas e envio pelo WhatsApp
   Fluxo: início (hero "Monte seu pedido") → retirada (dia, loja e horário)
   → uma etapa por categoria do cardápio → conferir e enviar → enviado.
   Cada etapa tem endereço próprio (#pedido/retirada, #pedido/maionese…),
   então o botão "voltar" do celular volta uma etapa.
   Sem dependências. Dados em js/config.js e js/cardapio.js.
   ===================================================================== */
(function () {
  'use strict';

  const CFG = window.SANREMO_CONFIG;
  if (!CFG || !window.SANREMO_CARDAPIO) {
    console.error('San Remo: js/config.js ou js/cardapio.js não carregou.');
    return;
  }

  /* ------------------------------------------------------------------
     Utilidades
     ------------------------------------------------------------------ */
  const $ = (sel, el = document) => el.querySelector(sel);
  const $$ = (sel, el = document) => Array.from(el.querySelectorAll(sel));
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ico = (id) => `<svg class="ico" aria-hidden="true"><use href="#i-${id}"/></svg>`;
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const texto = (v) => (typeof v === 'string' ? v : '');
  const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  const centavos = (preco) => Math.round(preco * 100);
  const dinheiro = (cent) => moeda.format(cent / 100);
  const listaTexto = (arr) => (arr.length <= 1 ? arr.join('') : `${arr.slice(0, -1).join(', ')} e ${arr[arr.length - 1]}`);

  const memoria = {
    ler(chave, padrao) {
      try { const v = localStorage.getItem(chave); return v ? JSON.parse(v) : padrao; } catch (e) { return padrao; }
    },
    gravar(chave, valor) {
      try { localStorage.setItem(chave, JSON.stringify(valor)); } catch (e) { /* navegação privada etc. */ }
    },
  };
  const CHAVE_CARRINHO = 'sanremo:carrinho';
  const CHAVE_CLIENTE = 'sanremo:cliente';     // nome, loja preferida etc. (fica entre pedidos)
  const CHAVE_RASCUNHO = 'sanremo:rascunho';   // dia, horário e observações do pedido em andamento
  const CHAVE_ENVIO = 'sanremo:ultimo-envio';  // link do último pedido enviado (tela "enviado")
  const CHAVE_ESTADO = 'sanremo:estado';       // último estado do painel da loja (abre na hora, atualiza em seguida)

  // Com texto, vai direto para api.whatsapp.com: o redirecionamento do wa.me
  // corrompe emojis (o 😋 da abertura chegava como "�").
  const linkWhatsApp = (txt) => txt
    ? `https://api.whatsapp.com/send?phone=${CFG.whatsapp}&text=${encodeURIComponent(txt)}`
    : `https://wa.me/${CFG.whatsapp}`;

  /** Rola sem animação (a troca de etapa não deve "deslizar" a página). */
  function rolar(el) {
    const html = document.documentElement;
    html.style.scrollBehavior = 'auto';
    if (el) el.scrollIntoView(); else window.scrollTo(0, 0);
    html.style.scrollBehavior = '';
  }

  /* datas */
  const DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
  const DIAS_CURTOS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  const SEMANA = [1, 2, 3, 4, 5, 6, 0]; // segunda primeiro
  const dois = (n) => String(n).padStart(2, '0');
  const iso = (d) => `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}`;
  const deIso = (s) => { const [a, m, d] = s.split('-').map(Number); return new Date(a, m - 1, d); };
  const diaZero = (d, mais = 0) => { const r = new Date(d); r.setHours(0, 0, 0, 0); r.setDate(r.getDate() + mais); return r; };
  const ddmm = (d) => `${dois(d.getDate())}/${dois(d.getMonth() + 1)}`;
  const minutos = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };
  const hora = (min) => { const h = Math.floor(min / 60), m = min % 60; return m ? `${h}h${dois(m)}` : `${h}h`; };
  const temDia = (horarios, d) => Object.prototype.hasOwnProperty.call(horarios, d);
  const consecutivos = (a, b) => SEMANA.indexOf(b) === SEMANA.indexOf(a) + 1;
  const artigoDia = (d) => (d.getDay() === 0 || d.getDay() === 6 ? 'no' : 'na');

  /** "hoje", "amanhã", "na sexta", "no sábado" */
  function nomeDoDia(d) {
    const hoje = diaZero(new Date());
    if (iso(d) === iso(hoje)) return 'hoje';
    if (iso(d) === iso(diaZero(hoje, 1))) return 'amanhã';
    return `${artigoDia(d)} ${DIAS[d.getDay()]}`;
  }

  /** Agrupa dias da semana em faixas: [5,6,0] -> "sex a dom"; [6,0] -> "sáb, dom". */
  function faixasDeDias(dias, curto) {
    const nomes = curto ? DIAS_CURTOS : DIAS;
    const grupos = [];
    SEMANA.filter((d) => dias.includes(d)).forEach((d) => {
      const g = grupos[grupos.length - 1];
      if (g && consecutivos(g[g.length - 1], d)) g.push(d); else grupos.push([d]);
    });
    return grupos.map((g) => {
      if (g.length === 1) return nomes[g[0]];
      if (g.length === 2) return `${nomes[g[0]]}, ${nomes[g[1]]}`;
      return `${nomes[g[0]]} a ${nomes[g[g.length - 1]]}`;
    });
  }
  /** Texto de disponibilidade: "Sáb, dom e feriados", "Sexta a domingo e feriados". */
  function textoDias(dias, { curto = false, feriados = CFG.feriadoCardapioCompleto !== false } = {}) {
    if (dias.length === 7) return 'Todos os dias';
    let txt = faixasDeDias(dias, curto).join(', ');
    txt = feriados ? `${txt} e feriados` : txt.replace(/, ([^,]*)$/, ' e $1');
    return cap(txt);
  }

  /* ------------------------------------------------------------------
     Estado dos produtos vindo do painel da loja (/admin, Supabase):
     esgotado hoje, fora do cardápio e preço.
     O site NÃO espera o Supabase para abrir: usa o último estado guardado
     neste aparelho (ou só o js/cardapio.js, na primeira visita) e confere o
     Supabase em segundo plano. Se mudou algo, a tela se atualiza sozinha.
     ------------------------------------------------------------------ */
  async function carregarEstado() {
    const sb = CFG.supabase || {};
    if (!sb.url || !sb.chave) return null;
    // Chave nova ("publishable") vai na URL: sem cabeçalho extra o navegador
    // não faz a consulta prévia de CORS (uma ida e volta a menos).
    const legado = sb.chave.startsWith('eyJ'); // chave "anon" antiga (JWT) precisa do cabeçalho
    const headers = legado ? { apikey: sb.chave, Authorization: `Bearer ${sb.chave}` } : undefined;
    const chaveNaUrl = legado ? '' : `&apikey=${encodeURIComponent(sb.chave)}`;
    const ctrl = new AbortController();
    const prazo = setTimeout(() => ctrl.abort(), 8000);
    try {
      const r = await fetch(`${sb.url.replace(/\/$/, '')}/rest/v1/produtos_estado?select=id,preco,fora,esgotado_em${chaveNaUrl}`, { headers, signal: ctrl.signal, cache: 'no-store' });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const j = await r.json();
      return Array.isArray(j) ? j : null;
    } catch (e) {
      console.warn('San Remo: painel da loja não respondeu; mantendo o cardápio salvo.', e);
      return null;
    } finally {
      clearTimeout(prazo);
    }
  }
  /** Só o que importa para comparar dois estados (ordem não conta). */
  const assinatura = (estado) => JSON.stringify((estado || [])
    .map((e) => [e.id, e.preco == null ? null : Number(e.preco), !!e.fora, e.esgotado_em || null])
    .sort((a, b) => (a[0] < b[0] ? -1 : 1)));

  /** Cardápio do arquivo + o que a loja mudou no painel. Não altera o original. */
  function aplicarEstado(base, estado) {
    const porId = {};
    (estado || []).forEach((e) => { porId[e.id] = e; });
    return base.map((cat) => ({
      ...cat,
      itens: cat.itens
        .filter((p) => !(porId[p.id] && porId[p.id].fora))
        .map((p) => {
          const e = porId[p.id];
          if (!e) return p;
          const preco = Number(e.preco);
          return { ...p, preco: e.preco != null && preco > 0 ? preco : p.preco, esgotadoEm: e.esgotado_em || null };
        }),
    })).filter((cat) => cat.itens.length);
  }

  /* ------------------------------------------------------------------
     Dados
     ------------------------------------------------------------------ */
  const NOMES_BASE = {}; // nome de todo produto do arquivo (para avisar quando um sai do cardápio)
  window.SANREMO_CARDAPIO.forEach((cat) => cat.itens.forEach((p) => { NOMES_BASE[p.id] = p.nome; }));

  let estadoAtual = memoria.ler(CHAVE_ESTADO, null);
  if (!Array.isArray(estadoAtual)) estadoAtual = null;
  let CARDAPIO = [];
  const PRODUTOS = {};
  function montarCardapio() {
    CARDAPIO = aplicarEstado(window.SANREMO_CARDAPIO, estadoAtual);
    Object.keys(PRODUTOS).forEach((id) => { delete PRODUTOS[id]; });
    CARDAPIO.forEach((cat) => cat.itens.forEach((p) => { PRODUTOS[p.id] = { ...p, categoria: cat.id, cent: centavos(p.preco) }; }));
  }
  montarCardapio();
  const LOJAS = {};
  CFG.lojas.forEach((l) => { LOJAS[l.id] = l; });
  // Pedido do site é encomenda: só entram as lojas que aceitam (as outras são só balcão).
  const LOJAS_ENCOMENDA = CFG.lojas.filter((l) => l.encomenda !== false);
  const LOJAS_BALCAO = CFG.lojas.filter((l) => l.encomenda === false);
  const ENTREGA_ATIVA = !!(CFG.entrega && CFG.entrega.ativa);

  /** Data especial do config: 'feriado' | 'fechado' | { tipo, nome, horario }. */
  const dataEspecial = (data) => {
    const e = (CFG.datasEspeciais || {})[iso(data)];
    return e && typeof e === 'object' ? e : e ? { tipo: e } : null;
  };
  const especial = (data) => (dataEspecial(data) || {}).tipo;

  /** Expediente de uma loja num dia: { aberta, abre, fecha } (minutos; null = não informado). */
  function expediente(loja, data) {
    const esp = especial(data);
    if (esp === 'fechado') return { aberta: false };
    let h = temDia(loja.horarios, data.getDay()) ? loja.horarios[data.getDay()] : undefined;
    if (esp === 'feriado') h = dataEspecial(data).horario || CFG.horarioFeriado || null;
    if (h === undefined) return { aberta: false };
    return { aberta: true, abre: h ? minutos(h[0]) : null, fecha: h ? minutos(h[1]) : null };
  }

  /** Sai nesse dia da semana (ou é feriado)? */
  const saiNoDiaDaSemana = (p, data) => !p.dias || especial(data) === 'feriado' || p.dias.includes(data.getDay());
  /** A loja marcou "esgotado hoje" no painel e o dia é esse. */
  const esgotadoNoDia = (p, data) => !!p.esgotadoEm && p.esgotadoEm === iso(data);
  const itemDisponivel = (p, data) => saiNoDiaDaSemana(p, data) && !esgotadoNoDia(p, data);

  /* ------------------------------------------------------------------
     Carrinho
     ------------------------------------------------------------------ */
  function normalizar(c) {
    const r = {};
    Object.keys(c || {}).forEach((id) => {
      const q = Math.floor(Number(c[id]));
      if (PRODUTOS[id] && q > 0) r[id] = Math.min(q, 99);
    });
    return r;
  }
  let carrinho = normalizar(memoria.ler(CHAVE_CARRINHO, {}));
  const itens = () => Object.keys(carrinho).map((id) => ({ p: PRODUTOS[id], q: carrinho[id] }));
  const qtdTotal = () => itens().reduce((s, i) => s + i.q, 0);
  const valorTotal = () => itens().reduce((s, i) => s + i.p.cent * i.q, 0);

  function mudar(id, delta) {
    if (!PRODUTOS[id]) return;
    const antes = carrinho[id] || 0;
    const q = Math.max(0, Math.min(99, antes + delta));
    if (q === antes) return;
    if (q) carrinho[id] = q; else delete carrinho[id];
    memoria.gravar(CHAVE_CARRINHO, carrinho);
    atualizar(id);
    if (delta > 0) pulsar();
  }

  /* ------------------------------------------------------------------
     Pedido em andamento (dia, loja, horário, dados do cliente)
     ------------------------------------------------------------------ */
  const cliente = memoria.ler(CHAVE_CLIENTE, {}) || {};
  const rascunho = memoria.ler(CHAVE_RASCUNHO, {}) || {};
  const pedido = {
    modo: cliente.modo === 'entrega' && ENTREGA_ATIVA ? 'entrega' : 'retirar',
    loja: LOJAS_ENCOMENDA.some((l) => l.id === cliente.loja) ? cliente.loja : (LOJAS_ENCOMENDA[0] || CFG.lojas[0]).id,
    data: texto(rascunho.data) || null,
    hora: texto(rascunho.hora),
    obs: texto(rascunho.obs),
    nome: texto(cliente.nome),
    endereco: texto(cliente.endereco),
    bairro: texto(cliente.bairro),
    complemento: texto(cliente.complemento),
    pagamento: (CFG.pagamentos || []).includes(cliente.pagamento) ? cliente.pagamento : '',
    troco: '',
  };
  function guardarPedido() {
    const p = pedido;
    memoria.gravar(CHAVE_CLIENTE, { modo: p.modo, loja: p.loja, pagamento: p.pagamento, nome: p.nome, endereco: p.endereco, bairro: p.bairro, complemento: p.complemento });
    memoria.gravar(CHAVE_RASCUNHO, { data: p.data, hora: p.hora, obs: p.obs });
  }

  const diaPedido = () => (pedido.data ? deIso(pedido.data) : null);
  const baseEntrega = () => LOJAS[CFG.entrega && CFG.entrega.lojaBase] || CFG.lojas[0];
  const baseAgenda = () => (pedido.modo === 'entrega' ? baseEntrega() : LOJAS[pedido.loja]);

  function opcoesHorario(loja, data) {
    const ex = expediente(loja, data);
    if (!ex.aberta) return [];
    const agora = new Date();
    const hoje = iso(data) === iso(agora);
    const ops = [];
    if (ex.abre === null) {
      if (hoje) ops.push({ v: 'asap', t: 'Assim que possível' });
      ops.push({ v: 'combinar', t: 'Combinar o horário pelo WhatsApp' });
      return ops;
    }
    const passo = 30;
    const folga = CFG.antecedenciaMinutos ?? 30;
    const agoraMin = agora.getHours() * 60 + agora.getMinutes();
    let inicio = ex.abre;
    if (hoje) {
      if (agoraMin >= ex.abre && agoraMin < ex.fecha - folga) ops.push({ v: 'asap', t: 'Assim que possível' });
      inicio = Math.max(inicio, Math.ceil((agoraMin + folga) / passo) * passo);
    }
    for (let m = inicio; m <= ex.fecha - passo; m += passo) ops.push({ v: String(m), t: hora(m) });
    return ops;
  }

  /** Próximos dias, com as lojas que atendem encomenda em cada um. */
  function diasDoPedido() {
    const hoje = diaZero(new Date());
    const lista = [];
    for (let i = 0; i < (CFG.diasParaAgendar || 7); i++) {
      const d = diaZero(hoje, i);
      const lojas = pedido.modo === 'entrega'
        ? [baseEntrega()].filter((l) => opcoesHorario(l, d).length > 0)
        : LOJAS_ENCOMENDA.filter((l) => opcoesHorario(l, d).length > 0);
      const rotulo = i === 0 ? 'Hoje' : i === 1 ? 'Amanhã' : cap(DIAS_CURTOS[d.getDay()]);
      const sub = i <= 1 ? `${DIAS_CURTOS[d.getDay()]} ${ddmm(d)}` : ddmm(d);
      lista.push({ d, lojas, ok: lojas.length > 0, rotulo, sub });
    }
    return lista;
  }

  /** Deixa dia, loja e horário sempre válidos (defaults inteligentes). */
  function ajustarAgenda() {
    const dias = diasDoPedido();
    if (!dias.some((x) => x.ok && iso(x.d) === pedido.data)) {
      // primeiro dia em que tudo o que já está no pedido sai; senão, o primeiro dia aberto
      const tudoSai = (x) => itens().every(({ p }) => itemDisponivel(p, x.d));
      const alvo = dias.find((x) => x.ok && tudoSai(x)) || dias.find((x) => x.ok);
      pedido.data = alvo ? iso(alvo.d) : null;
      pedido.hora = '';
    }
    const dia = dias.find((x) => iso(x.d) === pedido.data) || null;
    if (pedido.modo === 'retirar' && dia && !dia.lojas.some((l) => l.id === pedido.loja)) {
      pedido.loja = dia.lojas[0].id;
      pedido.hora = '';
    }
    const ops = dia ? opcoesHorario(baseAgenda(), dia.d) : [];
    if (!ops.some((o) => o.v === pedido.hora)) {
      pedido.hora = ops.length === 1 || (ops[0] && ops[0].v === 'asap') ? ops[0].v : '';
    }
    return { dias, dia, ops };
  }

  function errosRetirada() {
    const { dia } = ajustarAgenda();
    const e = {};
    if (pedido.modo === 'entrega') {
      if (!pedido.endereco.trim()) e.endereco = 'Informe a rua e o número.';
      if (!pedido.bairro.trim()) e.bairro = 'Informe o bairro.';
    }
    if (!dia) e.data = 'Escolha o dia.';
    else if (!pedido.hora) e.hora = 'Escolha o horário.';
    return e;
  }
  const retiradaValida = () => !Object.keys(errosRetirada()).length;

  const indisponiveis = () => {
    const d = diaPedido();
    return d ? itens().filter(({ p }) => !itemDisponivel(p, d)).map(({ p }) => p) : [];
  };

  /* ------------------------------------------------------------------
     Etapas
     ------------------------------------------------------------------ */
  const categoria = (id) => CARDAPIO.find((c) => c.id === id);
  /** Itens da categoria que saem no dia do pedido (os esgotados continuam à vista, apagados). */
  const itensDoDia = (cat) => { const d = diaPedido(); return cat.itens.filter((p) => !d || saiNoDiaDaSemana(p, d)); };
  const categoriasDoDia = () => CARDAPIO.filter((c) => itensDoDia(c).length > 0);
  const passos = () => ['retirada', ...categoriasDoDia().map((c) => c.id), 'enviar'];
  const nomePasso = (p) => (p === 'retirada' ? (ENTREGA_ATIVA ? 'Receber' : 'Retirada') : p === 'enviar' ? 'Enviar' : (categoria(p) || {}).titulo || p);

  function cabecalho(p) {
    if (p === 'retirada') {
      if (ENTREGA_ATIVA) return { titulo: 'Como e quando receber?', desc: 'Escolha se retira na loja ou recebe em casa, e para quando.' };
      return { titulo: 'Para quando?', desc: '' }; // título da tela = a pergunta do dia (legend fica só para leitor de tela)
    }
    if (p === 'enviar') return { titulo: 'Confira e envie', desc: 'O pedido vai pronto para o WhatsApp da loja. Lá é só tocar em enviar.' };
    if (p === 'enviado') return { titulo: 'Pedido pronto no WhatsApp!', desc: 'Agora é só tocar em enviar na conversa. A loja confirma o pedido e o horário por lá.' };
    const c = categoria(p);
    // destaque (maionese): só o título, sem texto, para a foto e os preços aparecerem logo abaixo
    if (c.destaque) return { titulo: c.titulo, desc: '' };
    return { titulo: c.titulo, desc: c.descricao || '' };
  }

  /* --- cardápio (etapas de categoria) --- */
  const porUnidade = (u) => (u ? `por ${u}` : '');
  /** Produto sem foto (ainda) mostra o logo no lugar. */
  const LOGO = 'img/logo.webp';
  const fotoDe = (p) => p.foto || LOGO;
  const semFoto = (p) => (p.foto ? '' : ' sem-foto');

  /** Controle de quantidade. No cardápio, item esgotado no dia do pedido mostra o selo em vez de "Adicionar". */
  function htmlControle(id, noCardapio = false) {
    const p = PRODUTOS[id];
    const q = carrinho[id] || 0;
    const d = diaPedido();
    if (!q && noCardapio && d && esgotadoNoDia(p, d)) return '<span class="selo-esgotado">Esgotado hoje</span>';
    if (!q) {
      return `<button type="button" class="btn-add" data-add="${id}">${ico('mais')}<span>Adicionar</span><span class="visualmente-oculto"> ${esc(p.nome)}</span></button>`;
    }
    return `<div class="passo" role="group" aria-label="Quantidade de ${esc(p.nome)}">
        <button type="button" data-menos="${id}" aria-label="${q === 1 ? 'Tirar do pedido' : 'Diminuir'}: ${esc(p.nome)}">${ico(q === 1 ? 'lixo' : 'menos')}</button>
        <output aria-live="polite">${q}</output>
        <button type="button" data-mais="${id}" aria-label="Aumentar: ${esc(p.nome)}">${ico('mais')}</button>
      </div>`;
  }

  function htmlDestaque(cat, lista) {
    const d = diaPedido();
    return `<div class="destaque no-escuro">
        <div class="destaque__foto"><img src="${esc(cat.foto)}" alt="" width="800" height="533"></div>
        <div class="destaque__info">
          <ul class="tamanhos" aria-label="Tamanhos">
            ${lista.map((p) => `<li class="tamanho${d && esgotadoNoDia(p, d) ? ' esgotado' : ''}">
              <div class="tamanho__txt"><span class="tamanho__nome">${esc(p.tamanho || p.nome)}</span><span class="tamanho__det">${esc(p.detalhe)}</span></div>
              <div class="tamanho__lado"><span class="tamanho__preco">${dinheiro(PRODUTOS[p.id].cent)}</span><div class="acao" data-acao="${p.id}">${htmlControle(p.id, true)}</div></div>
            </li>`).join('')}
          </ul>
        </div>
      </div>`;
  }

  function htmlProduto(p) {
    const d = diaPedido();
    return `<article class="produto${d && esgotadoNoDia(p, d) ? ' esgotado' : ''}" id="p-${p.id}">
        <div class="produto__foto${semFoto(p)}"><img src="${esc(fotoDe(p))}" alt="${p.foto ? esc(p.nome) : ''}" width="675" height="450" loading="lazy"></div>
        <div class="produto__info">
          <h2 class="produto__nome">${esc(p.nome)}</h2>
          <p class="produto__detalhe">${esc(p.detalhe)}</p>
          <div class="produto__rodape">
            <p class="preco">${dinheiro(PRODUTOS[p.id].cent)}<small>${esc(porUnidade(p.unidade))}</small></p>
            <div class="acao" data-acao="${p.id}">${htmlControle(p.id, true)}</div>
          </div>
        </div>
      </article>`;
  }

  function htmlCategoria(cat) {
    const lista = itensDoDia(cat);
    return `<div data-catalogo>${cat.destaque ? htmlDestaque(cat, lista) : `<div class="grade">${lista.map(htmlProduto).join('')}</div>`}</div>`;
  }

  /* --- etapa: retirada (dia, loja e horário) --- */
  function notaDia(dias, dia) {
    if (!dia) return '';
    const linhas = [];
    if (especial(dia.d) === 'feriado') linhas.push(`${dataEspecial(dia.d).nome || 'Feriado'}: cardápio completo.`);
    const total = Object.keys(PRODUTOS).length;
    const sai = (d) => Object.values(PRODUTOS).filter((p) => saiNoDiaDaSemana(p, d)).length;
    if (sai(dia.d) < total) {
      const completos = dias.filter((y) => y.ok && sai(y.d) === total).slice(0, 2);
      linhas.push(`${cap(nomeDoDia(dia.d))} o cardápio é reduzido.${completos.length ? ` Cardápio completo ${listaTexto(completos.map((y) => nomeDoDia(y.d)))}.` : ''}`);
    }
    return linhas.length ? `<p class="nota">${esc(linhas.join(' '))}</p>` : '';
  }

  function htmlOpcaoLoja(l, dia) {
    let info = '';
    let ok = true;
    if (dia) {
      const ex = expediente(l, dia.d);
      ok = dia.lojas.includes(l);
      info = !ex.aberta ? `Fechada ${nomeDoDia(dia.d)}`
        : !ok ? 'Sem horário disponível hoje'
          : ex.abre === null ? 'Horário combinado pelo WhatsApp'
            : `Aberta das ${hora(ex.abre)} às ${hora(ex.fecha)}`;
    }
    return `<label class="opcao-loja">
        <input type="radio" name="loja" value="${l.id}"${ok ? '' : ' disabled'}${ok && pedido.loja === l.id ? ' checked' : ''}>
        <span><b>${esc(l.nome)}${l.selo ? `<em>${esc(l.selo)}</em>` : ''}</b><small>${esc(l.endereco)}</small>${info ? `<small class="opcao-loja__info">${esc(info)}</small>` : ''}</span>
      </label>`;
  }

  function htmlRetirada() {
    const { dias, dia, ops } = ajustarAgenda();
    const h = [];
    if (ENTREGA_ATIVA) {
      h.push(`<fieldset class="grupo"><legend>Como você quer receber?</legend><div class="modos">
        ${[['retirar', 'loja', 'Retirar na loja', 'Sem taxa'], ['entrega', 'moto', 'Entrega', 'Taxa a combinar']].map(([v, i, t, s]) => `<label class="opcao">
          <input type="radio" name="modo" value="${v}"${pedido.modo === v ? ' checked' : ''}><span>${ico(i)}<b>${t}</b><small>${s}</small></span>
        </label>`).join('')}</div></fieldset>`);
    }
    if (!dias.some((x) => x.ok)) {
      h.push(`<div class="alerta"><p class="alerta__tit">${ico('alerta')}Sem horários para encomenda nos próximos dias</p>
        <p>Fale com a gente pelo WhatsApp para combinar o pedido.</p></div>`);
    }
    h.push(`<fieldset class="grupo" data-campo="data"><legend${ENTREGA_ATIVA ? '' : ' class="visualmente-oculto"'}>Para quando?</legend>
        <div class="dias">${dias.map((x) => `<label class="dia">
          <input type="radio" name="data" value="${iso(x.d)}"${x.ok ? '' : ' disabled'}${iso(x.d) === pedido.data ? ' checked' : ''}>
          <span><b>${esc(x.rotulo)}</b><small>${x.ok ? esc(x.sub) : 'fechado'}</small></span>
        </label>`).join('')}</div>
        ${notaDia(dias, dia)}
      </fieldset>`);
    if (pedido.modo === 'retirar') {
      const n = LOJAS_BALCAO.length;
      const balcao = n ? `${n === 1 ? 'A loja' : 'As lojas'} ${listaTexto(LOJAS_BALCAO.map((l) => l.nome))} ${n === 1 ? 'atende' : 'atendem'} só no balcão, sem encomenda.` : '';
      h.push(`<fieldset class="grupo"><legend>Em qual loja?</legend>
          <div class="lista-lojas">${LOJAS_ENCOMENDA.map((l) => htmlOpcaoLoja(l, dia)).join('')}</div>
          ${balcao ? `<p class="nota">${esc(balcao)}</p>` : ''}
        </fieldset>`);
    } else {
      h.push(`<fieldset class="grupo"><legend>Endereço de entrega</legend>
          <label class="campo" data-campo="endereco"><span>Rua e número</span><input name="endereco" autocomplete="address-line1" placeholder="Ex.: Rua Brigadeiro Franco, 1500" value="${esc(pedido.endereco)}"></label>
          <label class="campo" data-campo="bairro"><span>Bairro</span><input name="bairro" autocomplete="address-level3" value="${esc(pedido.bairro)}"></label>
          <label class="campo"><span>Complemento ou referência <i>(opcional)</i></span><input name="complemento" autocomplete="address-line2" placeholder="Ex.: ap. 32, bloco B" value="${esc(pedido.complemento)}"></label>
          ${CFG.entrega && CFG.entrega.aviso ? `<p class="nota">${esc(CFG.entrega.aviso)}</p>` : ''}
        </fieldset>`);
    }
    let notaHora = '';
    if (dia) {
      const ex = expediente(baseAgenda(), dia.d);
      if (ex.abre === null) notaHora = 'O horário deste dia é confirmado pelo WhatsApp.';
      else if (pedido.modo === 'entrega') notaHora = `Entregas das ${hora(ex.abre)} às ${hora(ex.fecha)} ${nomeDoDia(dia.d)}.`;
    }
    h.push(`<div class="grupo">
        <label class="campo" data-campo="hora"><span>Horário</span>
          <select name="hora"${ops.length ? '' : ' disabled'}><option value="">${ops.length ? 'Escolha o horário' : 'Sem horário neste dia'}</option>${ops.map((o) => `<option value="${o.v}"${o.v === pedido.hora ? ' selected' : ''}>${esc(o.t)}</option>`).join('')}</select>
        </label>
        ${notaHora ? `<p class="nota">${esc(notaHora)}</p>` : ''}
      </div>`);
    h.push(`<div data-alerta-box>${htmlAlerta()}</div>`);
    return h.join('');
  }

  /** Itens do pedido que não saem (ou esgotaram) no dia escolhido. */
  function htmlAlerta() {
    const lista = indisponiveis();
    if (!lista.length) return '';
    const d = diaPedido();
    const artigo = artigoDia(d);
    const porDia = lista.some((p) => !saiNoDiaDaSemana(p, d));
    return `<div class="alerta" role="status">
        <p class="alerta__tit">${ico('alerta')}${lista.length === 1 ? 'Um item do pedido não sai' : 'Alguns itens do pedido não saem'} ${artigo} ${DIAS[d.getDay()]}</p>
        <ul>${lista.map((p) => `<li><b>${esc(p.nome)}</b>: ${saiNoDiaDaSemana(p, d) ? 'esgotado hoje' : `só ${esc(textoDias(p.dias).toLowerCase())}`}</li>`).join('')}</ul>
        <p>Escolha outro dia ou tire ${lista.length === 1 ? 'o item' : 'os itens'} do pedido.${porDia ? ` Se ${artigo === 'no' ? 'o' : 'a'} ${DIAS[d.getDay()]} for feriado, pode enviar assim mesmo.` : ''}</p>
        <button type="button" class="btn-link" data-remover-indisponiveis>Tirar ${lista.length === 1 ? 'esse item' : 'esses itens'} do pedido</button>
      </div>`;
  }

  /* --- etapa: conferir e enviar --- */
  function htmlItens() {
    const d = diaPedido();
    return itens().map(({ p, q }) => {
      const fora = d && !itemDisponivel(p, d);
      return `<li class="item" data-item="${p.id}">
          <img class="${semFoto(p).trim()}" src="${esc(fotoDe(p))}" alt="" width="56" height="56" loading="lazy">
          <div class="item__info">
            <span class="item__nome">${esc(p.nome)}</span>
            <span class="item__preco">${dinheiro(p.cent)} ${esc(porUnidade(p.unidade))}</span>
            ${fora ? `<span class="chip-dias">${ico('alerta')}${esgotadoNoDia(p, d) ? 'Esgotado hoje' : 'Não sai neste dia'}</span>` : ''}
          </div>
          <div class="item__lado"><span class="item__total" data-linha-total="${p.id}">${dinheiro(p.cent * q)}</span><div class="acao" data-acao="${p.id}">${htmlControle(p.id)}</div></div>
        </li>`;
    }).join('');
  }

  function htmlSugestoes() {
    const d = diaPedido();
    const temMaionese = Object.keys(carrinho).some((id) => PRODUTOS[id].categoria === 'maionese');
    const lista = (CFG.sugestoes || [])
      .filter((id) => PRODUTOS[id] && !carrinho[id] && !(PRODUTOS[id].categoria === 'maionese' && temMaionese))
      .filter((id) => !d || itemDisponivel(PRODUTOS[id], d))
      .slice(0, 2);
    if (!qtdTotal() || !lista.length) return '';
    return `<div class="sugestoes"><p class="sugestoes__titulo">Combina com o seu pedido</p>
      <ul class="sugestoes__lista">${lista.map((id) => {
        const p = PRODUTOS[id];
        return `<li class="sugestao"><img class="${semFoto(p).trim()}" src="${esc(fotoDe(p))}" alt="" width="44" height="44" loading="lazy">
          <span><b>${esc(p.nome)}</b><small>${dinheiro(p.cent)}</small></span>
          <button type="button" class="btn-add" data-add="${id}">${ico('mais')}<span>Adicionar</span><span class="visualmente-oculto"> ${esc(p.nome)}</span></button></li>`;
      }).join('')}</ul></div>`;
  }

  function quandoTexto() {
    const d = diaPedido();
    if (!d) return '';
    const agora = new Date();
    const prefixo = iso(d) === iso(agora) ? 'hoje, ' : iso(d) === iso(diaZero(agora, 1)) ? 'amanhã, ' : '';
    const h = pedido.hora === 'asap' ? 'assim que possível' : pedido.hora === 'combinar' ? 'horário a combinar' : pedido.hora ? `às ${hora(Number(pedido.hora))}` : '';
    return `${prefixo}${DIAS[d.getDay()]} ${ddmm(d)}${h ? `, ${h}` : ''}`;
  }

  function htmlPagamento() {
    return `<fieldset class="grupo"><legend>Pagamento na entrega</legend>
        <div class="chips">${(CFG.pagamentos || []).map((f) => `<label class="chip">
          <input type="radio" name="pagamento" value="${esc(f)}"${pedido.pagamento === f ? ' checked' : ''}><span>${esc(f)}</span>
        </label>`).join('')}</div>
        ${/dinheiro/i.test(pedido.pagamento) ? `<label class="campo"><span>Troco para quanto? <i>(opcional)</i></span><input name="troco" inputmode="decimal" placeholder="Ex.: 100" value="${esc(pedido.troco)}"></label>` : ''}
      </fieldset>`;
  }

  function htmlEnviar() {
    const primeira = passos()[1] || 'retirada';
    if (!qtdTotal()) {
      return `<div class="vazio">
          <div class="vazio__icone">${ico('sacola')}</div>
          <p class="vazio__titulo">Seu pedido está vazio</p>
          <p>Que tal começar pela maionese mais famosa de Curitiba?</p>
          <button type="button" class="btn btn--vinho" data-ir-passo="${primeira}">Escolher os itens</button>
        </div>`;
    }
    const entrega = pedido.modo === 'entrega';
    const loja = baseAgenda();
    return `<section class="cartao" aria-labelledby="t-itens">
        <div class="cartao__topo"><h2 id="t-itens">Itens</h2><button type="button" class="btn-link" data-ir-passo="${primeira}">Adicionar mais</button></div>
        <ul class="itens" data-itens>${htmlItens()}</ul>
        <p class="cartao__total"><span>Total dos itens</span><strong data-total>${dinheiro(valorTotal())}</strong></p>
        <p class="nota">${entrega ? '+ taxa de entrega, confirmada pelo WhatsApp.' : 'Você paga na loja, na hora de retirar.'}</p>
      </section>
      <div data-alerta-box>${htmlAlerta()}</div>
      <div data-sugestoes>${htmlSugestoes()}</div>
      <section class="cartao" aria-labelledby="t-retirada">
        <div class="cartao__topo"><h2 id="t-retirada">${entrega ? 'Entrega' : 'Retirada'}</h2><button type="button" class="btn-link" data-ir-passo="retirada">Alterar</button></div>
        ${entrega
          ? `<p class="cartao__linha">${ico('moto')}<span>${esc(pedido.endereco)} — ${esc(pedido.bairro)}${pedido.complemento ? `<br>${esc(pedido.complemento)}` : ''}</span></p>`
          : `<p class="cartao__linha">${ico('loja')}<span><b>Loja ${esc(loja.nome)}</b><br>${esc(loja.endereco)}</span></p>`}
        <p class="cartao__linha">${ico('cal')}<span>${esc(cap(quandoTexto()))}</span></p>
      </section>
      <label class="campo" data-campo="nome"><span>Seu nome</span><input name="nome" autocomplete="name" enterkeyhint="send" placeholder="Para a loja saber de quem é o pedido" value="${esc(pedido.nome)}"></label>
      ${entrega ? htmlPagamento() : ''}
      <label class="campo"><span>Observações <i>(opcional)</i></span><textarea name="obs" rows="2" placeholder="Ex.: separar em duas sacolas, maionese bem gelada…">${esc(pedido.obs)}</textarea></label>
      <p class="nota nota--privacidade">O pedido vai para a loja pelo WhatsApp. O site não guarda seus dados: o nome fica salvo só neste aparelho, para o próximo pedido. <a href="privacidade.html" target="_blank" rel="noopener">Política de privacidade</a></p>`;
  }

  /* --- etapa: enviado --- */
  function htmlEnviado() {
    const onde = pedido.modo === 'entrega' ? 'Entrega' : `Retirada na loja <b>${esc(baseAgenda().nome)}</b>`;
    return `<div class="enviado">
        <p class="cartao enviado__resumo">${onde}, ${esc(quandoTexto())}.<br>Total dos itens: <b>${dinheiro(valorTotal())}</b></p>
        <a class="btn btn--wpp btn--bloco btn--grande" href="${esc(ultimoLink || linkWhatsApp(''))}" target="_blank" rel="noopener">${ico('wpp')}Abrir o WhatsApp de novo</a>
        <button type="button" class="btn btn--leve btn--bloco" data-novo-pedido>Fazer um novo pedido</button>
        <p class="nota">Seu pedido fica salvo neste aparelho até você começar um novo.</p>
      </div>`;
  }

  /* ------------------------------------------------------------------
     Tela do fluxo
     ------------------------------------------------------------------ */
  const inicio = $('[data-inicio]');
  const rodape = $('[data-rodape]');
  const fluxo = $('[data-fluxo]');
  const form = $('[data-fluxo-form]');
  const conteudo = $('[data-fluxo-conteudo]');
  const titulo = $('[data-fluxo-titulo]');
  let emFluxo = false;
  let passoAtual = null;
  let ultimaRota = null;
  // Só aceita de volta um link do WhatsApp (o valor vem do localStorage e vira href).
  const linkDoWhatsApp = (u) => (/^https:\/\/(api\.whatsapp\.com|wa\.me)\//.test(u) ? u : '');
  let ultimoLink = linkDoWhatsApp(texto(memoria.ler(CHAVE_ENVIO, '')));

  function renderTrilha(lista, i) {
    $('[data-trilha]').innerHTML = lista.map((p, k) => {
      const nome = `<span class="trilha__nome">${esc(nomePasso(p))}</span>`;
      if (k < i) return `<li class="feito"><button type="button" class="trilha__item" data-ir-passo="${p}">${nome}<span class="visualmente-oculto"> (feito, voltar para esta etapa)</span></button></li>`;
      return `<li${k === i ? ' class="atual" aria-current="step"' : ''}><span class="trilha__item">${nome}</span></li>`;
    }).join('');
    const voltar = $('[data-voltar]');
    voltar.setAttribute('aria-label', `Voltar para ${i > 0 ? nomePasso(lista[i - 1]).toLowerCase() : 'o início'}`);
  }

  function renderBarra() {
    const barra = $('[data-fluxo-barra]');
    const btn = $('[data-avancar]');
    barra.hidden = passoAtual === 'enviado';
    if (barra.hidden) return;
    if (passoAtual === 'enviar') {
      btn.className = 'btn btn--wpp btn--grande';
      btn.innerHTML = `${ico('wpp')}Enviar pelo WhatsApp`;
      btn.hidden = !qtdTotal();
      return;
    }
    const cat = categoria(passoAtual);
    const pular = !!cat && !cat.itens.some((p) => carrinho[p.id]);
    btn.hidden = false;
    btn.className = `btn ${pular ? 'btn--contorno' : 'btn--vinho'} btn--grande`;
    btn.innerHTML = `${pular ? 'Pular' : 'Continuar'} ${ico('seta')}`;
  }

  function renderPasso() {
    if (passoAtual !== 'enviado') ajustarAgenda(); // o dia padrão define quais categorias viram etapa
    const lista = passos();
    const i = lista.indexOf(passoAtual);
    const enviado = passoAtual === 'enviado';
    const cat = categoria(passoAtual);
    const cab = cabecalho(passoAtual);
    fluxo.classList.toggle('fluxo--enviado', enviado);
    fluxo.classList.toggle('fluxo--estreito', !cat);
    $('[data-fluxo-cab]').hidden = enviado;
    if (!enviado) renderTrilha(lista, i);
    const sobre = $('[data-fluxo-passo]');
    sobre.hidden = enviado;
    sobre.textContent = i === lista.length - 1 ? 'Último passo' : `Passo ${i + 1} de ${lista.length}${cat && cat.sobretitulo ? ` · ${cat.sobretitulo}` : ''}`;
    $('[data-fluxo-check]').hidden = !enviado;
    titulo.textContent = cab.titulo;
    const desc = $('[data-fluxo-desc]');
    desc.textContent = cab.desc;
    desc.hidden = !cab.desc;
    conteudo.innerHTML = passoAtual === 'retirada' ? htmlRetirada()
      : passoAtual === 'enviar' ? htmlEnviar()
        : enviado ? htmlEnviado()
          : htmlCategoria(cat);
    renderBarra();
    if (i >= 0) preCarregarFotos(categoria(lista[i + 1]));
  }

  /** Baixa em segundo plano as fotos da próxima etapa: ao avançar, elas já aparecem. */
  const fotosBaixadas = new Set();
  function preCarregarFotos(cat) {
    const rede = navigator.connection;
    if (!cat || (rede && (rede.saveData || /2g/.test(rede.effectiveType || '')))) return;
    const fotos = cat.destaque ? [cat.foto] : itensDoDia(cat).map((p) => p.foto);
    const baixar = () => fotos.forEach((src) => {
      if (!src || fotosBaixadas.has(src)) return;
      fotosBaixadas.add(src);
      const img = new Image();
      img.decoding = 'async';
      img.src = src;
    });
    if ('requestIdleCallback' in window) window.requestIdleCallback(baixar, { timeout: 1500 }); else setTimeout(baixar, 300);
  }

  /** Re-renderiza a etapa atual (ex.: mudou o dia) mantendo o foco no campo que mudou. */
  function rerender(el) {
    const sel = el && el.name ? `[name="${el.name}"]${el.type === 'radio' ? `[value="${CSS.escape(el.value)}"]` : ''}` : null;
    renderPasso();
    const alvo = sel && $(sel, form);
    if (alvo && !alvo.disabled) alvo.focus({ preventScroll: true });
  }

  function mostrarFluxo(passo) {
    const trocou = !emFluxo || passo !== passoAtual;
    emFluxo = true;
    passoAtual = passo;
    inicio.hidden = true;
    rodape.hidden = true;
    fluxo.hidden = false;
    document.body.classList.add('em-fluxo');
    renderPasso();
    atualizarResumo();
    if (!trocou) return;
    form.classList.remove('entra'); void form.offsetWidth; form.classList.add('entra');
    rolar();
    titulo.focus({ preventScroll: true });
  }

  function mostrarInicio(hash) {
    const vinhaDoFluxo = emFluxo;
    emFluxo = false;
    passoAtual = null;
    fluxo.hidden = true;
    inicio.hidden = false;
    rodape.hidden = false;
    document.body.classList.remove('em-fluxo');
    if (vinhaDoFluxo) { // navegação comum na página: o navegador já rola até a âncora sozinho
      const alvo = hash && hash !== '#inicio' && hash.length > 1 ? document.getElementById(hash.slice(1)) : null;
      rolar(alvo);
    }
    // mede o botão do hero agora, sem esperar o observer (evita o botão fixo piscar)
    const cta = $('.hero__cta');
    if (cta) {
      const r = cta.getBoundingClientRect();
      ctaNaTela = r.bottom > $('[data-topo]').offsetHeight && r.top < window.innerHeight;
    }
    atualizarResumo();
  }

  /* ------------------------------------------------------------------
     Rotas: #pedido/<etapa>. Qualquer outro endereço mostra o início.
     ------------------------------------------------------------------ */
  /** Etapa que pode ser mostrada agora (não deixa pular a retirada nem enviar vazio). */
  function etapaPermitida(passo) {
    ajustarAgenda();
    const lista = passos();
    if (passo === 'enviado') return qtdTotal() && ultimoLink ? 'enviado' : etapaPermitida('enviar');
    if (!lista.includes(passo) || passo === 'retirada') return 'retirada';
    if (!retiradaValida()) return 'retirada';
    if (passo === 'enviar' && !qtdTotal()) return lista[1] || 'retirada';
    return passo;
  }

  function rota(forcar) {
    const h = location.hash;
    if (h === ultimaRota && !forcar) return;
    ultimaRota = h;
    const m = h.match(/^#pedido(?:\/([\w-]+))?$/);
    if (!m) { mostrarInicio(h); return; }
    // "#pedido" sozinho continua de onde parou: com itens, vai para a conferência
    const passo = etapaPermitida(m[1] || (qtdTotal() ? 'enviar' : 'retirada'));
    const certo = `#pedido/${passo}`;
    if (certo !== h) { history.replaceState(history.state, '', certo); ultimaRota = certo; }
    mostrarFluxo(passo);
  }

  function navegar(hash) {
    if (hash === location.hash) return;
    history.pushState({ de: emFluxo ? passoAtual : 'inicio' }, '', hash);
    rota();
  }

  /** "Voltar" usa o histórico quando a etapa anterior foi a última visitada (o voltar do celular fica igual). */
  function voltar() {
    const lista = passos();
    const i = lista.indexOf(passoAtual);
    const alvo = i > 0 ? `#pedido/${lista[i - 1]}` : '#inicio';
    const de = history.state && history.state.de;
    const deHash = de === 'inicio' ? '#inicio' : de ? `#pedido/${de}` : '';
    if (deHash === alvo) { history.back(); return; }
    history.replaceState(null, '', alvo);
    rota();
  }

  /* ------------------------------------------------------------------
     Avançar, validar e enviar
     ------------------------------------------------------------------ */
  const ALVO_ERRO = { data: 'input[name="data"]:not([disabled])', hora: 'select', nome: 'input', endereco: 'input', bairro: 'input' };

  function limparErro(nome) {
    const campo = $(`[data-campo="${nome}"]`, conteudo);
    if (!campo) return;
    campo.classList.remove('com-erro');
    const msg = $(':scope > .erro', campo);
    if (msg) msg.remove();
    $$(ALVO_ERRO[nome], campo).forEach((el) => { el.removeAttribute('aria-invalid'); el.removeAttribute('aria-describedby'); });
  }

  /** Mostra os erros junto dos campos e põe o foco no primeiro. Devolve true se havia erro. */
  function mostrarErros(erros) {
    Object.keys(ALVO_ERRO).forEach(limparErro);
    const nomes = Object.keys(erros);
    nomes.forEach((nome) => {
      const campo = $(`[data-campo="${nome}"]`, conteudo);
      if (!campo) return;
      campo.classList.add('com-erro');
      const msg = document.createElement('small');
      msg.className = 'erro';
      msg.id = `erro-${nome}`;
      msg.textContent = erros[nome];
      campo.appendChild(msg);
      $$(ALVO_ERRO[nome], campo).forEach((el) => { el.setAttribute('aria-invalid', 'true'); el.setAttribute('aria-describedby', msg.id); });
    });
    if (!nomes.length) return false;
    const campo = $(`[data-campo="${nomes[0]}"]`, conteudo);
    const el = campo && $(ALVO_ERRO[nomes[0]], campo);
    if (el) el.focus(); else if (campo) campo.scrollIntoView({ block: 'center' });
    return true;
  }

  function avancar() {
    if (passoAtual === 'enviar') { enviar(); return; }
    if (passoAtual === 'retirada' && mostrarErros(errosRetirada())) return;
    const lista = passos();
    const prox = lista[lista.indexOf(passoAtual) + 1];
    if (!prox) return;
    if (prox === 'enviar' && !qtdTotal()) { avisar('Adicione pelo menos um item para continuar.'); return; }
    navegar(`#pedido/${prox}`);
  }

  function montarMensagem() {
    const d = diaPedido();
    const L = [];
    L.push(CFG.mensagemAbertura || 'Olá! Quero fazer um pedido.');
    L.push('');
    L.push('*PEDIDO*');
    itens().forEach(({ p, q }) => {
      const un = p.unidade && p.unidade !== 'unidade' ? ` (${p.unidade})` : '';
      L.push(`${q}x ${p.nome}${un} — ${dinheiro(p.cent * q)}`);
    });
    L.push(`*Total: ${dinheiro(valorTotal())}*${pedido.modo === 'entrega' ? ' + entrega' : ''}`);
    L.push('');
    L.push(`*Nome:* ${pedido.nome.trim()}`);
    if (pedido.modo === 'retirar') {
      const loja = LOJAS[pedido.loja];
      L.push(`*Retirada:* loja ${loja.nome} (${loja.endereco})`);
    } else {
      L.push(`*Entrega:* ${pedido.endereco.trim()} — ${pedido.bairro.trim()}`);
      if (pedido.complemento.trim()) L.push(`*Complemento:* ${pedido.complemento.trim()}`);
    }
    L.push(`*Quando:* ${quandoTexto()}`);
    if (pedido.modo === 'entrega' && pedido.pagamento) {
      const troco = pedido.troco.replace(/[^\d,.]/g, '');
      L.push(`*Pagamento:* ${pedido.pagamento}${/dinheiro/i.test(pedido.pagamento) && troco ? ` (troco para R$ ${troco})` : ''}`);
    }
    if (pedido.obs.trim()) L.push(`*Observações:* ${pedido.obs.trim()}`);
    const faltam = indisponiveis();
    const nomes = (lista) => lista.map((p) => p.nome.toLowerCase()).join(', ');
    const foraDoDia = faltam.filter((p) => !saiNoDiaDaSemana(p, d));
    const esgotados = faltam.filter((p) => saiNoDiaDaSemana(p, d));
    if (foraDoDia.length) L.push(`_Obs.: escolhi um dia em que ${nomes(foraDoDia)} normalmente não sai._`);
    if (esgotados.length) L.push(`_Obs.: o site mostrava ${nomes(esgotados)} como esgotado neste dia._`);
    L.push('');
    L.push('Pode confirmar, por favor?');
    return L.join('\n');
  }

  function registrarConversao(cent) {
    try {
      const ga = CFG.googleAds;
      if (typeof window.gtag === 'function' && ga && ga.id && ga.conversao) {
        window.gtag('event', 'conversion', { send_to: `${ga.id}/${ga.conversao}`, value: cent / 100, currency: 'BRL' });
      }
    } catch (e) { /* nunca bloquear o pedido por causa de métrica */ }
  }

  function enviar() {
    if (!qtdTotal()) return;
    const escolha = { data: pedido.data, hora: pedido.hora };
    const errosR = errosRetirada();
    // O dia ou o horário pode ter passado enquanto a pessoa montava o pedido.
    // ajustarAgenda() já trocou por um válido (ex.: "assim que possível"):
    // não envia uma mensagem diferente da que estava na tela sem ela ver.
    if (!Object.keys(errosR).length) {
      if (escolha.data !== pedido.data) errosR.data = 'O dia escolhido já passou. Confira o novo dia e o horário.';
      else if (escolha.hora && escolha.hora !== pedido.hora) {
        errosR.hora = /^\d+$/.test(escolha.hora)
          ? `O horário das ${hora(Number(escolha.hora))} já passou. Confira o novo horário.`
          : 'O horário escolhido não está mais disponível. Confira o novo horário.';
      }
    }
    if (Object.keys(errosR).length) {
      guardarPedido();
      navegar('#pedido/retirada');
      mostrarErros(errosR);
      avisar('Confira o dia e o horário antes de enviar.');
      return;
    }
    if (mostrarErros(pedido.nome.trim() ? {} : { nome: 'Diga seu nome para a loja saber de quem é o pedido.' })) return;
    guardarPedido();
    const url = linkWhatsApp(montarMensagem());
    ultimoLink = url;
    memoria.gravar(CHAVE_ENVIO, url);
    registrarConversao(valorTotal());

    if (window.matchMedia('(pointer: coarse)').matches) {
      navegar('#pedido/enviado');
      window.location.href = url; // no celular abre direto o app do WhatsApp
    } else {
      const janela = window.open(url, '_blank');
      if (janela) { try { janela.opener = null; } catch (err) { /* ok */ } }
      navegar('#pedido/enviado');
    }
  }

  function novoPedido() {
    carrinho = {};
    memoria.gravar(CHAVE_CARRINHO, carrinho);
    pedido.data = null;
    pedido.hora = '';
    pedido.obs = '';
    pedido.troco = '';
    ultimoLink = '';
    memoria.gravar(CHAVE_ENVIO, '');
    guardarPedido();
    atualizarResumo();
    history.replaceState(null, '', '#pedido/retirada');
    rota(true);
    avisar('Pronto! Pode montar um novo pedido.');
  }

  function removerIndisponiveis() {
    indisponiveis().forEach((p) => { delete carrinho[p.id]; });
    memoria.gravar(CHAVE_CARRINHO, carrinho);
    atualizar();
    const alvo = passoAtual === 'retirada' ? $('input[name="data"]:checked', form) : null;
    if (alvo) alvo.focus();
  }

  /** "Retirar aqui" no card da loja: já entra no pedido com a loja escolhida. */
  function retirarEm(id) {
    const loja = LOJAS[id];
    if (!LOJAS_ENCOMENDA.includes(loja)) return;
    pedido.modo = 'retirar';
    pedido.loja = id;
    const dias = diasDoPedido();
    const atual = dias.find((x) => iso(x.d) === pedido.data);
    if (!atual || !atual.lojas.includes(loja)) {
      const x = dias.find((y) => y.lojas.includes(loja));
      if (x) { pedido.data = iso(x.d); pedido.hora = ''; }
    }
    guardarPedido();
    navegar('#pedido/retirada');
  }

  /* ------------------------------------------------------------------
     Resumo (selo do topo, barras, totais) e controles
     ------------------------------------------------------------------ */
  function atualizarControles(id) {
    const q = carrinho[id] || 0;
    $$(`[data-acao="${id}"]`).forEach((box) => {
      const passo = $('.passo', box);
      if (q && passo) { // só muda o número: mantém foco e o anúncio do leitor de tela
        $('output', passo).textContent = q;
        const menos = $('[data-menos]', passo);
        menos.innerHTML = ico(q === 1 ? 'lixo' : 'menos');
        menos.setAttribute('aria-label', `${q === 1 ? 'Tirar do pedido' : 'Diminuir'}: ${PRODUTOS[id].nome}`);
        return;
      }
      const tinhaFoco = box.contains(document.activeElement);
      box.innerHTML = htmlControle(id, !!box.closest('[data-catalogo]'));
      if (tinhaFoco) { const alvo = $(q ? '[data-mais]' : '[data-add]', box); if (alvo) alvo.focus(); }
    });
  }

  function atualizarResumo() {
    const qtd = qtdTotal();
    const total = dinheiro(valorTotal());
    const rotulo = qtd ? `${qtd} ${qtd === 1 ? 'item' : 'itens'}` : 'Nenhum item ainda';
    $$('[data-qtd]').forEach((el) => { el.textContent = qtd; el.hidden = !qtd; });
    $$('[data-total]').forEach((el) => { el.textContent = total; });
    $$('[data-qtd-texto]').forEach((el) => { el.textContent = rotulo; });
    $$('[data-cta-texto]').forEach((el) => { el.textContent = qtd ? 'Continuar meu pedido' : 'Monte seu pedido'; });
    $$('[data-cta-nota]').forEach((el) => { el.textContent = qtd ? `Seu pedido está salvo: ${rotulo}, ${total}.` : 'Leva 2 minutos. Você envia pelo WhatsApp.'; });
    $$('[data-sacola]').forEach((a) => a.setAttribute('aria-label', qtd ? `Pedido: ${rotulo}, ${total}` : 'Fazer pedido'));
    const barra = $('[data-barra]');
    barra.hidden = emFluxo;
    barra.classList.toggle('barra--com-itens', qtd > 0);
    barra.classList.toggle('barra--visivel', !emFluxo && !ctaNaTela);
    $('[data-barra-qtd]').textContent = qtd;
    $('[data-barra-txt]').innerHTML = qtd ? 'Continuar<span class="barra__txt-extra"> pedido</span>' : 'Monte seu pedido';
    const link = $('[data-barra-link]');
    if (qtd) link.setAttribute('aria-label', `Continuar pedido: ${rotulo}, ${total}`); else link.removeAttribute('aria-label');
  }

  /* O botão fixo do rodapé só aparece quando o botão do hero não está na tela. */
  let ctaNaTela = true;
  function observarCtaDoHero() {
    const cta = $('.hero__cta');
    if (!cta || !('IntersectionObserver' in window)) { ctaNaTela = false; atualizarResumo(); return; }
    new IntersectionObserver(([en]) => {
      ctaNaTela = en.isIntersecting;
      atualizarResumo();
    }, { rootMargin: `-${parseInt(getComputedStyle(document.documentElement).getPropertyValue('--topo-h'), 10) || 62}px 0px 0px 0px` }).observe(cta);
  }

  function pulsar() {
    $$('[data-pulsa]').forEach((el) => { el.classList.remove('pulsa'); void el.offsetWidth; el.classList.add('pulsa'); });
    $$('[data-qtd]').forEach((el) => { el.classList.remove('pula'); void el.offsetWidth; el.classList.add('pula'); });
  }

  let timerAviso;
  function avisar(txt, icone = 'check') {
    const t = $('[data-toast]');
    t.innerHTML = `${ico(icone)}<span>${esc(txt)}</span>`;
    t.classList.add('visivel');
    clearTimeout(timerAviso);
    // texto longo fica mais tempo (dá para ler até o fim)
    timerAviso = setTimeout(() => t.classList.remove('visivel'), Math.max(2600, txt.length * 60));
  }

  /** Re-renderiza mantendo o foco no controle equivalente (acessibilidade).
      Campo de texto volta com o cursor no mesmo lugar (o valor está no pedido). */
  function comFoco(container, render) {
    const ativo = document.activeElement;
    let alvo = null;
    let campo = null;
    if (ativo && container.contains(ativo)) {
      for (const a of ['data-add', 'data-mais', 'data-menos']) {
        if (ativo.hasAttribute(a)) { alvo = [a, ativo.getAttribute(a)]; break; }
      }
      if (!alvo && ativo.name) {
        campo = { sel: `[name="${CSS.escape(ativo.name)}"]${ativo.type === 'radio' ? `[value="${CSS.escape(ativo.value)}"]` : ''}`, cursor: null };
        try { if (typeof ativo.selectionStart === 'number') campo.cursor = [ativo.selectionStart, ativo.selectionEnd]; } catch (e) { /* campo sem seleção */ }
      }
    }
    render();
    if (campo) {
      const el = $(campo.sel, container);
      if (el && !el.disabled && document.activeElement !== el) {
        el.focus({ preventScroll: true });
        if (campo.cursor) { try { el.setSelectionRange(campo.cursor[0], campo.cursor[1]); } catch (e) { /* ok */ } }
      }
      return;
    }
    if (!alvo || container.contains(document.activeElement)) return;
    const [a, id] = alvo;
    const opcoes = a === 'data-add' ? [`[data-mais="${id}"]`, `[data-add="${id}"]`]
      : a === 'data-menos' ? [`[data-menos="${id}"]`, `[data-add="${id}"]`] : [`[${a}="${id}"]`];
    for (const s of opcoes) { const el = $(s, container); if (el) { el.focus(); return; } }
    const outro = $('[data-menos], [data-mais], [data-add]', container);
    (outro || titulo).focus({ preventScroll: true });
  }

  function atualizar(id) {
    if (id) atualizarControles(id); else Object.keys(PRODUTOS).forEach(atualizarControles);
    atualizarResumo();
    if (!emFluxo) return;
    if (passoAtual === 'enviar') {
      const ul = $('[data-itens]', conteudo);
      if (!qtdTotal() || !ul) { renderPasso(); if (!qtdTotal()) titulo.focus({ preventScroll: true }); return; }
      const mesmos = $$('[data-item]', ul).map((li) => li.dataset.item).join() === Object.keys(carrinho).join();
      comFoco(conteudo, () => {
        if (mesmos) itens().forEach(({ p, q }) => { const el = $(`[data-linha-total="${p.id}"]`, ul); if (el) el.textContent = dinheiro(p.cent * q); });
        else ul.innerHTML = htmlItens();
        const sug = $('[data-sugestoes]', conteudo);
        if (sug) sug.innerHTML = htmlSugestoes();
        const al = $('[data-alerta-box]', conteudo);
        if (al) al.innerHTML = htmlAlerta();
      });
    } else if (passoAtual === 'retirada') {
      const al = $('[data-alerta-box]', conteudo);
      if (al) al.innerHTML = htmlAlerta();
    }
    renderBarra();
  }

  /* ------------------------------------------------------------------
     Lojas (página inicial)
     ------------------------------------------------------------------ */
  function linhasHorario(loja) {
    const linhas = [];
    SEMANA.forEach((d) => {
      if (!temDia(loja.horarios, d)) return;
      const h = loja.horarios[d];
      const txt = h ? `${hora(minutos(h[0]))} às ${hora(minutos(h[1]))}` : 'consulte';
      const u = linhas[linhas.length - 1];
      if (u && u.txt === txt && consecutivos(u.dias[u.dias.length - 1], d)) u.dias.push(d);
      else linhas.push({ dias: [d], txt });
    });
    return linhas.map((l) => {
      const n = l.dias.map((d) => DIAS_CURTOS[d]);
      const dias = n.length === 1 ? n[0] : n.length === 2 ? `${n[0]} e ${n[1]}` : `${n[0]} a ${n[n.length - 1]}`;
      return { dias: cap(dias), txt: l.txt };
    });
  }

  function statusLoja(loja) {
    const agora = new Date();
    const hoje = diaZero(agora);
    const min = agora.getHours() * 60 + agora.getMinutes();
    const ex = expediente(loja, hoje);
    if (ex.aberta && ex.abre === null) return null; // horário não informado: melhor não arriscar
    if (ex.aberta && min >= ex.abre && min < ex.fecha) return { aberto: true, texto: `Aberta agora · até ${hora(ex.fecha)}` };
    if (ex.aberta && min < ex.abre) return { aberto: false, texto: `Fechada agora · abre hoje às ${hora(ex.abre)}` };
    for (let i = 1; i <= 7; i++) {
      const d = diaZero(hoje, i);
      const e = expediente(loja, d);
      if (e.aberta) {
        return { aberto: false, texto: `Fechada agora · abre ${i === 1 ? 'amanhã' : nomeDoDia(d)}${e.abre !== null ? ` às ${hora(e.abre)}` : ''}` };
      }
    }
    return null;
  }

  /** Horários de feriado e fim de ano das próximas semanas, acima das lojas. */
  function renderDatasEspeciais() {
    const box = $('[data-datas-especiais]');
    if (!box) return;
    const hoje = diaZero(new Date());
    const ate = diaZero(hoje, 40);
    const datas = Object.keys(CFG.datasEspeciais || {}).map(deIso)
      .filter((d) => d >= hoje && d <= ate).sort((a, b) => a - b);
    box.hidden = !datas.length;
    if (!datas.length) { box.innerHTML = ''; return; }
    const linhas = datas.map((d) => {
      const e = dataEspecial(d);
      const h = e.tipo === 'feriado' ? e.horario || CFG.horarioFeriado : null;
      const txt = e.tipo === 'fechado' ? 'Fechado' : h ? `${hora(minutos(h[0]))} às ${hora(minutos(h[1]))}` : 'Consulte';
      return `<li><span>${esc(cap(DIAS_CURTOS[d.getDay()]))} ${ddmm(d)}${e.nome ? ` · ${esc(e.nome)}` : ''}</span><b>${esc(txt)}</b></li>`;
    });
    const algumAberto = datas.some((d) => especial(d) === 'feriado');
    box.innerHTML = `<p class="especiais__tit">Horários especiais</p>
      <p class="especiais__sub">${algumAberto ? 'Todas as lojas, com cardápio completo.' : 'Vale para todas as lojas.'}</p>
      <ul class="horarios">${linhas.join('')}</ul>`;
  }

  function renderLojas() {
    renderDatasEspeciais();
    $('[data-lojas]').innerHTML = CFG.lojas.map((l) => {
      const st = statusLoja(l);
      return `<article class="loja">
        <div class="loja__topo"><h3 class="loja__nome">${esc(l.nome)}</h3>${l.selo ? `<span class="loja__selo">${esc(l.selo)}</span>` : ''}</div>
        ${st ? `<p class="loja__status${st.aberto ? ' loja__status--aberto' : ''}">${esc(st.texto)}</p>` : ''}
        <p class="loja__end">${ico('pin')}<span>${esc(l.endereco)}<br>${esc(l.bairro)}, Curitiba</span></p>
        <ul class="horarios" aria-label="Horários da loja ${esc(l.nome)}">${linhasHorario(l).map((h) => `<li><span>${esc(h.dias)}</span><b>${esc(h.txt)}</b></li>`).join('')}</ul>
        ${l.encomenda === false ? '<p class="loja__balcao">Só balcão: esta loja não aceita encomendas.</p>' : ''}
        <div class="loja__acoes">
          <a class="btn btn--leve" href="${esc(l.mapa)}" target="_blank" rel="noopener">${ico('pin')}Como chegar</a>
          ${l.encomenda === false ? '' : `<button type="button" class="btn btn--vinho" data-retirar-em="${l.id}">Retirar aqui</button>`}
        </div>
      </article>`;
    }).join('');
    $('[data-rodape-lojas]').innerHTML = CFG.lojas.map((l) => `<li><b>${esc(l.nome)}</b>${l.selo ? ` (${esc(l.selo.toLowerCase())})` : ''}<br>${esc(l.endereco)}</li>`).join('');
  }

  /* ------------------------------------------------------------------
     Eventos
     ------------------------------------------------------------------ */
  document.addEventListener('click', (e) => {
    const link = e.target.closest('a[href^="#pedido"]');
    if (link) { e.preventDefault(); navegar(link.getAttribute('href')); return; }
    const t = e.target.closest('[data-add],[data-mais],[data-menos],[data-voltar],[data-ir-passo],[data-novo-pedido],[data-retirar-em],[data-remover-indisponiveis],[data-pular-conteudo]');
    if (!t) return;
    const ds = t.dataset;
    if ('add' in ds) mudar(ds.add, 1);
    else if ('mais' in ds) mudar(ds.mais, 1);
    else if ('menos' in ds) mudar(ds.menos, -1);
    else if ('voltar' in ds) voltar();
    else if ('irPasso' in ds) navegar(`#pedido/${ds.irPasso}`);
    else if ('novoPedido' in ds) novoPedido();
    else if ('retirarEm' in ds) retirarEm(ds.retirarEm);
    else if ('removerIndisponiveis' in ds) removerIndisponiveis();
    else if ('pularConteudo' in ds) { e.preventDefault(); (emFluxo ? titulo : $('#hero-titulo')).focus(); }
  });

  form.addEventListener('submit', (e) => { e.preventDefault(); avancar(); });

  form.addEventListener('change', (e) => {
    const el = e.target;
    if (el.name === 'modo') { pedido.modo = el.value; pedido.hora = ''; guardarPedido(); rerender(el); }
    else if (el.name === 'data') { pedido.data = el.value; pedido.hora = ''; guardarPedido(); rerender(el); }
    else if (el.name === 'loja') { pedido.loja = el.value; guardarPedido(); rerender(el); }
    else if (el.name === 'hora') { pedido.hora = el.value; guardarPedido(); limparErro('hora'); }
    else if (el.name === 'pagamento') { pedido.pagamento = el.value; guardarPedido(); rerender(el); }
  });
  form.addEventListener('input', (e) => {
    const n = e.target.name;
    if (!['nome', 'endereco', 'bairro', 'complemento', 'obs', 'troco'].includes(n)) return;
    pedido[n] = e.target.value;
    guardarPedido();
    limparErro(n);
  });

  window.addEventListener('popstate', () => rota());
  window.addEventListener('hashchange', () => rota());

  // carrinho sincronizado entre abas
  window.addEventListener('storage', (e) => {
    if (e.key !== CHAVE_CARRINHO) return;
    carrinho = normalizar(memoria.ler(CHAVE_CARRINHO, {}));
    atualizar();
  });

  /* dados estruturados (Google) gerados a partir do cardápio e das lojas */
  function dadosEstruturados() {
    const site = CFG.site.replace(/\/$/, '');
    const precos = Object.values(PRODUTOS).map((p) => p.cent);
    const diasSchema = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const grafo = {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'Organization', '@id': `${site}/#marca`, name: 'Maionese San Remo', url: CFG.site,
          logo: `${site}/img/compartilhar.jpg`, foundingDate: '1971',
          sameAs: CFG.instagram ? [`https://www.instagram.com/${CFG.instagram}/`] : [],
        },
        {
          '@type': 'Menu', '@id': `${site}/#cardapio`, name: 'Cardápio Maionese San Remo', inLanguage: 'pt-BR',
          hasMenuSection: CARDAPIO.map((c) => ({
            '@type': 'MenuSection', name: c.titulo,
            hasMenuItem: c.itens.map((p) => ({
              '@type': 'MenuItem', name: p.nome, description: p.detalhe, ...(p.foto ? { image: `${site}/${p.foto}` } : {}),
              offers: { '@type': 'Offer', price: (centavos(p.preco) / 100).toFixed(2), priceCurrency: 'BRL' },
            })),
          })),
        },
        ...CFG.lojas.map((l) => ({
          '@type': 'FoodEstablishment', '@id': `${site}/#loja-${l.id}`, name: `Maionese San Remo — ${l.nome}`,
          parentOrganization: { '@id': `${site}/#marca` }, url: CFG.site, image: `${site}/img/compartilhar.jpg`,
          telephone: `+55 ${CFG.telefone}`, servesCuisine: 'Brasileira',
          priceRange: `${dinheiro(Math.min(...precos))} – ${dinheiro(Math.max(...precos))}`,
          hasMenu: { '@id': `${site}/#cardapio` },
          address: { '@type': 'PostalAddress', streetAddress: l.endereco, addressLocality: 'Curitiba', addressRegion: 'PR', addressCountry: 'BR' },
          openingHoursSpecification: Object.keys(l.horarios).filter((d) => l.horarios[d]).map((d) => ({
            '@type': 'OpeningHoursSpecification', dayOfWeek: `https://schema.org/${diasSchema[d]}`, opens: l.horarios[d][0], closes: l.horarios[d][1],
          })),
        })),
      ],
    };
    let s = document.getElementById('dados-estruturados');
    if (!s) {
      s = document.createElement('script');
      s.id = 'dados-estruturados';
      s.type = 'application/ld+json';
      document.head.appendChild(s);
    }
    s.textContent = JSON.stringify(grafo);
  }

  /* ------------------------------------------------------------------
     Estado da loja em segundo plano (stale-while-revalidate)
     A tela já abriu com o último estado conhecido; aqui confere o Supabase
     e, se a loja mudou algo, atualiza só o necessário.
     ------------------------------------------------------------------ */
  let conferidoEm = 0;
  let conferindo = null;
  function revalidarEstado() {
    if (conferindo) return conferindo;
    conferindo = carregarEstado().then((novo) => {
      conferidoEm = Date.now();
      if (!novo) return;
      memoria.gravar(CHAVE_ESTADO, novo);
      if (assinatura(novo) === assinatura(estadoAtual)) return;
      estadoAtual = novo;
      montarCardapio();
      const antes = Object.keys(carrinho);
      // relê o salvo: item que só estava escondido pelo estado antigo volta
      carrinho = normalizar(memoria.ler(CHAVE_CARRINHO, carrinho));
      const saiu = antes.filter((id) => !carrinho[id]);
      if (saiu.length) memoria.gravar(CHAVE_CARRINHO, carrinho);
      atualizarTela();
      if (saiu.length) {
        const um = saiu.length === 1;
        avisar(`${listaTexto(saiu.map((id) => NOMES_BASE[id] || id))} ${um ? 'saiu' : 'saíram'} do cardápio e ${um ? 'foi tirado' : 'foram tirados'} do pedido.`, 'alerta');
      }
    }).finally(() => { conferindo = null; });
    return conferindo;
  }

  /** Redesenha o que depende do cardápio sem tirar a pessoa do lugar. */
  function atualizarTela() {
    dadosEstruturados();
    atualizarResumo();
    if (!emFluxo) return;
    if (etapaPermitida(passoAtual) === passoAtual) comFoco(conteudo, renderPasso);
    else rota(true); // a etapa deixou de existir (ex.: categoria inteira fora)
  }

  // Ao voltar para a aba (site deixado aberto), confere a loja de novo e
  // refaz o que depende da hora: "aberta agora" e os horários de hoje.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || Date.now() - conferidoEm < 60 * 1000) return;
    renderLojas();
    if (emFluxo && passoAtual === 'retirada') comFoco(conteudo, renderPasso);
    revalidarEstado();
  });

  /* ------------------------------------------------------------------
     Início
     ------------------------------------------------------------------ */
  function iniciar() {
    renderLojas();

    const contato = linkWhatsApp(CFG.mensagemContato || '');
    $$('[data-link-contato]').forEach((a) => { a.href = contato; });
    $$('[data-anos]').forEach((el) => { el.textContent = new Date().getFullYear() - 1971; });
    $$('[data-ano]').forEach((el) => { el.textContent = new Date().getFullYear(); });
    if (CFG.cnpj) $$('[data-cnpj]').forEach((el) => { el.textContent = ` · CNPJ ${CFG.cnpj}`; });
    // nome empresarial + CNPJ no rodapé (Decreto 7.962/2013)
    const razao = (CFG.privacidade || {}).razaoSocial;
    if (razao) $$('[data-razao]').forEach((el) => { el.textContent = razao; });

    atualizarResumo();
    observarCtaDoHero();
    dadosEstruturados();

    const topo = $('[data-topo]');
    const sombra = () => topo.classList.toggle('rolou', window.scrollY > 8);
    window.addEventListener('scroll', sombra, { passive: true });
    sombra();

    rota();
    revalidarEstado();
  }

  iniciar();
})();
