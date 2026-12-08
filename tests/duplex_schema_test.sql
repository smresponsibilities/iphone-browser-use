\set ON_ERROR_STOP on
\ir ../sql/duplex.sql
insert into public.safari_allowed_v06 values('https://example.org/'),('https://example.org/about/');
insert into public.safari_devices_v06 values
('11111111-1111-4111-8111-111111111111',encode(sha256(convert_to('device-a','UTF8')),'hex'),'iphone-v06-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'),
('22222222-2222-4222-8222-222222222222',encode(sha256(convert_to('device-b','UTF8')),'hex'),'iphone-v06-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb');
begin;
set local role anon;
select set_config('request.headers','{"x-bridge-pairing":"device-a"}',true);
insert into public.safari_sessions_v06(id,device_id,target) values('33333333-3333-4333-8333-333333333333','11111111-1111-4111-8111-111111111111','https://example.org/');
do $$ begin
 begin
 insert into public.safari_sessions_v06(id,device_id,target) values('44444444-4444-4444-8444-444444444444','22222222-2222-4222-8222-222222222222','https://example.org/');
 raise exception 'other device accepted';
 exception when insufficient_privilege then null;end;
end $$;
reset role;
insert into public.safari_commands_v06(id,session_id,action,target) values
('55555555-5555-4555-8555-555555555555','33333333-3333-4333-8333-333333333333','read_title','https://example.org/'),
('66666666-6666-4666-8666-666666666666','33333333-3333-4333-8333-333333333333','read_title','https://example.org/about/');
set local role anon;
do $$ declare n int; begin
if(select count(id) from public.safari_commands_v06)<>1 then raise exception 'target isolation failed'; end if;
perform set_config('request.headers','{"x-bridge-pairing":"device-b"}',true);
if(select count(id) from public.safari_commands_v06)<>0 then raise exception 'cross-device access';end if;
perform set_config('request.headers','{"x-bridge-pairing":"device-a"}',true);
update public.safari_commands_v06 set result='{"title":"public"}' where id='55555555-5555-4555-8555-555555555555';
get diagnostics n=row_count;if n<>1 then raise exception 'claim missing';end if;
begin update public.safari_commands_v06 set result='{"title":"overwrite"}' where id='55555555-5555-4555-8555-555555555555';raise exception 'replay accepted';exception when raise_exception then if sqlerrm='replay accepted' then raise;end if;end;
update public.safari_commands_v06 set outcome='{"status":"done"}' where id='55555555-5555-4555-8555-555555555555';
update public.safari_sessions_v06 set state='closed' where id='33333333-3333-4333-8333-333333333333';
if(select count(id) from public.safari_commands_v06)<>0 then raise exception 'closed session visible';end if;
end $$;
rollback;
select 'PASS v06 device isolation, exact target, one-time receipts and revocation';
