\set ON_ERROR_STOP on
create role anon;
create role authenticated;
\ir ../sql/setup.sql
begin;
insert into public.safari_commands_v05(id,pairing_hash,action,target) values('11111111-1111-4111-8111-111111111111',encode(sha256(convert_to('test-pair','UTF8')),'hex'),'read_title','https://example.org/');
do $$ begin
  begin
    insert into public.safari_commands_v05(pairing_hash,action,target) values(repeat('a',64),'read_title','https://unapproved.org/');
    raise exception 'unapproved URL accepted';
  exception when foreign_key_violation then null; end;
end $$;
set local role anon;
do $$ declare n int; begin
  perform set_config('request.headers','{}',true);
  if (select count(id) from public.safari_commands_v05)<>0 then raise exception 'unpaired access'; end if;
  perform set_config('request.headers','{"x-bridge-pairing":"test-pair"}',true);
  if (select count(id) from public.safari_commands_v05)<>1 then raise exception 'paired row missing'; end if;
  if has_table_privilege('anon','public.safari_allowed_v05','INSERT') or has_column_privilege('anon','public.safari_commands_v05','payload','UPDATE') then raise exception 'privileges too broad'; end if;
  update public.safari_commands_v05 set result='{"title":"test"}';
  get diagnostics n=row_count; if n<>1 then raise exception 'first receipt missing'; end if;
  update public.safari_commands_v05 set result='{"title":"replay"}';
  get diagnostics n=row_count; if n<>0 then raise exception 'replay accepted'; end if;
end $$;
rollback;
select 'PASS schema, URL allowlist, role grants and replay';
