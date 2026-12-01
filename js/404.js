/* Página 404: mostra o endereço que a pessoa tentou abrir e liga o botão do
   WhatsApp. Em arquivo próprio por causa da CSP (vercel.json). */
(function () {
  // endereço que a pessoa tentou abrir (só texto, nunca HTML)
  var caminho = location.pathname;
  try { caminho = decodeURIComponent(caminho); } catch (e) { /* endereço malformado: mostra como veio */ }
  // não mostra quando abrem a própria página (/, /404 ou /404.html)
  if (caminho && !/^\/(404(\.html)?)?$/.test(caminho)) {
    var el = document.querySelector('[data-caminho]');
    el.querySelector('code').textContent = caminho;
    el.title = caminho;
    el.hidden = false;
  }

  // WhatsApp com a mesma mensagem de contato do site (js/config.js)
  var CFG = window.SANREMO_CONFIG;
  if (CFG && CFG.whatsapp) {
    var texto = CFG.mensagemContato || '';
    var link = texto
      ? 'https://api.whatsapp.com/send?phone=' + CFG.whatsapp + '&text=' + encodeURIComponent(texto)
      : 'https://wa.me/' + CFG.whatsapp;
    document.querySelectorAll('[data-link-contato]').forEach(function (a) { a.href = link; });
  }
})();
