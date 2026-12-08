-- Dedicated project only. Public Realtime topic carries empty wake signals, never page data.
create table public.safari_allowed_v06(target text primary key check(target ~ '^https://[A-Za-z0-9.-]+/[-A-Za-z0-9/_]*$'));
create table public.safari_devices_v06(id uuid primary key, pairing_hash text not null unique check(pairing_hash ~ '^[0-9a-f]{64}$'), wake_topic text not null unique check(wake_topic ~ '^iphone-v06-[a-f0-9]{32}$'));
create table public.safari_sessions_v06(
 id uuid primary key, device_id uuid not null references public.safari_devices_v06(id), target text not null references public.safari_allowed_v06(target),
 started_at timestamptz not null default now(), expires_at timestamptz not null default now()+interval '10 minutes',
 last_seen timestamptz not null default now(), state text not null default 'active' check(state in ('active','closed'))
);
create table public.safari_commands_v06(
 id uuid primary key default gen_random_uuid(), session_id uuid not null references public.safari_sessions_v06(id),
 created_at timestamptz not null default now(), expires_at timestamptz not null default now()+interval '2 minutes',
 action text not null check(action in ('read_title','read_headings','read_links','read_page','inspect_forms','inspect_fields','verify_fields','fill_field','fill_batch','navigate')),
 target text not null references public.safari_allowed_v06(target), payload jsonb not null default '{}'::jsonb, result jsonb, outcome jsonb,
 check(expires_at>created_at and expires_at<=created_at+interval '10 minutes'),
 check(jsonb_typeof(payload)='object' and octet_length(payload::text)<=5000),
 check(result is null or (jsonb_typeof(result)='object' and octet_length(result::text)<=12000)),
 check(outcome is null or (jsonb_typeof(outcome)='object' and octet_length(outcome::text)<=1000))
);
create index safari_v06_sessions_device on public.safari_sessions_v06(device_id);
create index safari_v06_sessions_target on public.safari_sessions_v06(target);
create index safari_v06_commands_session on public.safari_commands_v06(session_id);
create index safari_v06_commands_target on public.safari_commands_v06(target);
alter table public.safari_allowed_v06 enable row level security;
alter table public.safari_devices_v06 enable row level security;
alter table public.safari_sessions_v06 enable row level security;
alter table public.safari_commands_v06 enable row level security;
revoke all on public.safari_allowed_v06,public.safari_devices_v06,public.safari_sessions_v06,public.safari_commands_v06 from public,anon,authenticated;
grant select(id) on public.safari_devices_v06 to anon;
grant select(id,device_id,target,started_at,expires_at,last_seen,state),insert(id,device_id,target),update(last_seen,state) on public.safari_sessions_v06 to anon;
grant select(id,session_id,created_at,expires_at,action,target,payload,result,outcome),update(result,outcome) on public.safari_commands_v06 to anon;
create policy v06_allowed_deny on public.safari_allowed_v06 as restrictive for all to anon,authenticated using(false) with check(false);
create policy v06_devices_deny_authenticated on public.safari_devices_v06 as restrictive for all to authenticated using(false) with check(false);
create policy v06_device_read on public.safari_devices_v06 for select to anon using(pairing_hash=encode(sha256(convert_to(coalesce(current_setting('request.headers',true)::jsonb->>'x-bridge-pairing',''),'UTF8')),'hex'));
create policy v06_session_read on public.safari_sessions_v06 for select to anon using(exists(select 1 from public.safari_devices_v06 d where d.id=device_id));
create policy v06_session_create on public.safari_sessions_v06 for insert to anon with check(state='active' and exists(select 1 from public.safari_devices_v06 d where d.id=device_id));
create policy v06_session_update on public.safari_sessions_v06 for update to anon using(state='active' and expires_at>now() and exists(select 1 from public.safari_devices_v06 d where d.id=device_id)) with check(exists(select 1 from public.safari_devices_v06 d where d.id=device_id));
create policy v06_command_read on public.safari_commands_v06 for select to anon using(expires_at>now() and exists(select 1 from public.safari_sessions_v06 s where s.id=safari_commands_v06.session_id and s.state='active' and s.expires_at>now() and s.last_seen>now()-interval '45 seconds' and (s.target=safari_commands_v06.target or (safari_commands_v06.action='navigate' and safari_commands_v06.payload->>'from'=s.target))));
create policy v06_command_write on public.safari_commands_v06 for update to anon using(expires_at>now() and exists(select 1 from public.safari_sessions_v06 s where s.id=safari_commands_v06.session_id and s.state='active' and s.expires_at>now() and s.last_seen>now()-interval '45 seconds' and (s.target=safari_commands_v06.target or (safari_commands_v06.action='navigate' and safari_commands_v06.payload->>'from'=s.target)))) with check(expires_at>now() and exists(select 1 from public.safari_sessions_v06 s where s.id=safari_commands_v06.session_id and s.state='active' and s.expires_at>now() and s.last_seen>now()-interval '45 seconds' and (s.target=safari_commands_v06.target or (safari_commands_v06.action='navigate' and safari_commands_v06.payload->>'from'=s.target))));
create function public.safari_v06_touch() returns trigger language plpgsql set search_path='' as $$
begin
 if old.state='closed' or old.expires_at<=now() then raise exception 'closed session'; end if;
 new.last_seen=now();return new;
end $$;
revoke all on function public.safari_v06_touch() from public,anon,authenticated;
create trigger v06_touch before update on public.safari_sessions_v06 for each row execute function public.safari_v06_touch();
create function public.safari_v06_receipt() returns trigger language plpgsql set search_path='' as $$
begin
 if old.result is null then
   if new.result is null or new.outcome is not null then raise exception 'claim first'; end if;
 else
   if new.result is distinct from old.result or old.outcome is not null or new.outcome is null then raise exception 'receipt already recorded'; end if;
 end if;
 return new;
end $$;
revoke all on function public.safari_v06_receipt() from public,anon,authenticated;
create trigger v06_receipt before update on public.safari_commands_v06 for each row execute function public.safari_v06_receipt();
-- Operator inserts commands. An optional empty event wakes the browser; the queue works without it.
create function public.safari_v06_wake() returns trigger language plpgsql set search_path='' as $$
declare t text;
begin
 select d.wake_topic into t from public.safari_sessions_v06 s join public.safari_devices_v06 d on d.id=s.device_id where s.id=new.session_id;
 if t is not null and to_regprocedure('realtime.send(jsonb,text,text,boolean)') is not null then
   begin execute 'select realtime.send($1,$2,$3,$4)' using '{}'::jsonb,'wake',t,false; exception when others then null; end;
 end if;
 return new;
end $$;
revoke all on function public.safari_v06_wake() from public,anon,authenticated;
create trigger v06_wake after insert on public.safari_commands_v06 for each row execute function public.safari_v06_wake();
