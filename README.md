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
css/estilo.css        visual (paleta da marca: carvão, vinho #7e171a, amarelo #ffb400)
js/config.js          WhatsApp, lojas, horários, entrega, pagamentos, datas especiais
js/cardapio.js        produtos, preços, dias de venda e fotos
js/app.js             lógica (fluxo em etapas, carrinho, regras de dia/horário, mensagem do WhatsApp)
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
| Feriado ou dia fechado         | `js/config.js` → `datasEspeciais` (`'feriado'` ou `'fechado'`) |
| Trocar o número do WhatsApp    | `js/config.js` → `whatsapp` (só dígitos, com 55 + DDD)        |
| Esgotado hoje / fora / preço   | a loja faz sozinha no painel: `/admin` (veja abaixo)          |
| Loja só de balcão              | `js/config.js` → `encomenda: false` na loja                   |
| Ligar a entrega no pedido      | `js/config.js` → `entrega.ativa: true` (+ `pagamentos`)       |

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

Feriados só entram com cardápio completo se estiverem em `datasEspeciais`. Os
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

Enquanto o site for só para revisão, o `vercel.json` manda `noindex` (fora do Google).

A pasta `proposta/` é a proposta comercial do site, em
https://maionese-sanremo.vercel.app/proposta/. Ela não faz parte do site: apague
depois que a proposta for fechada.

## Publicar na Hostinger (site oficial)

O domínio atual está na Hostinger (servidor `hcdn`, DNS `dns-parking.com`).

1. Baixe uma cópia do site atual (`public_html`) como backup.
2. Envie o conteúdo desta pasta para o `public_html` (Gerenciador de Arquivos ou FTP),
   menos a pasta `proposta/`. O `index.html` novo substitui o antigo. As imagens
   antigas em `img/` podem ser apagadas depois.
3. Página 404: no `.htaccess` do `public_html`, acrescente a linha
   `ErrorDocument 404 /404.html` (sem apagar o que já existe no arquivo).
   Links antigos do Google ou de anúncios que não existem mais caem nela.
   Na Vercel não precisa: ela usa o `404.html` sozinha.
4. Teste no celular: monte um pedido e confira a mensagem que chega no WhatsApp.
   Abra também um endereço inventado (ex.: `/teste`) para ver a página 404.

## Google Ads

A tag `AW-11486099084` do site anterior foi mantida. Para contar como conversão
cada pedido enviado, crie a ação de conversão no Google Ads e coloque o rótulo em
`js/config.js` → `googleAds.conversao`.

Atenção: a mensagem antiga começava com "vim pelo google". A nova começa com
"Quero fazer um pedido pelo site". Se a loja usa esse texto para medir anúncios,
ajuste `mensagemAbertura`.

## Painel da loja (`/admin`)

Página para o celular, com um login só. Para cada produto a loja escolhe:

- **Disponível**
- **Esgotado hoje:** no site, o item aparece apagado com "Esgotado hoje" e não
  entra no pedido de hoje, mas pode ser encomendado para outro dia. **Volta
  sozinho no dia seguinte.**
- **Fora do cardápio:** some do site até religar.
- **Preço:** quando muda pelo painel, vale mais que o preço do `js/cardapio.js`.
  Mudança de mais de 50% pede confirmação, para pegar erro de digitação.

Produto novo, foto, texto e dias de venda continuam pelo suporte (`js/cardapio.js`).

Os dados ficam no Supabase (tabela `produtos_estado`). O site lê a tabela ao
abrir; só o usuário do painel altera, e isso é garantido pelas regras (RLS) do
banco. Se o Supabase não responder em 3,5 s, o site usa só o `js/cardapio.js`.
Sem `supabase` em `js/config.js`, o painel mostra "não configurado" e o site
funciona como antes.

**Configurar (uma vez), no Supabase da Maionese:**

1. Criar o projeto (região São Paulo).
2. Authentication → Sign In / Providers: desligar **Allow new users to sign up**.
3. Authentication → Users → Add user → Create new user: e-mail e senha do
   painel, com **Auto Confirm User** marcado (o e-mail não precisa existir, o
   Supabase não manda nada).
4. SQL Editor: colar e rodar `supabase/painel.sql`.
5. Project Settings → API Keys: copiar a URL do projeto e a chave
   **publishable** (ou a "anon", nas chaves antigas) para `js/config.js` →
   `supabase`. Nunca a chave secreta/`service_role`.

Senha esquecida: o e-mail do painel não recebe mensagens, então a troca é pelo
SQL Editor:
`update auth.users set encrypted_password = extensions.crypt('NOVA_SENHA', extensions.gen_salt('bf')) where email = 'e-mail do painel';`

O plano grátis do Supabase pausa projetos parados. Se pausar, o site continua
com o `js/cardapio.js` e o painel não salva até alguém reativar no dashboard.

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

## Pendências para confirmar com o proprietário

- [ ] **Preços.** Foram tirados das imagens do site atual. O texto alternativo
      das imagens, que é o que o Google lê, tinha preços antigos em 9 dos 15 produtos.
- [ ] **Pudim e bolinho de costela:** preço, tamanho/peso e foto. Ainda não
      estão no site porque falta o preço.
- [ ] **Fotos originais sem texto** (com a agência que fez as artes). As atuais
      foram recortadas dos cards e as da maionese P/M/G não puderam ser aproveitadas.
- [ ] **Textos de "Nossa história"**, incluindo "8 a 10 toneladas de maionese por mês".
- [ ] **CNPJ no rodapé** (`config.js` → `cnpj`), recomendado para venda online
      (Decreto 7.962/2013).
