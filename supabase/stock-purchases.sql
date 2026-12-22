create table public.stock_purchases(
 id uuid primary key default gen_random_uuid(),
 vehicle_id bigint unique references public.vehicles(id) on delete set null,
 purchased_on date not null,
 motor text not null check(length(trim(motor)) between 1 and 250),
 supplier text not null check(length(trim(supplier)) between 1 and 150),
 phone text not null default '' check(length(phone)<=40),
 amount bigint not null check(amount between 1 and 100000000),
 paid boolean not null,
 revision uuid not null default gen_random_uuid()
);
alter table public.stock_purchases enable row level security;
revoke all on public.stock_purchases from public,anon,authenticated;
grant select,insert,update on public.stock_purchases to authenticated;
create policy purchases_owner on public.stock_purchases for all to authenticated
 using((select private.accounting_owner()))
 with check((select private.accounting_owner()) and purchased_on <= (now() at time zone 'Asia/Kuala_Lumpur')::date);
create view public.purchase_list with(security_invoker=true) as
select coalesce(p.id::text,'v'||v.id::text) row_key,p.id,p.revision,v.id vehicle_id,v.stock_no,v.status,
p.purchased_on,coalesce(p.motor,concat_ws(' ',v.brand,v.model,v.year,nullif(v.plate,''))) motor,
coalesce(p.supplier,v.supplier,'') supplier,coalesce(p.phone,v.supplier_phone,'') phone,
coalesce(p.amount,v.cost,0) amount,p.paid
from public.stock_purchases p full join public.vehicles v on v.id=p.vehicle_id
where (select private.accounting_owner());
revoke all on public.purchase_list from public,anon;
grant select on public.purchase_list to authenticated;
create function public.supplier_due() returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('pending',count(*) filter(where paid is null),'count',count(*) filter(where not paid),'total',coalesce(sum(amount) filter(where not paid),0)) from public.purchase_list;
$$;
revoke all on function public.supplier_due() from public,anon;
grant execute on function public.supplier_due() to authenticated;
