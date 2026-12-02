-- Deactivate the membership only. Existing bookings and coupon allocations retain their status.
do $migration$
declare
  definition text := pg_get_functiondef('ss_admin.gateway_before_alimtalk(text,jsonb)'::regprocedure);
  booking_guard text := $guard$if exists(select 1 from ss_admin.bookings where member_id=m.person_id and (status in ('requested','awaiting_payment') or (status='confirmed' and ends_at>now()))) then raise exception 'MEMBER_HAS_BOOKINGS'; end if;$guard$;
begin
  if strpos(definition, 'elsif p_action=''member_delete'' then') = 0 then
    raise exception 'Unexpected membership deletion function';
  end if;
  if strpos(definition, booking_guard) > 0 then
    execute replace(definition, booking_guard, '');
  elsif strpos(definition, 'MEMBER_HAS_BOOKINGS') > 0 then
    raise exception 'Unexpected active booking guard';
  end if;
end
$migration$;
