-- Run only in a dedicated project. Replace the public URL allowlist before applying.
create table public.safari_commands (
 id uuid primary key default gen_random_uuid(),
 created_at timestamptz not null default now(),
 expires_at timestamptz not null default (now()+interval '30 minutes'),
 pairing_hash text not null check (pairing_hash ~ '^[0-9a-f]{64}$'),
 action text not null check (action in ('read_title','read_headings','read_links','inspect_forms','navigate')),
 target text not null check (target in ('https://example.org/','https://example.org/about/')),
 result jsonb,
 check (expires_at > created_at and expires_at <= created_at + interval '1 hour'),
 check (result is null or (jsonb_typeof(result)='object' and octet_length(result::text) <= 12000))
);
alter table public.safari_commands enable row level security;
revoke all on public.safari_commands from public, anon, authenticated;
grant select (id,created_at,expires_at,action,target,result) on public.safari_commands to anon;
grant update (result) on public.safari_commands to anon;
create policy safari_read on public.safari_commands for select to anon using (
 expires_at > now() and pairing_hash = encode(sha256(convert_to(coalesce(current_setting('request.headers',true)::jsonb->>'x-bridge-pairing',''),'UTF8')),'hex')
);
create policy safari_complete on public.safari_commands for update to anon using (
 result is null and expires_at > now() and pairing_hash = encode(sha256(convert_to(coalesce(current_setting('request.headers',true)::jsonb->>'x-bridge-pairing',''),'UTF8')),'hex')
) with check (
 result is not null and expires_at > now() and pairing_hash = encode(sha256(convert_to(coalesce(current_setting('request.headers',true)::jsonb->>'x-bridge-pairing',''),'UTF8')),'hex')
);
