-- Run only in a dedicated project. Replace the public URL allowlist before applying.
create table public.safari_allowed_v05 (
 target text primary key check (target ~ '^https://[A-Za-z0-9.-]+/[-A-Za-z0-9/_]*
 id uuid primary key default gen_random_uuid(),
 created_at timestamptz not null default now(),
 expires_at timestamptz not null default (now()+interval '30 minutes'),
 pairing_hash text not null check (pairing_hash ~ '^[0-9a-f]{64}$'),
 action text not null check (action in ('read_title','read_headings','read_links','inspect_forms','read_page','inspect_fields','fill_field','fill_batch','verify_fields','navigate')),
 target text not null references public.safari_allowed_v05(target),
 payload jsonb not null default '{}'::jsonb,
 result jsonb,
 check (jsonb_typeof(payload)='object' and octet_length(payload::text)<=5000),
 check ((action in ('fill_field','fill_batch','verify_fields','navigate') and payload <> '{}'::jsonb) or (action not in ('fill_field','fill_batch','verify_fields','navigate') and payload='{}'::jsonb)),
 check (expires_at > created_at and expires_at <= created_at + interval '1 hour'),
 check (result is null or (jsonb_typeof(result)='object' and octet_length(result::text) <= 12000))
);
alter table public.safari_commands_v05 enable row level security;
revoke all on public.safari_commands_v05 from public, anon, authenticated;
grant select (id,created_at,expires_at,action,target,payload,result) on public.safari_commands_v05 to anon;
grant update (result) on public.safari_commands_v05 to anon;
create policy safari_v05_read on public.safari_commands_v05 for select to anon using (
 expires_at > now() and pairing_hash = encode(sha256(convert_to(coalesce(current_setting('request.headers',true)::jsonb->>'x-bridge-pairing',''),'UTF8')),'hex')
);
create policy safari_v05_complete on public.safari_commands_v05 for update to anon using (
 result is null and expires_at > now() and pairing_hash = encode(sha256(convert_to(coalesce(current_setting('request.headers',true)::jsonb->>'x-bridge-pairing',''),'UTF8')),'hex')
) with check (
 result is not null and expires_at > now() and pairing_hash = encode(sha256(convert_to(coalesce(current_setting('request.headers',true)::jsonb->>'x-bridge-pairing',''),'UTF8')),'hex')
);
)
);
alter table public.safari_allowed_v05 enable row level security;
revoke all on public.safari_allowed_v05 from public, anon, authenticated;
insert into public.safari_allowed_v05(target) values ('https://example.org/'),('https://example.org/about/');
create table public.safari_commands_v05 (
 id uuid primary key default gen_random_uuid(),
 created_at timestamptz not null default now(),
 expires_at timestamptz not null default (now()+interval '30 minutes'),
 pairing_hash text not null check (pairing_hash ~ '^[0-9a-f]{64}$'),
 action text not null check (action in ('read_title','read_headings','read_links','inspect_forms','read_page','inspect_fields','fill_field','fill_batch','verify_fields','navigate')),
 target text not null check (target in ('https://example.org/','https://example.org/about/')),
 payload jsonb not null default '{}'::jsonb,
 result jsonb,
 check (jsonb_typeof(payload)='object' and octet_length(payload::text)<=5000),
 check ((action in ('fill_field','fill_batch','verify_fields','navigate') and payload <> '{}'::jsonb) or (action not in ('fill_field','fill_batch','verify_fields','navigate') and payload='{}'::jsonb)),
 check (expires_at > created_at and expires_at <= created_at + interval '1 hour'),
 check (result is null or (jsonb_typeof(result)='object' and octet_length(result::text) <= 12000))
);
alter table public.safari_commands_v05 enable row level security;
revoke all on public.safari_commands_v05 from public, anon, authenticated;
grant select (id,created_at,expires_at,action,target,payload,result) on public.safari_commands_v05 to anon;
grant update (result) on public.safari_commands_v05 to anon;
create policy safari_v05_read on public.safari_commands_v05 for select to anon using (
 expires_at > now() and pairing_hash = encode(sha256(convert_to(coalesce(current_setting('request.headers',true)::jsonb->>'x-bridge-pairing',''),'UTF8')),'hex')
);
create policy safari_v05_complete on public.safari_commands_v05 for update to anon using (
 result is null and expires_at > now() and pairing_hash = encode(sha256(convert_to(coalesce(current_setting('request.headers',true)::jsonb->>'x-bridge-pairing',''),'UTF8')),'hex')
) with check (
 result is not null and expires_at > now() and pairing_hash = encode(sha256(convert_to(coalesce(current_setting('request.headers',true)::jsonb->>'x-bridge-pairing',''),'UTF8')),'hex')
);
