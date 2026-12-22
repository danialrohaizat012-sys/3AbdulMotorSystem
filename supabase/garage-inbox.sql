create table public.garage_inbox(
 photo text primary key check(photo ~ '^[a-f0-9-]{36}/[a-f0-9-]{36}\.jpg$'),
 actor uuid not null default auth.uid(), sent_at timestamptz not null default now(),
 dismissed boolean not null default false
);
alter table public.garage_inbox enable row level security;
revoke all on public.garage_inbox from public,anon,authenticated;
grant insert(photo),select,update(dismissed) on public.garage_inbox to authenticated;
create policy inbox_submit on public.garage_inbox for insert to authenticated with check(
 (select private.staff_can('pos_sell')) and actor=(select auth.uid()) and split_part(photo,'/',1)=actor::text
 and exists(select from storage.objects o where o.bucket_id='garage-proof' and o.name=photo));
create policy inbox_read on public.garage_inbox for select to authenticated using(
 (select private.accounting_owner()) or (actor=(select auth.uid()) and (select private.staff_can('pos_sell'))));
create policy inbox_review on public.garage_inbox for update to authenticated using((select private.accounting_owner())) with check((select private.accounting_owner()));
create unique index garage_spend_one_photo on public.garage_spend(photo) where photo is not null;
create view public.garage_waiting with(security_invoker=true) as
select i.photo,i.sent_at,s.display_name from public.garage_inbox i left join public.staff s on s.id=i.actor
where (select private.accounting_owner()) and not i.dismissed and not exists(select from public.garage_spend g where g.photo=i.photo);
revoke all on public.garage_waiting from anon,public;
grant select on public.garage_waiting to authenticated;
CREATE OR REPLACE FUNCTION private.garage_prepare()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
 if new.cash then
  select id into new.shift_id from public.pos_shifts where closed_at is null for share;
  if new.shift_id is null or (tg_op='UPDATE' and old.shift_id<>new.shift_id) then raise exception 'Buka kaunter sebelum ambil tunai.'; end if;
 elsif new.spent is distinct from new.taken then raise exception 'Semak jumlah bank.';end if;
 if new.spent is not null then new.settled_at:=now();new.settled_by:=auth.uid();end if;
 if new.photo is not null and new.photo !~ ('^'||auth.uid()::text||'/[a-f0-9-]{36}.jpg$') and not (private.accounting_owner() and exists(select from public.garage_inbox i where i.photo=new.photo and not i.dismissed)) then raise exception 'Foto tidak sah';end if;
 return new;
end;$function$
;
