-- =====================================================================
-- Painel da loja — Maionese San Remo
-- ---------------------------------------------------------------------
-- Rode este arquivo inteiro no Supabase (SQL Editor → New query → Run)
-- DEPOIS de criar o usuário do painel em Authentication → Users.
-- Pode rodar de novo sem problema (não apaga nada).
--
-- O site lê esta tabela (qualquer pessoa pode ler) e só o usuário do
-- painel consegue alterar. Nomes, fotos e dias de venda continuam em
-- js/cardapio.js; aqui fica só o que a loja muda no dia a dia.
-- =====================================================================

create table if not exists public.produtos_estado (
  id            text primary key,          -- mesmo "id" do js/cardapio.js
  preco         numeric(7,2)               -- vazio = vale o preço do js/cardapio.js
                check (preco is null or (preco > 0 and preco < 1000)),
  fora          boolean not null default false,  -- fora do cardápio até religar
  esgotado_em   date,                      -- esgotado só neste dia (volta sozinho no dia seguinte)
  atualizado_em timestamptz not null default now()
);

-- Quem pode alterar: usuários listados aqui (o do painel).
create table if not exists public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade
);

alter table public.produtos_estado enable row level security;
alter table public.admins enable row level security;  -- sem política: ninguém lê pela API

create or replace function public.eh_admin()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.admins where user_id = (select auth.uid()));
$$;

drop policy if exists "site lê" on public.produtos_estado;
create policy "site lê" on public.produtos_estado
  for select to anon, authenticated using (true);

drop policy if exists "painel cria" on public.produtos_estado;
create policy "painel cria" on public.produtos_estado
  for insert to authenticated with check (public.eh_admin());

drop policy if exists "painel altera" on public.produtos_estado;
create policy "painel altera" on public.produtos_estado
  for update to authenticated using (public.eh_admin()) with check (public.eh_admin());

-- Permissões: zera e libera só o necessário (o site lê, o painel cria e altera;
-- ninguém apaga). As regras acima (RLS) ainda limitam a escrita ao admin.
revoke all on public.produtos_estado from public, anon, authenticated;
grant select on public.produtos_estado to anon, authenticated;
grant insert, update on public.produtos_estado to authenticated;
revoke all on public.admins from public, anon, authenticated;

-- eh_admin() só é usada nas regras de quem está logado.
revoke execute on function public.eh_admin() from public, anon;
grant execute on function public.eh_admin() to authenticated;

create or replace function public.marcar_atualizado_em()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.atualizado_em := now();
  return new;
end;
$$;

drop trigger if exists produtos_estado_atualizado on public.produtos_estado;
create trigger produtos_estado_atualizado
  before update on public.produtos_estado
  for each row execute function public.marcar_atualizado_em();

-- Produtos do js/cardapio.js (produto novo entra sozinho na 1ª alteração pelo painel).
insert into public.produtos_estado (id) values
  ('maionese-p'), ('maionese-m'), ('maionese-g'),
  ('frango'), ('coxa'), ('linguica'), ('costela'), ('costeleta'), ('cupim'),
  ('farofa'), ('feijao'), ('risoto'), ('arroz-grega'), ('arroz-branco'), ('canudinho')
on conflict (id) do nothing;

-- Admin do painel: SÓ o e-mail criado em Authentication → Users.
-- Troque EMAIL_DO_PAINEL abaixo pelo e-mail do painel antes de rodar. Com o
-- texto EMAIL_DO_PAINEL nada muda, então rodar de novo não promove ninguém.
-- Mantenha desligado "Allow new users to sign up" (Authentication → Sign In /
-- Providers): o painel não precisa de cadastro público.
insert into public.admins (user_id)
  select id from auth.users where email = lower(trim('EMAIL_DO_PAINEL'))
on conflict (user_id) do nothing;

-- Conferência (aparece no resultado): todas as contas e quem é admin.
-- O certo é ter uma conta só, a do painel, com admin = true. Conta estranha:
-- apague em Authentication → Users (sai do admin junto).
select u.email, u.created_at, u.last_sign_in_at,
       (a.user_id is not null) as admin
  from auth.users u
  left join public.admins a on a.user_id = u.id
 order by u.created_at;
