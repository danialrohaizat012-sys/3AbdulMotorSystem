CREATE OR REPLACE FUNCTION private.guard_pos_sale()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare ledger bigint; owner boolean; open_shift bigint;
begin
 owner:=exists(select 1 from public.staff where id=auth.uid() and enabled and role='owner' and not must_change_password);
 NEW.customer_name:=trim(NEW.customer_name);NEW.customer_phone:=regexp_replace(NEW.customer_phone,'[^0-9]','','g');
 if left(NEW.customer_phone,1)='0' then NEW.customer_phone:='60'||substr(NEW.customer_phone,2);end if;
 NEW.plate:=upper(regexp_replace(trim(NEW.plate),'\s+',' ','g'));NEW.bike:=trim(NEW.bike);NEW.mechanic:=trim(NEW.mechanic);NEW.work_notes:=trim(NEW.work_notes);
 if TG_OP='INSERT' then
  if not private.staff_can('pos_sell') then raise exception 'Anda tidak dibenarkan merekod jualan kaunter.';end if;
  select id into open_shift from public.pos_shifts where closed_at is null for share;
  if open_shift is null then raise exception 'Buka shift kaunter sebelum membuat jualan.';end if;
  if NEW.shift_id<>open_shift then raise exception 'Jualan mesti direkod dalam shift yang sedang dibuka.';end if;
  if NEW.sale_type='counter' then NEW.plate:='';NEW.bike:='';NEW.mechanic:='';NEW.mileage:=null;NEW.work_notes:='';end if;
  if NEW.discount>0 and not private.staff_can('pos_manage') then raise exception 'Diskaun memerlukan kebenaran pengurus POS.';end if;
  NEW.created_by:=auth.uid();NEW.created_at:=now();NEW.paid:=0;NEW.status:='completed';NEW.void_reason:='';NEW.voided_by:=null;NEW.voided_at:=null;NEW.version:=1;
  select display_name into NEW.cashier_name from public.staff where id=auth.uid();
  return NEW;
 end if;
 select coalesce(sum(amount),0) into ledger from public.payments where sale_id=NEW.id;
 if NEW.paid<>ledger then raise exception 'Bayaran mesti direkod melalui transaksi bayaran.';end if;
 if (to_jsonb(NEW)-'paid'-'status'-'void_reason'-'voided_by'-'voided_at'-'version')<>(to_jsonb(OLD)-'paid'-'status'-'void_reason'-'voided_by'-'voided_at'-'version') then raise exception 'Jualan yang direkod tidak boleh diubah.';end if;
 if NEW.status<>OLD.status then
  if OLD.status<>'completed' or NEW.status<>'voided' then raise exception 'Status jualan tidak sah.';end if;
  if not owner then raise exception 'Hanya owner boleh membatalkan jualan.';end if;
  if length(trim(NEW.void_reason))<5 then raise exception 'Isi sebab pembatalan sekurang-kurangnya 5 aksara.';end if;
  NEW.voided_by:=auth.uid();NEW.voided_at:=now();NEW.version:=OLD.version+1;
 elsif row(NEW.void_reason,NEW.voided_by,NEW.voided_at) is distinct from row(OLD.void_reason,OLD.voided_by,OLD.voided_at) then raise exception 'Butiran pembatalan tidak boleh diubah.';
 else NEW.version:=OLD.version;end if;
 return NEW;
end;$function$;
