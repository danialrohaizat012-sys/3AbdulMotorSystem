alter table public.vehicles add column sale_loan jsonb;
create function private.clear_motor_loan() returns trigger language plpgsql set search_path='' as $$
begin
 if new.status='available' then new.sale_loan:=null;end if;
 return new;
end;$$;
create trigger vehicles_clear_loan before update on public.vehicles for each row execute function private.clear_motor_loan();
CREATE OR REPLACE FUNCTION public.sell_vehicle(p_vehicle bigint, p_version integer, p_request uuid, p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare v public.vehicles; v_amount bigint; v_price bigint; v_buyer text; v_phone text; v_pay bigint;
 v_method text:=coalesce(p_data->>'method','cash');
 v_cash bigint;
 term integer; rate numeric; principal bigint; interest bigint; lender text; plan jsonb;
 v_seller text:=p_data->>'seller';
 v_discount bigint:=coalesce((p_data->>'discount')::bigint,0);
 v_transfer_pay bigint;
 v_transfer_request uuid:=md5('3am-vehicle-transfer:'||p_request::text)::uuid;
begin
 if p_data ? 'seller' and (v_seller is null or v_seller not in ('Amin','Izzul','Firdaus')) then
  raise exception 'Pilih nama seller.';
 end if;
 if p_request is null then raise exception 'Rujukan jualan diperlukan.';end if;
 -- A retried request whose payment already exists returns the stored result.
 select id into v_pay from public.payments where request_id=p_request and vehicle_id=p_vehicle;
 if v_pay is null then
  if not private.staff_can('inventory_edit') then raise exception 'Anda tidak dibenarkan merekod jualan motosikal.';end if;
  if v_discount<0 or (v_discount>0 and not private.staff_can('pos_sell')) then
   raise exception 'Diskaun jualan tidak sah atau akses kaunter tidak dibenarkan.';
  end if;
  v_amount:=coalesce((p_data->>'amount')::bigint,0);
  if v_amount<0 then raise exception 'Amaun bayaran tidak sah.';end if;
  if v_amount>0 and not private.staff_can('receive_payments') then raise exception 'Anda tidak dibenarkan menerima bayaran. Pilih "Tempah sahaja" atau minta owner merekodkan bayaran.';end if;
  if v_method='split' then
   v_cash:=(p_data->>'cash_amount')::bigint;
   if v_cash is null or v_cash<=0 or v_cash>=v_amount then
    raise exception 'Amaun tunai dan transfer mesti lebih daripada RM0.';
   end if;
   if exists(select 1 from public.staff where id=auth.uid() and role<>'owner' and payment_limit<v_amount) then
    raise exception 'Jumlah bayaran melebihi had bayaran staf.';
   end if;
  end if;
  v_buyer:=trim(coalesce(p_data->>'buyer',''));
  v_phone:=regexp_replace(coalesce(p_data->>'buyer_phone',''),'[^0-9]','','g');
  if left(v_phone,1)='0' then v_phone:='60'||substr(v_phone,2);end if;
  if length(v_buyer) not between 2 and 120 then raise exception 'Isi nama pembeli.';end if;
  if v_phone!~'^[1-9][0-9]{8,14}$' then raise exception 'Isi nombor telefon pembeli yang sah.';end if;
  select * into v from public.vehicles where id=p_vehicle for update;
  if v.id is null then raise exception 'Stok tidak dijumpai atau akses tidak dibenarkan.';end if;
  -- Reserve-only has no payment row; a retry of an already saved reservation is a success.
  if not (p_data ? 'loan') and v_amount=0 and v.status='reserved' and v.buyer=v_buyer and v.buyer_phone=v_phone and (v_seller is null or v.sale_seller is not distinct from v_seller) and (v_discount=0 or (v.version=p_version+1 and v.price=(p_data->>'price')::bigint-v_discount)) then return jsonb_build_object('status',v.status,'paid',v.paid,'price',v.price,'balance',v.price-v.paid,'payment_id',null,'version',v.version);end if;
  if v.version<>p_version then raise exception 'Stok telah berubah oleh staf lain. Tutup dan buka semula rekod.';end if;
  if v.status='sold' then raise exception 'Motosikal ini sudah dijual.';end if;
  v_price:=coalesce((p_data->>'price')::bigint,v.price);
  if v_discount>0 then
   if p_data->>'price' is null then raise exception 'Harga sebelum diskaun diperlukan.';end if;
   v_price:=v_price-v_discount;
  end if;
  if v_amount>v_price-v.paid then
   raise exception 'Jumlah bayaran melebihi baki motosikal.';
  end if;
  if v_price<=0 then raise exception 'Masukkan harga jualan.';end if;
  plan:=v.sale_loan;
  if p_data ? 'loan' then
   term:=(p_data#>>'{loan,months}')::integer;
   rate:=(p_data#>>'{loan,rate}')::numeric;
   lender:=trim(p_data#>>'{loan,lender}');
   principal:=v_price-v.paid-v_amount;
   if term is null or term not in (12,24,36,48,60) or (term=60 and v.bike_condition<>'new')
    or rate is null or rate not between 0 and 100 or round(rate,3)<>rate
    or lender is null or length(lender) not between 1 and 80 or principal<=0 then
    raise exception 'Semak pembiaya, kadar bulanan, tempoh dan deposit.';
   end if;
   interest:=round(principal*rate*term/100);
   plan:=jsonb_build_object('lender',lender,'rate',rate,'months',term,'deposit',v.paid+v_amount,'principal',principal,'interest',interest,'monthly',round((principal+interest)::numeric/term));
  elsif plan is not null and (v_price<>v.price or v_amount<>v.price-v.paid) then
   raise exception 'Semak baki pembiaya sebelum merekod bayaran.';
  end if;
  update public.vehicles set sale_loan=plan,buyer=v_buyer,buyer_phone=v_phone,price=v_price,sale_seller=coalesce(v_seller,v.sale_seller),sale_discount=v.sale_discount+v_discount,status='reserved' where id=p_vehicle;
  if v_amount>0 then
   insert into public.payments(request_id,vehicle_id,amount,method,purpose,paid_at,note,created_by)
    values(p_request,p_vehicle,coalesce(v_cash,v_amount),case when v_method='split' then 'cash' else v_method end,case when v.paid+coalesce(v_cash,v_amount)>=v_price then 'balance' else 'deposit' end,
     coalesce((p_data->>'paid_at')::timestamptz,now()),left(coalesce(p_data->>'note',''),1000),auth.uid()) returning id into v_pay;
   if v_cash is not null then
    insert into public.payments(request_id,vehicle_id,amount,method,purpose,paid_at,note,created_by)
     values(v_transfer_request,p_vehicle,v_amount-v_cash,'transfer',case when v.paid+v_amount>=v_price then 'balance' else 'deposit' end,
      coalesce((p_data->>'paid_at')::timestamptz,now()),left(coalesce(p_data->>'note',''),1000),auth.uid());
   end if;
  end if;
  select * into v from public.vehicles where id=p_vehicle;
  if v.paid=v.price then update public.vehicles set status='sold' where id=p_vehicle;end if;
 end if;
 select * into v from public.vehicles where id=p_vehicle;
 if v_pay is not null then
  select id into v_transfer_pay from public.payments where request_id=v_transfer_request and vehicle_id=p_vehicle;
 end if;
 return jsonb_build_object('status',v.status,'paid',v.paid,'price',v.price,'balance',v.price-v.paid,
  'payment_id',v_pay,'transfer_payment_id',v_transfer_pay,'version',v.version);
end;$function$
;
