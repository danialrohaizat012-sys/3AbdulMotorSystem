-- Private owner-only contributor ledger. All money amounts are integer sen.
-- Store a vehicle ID and plate/model snapshot, without an FK that would block
-- inventory deletion or erase the contributor's historical financial record.
begin;
create table public.accounting_investor_records (
  id uuid primary key default gen_random_uuid(),
  vehicle_id bigint not null unique,
  plate text not null check (length(btrim(plate)) between 1 and 60),
  motorcycle text not null check (length(btrim(motorcycle)) between 1 and 160),
  investor_name text not null check (length(btrim(investor_name)) between 1 and 160),
  capital_on date not null,
  capital_amount bigint not null check (capital_amount between 1 and 10000000000),
  purchase_cost bigint not null check (purchase_cost between 1 and 10000000000),
  additional_cost bigint not null default 0 check (additional_cost between 0 and 10000000000),
  sold_on date,
  sale_price bigint check (sale_price between 0 and 10000000000),
  sent_amount bigint not null default 0 check (sent_amount between 0 and 20000000000),
  sent_on date,
  received_amount bigint not null default 0 check (received_amount between 0 and 20000000000),
  received_on date,
  received_account text check (received_account in ('company','personal')),
  note text not null default '' check (length(note) <= 1000),
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((sale_price is null) = (sold_on is null)),
  check (sold_on is null or sold_on >= capital_on),
  check ((sent_amount = 0 and sent_on is null) or (sent_amount > 0 and sent_on is not null and sold_on is not null and sent_on >= sold_on)),
  check ((received_amount = 0 and received_on is null and received_account is null) or
         (received_amount > 0 and received_on is not null and received_account is not null and sent_on is not null and received_on >= sent_on))
);
alter table public.accounting_investor_records enable row level security;
revoke all on public.accounting_investor_records from public, anon, authenticated;
grant select, insert on public.accounting_investor_records to authenticated;
grant update (investor_name,capital_on,capital_amount,purchase_cost,additional_cost,sold_on,sale_price,sent_amount,sent_on,received_amount,received_on,received_account,note) on public.accounting_investor_records to authenticated;
create policy investor_owner_read on public.accounting_investor_records for select to authenticated using ((select private.accounting_owner()));
create policy investor_owner_insert on public.accounting_investor_records for insert to authenticated with check ((select private.accounting_owner()) and created_by=(select auth.uid()));
create policy investor_owner_update on public.accounting_investor_records for update to authenticated using ((select private.accounting_owner())) with check ((select private.accounting_owner()));
create function private.investor_record_touch() returns trigger language plpgsql set search_path='' as $$
begin
  new.updated_at=clock_timestamp();
  return new;
end;
$$;
revoke all on function private.investor_record_touch() from public, anon, authenticated;
create trigger investor_record_touch before update on public.accounting_investor_records for each row execute function private.investor_record_touch();
commit;
