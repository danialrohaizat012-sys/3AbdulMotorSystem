create table private.am_leave_staff(person uuid primary key references public.staff(id),joined date not null);
create table private.am_leave_days(day date primary key,label text not null check(length(trim(label)) between 1 and 100));
create table private.am_leave_requests(
 id uuid primary key default gen_random_uuid(),person uuid not null references public.staff(id),
 starts date not null,ends date not null,reason text not null check(length(reason)<=300),
 state text not null default 'pending' check(state in ('pending','approved','rejected','cancelled')),
 author uuid not null,created_at timestamptz default now(),reviewer uuid,reviewed_at timestamptz,
 check(ends>=starts and ends-starts<=365)
);
create index am_leave_period on private.am_leave_requests(person,starts);
revoke all on private.am_leave_staff,private.am_leave_days,private.am_leave_requests from public,anon,authenticated;
create function private.am_days(a date,b date) returns integer language sql stable set search_path='' as $$
 select count(*)::integer from generate_series(0,b-a) n where extract(isodow from a+n)<>5 and not exists(select from private.am_leave_days where day=a+n)
$$;
create function private.am_leave_cycle(j date,d date) returns table(first_day date,last_day date,quota int) language sql immutable set search_path='' as $$
 with diff as (select extract(year from d)::int-extract(year from j)::int n),
 years as (select n-((j+make_interval(years=>n))::date>d)::int y from diff)
 select (j+make_interval(years=>y))::date,(j+make_interval(years=>y+1))::date-1,
 case when y<1 then 0 when y<2 then 8 when y<5 then 12 else 16 end from years
$$;
revoke all on function private.am_days(date,date),private.am_leave_cycle(date,date) from public,anon,authenticated;
create function public.staff_leave(p_action text,p_data jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); boss boolean; who uuid:=coalesce((p_data->>'person')::uuid,u);
 today date:=(now() at time zone 'Asia/Kuala_Lumpur')::date; a date:=(p_data->>'start')::date;b date:=(p_data->>'end')::date;
 j date;cycle_info record;r private.am_leave_requests; used int; num int;
begin
 select role='owner' into boss from public.staff where id=u and enabled and not must_change_password;
 if boss is null or (not boss and (who<>u or p_action not in ('read','request','cancel'))) then raise exception 'Akses cuti tidak dibenarkan.';end if;
 if p_action<>'read' then perform pg_advisory_xact_lock(341653161); end if;
 if p_action='join' then
  if a is null or a>today or a<date '1900-01-01' then raise exception 'Semak tarikh mula kerja.';end if;
  if exists(select from private.am_leave_requests where person=who and state in ('approved','pending')) then raise exception 'Batalkan rekod aktif dahulu sebelum mengubah tarikh mula kerja.';end if;
  insert into private.am_leave_staff values(who,a) on conflict(person) do update set joined=excluded.joined;
 elsif p_action='holiday' then
  insert into private.am_leave_days values(a,trim(p_data->>'label')) on conflict(day) do update set label=excluded.label;
 elsif p_action='remove' then
  delete from private.am_leave_days where day=a;
 elsif p_action in ('request','approve','reject','cancel') then
  if p_action<>'request' then
   select * into r from private.am_leave_requests where id=(p_data->>'id')::uuid for update;
   if r.id is null or (not boss and r.person<>u) or (r.state<>'pending' and not (boss and p_action='cancel' and r.state='approved')) then raise exception 'Tindakan tidak dibenarkan atau rekod sudah berubah.';end if;
   a:=r.starts;b:=r.ends;who:=r.person;
  end if;
  if p_action in ('request','approve') then
   select joined into j from private.am_leave_staff where person=who;
   if j is null then raise exception 'Owner perlu isi tarikh mula kerja dahulu.';end if;
   if a is null or b is null or a<j or b<a or b-a>365 or (p_action='request' and not boss and a<today) then raise exception 'Semak tarikh cuti.';end if;
   select * into cycle_info from private.am_leave_cycle(j,a);
   if cycle_info.quota=0 then raise exception 'Cuti tahunan bermula selepas 12 bulan perkhidmatan.';end if;
   if b>cycle_info.last_day then raise exception 'Asingkan permohonan mengikut tahun perkhidmatan.';end if;
   if exists(select from private.am_leave_requests x where x.person=who and x.state in ('approved','pending') and x.id is distinct from r.id and x.starts<=b and x.ends>=a) then raise exception 'Tarikh bertindih dengan cuti lain.';end if;
   num:=private.am_days(a,b);
   if num=0 then raise exception 'Tiada hari bekerja dalam tempoh ini.';end if;
   select coalesce(sum(private.am_days(x.starts,x.ends)),0) into used from private.am_leave_requests x where x.person=who and x.starts between cycle_info.first_day and cycle_info.last_day and x.state='approved';
   if used+num>cycle_info.quota then raise exception 'Baki cuti tahunan tidak mencukupi.';end if;
  end if;
  if p_action='request' then
   insert into private.am_leave_requests(person,starts,ends,reason,author) values(who,a,b,coalesce(p_data->>'reason',''),u);
  else
   update private.am_leave_requests set state=case p_action when 'approve' then 'approved' when 'reject' then 'rejected' else 'cancelled' end,reviewer=u,reviewed_at=now() where id=r.id;
  end if;
 elsif p_action is distinct from 'read' then raise exception 'Tindakan tidak sah.';end if;
 return jsonb_build_object(
 'people',(select jsonb_agg(jsonb_build_object('id',s.id,'name',s.display_name,'joined',l.joined,'first',c.first_day,'last',c.last_day,'quota',c.quota,'used',coalesce((select sum(private.am_days(x.starts,x.ends)) from private.am_leave_requests x where x.person=s.id and x.state='approved' and x.starts between c.first_day and c.last_day),0)) order by s.display_name)
 from public.staff s left join private.am_leave_staff l on l.person=s.id left join lateral private.am_leave_cycle(l.joined,greatest(today,l.joined)) c on l.joined is not null where (boss or s.id=u) and (s.enabled or l.person is not null)),
 'requests',coalesce((select jsonb_agg(to_jsonb(x)||jsonb_build_object('days',private.am_days(x.starts,x.ends)) order by (x.state='pending') desc,x.starts desc) from private.am_leave_requests x where boss or x.person=u),'[]'::jsonb),
 'holidays',coalesce((select jsonb_agg(h order by h.day) from private.am_leave_days h),'[]'::jsonb));
end;$$;
revoke all on function public.staff_leave(text,jsonb) from public,anon;
grant execute on function public.staff_leave(text,jsonb) to authenticated;
