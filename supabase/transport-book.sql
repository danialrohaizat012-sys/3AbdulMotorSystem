alter table public.transport_arrivals add column logged_at timestamptz not null default clock_timestamp();
create table public.transport_moves(
 id uuid primary key, arrived_on date not null, details text not null check(length(trim(details)) between 1 and 1000),
 kind text not null check(kind in ('opening','credit','out')),
 amount bigint not null check(amount between 1 and 100000000),
 revision uuid not null default gen_random_uuid(),logged_at timestamptz not null default clock_timestamp()
);
create unique index transport_one_opening on public.transport_moves(kind) where kind='opening';
alter table public.transport_moves enable row level security;
revoke all on public.transport_moves from public,anon,authenticated;
grant select,insert,update on public.transport_moves to authenticated;
create policy transport_moves_owner on public.transport_moves for all to authenticated
 using ((select private.accounting_owner())) with check ((select private.accounting_owner()) and arrived_on <= (current_timestamp at time zone 'Asia/Kuala_Lumpur')::date);
create view public.transport_book with(security_invoker=true) as
select t.*,sum(case when kind='out' then -amount else amount end) over(order by arrived_on,kind='opening' desc,logged_at,id rows unbounded preceding) as balance
from (
 select id,arrived_on,details,'arrival'::text kind,bikes,amount,revision,logged_at from public.transport_arrivals
 union all select id,arrived_on,details,kind,0,amount,revision,logged_at from public.transport_moves
) t;
revoke all on public.transport_book from public,anon;
grant select on public.transport_book to authenticated;
create function private.transport_check() returns trigger language plpgsql set search_path='' as $$
begin
 perform pg_advisory_xact_lock(922751934);
 if exists(select from public.transport_book where balance<0) then raise exception 'Baki tidak mencukupi pada tarikh transaksi.';end if;
 if exists(select from public.transport_moves where kind='opening' and arrived_on>(select min(arrived_on) from public.transport_book)) then raise exception 'Baki awal mesti pada atau sebelum rekod pertama.';end if;
 return null;
end;$$;
create trigger transport_validate after insert or update on public.transport_moves for each statement execute function private.transport_check();
create trigger transport_validate after insert or update on public.transport_arrivals for each statement execute function private.transport_check();
create function public.transport_month(d date) returns jsonb language sql stable set search_path='' as $$
 with dates as (select date_trunc('month',d::timestamp)::date a,(date_trunc('month',d::timestamp)+interval '1 month')::date b)
 select jsonb_build_object('current',coalesce(sum(case when kind='out' then -amount else amount end),0),
 'carry',coalesce(sum(case when kind='out' then -amount else amount end) filter(where arrived_on<a),0),
 'rows',coalesce(jsonb_agg(to_jsonb(t) order by arrived_on,kind='opening' desc,logged_at,id) filter(where arrived_on>=a and arrived_on<b),'[]'::jsonb))
 from public.transport_book t cross join dates;
$$;
revoke all on function public.transport_month(date) from public,anon;
grant execute on function public.transport_month(date) to authenticated;
