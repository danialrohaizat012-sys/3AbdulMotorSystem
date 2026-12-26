create table private.am_site(singleton boolean primary key default true check(singleton), lat float8 not null, lng float8 not null, updated_at timestamptz not null default now());
create table private.am_attendance(person uuid references public.staff(id),workday date not null,arrived timestamptz not null,departed timestamptz,primary key(person,workday));
revoke all on private.am_site,private.am_attendance from public,anon,authenticated;
create function private.am_location(p jsonb,setting boolean default false) returns void language plpgsql set search_path='' as $$
declare x float8:=(p->>'lat')::float8;y float8:=(p->>'lng')::float8; a float8:=(p->>'accuracy')::float8;
 s private.am_site;d float8;
begin
 if x is null or y is null or a is null or x not between -90 and 90 or y not between -180 and 180 or a<=0 or a>(case when setting then 15 else 25 end) then raise exception 'GPS kurang tepat. Cuba di depan kedai.';end if;
 if setting then
 insert into private.am_site(lat,lng) values(x,y) on conflict(singleton) do update set lat=x,lng=y,updated_at=now();return;
 end if;
 select * into s from private.am_site for share;
 if not found then raise exception 'Pemilik perlu tetapkan lokasi kedai dahulu.';end if;
 d:=12742000*asin(sqrt(least(1,sin(radians(x-s.lat)/2)^2+cos(radians(s.lat))*cos(radians(x))*sin(radians(y-s.lng)/2)^2)));
 if d+a>50 then raise exception 'Lokasi belum disahkan dalam lingkungan 50 m. Cuba lebih dekat dengan kedai.';end if;
end;$$;
revoke all on function private.am_location(jsonb,boolean) from public,anon,authenticated;
create function public.am_attendance_view(p_action text,p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid();boss boolean; first_day date:=date_trunc('month',coalesce((p->>'day')::date,(now() at time zone 'Asia/Kuala_Lumpur')::date))::date;
begin
 select role='owner' into boss from public.staff where id=u and enabled and not must_change_password;
 if boss is null then raise exception 'Akses ditolak.';end if;
 if p_action='site' and boss then perform private.am_location(p,true);
 elsif p_action<>'read' then raise exception 'Akses ditolak.';end if;
 return jsonb_build_object('ready',exists(select from private.am_site),
 'site',case when boss then (select to_jsonb(s) from private.am_site s) end,
 'logs',coalesce((select jsonb_agg(jsonb_build_object('name',s.display_name,'day',t.workday,'start',t.arrived,'end',t.departed,'mine',t.person=u) order by t.arrived desc)
 from private.am_attendance t join public.staff s on s.id=t.person where (boss or t.person=u) and t.workday>=first_day and t.workday<first_day+interval '1 month'),'[]'));
end;$$;
revoke all on function public.am_attendance_view(text,jsonb) from public,anon;
grant execute on function public.am_attendance_view(text,jsonb) to authenticated;
create table private.am_faces(person uuid primary key references public.staff(id),features float8[] not null,registered_by uuid not null,registered_at timestamptz not null default now());
create table private.am_attempt(person uuid primary key references public.staff(id),ticket uuid not null default gen_random_uuid(),direction text not null,pose int not null,issued timestamptz not null default now(),used boolean default false);
revoke all on private.am_faces,private.am_attempt from public,anon,authenticated;
create function private.am_gap(a float8[],b float8[]) returns float8 language sql immutable set search_path='' as $$
 select sqrt(sum((a[i]-b[i])^2)) from generate_series(1,128)i
$$;
revoke all on function private.am_gap(float8[],float8[]) from public,anon,authenticated;
create function public.am_scan(op text,args jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid();boss boolean;who uuid:=coalesce((args->>'person')::uuid,actor);f float8[];a float8[];b float8[];t private.am_attempt;d date:=(now() at time zone 'Asia/Kuala_Lumpur')::date;
begin
 select role='owner' into boss from public.staff where id=actor and enabled and not must_change_password;
 if boss is null or (who<>actor and not boss) then raise exception 'Akses ditolak.';end if;
 if op='list' then
 return (select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'name',s.display_name,'registered',f1.person is not null,'active',s.enabled) order by s.display_name),'[]') from public.staff s left join private.am_faces f1 on f1.person=s.id where (boss or s.id=actor) and (s.enabled or f1.person is not null));
 end if;
 perform pg_advisory_xact_lock(hashtext(who::text));
 select features into f from private.am_faces where person=who;
 if boss and op='remove' then
 delete from private.am_faces where person=who;
 delete from private.am_attempt where person=who;
 return '{}';
 end if;
 perform private.am_location(args);
 if op='register' and boss then
 perform pg_advisory_xact_lock(22374821);
 if f is not null or not exists(select from public.staff where id=who and enabled) then raise exception 'Semak staf atau padam pendaftaran lama dahulu.';end if;
 elsif who<>actor or f is null then raise exception 'Daftar muka dengan pemilik dahulu.';
 end if;
 select * into t from private.am_attempt where person=actor;
 if op='begin' then
 if t.issued>now()-interval '15 seconds' then raise exception 'Tunggu 15 saat sebelum cuba semula.';end if;
 if exists(select from private.am_attendance where person=actor and workday=d and departed is not null) then raise exception 'Kehadiran hari ini sudah lengkap.';end if;
 delete from private.am_attempt where person=actor;
 insert into private.am_attempt(person,direction,pose) values(actor,case when exists(select from private.am_attendance where person=actor and workday=d) then 'out' else 'in' end,case when random()<0.5 then -1 else 1 end) returning * into t;
 return jsonb_build_object('ticket',t.ticket,'direction',t.direction,'pose',t.pose);
 end if;
 a:=array(select value::float8 from jsonb_array_elements_text(args->'front'));
 if cardinality(a)<>128 or exists(select from unnest(a) x where x is null or abs(x)>2) then raise exception 'Imbasan tidak sah.';end if;
 if op='register' and boss then
 if exists(select from private.am_faces where private.am_gap(features,a)<0.46) then raise exception 'Muka serupa telah didaftarkan. Semak akaun staf.';end if;
 insert into private.am_faces(person,features,registered_by) values(who,a,actor);
 return '{}';
 end if;
 if op is distinct from 'finish' or t.ticket is null or t.used or t.ticket is distinct from (args->>'ticket')::uuid or t.issued<now()-interval '60 seconds' or (t.issued at time zone 'Asia/Kuala_Lumpur')::date<>d then raise exception 'Sesi tamat. Cuba lagi.';end if;
 update private.am_attempt set used=true where person=actor;
 b:=array(select value::float8 from jsonb_array_elements_text(args->'turned'));
 if cardinality(b)<>128 or exists(select from unnest(b) x where x is null or abs(x)>2)
 or not coalesce((args->>'yaw')::float8*t.pose between 0.15 and 1.2,false)
 or private.am_gap(f,a)>0.48 or private.am_gap(f,b)>0.54 or private.am_gap(a,b) not between 0.015 and 0.5 then
 return '{"failed":true}';end if;
 if t.direction='in' then insert into private.am_attendance(person,workday,arrived) values(actor,d,now());
 else update private.am_attendance set departed=now() where person=actor and workday=d and departed is null;
 if not found then raise exception 'Tiada rekod masuk.';end if;
 end if;
 return jsonb_build_object('direction',t.direction);
end;$$;
revoke all on function public.am_scan(text,jsonb) from public,anon;
grant execute on function public.am_scan(text,jsonb) to authenticated;
