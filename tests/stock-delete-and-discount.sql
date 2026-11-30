-- Stock deletion permissions and motorcycle sale discounts. Rolls back.
begin;
insert into auth.users(id) values('e0000000-0000-4000-8000-000000000001'),('e0000000-0000-4000-8000-000000000002'),('e0000000-0000-4000-8000-000000000003'),('e0000000-0000-4000-8000-000000000004'),('e0000000-0000-4000-8000-000000000005');
insert into public.staff(id,display_name,role,permissions,payment_limit) values
('e0000000-0000-4000-8000-000000000001','Del owner','owner','{}',null),
('e0000000-0000-4000-8000-000000000002','Del editor','inventory','{"inventory_edit":true,"receive_payments":true}',null),
('e0000000-0000-4000-8000-000000000003','Del viewer','inventory','{}',null),
('e0000000-0000-4000-8000-000000000004','Del counter','inventory','{"inventory_edit":true,"receive_payments":true,"pos_sell":true,"pos_manage":true}',null),
('e0000000-0000-4000-8000-000000000005','Del seller','inventory','{"inventory_edit":true,"receive_payments":true,"pos_sell":true}',null);
create temporary table del_t(k text primary key,v bigint);grant all on del_t to authenticated;
set local role authenticated;
select set_config('request.jwt.claim.sub','e0000000-0000-4000-8000-000000000001',true);
with x as (insert into public.vehicles(brand,model,year,price,published) values('UAT DEL','Plain',2024,300000,false) returning id) insert into del_t select 'plain',id from x;
with x as (insert into public.vehicles(brand,model,year,price,published) values('UAT DEL','Listed',2024,300000,true) returning id) insert into del_t select 'listed',id from x;
with x as (insert into public.vehicles(brand,model,year,price,published,buyer,buyer_phone,status) values('UAT DEL','Booked',2024,300000,false,'Ali','60123456789','reserved') returning id) insert into del_t select 'booked',id from x;
with x as (insert into public.vehicles(brand,model,year,price,published) values('UAT DEL','Disc',2024,500000,false) returning id) insert into del_t select 'disc',id from x;
-- Read-only inventory staff cannot delete.
select set_config('request.jwt.claim.sub','e0000000-0000-4000-8000-000000000003',true);
do $$begin begin perform public.delete_unused_vehicle((select v from del_t where k='plain'),1);raise exception 'FAIL viewer deleted';exception when raise_exception then if SQLERRM like 'FAIL%' then raise;end if;end;end$$;
-- Editor without catalogue permission cannot delete a listed bike or a reservation; can delete plain stock.
select set_config('request.jwt.claim.sub','e0000000-0000-4000-8000-000000000002',true);
do $$begin
 begin perform public.delete_unused_vehicle((select v from del_t where k='listed'),1);raise exception 'FAIL listed deleted';exception when raise_exception then if SQLERRM like 'FAIL%' then raise;end if;end;
 begin perform public.delete_unused_vehicle((select v from del_t where k='booked'),1);raise exception 'FAIL reservation deleted';exception when raise_exception then if SQLERRM like 'FAIL%' then raise;end if;end;
 perform public.delete_unused_vehicle((select v from del_t where k='plain'),1);
 if exists(select 1 from public.vehicles where id=(select v from del_t where k='plain')) then raise exception 'FAIL editor delete';end if;
 -- Staff without counter access cannot give a discount.
 begin perform public.sell_vehicle((select v from del_t where k='disc'),1,gen_random_uuid(),'{"buyer":"Abu","buyer_phone":"0111234567","amount":0,"price":500000,"discount":10000}');raise exception 'FAIL discount without pos_sell';exception when raise_exception then if SQLERRM like 'FAIL%' then raise;end if;end;
end$$;
-- Counter-only staff (no POS manager) cannot give a motorcycle discount.
select set_config('request.jwt.claim.sub','e0000000-0000-4000-8000-000000000005',true);
do $$begin begin perform public.sell_vehicle((select v from del_t where k='disc'),1,gen_random_uuid(),'{"buyer":"Abu","buyer_phone":"0111234567","amount":0,"price":500000,"discount":10000}');raise exception 'FAIL seller discount';exception when raise_exception then if SQLERRM like 'FAIL%' then raise;end if;end;end$$;
-- POS manager discount: price lowered, discount recorded, cannot be used to change the price.
select set_config('request.jwt.claim.sub','e0000000-0000-4000-8000-000000000004',true);
do $$declare id1 bigint:=(select v from del_t where k='disc');r jsonb;begin
 begin perform public.sell_vehicle(id1,1,gen_random_uuid(),'{"buyer":"Abu","buyer_phone":"0111234567","amount":0,"price":550000,"discount":10000}');raise exception 'FAIL price raised via discount';exception when raise_exception then if SQLERRM like 'FAIL%' then raise;end if;end;
 r:=public.sell_vehicle(id1,1,gen_random_uuid(),'{"buyer":"Abu","buyer_phone":"0111234567","amount":490000,"method":"cash","price":500000,"discount":10000}');
 if r->>'status'<>'sold' or (select row(price,sale_discount) from public.vehicles where id=id1)<>row(490000::bigint,10000::bigint) then raise exception 'FAIL discounted sale %',r;end if;
end$$;
-- Owner can delete a reservation with no payment.
select set_config('request.jwt.claim.sub','e0000000-0000-4000-8000-000000000001',true);
do $$begin perform public.delete_unused_vehicle((select v from del_t where k='booked'),1);end$$;
rollback;
