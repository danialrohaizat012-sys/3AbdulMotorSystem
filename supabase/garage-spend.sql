create table public.garage_spend(
 id uuid primary key, actor uuid not null default auth.uid(), created_at timestamptz not null default now(),
 shift_id bigint references public.pos_shifts, mechanic text not null check(mechanic in ('Aney','Hanis','Muhaimin')),
 detail text not null check(length(trim(detail)) between 1 and 250), category text not null check(length(category) between 1 and 60),
 cash boolean not null, taken bigint not null check(taken between 1 and 100000000),
 spent bigint check(spent between 0 and taken), photo text, settled_at timestamptz, settled_by uuid
);
create index garage_spend_shift on public.garage_spend(shift_id);
alter table public.garage_spend enable row level security;
revoke all on public.garage_spend from public,anon,authenticated;
grant select,insert(id,mechanic,detail,category,cash,taken,spent,photo),update(spent,photo,detail,category) on public.garage_spend to authenticated;
create policy garage_read on public.garage_spend for select to authenticated using ((select private.staff_can('pos_view')));
create policy garage_insert on public.garage_spend for insert to authenticated with check ((select private.staff_can('pos_sell')));
create policy garage_finish on public.garage_spend for update to authenticated using ((select private.staff_can('pos_sell')) and spent is null) with check (spent is not null);
create function private.garage_prepare() returns trigger language plpgsql set search_path='' as $$
begin
 if new.cash then
  select id into new.shift_id from public.pos_shifts where closed_at is null for share;
  if new.shift_id is null or (tg_op='UPDATE' and old.shift_id<>new.shift_id) then raise exception 'Buka kaunter sebelum ambil tunai.'; end if;
 elsif new.spent is distinct from new.taken then raise exception 'Semak jumlah bank.';end if;
 if new.spent is not null then new.settled_at:=now();new.settled_by:=auth.uid();end if;
 if new.photo is not null and new.photo !~ ('^'||auth.uid()::text||'/[a-f0-9-]{36}.jpg$') then raise exception 'Foto tidak sah';end if;
 return new;
end;$$;
create trigger garage_prepare before insert or update on public.garage_spend for each row execute function private.garage_prepare();
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values
 ('garage-proof','garage-proof',false,8000000,array['image/jpeg']),
 ('garage-invoice','garage-invoice',false,8000000,array['application/pdf']);
create policy garage_upload on storage.objects for insert to authenticated with check(bucket_id in ('garage-proof','garage-invoice') and (storage.foldername(name))[1]=auth.uid()::text and (select private.staff_can('pos_sell')));
create policy garage_files on storage.objects for select to authenticated using(bucket_id in ('garage-proof','garage-invoice') and ((storage.foldername(name))[1]=auth.uid()::text or (bucket_id='garage-proof' and (select private.accounting_owner()))));
create function private.drawer_out(s bigint) returns bigint language sql stable set search_path='' as $$
select coalesce(sum(coalesce(spent,taken)),0)::bigint from public.garage_spend where shift_id=s and cash;
$$;
revoke all on function private.drawer_out(bigint) from public,anon;
grant execute on function private.drawer_out(bigint) to authenticated;
CREATE OR REPLACE FUNCTION private.guard_pos_shift()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare actor text;
begin
 if not private.staff_can('pos_sell') then raise exception 'Anda tidak dibenarkan mengendalikan kaunter POS.';end if;
 select display_name into actor from public.staff where id=auth.uid();
 if TG_OP='INSERT' then
  NEW.opened_by:=auth.uid();NEW.opener_name:=coalesce(actor,'');NEW.opened_at:=now();NEW.closed_at:=null;NEW.closed_by:=null;NEW.closer_name:='';NEW.counted_cash:=null;NEW.expected_cash:=null;NEW.version:=1;
  if exists(select 1 from public.pos_shifts where closed_at is null) then raise exception 'Shift kaunter sudah dibuka.';end if;
  return NEW;
 end if;
 if OLD.closed_at is not null then raise exception 'Shift yang sudah ditutup tidak boleh diubah.';end if;
 if row(NEW.opened_by,NEW.opener_name,NEW.opened_at,NEW.opening_float) is distinct from row(OLD.opened_by,OLD.opener_name,OLD.opened_at,OLD.opening_float) then raise exception 'Butiran pembukaan shift tidak boleh diubah.';end if;
 if NEW.closed_at is null then raise exception 'Hanya penutupan shift dibenarkan.';end if;
 if NEW.counted_cash is null then raise exception 'Masukkan jumlah tunai dikira.';end if;
 NEW.closed_at:=now();NEW.closed_by:=auth.uid();NEW.closer_name:=coalesce(actor,'');
 if exists(select from public.garage_spend where shift_id=old.id and spent is null) then raise exception 'Selesaikan pendahuluan Garaj dahulu.';end if;
 NEW.expected_cash:=OLD.opening_float+private.pos_cash_between(OLD.opened_at,NEW.closed_at)-private.drawer_out(old.id);
 if NEW.counted_cash<>NEW.expected_cash and length(trim(NEW.note))<5 then raise exception 'Tunai tidak sepadan. Isi sebab perbezaan sekurang-kurangnya 5 aksara.';end if;
 NEW.version:=OLD.version+1;return NEW;
