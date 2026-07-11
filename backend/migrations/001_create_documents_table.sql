create table if not exists public.documents (
    id uuid primary key default gen_random_uuid(),
    title text not null,
    file_url text not null,
    extracted_text text,
    visibility text not null default 'private',
    created_at timestamptz not null default now()
);

alter table public.documents
    add column if not exists title text,
    add column if not exists file_url text,
    add column if not exists extracted_text text,
    add column if not exists visibility text not null default 'private',
    add column if not exists created_at timestamptz not null default now();

create index if not exists documents_created_at_idx
on public.documents (created_at desc);
