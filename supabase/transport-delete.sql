create trigger transport_delete_guard after delete on public.transport_arrivals for each statement execute function private.transport_check();
create trigger transport_delete_guard after delete on public.transport_moves for each statement execute function private.transport_check();
grant delete on public.transport_arrivals, public.transport_moves to authenticated;
