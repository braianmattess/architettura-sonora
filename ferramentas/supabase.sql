-- Base de clientes / cotações da Architettura Sonora
-- Cole tudo isto no Supabase: menu "SQL Editor" > "New query" > Run.

create table if not exists public.cotacoes (
  id          uuid primary key default gen_random_uuid(),
  criado_em   timestamptz not null default now(),
  numero      text,
  cliente     text,
  empresa     text,
  projeto     text,
  contato     text,
  responsavel text,
  validade    text,
  obs         text,
  itens       jsonb not null default '[]'::jsonb,
  total       numeric,
  sob_consulta int default 0,
  tabela      text,
  pagina      text
);

-- quem pode ver a base (e-mails dos administradores)
create table if not exists public.admins (
  email text primary key
);

alter table public.cotacoes enable row level security;
alter table public.admins   enable row level security;

-- o site (visitante anônimo) só pode INSERIR cotações, nunca ler
drop policy if exists "site insere" on public.cotacoes;
create policy "site insere" on public.cotacoes
  for insert to anon, authenticated
  with check (
    length(trim(coalesce(cliente,''))) >= 2 and                                   -- nome obrigatório
    (contato ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]{2,}$'               -- e-mail
       or length(regexp_replace(coalesce(contato,''), '\D', '', 'g')) >= 10) and  -- ou telefone com DDD
    length(coalesce(cliente,''))  <= 200 and
    length(coalesce(contato,''))  <= 200 and
    length(coalesce(obs,''))      <= 4000 and
    jsonb_array_length(itens)     <= 100
  );

-- só administradores logados leem e apagam
drop policy if exists "admin le" on public.cotacoes;
create policy "admin le" on public.cotacoes
  for select to authenticated
  using (exists (select 1 from public.admins a where a.email = auth.jwt() ->> 'email'));

drop policy if exists "admin apaga" on public.cotacoes;
create policy "admin apaga" on public.cotacoes
  for delete to authenticated
  using (exists (select 1 from public.admins a where a.email = auth.jwt() ->> 'email'));

drop policy if exists "admin ve admins" on public.admins;
create policy "admin ve admins" on public.admins
  for select to authenticated
  using (email = auth.jwt() ->> 'email');

-- permissões de tabela
revoke all on public.cotacoes from anon;
grant insert on public.cotacoes to anon;
grant select, insert, delete on public.cotacoes to authenticated;
grant select on public.admins to authenticated;

-- >>> TROQUE pelo e-mail do administrador (pode repetir a linha para mais pessoas)
insert into public.admins (email) values ('SEU-EMAIL@exemplo.com') on conflict do nothing;
