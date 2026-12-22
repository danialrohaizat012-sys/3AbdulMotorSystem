create table public.transport_arrivals(
 id uuid primary key default gen_random_uuid(),
 arrived_on date not null,
 details text not null check(length(btrim(details)) between 1 and 1000),
 bikes integer not null check(bikes between 1 and 10000),
 amount bigint not null check(amount between 0 and 100000000),
 revision uuid not null default gen_random_uuid()
);
create index transport_arrivals_date on public.transport_arrivals(arrived_on,id);
alter table public.transport_arrivals enable row level security;
revoke all on public.transport_arrivals from public,anon,authenticated;
grant select,insert,update on public.transport_arrivals to authenticated;
create policy transport_owner on public.transport_arrivals for all to authenticated
 using ((select private.accounting_owner()))
 with check ((select private.accounting_owner()) and arrived_on <= (current_timestamp at time zone 'Asia/Kuala_Lumpur')::date);
