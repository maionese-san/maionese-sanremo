/* =====================================================================
   Google Ads só com consentimento (LGPD, art. 7º, I e art. 8º)
   ---------------------------------------------------------------------
   - A tag do Google (gtag.js) NÃO é carregada enquanto a pessoa não tocar em
     "Aceitar" no aviso de cookies. Sem escolha, ou recusando, nada é enviado
     ao Google e nenhum cookie de publicidade é gravado.
   - "Aceitar" e "Recusar" têm o mesmo peso visual (sem empurrar o aceite).
   - A escolha fica neste aparelho (localStorage) por 6 meses. Depois disso,
     ou se o que é coletado mudar (VERSAO), o aviso volta.
   - Dá para mudar a qualquer momento: "Preferências de cookies" no rodapé ou
     na página de privacidade. Recusar depois de aceitar apaga os cookies do
     Google gravados neste site.
   O ID vem de js/config.js → googleAds.id (carregue o config.js antes).
   Em arquivo próprio por causa da CSP (vercel.json): nada de script no HTML.
   ===================================================================== */
(function () {
  'use strict';

  var CFG = window.SANREMO_CONFIG || {};
  var ADS = (CFG.googleAds && CFG.googleAds.id) || '';
  var CHAVE = 'sanremo:cookies';
  var VALIDADE = 182 * 24 * 60 * 60 * 1000; // 6 meses
  var VERSAO = 1; // aumente quando mudar o que é coletado: o aviso volta para todos
  var POLITICA = 'privacidade.html#cookies';

  window.dataLayer = window.dataLayer || [];
  // Comandos para a fila do Google (precisa ser o objeto "arguments").
  function fila() { window.dataLayer.push(arguments); }

  /* ---------- escolha guardada ---------- */
  function ler() {
    try {
      var v = JSON.parse(localStorage.getItem(CHAVE) || 'null');
      if (!v || v.v !== VERSAO || typeof v.publicidade !== 'boolean') return null;
      if (!(Date.now() - v.em < VALIDADE)) return null; // venceu (ou data inválida)
      return v;
    } catch (e) { return null; }
  }
  function gravar(publicidade) {
    try { localStorage.setItem(CHAVE, JSON.stringify({ v: VERSAO, publicidade: publicidade, em: Date.now() })); } catch (e) { /* navegação privada: vale só nesta visita */ }
  }
  var escolha = ler();
  var aceitou = !!(escolha && escolha.publicidade);

  // gtag() público (o js/app.js usa para a conversão do pedido). Antes do
  // aceite, descarta: nada fica na fila para ser enviado depois.
  window.gtag = function () { if (aceitou) window.dataLayer.push(arguments); };

  /* ---------- Google ---------- */
  var carregado = false;
  var NEGADO = { ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied', analytics_storage: 'denied' };
  var LIBERADO = { ad_storage: 'granted', ad_user_data: 'granted', ad_personalization: 'granted' };

  function ligarGoogle() {
    if (!ADS) return;
    if (carregado) { fila('consent', 'update', LIBERADO); return; }
    carregado = true;
    fila('consent', 'default', NEGADO); // base: tudo negado (Consent Mode)
    fila('consent', 'update', LIBERADO); // a pessoa aceitou
    fila('js', new Date());
    fila('config', ADS);
    var s = document.createElement('script');
    s.async = true;
    s.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(ADS);
    document.head.appendChild(s);
  }

  /** Apaga os cookies do Google gravados neste site (_gcl_*, _ga*). Os do
      próprio Google (doubleclick.net etc.) só o navegador apaga. */
  function apagarCookiesGoogle() {
    var partes = location.hostname.split('.');
    var dominios = [''];
    for (var i = 0; i < partes.length - 1; i++) dominios.push('; domain=.' + partes.slice(i).join('.'));
    document.cookie.split(';').forEach(function (c) {
      var nome = c.split('=')[0].trim();
      if (!/^(_gcl_|_ga|_gac_|FPGCL|FPAU)/.test(nome)) return;
      dominios.forEach(function (d) {
        document.cookie = nome + '=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/' + d;
      });
    });
  }

  function desligarGoogle() {
    if (carregado) fila('consent', 'update', NEGADO);
    apagarCookiesGoogle();
  }

  /* ---------- aviso ---------- */
  var aviso = null;
  var observador = null;

  function avisarMudanca() {
    var ev;
    try { ev = new CustomEvent('sanremo:cookies', { detail: { publicidade: escolha ? escolha.publicidade : null } }); }
    catch (e) { ev = document.createEvent('CustomEvent'); ev.initCustomEvent('sanremo:cookies', false, false, null); }
    document.dispatchEvent(ev);
  }

  function decidir(publicidade) {
    gravar(publicidade);
    escolha = { v: VERSAO, publicidade: publicidade, em: Date.now() };
    aceitou = publicidade;
    if (publicidade) ligarGoogle(); else desligarGoogle();
    fecharAviso();
    avisarMudanca();
  }

  function montarAviso() {
    var el = document.createElement('section');
    el.className = 'cookies';
    el.setAttribute('aria-labelledby', 'cookies-titulo');
    el.innerHTML =
      '<div class="cookies__in">' +
        '<div class="cookies__texto">' +
          '<h2 class="cookies__titulo" id="cookies-titulo">Cookies de publicidade</h2>' +
          '<p>Com a sua permissão, o Google usa cookies para medir os nossos anúncios e mostrar a San Remo para quem já visitou o site. ' +
          'Se recusar, o pedido funciona do mesmo jeito. <a href="' + POLITICA + '">Saiba mais</a></p>' +
          '<p class="cookies__atual" data-cookies-atual hidden></p>' +
        '</div>' +
        '<div class="cookies__acoes">' +
          '<button type="button" class="btn cookies__btn" data-cookies-escolha="recusar">Recusar</button>' +
          '<button type="button" class="btn cookies__btn" data-cookies-escolha="aceitar">Aceitar</button>' +
        '</div>' +
      '</div>';
    el.addEventListener('click', function (e) {
      var b = e.target.closest('[data-cookies-escolha]');
      if (b) decidir(b.getAttribute('data-cookies-escolha') === 'aceitar');
    });
    return el;
  }

  // As barras fixas (botão de pedido, total do fluxo) e o toast sobem acima do
  // aviso enquanto ele está aberto: o aviso nunca cobre a ação principal.
  function medir() {
    if (aviso) document.documentElement.style.setProperty('--aviso-cookies', aviso.offsetHeight + 'px');
  }

  function abrirAviso(focar) {
    if (!ADS) return;
    if (!aviso) {
      aviso = montarAviso();
      // logo no começo da página: quem navega pelo teclado chega nele cedo
      var pular = document.querySelector('.pular');
      if (pular) pular.after(aviso); else document.body.prepend(aviso);
      if ('ResizeObserver' in window) { observador = new ResizeObserver(medir); observador.observe(aviso); }
      else window.addEventListener('resize', medir);
    }
    var atual = aviso.querySelector('[data-cookies-atual]');
    if (escolha) {
      atual.textContent = escolha.publicidade ? 'Hoje: você aceitou.' : 'Hoje: você recusou.';
      atual.hidden = false;
    } else {
      atual.hidden = true;
    }
    medir();
    if (focar) aviso.querySelector('[data-cookies-escolha="' + (escolha && escolha.publicidade ? 'aceitar' : 'recusar') + '"]').focus();
  }

  function fecharAviso() {
    if (!aviso) return;
    var tinhaFoco = aviso.contains(document.activeElement);
    if (observador) observador.disconnect(); else window.removeEventListener('resize', medir);
    aviso.remove();
    aviso = null;
    observador = null;
    document.documentElement.style.removeProperty('--aviso-cookies');
    // foco volta para quem abriu o aviso (botão do rodapé), se houver
    if (tinhaFoco && quemAbriu && document.contains(quemAbriu)) quemAbriu.focus();
    quemAbriu = null;
  }

  var quemAbriu = null;

  /* ---------- API para as páginas (rodapé, privacidade.html) ---------- */
  window.SanRemoCookies = {
    ativo: !!ADS,
    /** true = aceitou, false = recusou, null = ainda não escolheu */
    estado: function () { return escolha ? escolha.publicidade : null; },
    aceitar: function () { decidir(true); },
    recusar: function () { decidir(false); },
    abrir: function (origem) { quemAbriu = origem || null; abrirAviso(true); },
    /** Esquece a escolha (usado pelo "apagar dados deste aparelho"). */
    esquecer: function () {
      try { localStorage.removeItem(CHAVE); } catch (e) { /* ok */ }
      escolha = null;
      aceitou = false;
      desligarGoogle();
      avisarMudanca();
      abrirAviso(false);
    },
  };

  function iniciar() {
    if (aceitou) ligarGoogle();
    if (!ADS) return;
    // "Preferências de cookies" (rodapé): escondido sem JavaScript, porque
    // sem JavaScript nenhum cookie é usado.
    document.querySelectorAll('[data-preferencias-cookies]').forEach(function (b) {
      b.hidden = false;
      b.addEventListener('click', function () { window.SanRemoCookies.abrir(b); });
    });
    if (!escolha) abrirAviso(false);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
  else iniciar();
})();
