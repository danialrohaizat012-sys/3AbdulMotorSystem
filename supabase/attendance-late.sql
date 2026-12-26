alter table private.am_attendance add column late_reason text;
create function private.am_minutes_late(t timestamptz) returns integer language sql immutable set search_path='' as $$
 select greatest(0,floor(extract(epoch from (t at time zone 'Asia/Kuala_Lumpur')::time)/60)::integer-570)
$$;
revoke all on function private.am_minutes_late(timestamptz) from public,anon,authenticated;
create or replace function public.am_attendance_view(p_action text,p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid();boss boolean; first_day date:=date_trunc('month',coalesce((p->>'day')::date,(now() at time zone 'Asia/Kuala_Lumpur')::date))::date;
begin
 select role='owner' into boss from public.staff where id=u and enabled and not must_change_password;
 if boss is null then raise exception 'Akses ditolak.';end if;
 if p_action='site' and boss then perform private.am_location(p,true);
 elsif p_action<>'read' then raise exception 'Akses ditolak.';end if;
 return jsonb_build_object('cutoff',extract(epoch from (((now() at time zone 'Asia/Kuala_Lumpur')::date+time '09:31') at time zone 'Asia/Kuala_Lumpur')-now()),'ready',exists(select from private.am_site),
 'site',case when boss then (select to_jsonb(s) from private.am_site s) end,
 'logs',coalesce((select jsonb_agg(jsonb_build_object('name',s.display_name,'day',t.workday,'start',t.arrived,'end',t.departed,'mine',t.person=u,'late',private.am_minutes_late(t.arrived),'reason',t.late_reason) order by t.arrived desc)
 from private.am_attendance t join public.staff s on s.id=t.person where (boss or t.person=u) and t.workday>=first_day and t.workday<first_day+interval '1 month'),'[]'));
end;$$;
revoke all on function public.am_attendance_view(text,jsonb) from public,anon;
grant execute on function public.am_attendance_view(text,jsonb) to authenticated;
create or replace function public.am_owner_attendance(p_month date) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare first_day date:=date_trunc('month',p_month)::date;
begin
 if not exists(select from public.staff where id=auth.uid() and role='owner' and enabled and not must_change_password)
 then raise exception 'Pemilik sahaja';end if;
 return (select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'name',s.display_name,'active',s.enabled,'days',coalesce(a.days,'[]')) order by s.display_name,s.id),'[]')
 from public.staff s left join lateral (
 select jsonb_agg(jsonb_build_object('date',workday,'late',private.am_minutes_late(arrived),'reason',late_reason,'start',to_char(arrived at time zone 'Asia/Kuala_Lumpur','HH24:MI'),
 'end',to_char(departed at time zone 'Asia/Kuala_Lumpur','HH24:MI'),
 'minutes',floor(extract(epoch from departed-arrived)/60)) order by workday desc) days
 from private.am_attendance where person=s.id and workday>=first_day and workday<first_day+interval '1 month'
 ) a on true where (s.enabled and s.role<>'owner') or a.days is not null);
end;$$;
revoke all on function public.am_owner_attendance(date) from public,anon;
grant execute on function public.am_owner_attendance(date) to authenticated;
create or replace function public.am_scan(op text,args jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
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
 if t.direction='in' then
 if private.am_minutes_late(now())>0 and (jsonb_typeof(args->'reason') is distinct from 'string' or coalesce(length(trim(args->>'reason')),0) not between 1 and 300 or args->>'reason' !~ '[^[:space:]]') then
  raise exception 'Sila isi sebab lewat sebelum imbas masuk.';
 end if;
 insert into private.am_attendance(person,workday,arrived,late_reason) values(actor,d,now(),case when private.am_minutes_late(now())>0 then trim(args->>'reason') end);
 else update private.am_attendance set departed=now() where person=actor and workday=d and departed is null;
 if not found then raise exception 'Tiada rekod masuk.';end if;
 end if;
 return jsonb_build_object('direction',t.direction);
end;$$;
revoke all on function public.am_scan(text,jsonb) from public,anon;
grant execute on function public.am_scan(text,jsonb) to authenticated;
