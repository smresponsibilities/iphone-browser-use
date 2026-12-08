-- Operator-only, read-only diagnostics for the dedicated bridge database.
-- No page contents, payloads, pairing hashes, keys or wake topics are returned.
select id, device_id, target, state, last_seen, expires_at,
 case when state='closed' then 'closed'
      when expires_at<=now() then 'expired'
      when last_seen<=now()-interval '45 seconds' then 'stale'
      else 'live' end as connection
from public.safari_sessions_v06
order by started_at desc limit 10;

select c.id, c.session_id, c.action, c.target, c.created_at, c.expires_at,
 case when c.result is null and c.expires_at<=now() then 'expired_without_receipt'
      when c.result is null then 'no_receipt'
      when c.result->>'status' in ('declined','unavailable','challenge','sensitive_form','result_too_large') then c.result->>'status'
      when c.action in ('fill_field','fill_batch','navigate') and c.outcome is null then 'claimed_outcome_unknown'
      when c.action in ('fill_field','fill_batch','navigate') then coalesce(c.outcome->>'status','outcome_unknown')
      else 'read_received' end as receipt_status
from public.safari_commands_v06 c
where c.session_id in (select id from public.safari_sessions_v06 order by started_at desc limit 10)
order by c.created_at desc limit 30;