end;$function$
;
CREATE OR REPLACE FUNCTION public.pos_shift_report(p_shift bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare sh public.pos_shifts; until_at timestamptz; result jsonb;
begin
 if not private.staff_can('pos_view') then raise exception 'Akses POS diperlukan.';end if;
 select * into sh from public.pos_shifts where id=p_shift;
 if sh.id is null then raise exception 'Shift tidak dijumpai.';end if;
 until_at:=coalesce(sh.closed_at,now());
 select jsonb_build_object(
  'shift',to_jsonb(sh),
  'salesCount',(select count(*) from public.pos_sales where shift_id=sh.id and status='completed'),
  'voidCount',(select count(*) from public.pos_sales where shift_id=sh.id and status='voided'),
  'gross',(select coalesce(sum(subtotal),0) from public.pos_sales where shift_id=sh.id and status='completed'),
  'discount',(select coalesce(sum(discount),0) from public.pos_sales where shift_id=sh.id and status='completed'),
  'net',(select coalesce(sum(total),0) from public.pos_sales where shift_id=sh.id and status='completed'),
  'cost',(select coalesce(sum(l.qty::bigint*l.unit_cost),0) from public.pos_sale_lines l join public.pos_sales s on s.id=l.sale_id where s.shift_id=sh.id and s.status='completed'),
  'methods',(select coalesce(jsonb_object_agg(method,amount),'{}'::jsonb) from (select p.method,sum(p.amount) amount from public.payments p where p.sale_id is not null and p.created_at>=sh.opened_at and p.created_at<=until_at group by p.method) m),
  'drawerOut',private.drawer_out(sh.id),'expectedCash',coalesce(sh.expected_cash,sh.opening_float+private.pos_cash_between(sh.opened_at,until_at)-private.drawer_out(sh.id)),
  'parts',(select coalesce(sum(l.qty::bigint*l.unit_price),0) from public.pos_sale_lines l join public.pos_sales s on s.id=l.sale_id where s.shift_id=sh.id and s.status='completed' and l.kind='part'),
  'labour',(select coalesce(sum(l.qty::bigint*l.unit_price),0) from public.pos_sale_lines l join public.pos_sales s on s.id=l.sale_id where s.shift_id=sh.id and s.status='completed' and l.kind='labour'),
  'serviceCount',(select count(*) from public.pos_sales where shift_id=sh.id and status='completed' and sale_type='service'),
  'labourBy',(select coalesce(jsonb_agg(t order by t.amount desc),'[]'::jsonb) from (select coalesce(nullif(s.mechanic,''),'Tanpa nama mekanik') name,count(distinct s.id) jobs,sum(l.qty::bigint*l.unit_price) amount from public.pos_sale_lines l join public.pos_sales s on s.id=l.sale_id where s.shift_id=sh.id and s.status='completed' and s.sale_type='service' and l.kind='labour' group by 1) t),
  'topItems',(select coalesce(jsonb_agg(t order by t.qty desc),'[]'::jsonb) from (select l.name,sum(l.qty) qty,sum(l.qty::bigint*l.unit_price) amount from public.pos_sale_lines l join public.pos_sales s on s.id=l.sale_id where s.shift_id=sh.id and s.status='completed' group by l.name order by sum(l.qty) desc limit 5) t)
 ) into result;
 return result;
end;$function$
;

create function public.garage_totals(d date,m boolean) returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare a timestamptz; b timestamptz;
begin
 if not private.accounting_owner() then raise exception 'Owner sahaja';end if;
 a:=(case when m then date_trunc('month',d::timestamp) else d::timestamp end) at time zone 'Asia/Kuala_Lumpur';
 b:=a+case when m then interval '1 month' else interval '1 day' end;
 return jsonb_build_object(
 'accounts',(select jsonb_agg(jsonb_build_object('id',id,'name',name,'type',account_type)) from public.accounting_accounts where active),
 'posted',(select jsonb_object_agg(g.id::text,e.id) from public.garage_spend g join public.accounting_entries e on e.request_id=g.id where g.settled_at>=a and g.settled_at<b),
 'income',(select coalesce(sum(p.amount),0) from public.payments p join public.pos_sales s on s.id=p.sale_id where s.sale_type='service' and p.paid_at>=a and p.paid_at<b),
 'jobs',(select count(*) from public.pos_sales where sale_type='service' and status='completed' and created_at>=a and created_at<b),
 'motor',(select coalesce(sum(amount),0) from public.payments where vehicle_id is not null and paid_at>=a and paid_at<b),
 'transport',(select coalesce(sum(amount),0) from public.transport_arrivals where arrived_on>=(a at time zone 'Asia/Kuala_Lumpur')::date and arrived_on<(b at time zone 'Asia/Kuala_Lumpur')::date),
 'outgoing',(select coalesce(sum(spent),0) from public.garage_spend where settled_at>=a and settled_at<b));
end;$$;
revoke all on function public.garage_totals(date,boolean) from public,anon;
grant execute on function public.garage_totals(date,boolean) to authenticated;
