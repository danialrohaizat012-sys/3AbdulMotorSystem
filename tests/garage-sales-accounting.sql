-- Garage sales from the POS are reported under Accounting source 'Garaj'; counter sales stay 'POS'. Rolls back.
begin;
insert into auth.users(id) values('d1000000-0000-4000-8000-000000000001');
insert into public.staff(id,display_name,role,permissions) values('d1000000-0000-4000-8000-000000000001','Garaj owner','owner','{}');
set local role authenticated;
select set_config('request.jwt.claim.sub','d1000000-0000-4000-8000-000000000001',true);
do $$declare a bigint;s1 bigint;s2 bigint;begin
 insert into public.pos_products(sku,name,price,track_stock) values('GA-LAB','Upah servis',3000,false) returning id into a;
 s1:=public.pos_checkout(gen_random_uuid(),jsonb_build_object('sale_type','service','plate','GAR 1','lines',jsonb_build_array(jsonb_build_object('product_id',a,'qty',1,'unit_price',3000)),'payments','[{"method":"cash","amount":3000}]'::jsonb));
 s2:=public.pos_checkout(gen_random_uuid(),jsonb_build_object('lines',jsonb_build_array(jsonb_build_object('product_id',a,'qty',1,'unit_price',3000)),'payments','[{"method":"cash","amount":3000}]'::jsonb));
 set constraints public.pos_sales_complete immediate;set constraints public.pos_sales_complete deferred;
 if (select source from public.accounting_feed_v2(date_trunc('month',now() at time zone 'Asia/Kuala_Lumpur')::date,now()) where reference='POS-'||lpad(s1::text,greatest(4,length(s1::text)),'0'))<>'Garaj' then raise exception 'FAIL garage sale source';end if;
 if (select source from public.accounting_feed_v2(date_trunc('month',now() at time zone 'Asia/Kuala_Lumpur')::date,now()) where reference='POS-'||lpad(s2::text,greatest(4,length(s2::text)),'0'))<>'POS' then raise exception 'FAIL counter sale source';end if;
end$$;
rollback;
