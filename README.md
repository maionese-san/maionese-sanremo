# Maionese San Remo — site com pedido pelo WhatsApp

Site estático (HTML + CSS + JavaScript puro). Não tem build, servidor nem banco:
o cliente monta o pedido, escolhe a loja de retirada, o dia e o horário, e o site
abre o WhatsApp da loja com a mensagem pronta.

O foco é a **retirada na loja**. A entrega existe (é feita pelo cardápio digital
da ePadoca), mas a loja pediu para **não divulgar** no site: `entrega.ativa` está
`false` em `js/config.js`.

## Estrutura

```
index.html            página
404.html              página de "não encontrada" (endereço que não existe)
privacidade.html      política de privacidade e cookies (LGPD)
css/estilo.css        visual (paleta da marca: carvão, vinho #7e171a, amarelo #ffb400)
js/config.js          WhatsApp, lojas, horários, entrega, pagamentos, datas especiais, dados da empresa
js/cardapio.js        produtos, preços, dias de venda e fotos
js/app.js             lógica (fluxo em etapas, carrinho, regras de dia/horário, mensagem do WhatsApp)
js/ads.js             aviso de cookies + Google Ads (só carrega depois do "Aceitar")
js/privacidade.js     preenche a página de privacidade e liga os botões dela
fontes/               fontes do site e do painel (servidas daqui, sem Google Fonts)
img/                  logo, foto de destaque, imagem de compartilhamento
img/produtos/         fotos dos produtos (WebP, proporção 3:2)
```

## Ver localmente

Abra o `index.html` no navegador (funciona com duplo clique) ou rode `npx serve .`
nesta pasta.

## Tarefas comuns

| Quero…                         | Onde                                                          |
|--------------------------------|---------------------------------------------------------------|
| Mudar um preço                 | `js/cardapio.js` → campo `preco` (use ponto: `20.90`)         |
| Tirar/pôr um produto           | `js/cardapio.js` → remova/adicione o objeto do item           |
| Item que só sai em certos dias | `js/cardapio.js` → `dias: [6, 0]` (0 = domingo … 6 = sábado)  |
| Mudar horário de uma loja      | `js/config.js` → `lojas[].horarios`                           |
| Feriado ou dia fechado         | `js/config.js` → `datasEspeciais` (`'feriado'`, `'fechado'` ou `{ tipo, nome, horario }`) |
| Trocar o número do WhatsApp    | `js/config.js` → `whatsapp` (só dígitos, com 55 + DDD)        |
| Esgotado hoje / fora / preço   | a loja faz sozinha no painel: `/admin` (veja abaixo)          |
| Loja só de balcão              | `js/config.js` → `encomenda: false` na loja                   |
| Ligar a entrega no pedido      | `js/config.js` → `entrega.ativa: true` (+ `pagamentos`)       |
| Liberar o zoom (está bloqueado) | `js/sem-zoom.js`: instruções no topo do arquivo            |

Horário `null` significa "a loja abre, mas o horário não foi informado". Nesse caso,
o site mostra "consulte" e o cliente escolhe "Combinar o horário pelo WhatsApp".

## Fluxo do pedido

O site é um fluxo, uma etapa por tela, com barra fixa embaixo (total + botão):

1. **Início** (hero, lojas, história): botão **Monte seu pedido**.
2. **Retirada:** dia, loja e horário. Já vem marcado o próximo dia em que alguma
   loja atende; loja fechada no dia aparece desativada.
3. **Uma etapa por categoria** do `js/cardapio.js` (Maionese, Assados,
   Acompanhamentos…), só com os itens que saem no dia escolhido. Categoria sem
   item no dia não vira etapa. Sem item escolhido, o botão vira "Pular".
4. **Confira e envie:** itens, retirada, nome e observações → abre o WhatsApp.
5. **Enviado:** resumo e "Fazer um novo pedido".

Cada etapa tem endereço próprio (`#pedido/retirada`, `#pedido/maionese`,
`#pedido/enviar`…), então o voltar do celular volta uma etapa. `#pedido` sozinho
continua de onde a pessoa parou. Categoria nova no `js/cardapio.js` vira etapa
sozinha, na ordem do arquivo.

Feriados só entram com cardápio completo se estiverem em `datasEspeciais`. Uma
data pode ter horário e nome próprios (`{ tipo: 'feriado', nome: 'Natal', horario:
['08:00', '14:30'] }`); as datas das próximas 6 semanas aparecem num quadro
"Horários especiais" acima das lojas. Os
avisos no pedido e os dados estruturados para o Google também saem desses dois
arquivos. Não é preciso editar texto em outro lugar.

## Deploy automático (Vercel)

