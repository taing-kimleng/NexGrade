alter table public.documents
    add column if not exists owner_id uuid,
    add column if not exists subject_tag text,
    add column if not exists course_code text,
    add column if not exists language text not null default 'en',
    add column if not exists share_token text unique,
    add column if not exists star_count integer not null default 0,
    add column if not exists updated_at timestamptz not null default now();

create table if not exists public.profiles (
    id uuid primary key,
    full_name text,
    university text,
    major text,
    bio text,
    total_stars integer not null default 0,
    created_at timestamptz not null default now()
);

create table if not exists public.ai_outputs (
    id uuid primary key default gen_random_uuid(),
    document_id uuid not null references public.documents(id) on delete cascade,
    mode text not null,
    prompt text,
    output_text text not null,
    provider text not null,
    model text not null,
    language text not null default 'en',
    created_at timestamptz not null default now()
);

create table if not exists public.document_stars (
    id uuid primary key default gen_random_uuid(),
    document_id uuid not null references public.documents(id) on delete cascade,
    user_id uuid,
    client_id text,
    created_at timestamptz not null default now(),
    constraint document_stars_actor_check check (user_id is not null or client_id is not null)
);

create unique index if not exists document_stars_user_unique
on public.document_stars(document_id, user_id)
where user_id is not null;

create unique index if not exists document_stars_client_unique
on public.document_stars(document_id, client_id)
where client_id is not null;

create index if not exists documents_visibility_created_idx
on public.documents(visibility, created_at desc);

create index if not exists documents_subject_idx
on public.documents(subject_tag);

create index if not exists ai_outputs_document_idx
on public.ai_outputs(document_id, created_at desc);

alter table public.documents enable row level security;
alter table public.profiles enable row level security;
alter table public.ai_outputs enable row level security;
alter table public.document_stars enable row level security;

drop policy if exists "Allow public read documents" on public.documents;
create policy "Allow public read documents"
on public.documents
for select
to anon
using (true);

drop policy if exists "Allow public insert documents" on public.documents;
create policy "Allow public insert documents"
on public.documents
for insert
to anon
with check (true);

drop policy if exists "Allow public update documents" on public.documents;
create policy "Allow public update documents"
on public.documents
for update
to anon
using (true)
with check (true);

drop policy if exists "Allow public profiles" on public.profiles;
create policy "Allow public profiles"
on public.profiles
for all
to anon
using (true)
with check (true);

drop policy if exists "Allow public ai outputs" on public.ai_outputs;
create policy "Allow public ai outputs"
on public.ai_outputs
for all
to anon
using (true)
with check (true);

drop policy if exists "Allow public stars" on public.document_stars;
create policy "Allow public stars"
on public.document_stars
for all
to anon
using (true)
with check (true);

drop policy if exists "Allow public upload to pdfs" on storage.objects;
create policy "Allow public upload to pdfs"
on storage.objects
for insert
to anon
with check (bucket_id = 'pdfs');

drop policy if exists "Allow public read from pdfs" on storage.objects;
create policy "Allow public read from pdfs"
on storage.objects
for select
to anon
using (bucket_id = 'pdfs');
