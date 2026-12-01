/* Página de privacidade: preenche os dados da empresa a partir do
   js/config.js e liga os botões de cookies e de "apagar dados deste aparelho".
   Sem JavaScript a página continua legível (os botões ficam escondidos).
   Em arquivo próprio por causa da CSP (vercel.json). */
(function () {
  'use strict';

  var CFG = window.SANREMO_CONFIG || {};
  var P = CFG.privacidade || {};
  var $ = function (s) { return document.querySelector(s); };
  var $$ = function (s) { return Array.prototype.slice.call(document.querySelectorAll(s)); };

  /* ---------- dados da empresa (config.js) ---------- */
  var empresa = [];
  if (P.razaoSocial) empresa.push(P.razaoSocial);
  if (CFG.cnpj) empresa.push('CNPJ ' + CFG.cnpj);
  if (empresa.length) $('[data-empresa]').textContent = ' (' + empresa.join(', ') + ')';
  if (CFG.cnpj) $$('[data-cnpj]').forEach(function (el) { el.textContent = ' · CNPJ ' + CFG.cnpj; });
  if (P.razaoSocial) $$('[data-razao]').forEach(function (el) { el.textContent = P.razaoSocial; });
  $$('[data-ano]').forEach(function (el) { el.textContent = new Date().getFullYear(); });

  if (P.encarregado) {
    $('[data-encarregado]').textContent = P.encarregado;
    $('[data-linha-encarregado]').hidden = false;
  }
  if (P.email) {
    var a = $('[data-email]');
    a.textContent = P.email;
    a.href = 'mailto:' + P.email;
    $('[data-linha-email]').hidden = false;
    $('[data-email-texto]').textContent = ' ou um e-mail para ' + P.email;
  }

  if (Array.isArray(CFG.lojas) && CFG.lojas.length) {
    var ul = $('[data-lojas-privacidade]');
    ul.textContent = '';
    CFG.lojas.forEach(function (l) {
      var li = document.createElement('li');
      var b = document.createElement('b');
      b.textContent = l.nome + (l.selo ? ' (' + l.selo.toLowerCase() + ')' : '') + ':';
      li.appendChild(b);
      li.appendChild(document.createTextNode(' ' + l.endereco));
      ul.appendChild(li);
    });
  }

  // WhatsApp com a mesma mensagem de contato do site
  if (CFG.whatsapp) {
    var texto = CFG.mensagemContato || '';
    var link = texto
      ? 'https://api.whatsapp.com/send?phone=' + CFG.whatsapp + '&text=' + encodeURIComponent(texto)
      : 'https://wa.me/' + CFG.whatsapp;
    $$('[data-link-contato]').forEach(function (el) { el.href = link; });
  }

  /* ---------- cookies: escolha atual e botões ---------- */
  var C = window.SanRemoCookies;
  if (C && C.ativo) {
    var status = $('[data-status-cookies]');
    var atualizar = function () {
      var e = C.estado();
      status.textContent = e === true ? 'aceitou os cookies de publicidade' : e === false ? 'recusou os cookies de publicidade' : 'ainda não escolhida';
      $$('[data-cookies-acao]').forEach(function (b) {
        var marcado = (b.getAttribute('data-cookies-acao') === 'aceitar') === (e === true) && e !== null;
        b.setAttribute('aria-pressed', marcado ? 'true' : 'false');
      });
    };
    $$('[data-cookies-acao]').forEach(function (b) {
      b.addEventListener('click', function () {
        if (b.getAttribute('data-cookies-acao') === 'aceitar') C.aceitar(); else C.recusar();
      });
    });
    document.addEventListener('sanremo:cookies', atualizar);
    atualizar();
    $('[data-caixa-cookies]').hidden = false;
  }

  /* ---------- apagar dados deste aparelho ---------- */
  var caixa = $('[data-caixa-apagar]');
  var ok = $('[data-apagar-ok]');
  caixa.hidden = false;
  $('[data-apagar-dados]').addEventListener('click', function () {
    if (!window.confirm('Apagar carrinho, nome, pedido em andamento e preferências deste aparelho?')) return;
    try {
      Object.keys(localStorage)
        .filter(function (k) { return k.indexOf('sanremo:') === 0; })
        .forEach(function (k) { localStorage.removeItem(k); });
    } catch (e) { /* navegação privada: não há o que apagar */ }
    if (C && C.ativo) C.esquecer(); // apaga cookies do Google e pergunta de novo
    ok.textContent = 'Pronto: os dados do site foram apagados deste aparelho.';
  });
})();
