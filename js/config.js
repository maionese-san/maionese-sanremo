/* =====================================================================
   CONFIGURAÇÕES DA LOJA — Maionese San Remo
   ---------------------------------------------------------------------
   Aqui ficam WhatsApp, lojas, horários, entrega e formas de pagamento.
   Preços e produtos ficam em js/cardapio.js.

   Dias da semana: 0 = domingo, 1 = segunda, 2 = terça, 3 = quarta,
                   4 = quinta, 5 = sexta, 6 = sábado
   ===================================================================== */
window.SANREMO_CONFIG = {
  site: 'https://www.maionesesanremo.com.br/',

  // Número que recebe os pedidos: só dígitos, com 55 + DDD.
  whatsapp: '554133696969',
  telefone: '(41) 3369-6969',
  instagram: 'maionesesanremo',
  cnpj: '50.882.879/0001-10', // aparece no rodapé (vazio = não aparece)

  // Página de privacidade (privacidade.html, LGPD). Preencha com os dados do
  // proprietário; campo vazio = a linha não aparece. O CNPJ é o de cima.
  privacidade: {
    razaoSocial: 'Maionese San Remo Ltda', // nome empresarial que consta no CNPJ
    encarregado: '', // pessoa que responde pelos dados pessoais (LGPD, art. 41)
    email: '',       // e-mail para pedidos sobre dados pessoais (além do WhatsApp)
  },

  // Primeira linha da mensagem de pedido que chega no WhatsApp.
  mensagemAbertura: 'Olá! Quero fazer um pedido pelo site 😋',
  // Mensagem dos botões de contato ("tirar dúvida").
  mensagemContato: 'Olá! Vim pelo site e queria tirar uma dúvida.',

  // Lojas. Em "horarios", cada dia aberto recebe ['abre', 'fecha']:
  //   - dia que não aparece = loja fechada nesse dia
  //   - null                = loja abre, mas o horário ainda não foi informado
  //                           (o site mostra "consulte" e combina pelo WhatsApp)
  // "encomenda: false" = loja só de balcão: aparece em "Lojas e horários",
  // mas não pode ser escolhida para retirar pedido feito pelo site.
  // Horários confirmados pela loja em 27/11/2026.
  lojas: [
    {
      id: 'seminario',
      nome: 'Seminário',
      selo: 'Matriz',
      endereco: 'Av. Nossa Senhora Aparecida, 726',
      bairro: 'Seminário',
      mapa: 'https://maps.app.goo.gl/fisxkzjsbTXSZJS48',
      horarios: { 1: ['08:00', '18:00'], 2: ['08:00', '18:00'], 3: ['08:00', '18:00'], 4: ['08:00', '18:00'], 5: ['08:00', '18:00'], 6: ['08:00', '18:00'], 0: ['08:00', '14:30'] },
    },
    {
      id: 'merces',
      nome: 'Mercês',
      endereco: 'Alameda Prudente de Moraes, 679',
      bairro: 'Mercês',
      mapa: 'https://www.google.com/maps/search/?api=1&query=Maionese+San+Remo+Alameda+Prudente+de+Moraes+679+Curitiba',
      encomenda: false,
      horarios: { 5: ['10:00', '18:00'], 6: ['08:00', '18:00'], 0: ['08:00', '14:30'] },
    },
    {
      id: 'juveve',
      nome: 'Juvevê',
      endereco: 'Rua Manoel Eufrásio, 599',
      bairro: 'Juvevê',
      mapa: 'https://www.google.com/maps/search/?api=1&query=Maionese+San+Remo+Rua+Manoel+Eufrasio+599+Curitiba',
      horarios: { 5: ['10:00', '18:00'], 6: ['08:00', '18:00'], 0: ['08:00', '14:30'] },
    },
  ],

  // Em feriado todas as lojas abrem com o cardápio completo.
  feriadoCardapioCompleto: true,
  horarioFeriado: ['08:00', '14:30'], // null = combinar pelo WhatsApp

  // Datas especiais (AAAA-MM-DD):
  //   'feriado' = abre como feriado (cardápio completo, todas as lojas, horarioFeriado)
  //   'fechado' = sem atendimento nesse dia
  //   { tipo: 'feriado', nome: 'Natal', horario: ['08:00', '16:00'] }
  //             = feriado com horário próprio; "nome" aparece no pedido e nas lojas
  // Fim de ano confirmado pela loja em 01/12/2026.
  datasEspeciais: {
    '2026-12-24': { tipo: 'feriado', nome: 'Véspera de Natal', horario: ['08:00', '16:00'] },
    '2026-12-25': { tipo: 'feriado', nome: 'Natal', horario: ['08:00', '14:30'] },
    '2026-12-31': { tipo: 'feriado', nome: 'Véspera de Ano-Novo', horario: ['08:00', '14:30'] },
    '2027-01-01': { tipo: 'feriado', nome: 'Ano-Novo', horario: ['08:00', '14:00'] },
  },

  // Desligada a pedido da loja: o foco é a retirada na loja e a entrega não é
  // divulgada no site. Com "ativa: true" volta a opção de entrega no pedido.
  entrega: {
    ativa: false,
    lojaBase: 'seminario', // dias e horários de entrega seguem esta loja
    aviso: 'A taxa e a área de entrega são confirmadas pelo WhatsApp.',
  },

  // Formas de pagamento perguntadas na entrega.
  pagamentos: ['Pix', 'Cartão', 'Dinheiro'],

  // Painel da loja (/admin): esgotado hoje, fora do cardápio e preço.
  // Copie do Supabase (Project Settings → API): a URL do projeto e a chave
  // pública ("publishable" ou "anon"). Nunca coloque aqui a chave secreta
  // ("secret" ou "service_role"). Vazio = o site usa só o js/cardapio.js.
  supabase: {
    url: 'https://kuwtxfuxkgsxrjjxhwym.supabase.co',
    chave: 'sb_publishable_NbcTU5axE3chrjdAmLAcKg_YfeMZQ7h',
  },

  diasParaAgendar: 7,      // quantos dias aparecem no "Para quando?"
  antecedenciaMinutos: 0,  // prazo mínimo para pedidos de hoje (loja: "encomenda na hora")

  // Itens sugeridos no carrinho ("Combina com o seu pedido").
  sugestoes: ['maionese-g', 'farofa', 'canudinho'],

  // Google Ads (tag mantida do site anterior). Para medir pedidos enviados,
  // coloque em "conversao" o rótulo da ação de conversão (ex.: 'AbC1dEfGh2').
  googleAds: { id: 'AW-11486099084', conversao: '' },
};
