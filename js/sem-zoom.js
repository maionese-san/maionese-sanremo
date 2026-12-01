/* Zoom bloqueado (pedido do proprietário): no celular o zoom quase sempre é
   sem querer e deixa a tela andando para os lados.
   - Android/Chrome: o <meta name="viewport"> (user-scalable=no) já bloqueia.
   - iPhone/Safari ignora o viewport: aqui o gesto de pinça é cancelado.
   - Toque duplo: `touch-action: manipulation` no CSS.
   Para liberar o zoom de novo: tirar este arquivo das páginas e voltar o
   viewport para "width=device-width, initial-scale=1, viewport-fit=cover". */
(function () {
  'use strict';
  ['gesturestart', 'gesturechange', 'gestureend'].forEach(function (tipo) {
    document.addEventListener(tipo, function (e) { e.preventDefault(); }, { passive: false });
  });
})();
