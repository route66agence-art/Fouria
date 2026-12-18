-- Fouria : tables, droits d'accès (RLS), photos et mises à jour en direct.
-- À coller en entier dans Supabase > SQL Editor > New query, puis « Run ».
-- Le script peut être relancé sans risque : il ne supprime aucune donnée.

-- 1. Profils : relie chaque compte à « Vincent » ou « Tina »
create table if not exists public.profils (
  id uuid primary key default auth.uid() references auth.users on delete cascade,
  code text not null unique check (code in ('v', 't')),
  prenom text not null,
  cree_le timestamptz not null default now()
);

-- 2. Séances
create table if not exists public.seances (
  id bigint generated always as identity primary key,
  auteur uuid not null default auth.uid() references auth.users on delete cascade,
  jour date not null,
  activites jsonb not null default '[]',      -- [["Pansage","15 min"],["Balade","45 min"]]
  niveau_debut smallint check (niveau_debut between 0 and 10),
  niveau_fin smallint check (niveau_fin between 0 and 10),
  humeur text not null default '',
  note text not null default '',
  photos text[] not null default '{}',         -- chemins dans le stockage « photos »
  cree_le timestamptz not null default now(),
  modifie_le timestamptz not null default now()
);

-- 3. Visites prévues (« J'y vais ce jour-là »)
create table if not exists public.visites (
  id bigint generated always as identity primary key,
  auteur uuid not null default auth.uid() references auth.users on delete cascade,
  jour date not null,
  unique (auteur, jour)
);

-- 4. Soins
create table if not exists public.soins (
  id bigint generated always as identity primary key,
  auteur uuid not null default auth.uid() references auth.users on delete cascade,
  type text not null,
  jour date not null,
  fait boolean not null default false,
  fait_par uuid references auth.users on delete set null,
  note text not null default '',
  cree_le timestamptz not null default now()
);

-- 5. Alimentation : historique des changements et ration actuelle
create table if not exists public.alimentation (
  id bigint generated always as identity primary key,
  auteur uuid not null default auth.uid() references auth.users on delete cascade,
  jour date not null,
  changement text not null,
  note text not null default '',
  cree_le timestamptz not null default now()
);

create table if not exists public.ration (
  element text primary key,
  quantite text not null,
  ordre int not null default 0,
  modifie_le timestamptz not null default now(),
  modifie_par uuid default auth.uid() references auth.users on delete set null
);

-- Droits : seuls les comptes connectés lisent ; chacun ne modifie que ses fiches
alter table public.profils enable row level security;
alter table public.seances enable row level security;
alter table public.visites enable row level security;
alter table public.soins enable row level security;
alter table public.alimentation enable row level security;
alter table public.ration enable row level security;

do $$
declare t text;
begin
  foreach t in array array['profils','seances','visites','soins','alimentation','ration'] loop
    execute format('drop policy if exists "lecture" on public.%I', t);
    execute format('create policy "lecture" on public.%I for select to authenticated using (true)', t);
  end loop;
end $$;

drop policy if exists "creation" on public.profils;
create policy "creation" on public.profils for insert to authenticated with check (id = auth.uid());

do $$
declare t text;
begin
  foreach t in array array['seances','visites','soins','alimentation'] loop
    execute format('drop policy if exists "creation" on public.%I', t);
    execute format('create policy "creation" on public.%I for insert to authenticated with check (auteur = auth.uid())', t);
    execute format('drop policy if exists "suppression" on public.%I', t);
    execute format('create policy "suppression" on public.%I for delete to authenticated using (auteur = auth.uid())', t);
  end loop;
end $$;

drop policy if exists "modification" on public.seances;
create policy "modification" on public.seances for update to authenticated
  using (auteur = auth.uid()) with check (auteur = auth.uid());

-- Un soin prévu par l'une peut être marqué « Fait » par l'autre
drop policy if exists "modification" on public.soins;
create policy "modification" on public.soins for update to authenticated
  using (true) with check (fait_par = auth.uid() or auteur = auth.uid());

-- La ration est commune
drop policy if exists "creation" on public.ration;
create policy "creation" on public.ration for insert to authenticated with check (true);
drop policy if exists "modification" on public.ration;
create policy "modification" on public.ration for update to authenticated using (true) with check (true);

-- Mises à jour en direct sur les deux téléphones
do $$
declare t text;
begin
  foreach t in array array['seances','visites','soins','alimentation','ration','profils'] loop
    if not exists (select 1 from pg_publication_tables
                   where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- Photos : espace de stockage privé « photos »
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false;

drop policy if exists "fouria lecture photos" on storage.objects;
create policy "fouria lecture photos" on storage.objects for select to authenticated
  using (bucket_id = 'photos');
drop policy if exists "fouria ajout photos" on storage.objects;
create policy "fouria ajout photos" on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "fouria suppression photos" on storage.objects;
create policy "fouria suppression photos" on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and owner = auth.uid());

-- Réveil quotidien : petite fonction publique qui ne renvoie aucune donnée
create or replace function public.ping() returns text language sql stable as $$ select 'ok'::text $$;
grant execute on function public.ping() to anon, authenticated;
