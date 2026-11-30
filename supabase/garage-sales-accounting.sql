-- Garage (service/repair) sales recorded in the POS appear in Accounting under source 'Garaj',
-- alongside legacy Garage jobs. Counter sales stay under 'POS'. References stay POS-xxxx.
-- One-time reviewed upgrade; apply after vehicle-buyer-guard.sql. Read-only projection change.
begin;
CREATE OR REPLACE FUNCTION private.accounting_rows()
 RETURNS TABLE(source_key text, source_id bigint, source text, entry_date date, kind text, amount bigint, account_id text, to_account_id text, category text, description text, counterparty text, reference text, note text, created_at timestamp with time zone, created_by uuid, vehicle_id bigint, job_id bigint, reversal_of bigint, voided boolean, reviewed boolean, version integer, receipt_count bigint)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select 'M:'||e.id,e.id,'Manual',e.entry_date,e.kind,e.amount,e.account_id,e.to_account_id,e.category,e.description,e.counterparty,e.reference,e.note,e.created_at,e.created_by,null::bigint,null::bigint,e.reversal_of,
 exists(select 1 from public.accounting_entries r where r.reversal_of=e.id),coalesce(a.reviewed,false),coalesce(a.version,0),(select count(*) from public.accounting_receipts d where d.source_key='M:'||e.id)
 from public.accounting_entries e left join public.accounting_annotations a on a.source_key='M:'||e.id where (select private.accounting_can('accounting_view'))
 union all
 select 'P:'||p.id,p.id,case when p.vehicle_id is not null then 'Inventori' when p.job_id is not null then 'Garaj' when s.sale_type='service' then 'Garaj' else 'POS' end,(p.paid_at at time zone 'Asia/Kuala_Lumpur')::date,'income',p.amount,
 coalesce(a.account_id,case when p.method='cash' then 'cash' end),null::text,case when p.amount<0 then 'Refund pelanggan' when p.purpose='deposit' then 'Deposit pelanggan' when p.job_id is not null then 'Bayaran servis' when s.sale_type='service' then 'Bayaran servis' when p.sale_id is not null then 'Jualan kaunter' else 'Bayaran motosikal' end,
 case when p.vehicle_id is not null then 'Bayaran · '||v.brand||' '||v.model when p.job_id is not null then 'Bayaran servis · '||j.bike when s.sale_type='service' then 'Servis · '||trim(s.bike||' '||s.plate) else 'Jualan kaunter POS' end,
 coalesce(v.buyer,j.customer,nullif(s.customer_name,''),case when p.sale_id is not null then 'Pelanggan kaunter' end,''),case when p.vehicle_id is not null then '3AM-'||lpad(v.stock_no::text,greatest(4,length(v.stock_no::text)),'0') when p.job_id is not null then 'JOB-'||lpad(p.job_id::text,greatest(4,length(p.job_id::text)),'0') else 'POS-'||lpad(p.sale_id::text,greatest(4,length(p.sale_id::text)),'0') end,p.note,p.created_at,p.created_by,p.vehicle_id,p.job_id,p.reverses_id,false,coalesce(a.reviewed,false),coalesce(a.version,0),(select count(*) from public.accounting_receipts d where d.source_key='P:'||p.id)
 from public.payments p left join public.vehicles v on v.id=p.vehicle_id left join public.jobs j on j.id=p.job_id left join public.pos_sales s on s.id=p.sale_id left join public.accounting_annotations a on a.source_key='P:'||p.id where (select private.accounting_can('accounting_view'));
$function$;
commit;
