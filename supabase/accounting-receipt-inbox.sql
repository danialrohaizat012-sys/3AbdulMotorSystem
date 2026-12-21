begin;
create table public.accounting_receipt_inbox (
 id uuid primary key,
 storage_path text not null unique,
 original_name text not null check(length(original_name) between 1 and 180),
 created_by uuid not null default auth.uid() references auth.users(id),
 created_at timestamptz not null default now()
);
alter table public.accounting_receipt_inbox enable row level security;
grant select, insert, delete on public.accounting_receipt_inbox to authenticated;
create policy accounting_inbox_read on public.accounting_receipt_inbox for select to authenticated
using ((select private.accounting_owner()));
create policy accounting_inbox_insert on public.accounting_receipt_inbox for insert to authenticated
with check ((select private.accounting_owner()) and created_by=(select auth.uid())
 and storage_path ~ ('^'||created_by::text||'/'||id::text||'\.(jpg|webp)$')
 and exists(select 1 from storage.objects where bucket_id='accounting-receipts' and name=storage_path));
create policy accounting_inbox_delete on public.accounting_receipt_inbox for delete to authenticated
using ((select private.accounting_owner()));
alter policy accounting_receipt_orphan_delete on storage.objects using (
 bucket_id='accounting-receipts' and (select private.accounting_can('accounting_post'))
 and ((select private.accounting_owner()) or name~('^'||(select auth.uid())::text||'/'))
 and not exists(select 1 from public.accounting_receipts where storage_path=name)
 and not exists(select 1 from public.accounting_receipt_inbox where storage_path=name)
);

create function public.accounting_post_receipt(p_id uuid,p_data jsonb)
returns bigint language plpgsql security invoker set search_path='' as $$
declare
 draft public.accounting_receipt_inbox;
 entry_id bigint;
begin
 if not private.accounting_owner() then raise exception 'Akses owner diperlukan.'; end if;
 perform pg_advisory_xact_lock(hashtext('accounting-receipt-inbox'),hashtext(p_id::text));
 select * into draft from public.accounting_receipt_inbox where id=p_id;
 if not found then
  select id into entry_id from public.accounting_entries where request_id=p_id;
  if entry_id is null then raise exception 'Resit belum dicatat tidak dijumpai.'; end if;
  return entry_id;
 end if;
 entry_id:=public.accounting_post(p_id,p_data||jsonb_build_object('kind','expense'));
 insert into public.accounting_receipts(source_key,storage_path,original_name,created_by)
 values('M:'||entry_id,draft.storage_path,draft.original_name,auth.uid());
 delete from public.accounting_receipt_inbox where id=p_id;
 return entry_id;
end;
$$;
revoke all on function public.accounting_post_receipt(uuid,jsonb) from public,anon;
grant execute on function public.accounting_post_receipt(uuid,jsonb) to authenticated;
commit;