O repositório da Maionese (https://github.com/maionese-san/maionese-sanremo) está
conectado à Vercel (conta `maionese-san`). Cada push na `main` publica em
https://maionese-sanremo.vercel.app.

Neste clone, o `origin` tem dois destinos de push, então `git push` atualiza os dois:

- `eaeDanilo/maionese-sanremo`: cópia pessoal (privada)
- `maionese-san/maionese-sanremo`: repositório da Maionese, que dispara o deploy

O push para a Maionese usa o login `maionese-san` do GitHub CLI (`gh`), configurado
só nesta pasta (`git config --local --get-regexp credential`). Para enviar só para
a Maionese: `git push maionese main`.

O `vercel.json` manda `noindex` só nos endereços `*.vercel.app` (revisão e prévias):
o domínio oficial entra no Google normalmente.

A pasta `proposta/` é a proposta comercial do site, em
https://maionese-sanremo.vercel.app/proposta/. Ela não faz parte do site: apague
depois que a proposta for fechada.

## Domínio oficial na Vercel (maionesesanremo.com.br)

Decidido em 01/12/2026: o domínio aponta para a Vercel (não vai mais para a Hostinger).
O domínio é registrado no Registro.br; o DNS estava na Hostinger (`dns-parking.com`),
com o site antigo e o **e-mail do Google** (Google Workspace).

Ordem (o e-mail não pode cair):

1. Vercel (conta `maionese-san`) → projeto → Settings → Domains: adicionar
   `www.maionesesanremo.com.br` (principal, é o canonical do site) e
   `maionesesanremo.com.br` redirecionando para o `www`.
2. Vercel → Domains → `maionesesanremo.com.br` → DNS Records: recriar o e-mail
   **antes** de trocar os servidores DNS:
   - `MX` `@` → `smtp.google.com`, prioridade `1`
   - `TXT` `@` → `v=spf1 include:_spf.google.com ~all`
3. Registro.br → domínio → DNS → "Alterar servidores DNS":
   `ns1.vercel-dns.com` e `ns2.vercel-dns.com`.
4. Conferir: site abre com cadeado em `www` e sem `www`, um e-mail de teste chega
   na caixa da loja, `curl -I https://www.maionesesanremo.com.br` **sem**
   `X-Robots-Tag`.
5. Só depois: cancelar o plano da Hostinger (backup do `public_html` antes).

Subdomínio `loja` → cardápio de entrega da ePadoca: criar na Vercel (Name `loja`,
CNAME ou A com o valor que a ePadoca passar). Registro próprio vence o `*` (curinga)
que a Vercel cria. Pendente: valor da ePadoca (01/12/2026, na Hostinger o `loja`
abria só a página padrão).

O registro `autodiscover` (CNAME para o e-mail da Hostinger) não precisa ser
recriado: o e-mail da loja é do Google. Se a Hostinger tiver outros registros na
zona (ex.: `google-site-verification`), recriar também.

## Google Ads

A tag `AW-11486099084` do site anterior foi mantida, mas **só carrega depois que
a pessoa toca em "Aceitar" no aviso de cookies** (LGPD; veja "Privacidade"
abaixo). Quem recusa não manda nada para o Google, então o Google Ads passa a
contar menos visitas do que antes: é o esperado. Para contar como conversão
cada pedido enviado, crie a ação de conversão no Google Ads e coloque o rótulo em
`js/config.js` → `googleAds.conversao` (só é enviada para quem aceitou).

Atenção: a mensagem antiga começava com "vim pelo google". A nova começa com
"Quero fazer um pedido pelo site". Se a loja usa esse texto para medir anúncios,
ajuste `mensagemAbertura`.

## Painel da loja (`/admin`)

Página para o celular, com um login só. Para entrar: tocar no **©** do rodapé do site
(link escondido, parece texto comum) ou abrir `/admin/` direto. Para cada produto a loja escolhe:

- **Disponível**
- **Esgotado hoje:** no site, o item aparece apagado com "Esgotado hoje" e não
  entra no pedido de hoje, mas pode ser encomendado para outro dia. **Volta
  sozinho no dia seguinte.**
- **Fora do cardápio:** some do site até religar.
- **Preço:** quando muda pelo painel, vale mais que o preço do `js/cardapio.js`.
  Mudança de mais de 50% pede confirmação, para pegar erro de digitação.

Produto novo, foto, texto e dias de venda continuam pelo suporte (`js/cardapio.js`).

Os dados ficam no Supabase (tabela `produtos_estado`). Só o usuário do painel
altera, e isso é garantido pelas regras (RLS) do banco.

O site **não espera** o Supabase para abrir: mostra o último estado guardado no
aparelho (na primeira visita, só o `js/cardapio.js`) e confere o banco em
segundo plano, de novo ao voltar para a aba. Se a loja mudou algo, a tela se
atualiza sozinha; item do pedido que saiu do cardápio é tirado com um aviso.
Se o Supabase não responder, fica valendo o último estado conhecido.

O painel é otimista: o toque muda o card na hora ("· salvando…" ao lado do
nome) e, se o banco recusar, o card volta sozinho e um aviso diz o motivo.
Preço que não salvou fica no campo com "Salvar preço" para tentar de novo.

Sem `supabase` em `js/config.js`, o painel mostra "não configurado" e o site
funciona como antes. Se a URL do Supabase mudar, troque também o
`<link rel="preconnect">` no `index.html` e no `admin/index.html`.

**Configurar (uma vez), no Supabase da Maionese:**

1. Criar o projeto (região São Paulo).
2. Authentication → Sign In / Providers: desligar **Allow new users to sign up**.
3. Authentication → Users → Add user → Create new user: e-mail e senha do
   painel, com **Auto Confirm User** marcado (o e-mail não precisa existir, o
   Supabase não manda nada).
4. SQL Editor: colar `supabase/painel.sql`, trocar `EMAIL_DO_PAINEL` pelo
   e-mail do passo 3 e rodar. O resultado lista as contas: só a do painel,
   com `admin = true`. Rodar de novo com `EMAIL_DO_PAINEL` não promove ninguém.
5. Project Settings → API Keys: copiar a URL do projeto e a chave
   **publishable** (ou a "anon", nas chaves antigas) para `js/config.js` →
   `supabase`. Nunca a chave secreta/`service_role`.

Senha esquecida: o e-mail do painel não recebe mensagens, então a troca é pelo
SQL Editor:
`update auth.users set encrypted_password = extensions.crypt('NOVA_SENHA', extensions.gen_salt('bf')) where email = 'e-mail do painel';`

O plano grátis do Supabase pausa projetos parados. Se pausar, o site continua
com o `js/cardapio.js` e o painel não salva até alguém reativar no dashboard.

## Segurança

- **Cabeçalhos** (`vercel.json`): CSP, `X-Frame-Options`, `nosniff`,
  `Referrer-Policy`, `Permissions-Policy`. O `/admin` tem CSP própria, mais
  fechada: só scripts do site e conexão só com o Supabase da loja.
- **Nada de `<script>` escrito dentro do HTML**: a CSP bloqueia. Script novo vai
  em arquivo `.js` (veja `js/ads.js` e `js/404.js`). Serviço externo novo
  (outro script, outro Supabase) precisa entrar na CSP do `vercel.json`.
- **Supabase:** cadastro público desligado (Authentication → Sign In /
  Providers → *Allow new users to sign up*). Só o e-mail do painel é admin.
  O site usa só a chave pública (`publishable`); escrita é barrada pelo RLS.
- **Não publicados:** `README.md` e `supabase/` (`.vercelignore`).
- **Pedido:** o total vai calculado pelo navegador e o cliente pode editar a
  mensagem antes de enviar. A loja confere preços e total no WhatsApp.

## Privacidade (LGPD)

O que o site faz para cumprir a LGPD (Lei 13.709/2018) e as regras da ANPD
(guia de cookies, Resoluções CD/ANPD nº 2/2022, 15/2024, 18/2024 e 19/2024):

- **Política de privacidade** em `privacidade.html`: quem é o controlador, que
  dados, para quê, base legal, prazo, com quem compartilha (e transferência
  internacional), direitos do titular, como pedir e prazo de resposta (15 dias).
  Link no rodapé, no aviso de cookies e na etapa "Confira e envie" do pedido.
  Razão social, CNPJ, encarregado e e-mail saem de `js/config.js` →
  `cnpj` e `privacidade` (vazio = a linha não aparece).
- **Cookies:** o único rastreamento é o Google Ads, e ele **só carrega depois do
  "Aceitar"** (`js/ads.js`, Consent Mode com tudo negado por padrão). "Recusar" e
  "Aceitar" têm o mesmo peso visual, de propósito (o guia da ANPD pede escolha
  livre, então aqui não vale destacar o "Aceitar"). A escolha vale 6 meses.
  "Preferências de cookies" no rodapé reabre o aviso; recusar depois de aceitar
  apaga os cookies `_gcl_*`.
- **Fontes no próprio site** (`fontes/`): o Google Fonts recebia o IP de cada
  visitante sem necessidade.
- **Dados no aparelho:** nome, carrinho e rascunho ficam só no `localStorage`.
  A página de privacidade tem o botão "Apagar dados deste aparelho".
- **Mudou o que o site coleta?** (outro script de anúncio, Analytics, pixel da
  Meta, formulário novo, entrega com endereço…) Atualize `privacidade.html`
  (tabelas e data do topo) e, se mexer em cookies, aumente `VERSAO` em
  `js/ads.js`: o aviso volta para todo mundo escolher de novo.
- **Testar:** em aba anônima, o aviso aparece e, antes do "Aceitar", a aba
  Network não mostra nada de `google`/`doubleclick`.

## Confirmado pela loja (27/11/2026, mensagens e áudios no WhatsApp)

- **Horários.** Seg a qui: 8h às 18h, só Seminário, menu reduzido. Sexta: 8h às
  18h no Seminário e 10h às 18h no Mercês e no Juvevê, menu reduzido. Sábado: 8h
  às 18h, todas, menu completo. Domingo e feriado: 8h às 14h30, todas, menu completo.
- **Menu reduzido:** maionese, farofa, canudinho, pudim de leite condensado e
  bolinho de costela, mais costela e cupim na sexta. Sábado já é menu completo
  (então o risoto sai sábado e domingo).
- **Encomenda** (pedido reservado para retirar): só no Seminário e no Juvevê. O
  Mercês é só balcão. Um WhatsApp só recebe tudo, e a loja direciona o pedido.
- **Entrega:** não divulgar. Foco é a retirada ("sistema ultra rápido, mesmo no pico").
- **Cardápio:** 6 assados, 6 acompanhamentos, 1 sobremesa (pudim) e 1 congelado
  (bolinho de costela, só no Seminário e no Juvevê). Consumo em casa, não servem no local.

## Confirmado pela loja (01/12/2026, áudios no WhatsApp)

- **Preços** conferidos. Mudaram: frango assado R$ 65, coxa e sobrecoxa R$ 13,90,
  farofa R$ 17,90, canudinho R$ 23,90. Costela R$ 35 a fatia, costeleta suína
  R$ 35 a porção (como no catálogo), cupim R$ 38 a porção. Peso aprox.: costela e costeleta 350 g, cupim 330 g.
- **Pudim** (unidade): pequeno 120 g R$ 12,90, grande 550 g R$ 49. **Bolinho de
  costela:** R$ 29 a forma com 9 bolinhos (o dono pediu para não falar em gramas).
- **Encomenda:** não precisa de antecedência ("encomenda na hora, a gente
  reserva"); nada precisa ser pedido no dia anterior. `antecedenciaMinutos: 0`.
- **Pagamento** só na retirada, na loja. Não tem pagamento antecipado por Pix.
- **Fim de ano:** abre 24/12 (8h às 16h), 25/12 (8h às 14h30), 31/12 (8h às
  14h30) e 1º/01 (8h às 14h), em `datasEspeciais`.
- **Nome empresarial e CNPJ** para o rodapé e a privacidade (Decreto 7.962/2013).
  Grafia "San Remo", separado, como no logo.
- **Volume:** 10 toneladas de maionese por mês.
- **Fotos:** as dos produtos vieram do catálogo do WhatsApp da loja (1500 px, sem
  texto), recortadas em 3:2 e salvas em WebP 750×500. Maionese: uma foto por
  tamanho (`maionese-500g`, `maionese-750g`, `maionese` = 1 kg, que também é a da
  etapa). O catálogo tem preços/pesos antigos em alguns itens (farofa R$ 17,50,
  cupim 350 g): valem os do áudio do dono.

## Pendências para confirmar com o proprietário

- [ ] **Fotos do pudim e do bolinho de costela.** Não estão no catálogo do
      WhatsApp; o dono vai providenciar. Até chegar, o site mostra o logo no lugar.
      Salvar em `img/produtos/` (WebP 3:2, 750×500) e pôr `foto` no item.
- [ ] **Fim de ano:** confirmar se 24/12 e 31/12 são todas as lojas e cardápio
      completo (o site trata os 4 dias como feriado).
- [ ] **Texto de "Nossa história":** o dono vai escrever um texto novo (ainda
      não mandou; o site segue com o texto atual).
- [ ] **LGPD: e-mail** para pedidos sobre dados (`config.js` → `privacidade.email`).
- [ ] **LGPD: encarregado (DPO).** Se a empresa é ME/EPP (agente de pequeno
      porte, Resolução CD/ANPD nº 2/2022), não precisa indicar, basta o canal (o
      WhatsApp já está na página). Se não for, indicar uma pessoa e preencher
      `privacidade.encarregado`.
- [ ] **LGPD: termos de proteção de dados dos fornecedores.** Na conta de cada um,
      aceitar e guardar: Google Ads (Termos de Processamento de Dados), Vercel
      (DPA) e Supabase (DPA). É o que sustenta a transferência internacional
      citada na política.
- [ ] **LGPD: conversas do WhatsApp.** Combinar com a loja por quanto tempo
      guardar as conversas de pedido e apagar as antigas (a política diz
      "enquanto for preciso para atender o pedido e cumprir obrigações legais").
