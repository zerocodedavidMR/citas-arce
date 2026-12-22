-- Fase 2: tarifa, presupuestos y facturas adjuntas en PDF.
-- La app no emite facturas: solo guarda el PDF que genera el programa de facturación de la clínica.
-- Los importes se guardan en céntimos.

create function private.is_staff() returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.user_roles r where r.user_id = auth.uid() and r.role = 'staff');
$$;

create table public.price_list (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (name = btrim(name) and char_length(name) between 2 and 200),
  price_cents integer not null check (price_cents between 0 and 10000000),
  active boolean not null default true
);

-- Precios de ejemplo: se cambian en la página «Tarifa».
insert into public.price_list (name, price_cents) values
  ('Revisión', 3000), ('Limpieza', 6000), ('Empaste', 7000);

create table public.quotes (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients (id),
  year integer not null,
  number integer not null,
  dentist text not null check (dentist in ('Dra. Arce', 'Dr. Pablo', 'Dra. Nuria')),
  status text not null default 'pendiente' check (status in ('pendiente', 'aceptado', 'rechazado')),
  valid_until date,
  notes text check (char_length(notes) between 1 and 1000),
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null,
  decided_at timestamptz,
  unique (year, number),
  constraint quotes_decided check ((status = 'pendiente') = (decided_at is null))
);
create index quotes_by_patient on public.quotes (patient_id);

create table public.quote_items (
  quote_id uuid not null references public.quotes (id) on delete cascade,
  position integer not null,
  description text not null check (char_length(description) between 2 and 200),
  tooth text check (char_length(tooth) between 1 and 40),
  quantity integer not null check (quantity between 1 and 99),
  unit_price_cents integer not null check (unit_price_cents between 0 and 10000000),
  primary key (quote_id, position)
);

create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients (id),
  number text not null check (number = btrim(number) and char_length(number) between 1 and 40),
  issued_on date not null,
  amount_cents integer not null check (amount_cents between 0 and 100000000),
  file_path text not null unique,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete set null,
  constraint invoices_number_unique unique (number),
  -- El archivo tiene que estar en la carpeta de ese paciente.
  constraint invoices_path check (file_path ~ ('^' || patient_id::text || '/[0-9a-f-]{36}\.pdf$'))
);
create index invoices_by_patient on public.invoices (patient_id);

alter table public.price_list enable row level security;
alter table public.quotes enable row level security;
alter table public.quote_items enable row level security;
alter table public.invoices enable row level security;
revoke all on public.price_list, public.quotes, public.quote_items, public.invoices from public, anon, authenticated;

grant usage on schema private to authenticated;
revoke all on function private.is_staff() from public, anon, authenticated;
grant execute on function private.is_staff() to authenticated;

grant select, insert, update on public.price_list to authenticated;
create policy "El personal ve la tarifa" on public.price_list
  for select to authenticated using ((select private.is_staff()));
create policy "El personal añade a la tarifa" on public.price_list
  for insert to authenticated with check ((select private.is_staff()));
create policy "El personal cambia la tarifa" on public.price_list
  for update to authenticated using ((select private.is_staff())) with check ((select private.is_staff()));

-- Sin p_id crea el presupuesto; con p_id modifica uno que siga pendiente.
create function public.save_quote(
  p_patient_id uuid, p_dentist text, p_valid_until date, p_notes text, p_items jsonb, p_id uuid default null
) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid := p_id;
  v_year integer := extract(year from now() at time zone 'Europe/Madrid');
begin
  perform private.require_staff();
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 50 then
    raise exception 'INVALID_DATA';
  end if;

  if v_id is null then
    -- Evita que dos presupuestos creados a la vez reciban el mismo número.
    perform pg_advisory_xact_lock(hashtext('quotes_number'));
    insert into public.quotes (patient_id, year, number, dentist, valid_until, notes, created_by, updated_by)
    values (
      p_patient_id, v_year, (select coalesce(max(q.number), 0) + 1 from public.quotes q where q.year = v_year),
      p_dentist, p_valid_until, nullif(btrim(p_notes), ''), auth.uid(), auth.uid()
    ) returning id into v_id;
  else
    update public.quotes set
      dentist = p_dentist, valid_until = p_valid_until, notes = nullif(btrim(p_notes), ''),
      updated_at = now(), updated_by = auth.uid()
    where id = v_id and patient_id = p_patient_id and status = 'pendiente';
    if not found then raise exception 'QUOTE_CLOSED'; end if;
    delete from public.quote_items where quote_id = v_id;
  end if;

  insert into public.quote_items (quote_id, position, description, tooth, quantity, unit_price_cents)
  select v_id, i.n, btrim(i.item ->> 'description'), nullif(btrim(i.item ->> 'tooth'), ''),
         (i.item ->> 'quantity')::integer, (i.item ->> 'unit_price_cents')::integer
  from jsonb_array_elements(p_items) with ordinality as i(item, n);
exception
  when not_null_violation or check_violation or foreign_key_violation
    or invalid_text_representation or numeric_value_out_of_range then
    raise exception 'INVALID_DATA';
end;
$$;

-- Acepta o rechaza un presupuesto. Al aceptarlo, puede pasar sus tratamientos a «Por hacer».
create function public.decide_quote(p_id uuid, p_status text, p_add_treatments boolean) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_quote public.quotes;
begin
  perform private.require_staff();
  if p_status is null or p_status not in ('aceptado', 'rechazado') then
    raise exception 'INVALID_DATA';
  end if;
  update public.quotes set status = p_status, decided_at = now(), updated_at = now(), updated_by = auth.uid()
  where id = p_id and status = 'pendiente'
  returning * into v_quote;
  if not found then raise exception 'QUOTE_CLOSED'; end if;

  if p_status = 'aceptado' and p_add_treatments then
    insert into public.patient_treatments
      (patient_id, description, tooth, dentist, status, created_by, updated_by)
    select v_quote.patient_id, i.description, i.tooth, v_quote.dentist, 'pendiente', auth.uid(), auth.uid()
    from public.quote_items i, generate_series(1, i.quantity)
    where i.quote_id = p_id
    order by i.position;
  end if;
end;
$$;

create function public.add_invoice(
  p_patient_id uuid, p_number text, p_issued_on date, p_amount_cents integer, p_file_path text
) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.require_staff();
  if not exists (select 1 from storage.objects o where o.bucket_id = 'facturas' and o.name = p_file_path) then
    raise exception 'INVALID_DATA';
  end if;
  insert into public.invoices (patient_id, number, issued_on, amount_cents, file_path, created_by)
  values (p_patient_id, btrim(p_number), p_issued_on, p_amount_cents, p_file_path, auth.uid());
exception
  when unique_violation then raise exception 'INVOICE_EXISTS';
  when not_null_violation or check_violation or foreign_key_violation then raise exception 'INVALID_DATA';
end;
$$;

-- Quita una factura adjuntada por error y devuelve su archivo para que la app lo borre.
create function public.remove_invoice(p_id uuid) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_path text;
begin
  perform private.require_staff();
  delete from public.invoices where id = p_id returning file_path into v_path;
  if v_path is null then raise exception 'NOT_FOUND'; end if;
  return v_path;
end;
$$;

-- La ficha incluye ahora presupuestos y facturas.
create or replace function public.open_patient_record(p_patient_id uuid) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_user text := private.require_staff();
  v_record jsonb;
begin
  select jsonb_build_object(
    'patient', jsonb_build_object('id', p.id, 'full_name', p.full_name, 'phone', p.phone, 'email', p.email),
    'appointments', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', a.id, 'treatment', a.treatment, 'dentist', a.dentist, 'appointment_date', a.appointment_date,
        'start_time', a.start_time, 'patient_comment', a.patient_comment, 'instructions', a.instructions
      ) order by a.appointment_date desc, a.start_time desc)
      from public.appointments a where a.patient_id = p.id), '[]'),
    'treatments', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', t.id, 'description', t.description, 'tooth', t.tooth, 'dentist', t.dentist,
        'status', t.status, 'treatment_date', t.treatment_date
      ) order by t.treatment_date desc nulls last, t.created_at desc)
      from public.patient_treatments t where t.patient_id = p.id), '[]'),
    'notes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', n.id, 'body', n.body, 'author_name', n.author_name, 'created_at', n.created_at
      ) order by n.created_at desc)
      from public.patient_notes n where n.patient_id = p.id), '[]'),
    'quotes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', q.id, 'year', q.year, 'number', q.number, 'dentist', q.dentist, 'status', q.status,
        'valid_until', q.valid_until, 'notes', q.notes, 'created_at', q.created_at, 'decided_at', q.decided_at,
        'items', (
          select jsonb_agg(jsonb_build_object(
            'description', i.description, 'tooth', i.tooth, 'quantity', i.quantity, 'unit_price_cents', i.unit_price_cents
          ) order by i.position)
          from public.quote_items i where i.quote_id = q.id)
      ) order by q.year desc, q.number desc)
      from public.quotes q where q.patient_id = p.id), '[]'),
    'invoices', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', f.id, 'number', f.number, 'issued_on', f.issued_on, 'amount_cents', f.amount_cents, 'file_path', f.file_path
      ) order by f.issued_on desc, f.created_at desc)
      from public.invoices f where f.patient_id = p.id), '[]')
  ) into v_record
  from public.patients p where p.id = p_patient_id;

  if v_record is null then
    raise exception 'NOT_FOUND';
  end if;

  if not exists (
    select 1 from public.record_accesses r
    where r.patient_id = p_patient_id and r.user_id = auth.uid() and r.accessed_at > now() - interval '5 minutes'
  ) then
    insert into public.record_accesses (patient_id, user_id, user_name) values (p_patient_id, auth.uid(), v_user);
  end if;

  return v_record || jsonb_build_object('accesses', (
    select jsonb_agg(jsonb_build_object('id', x.id, 'user_name', x.user_name, 'accessed_at', x.accessed_at)
      order by x.accessed_at desc)
    from (select * from public.record_accesses r where r.patient_id = p_patient_id
          order by r.accessed_at desc limit 20) x));
end;
$$;

revoke all on function
  public.save_quote(uuid, text, date, text, jsonb, uuid), public.decide_quote(uuid, text, boolean),
  public.add_invoice(uuid, text, date, integer, text), public.remove_invoice(uuid)
  from public, anon, authenticated;
grant execute on function
  public.save_quote(uuid, text, date, text, jsonb, uuid), public.decide_quote(uuid, text, boolean),
  public.add_invoice(uuid, text, date, integer, text), public.remove_invoice(uuid)
  to authenticated;

-- Archivo privado de facturas: solo PDF, hasta 10 MB.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('facturas', 'facturas', false, 10485760, array['application/pdf']);

create function private.invoice_file_in_use(p_path text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.invoices f where f.file_path = p_path);
$$;
revoke all on function private.invoice_file_in_use(text) from public, anon, authenticated;
grant execute on function private.invoice_file_in_use(text) to authenticated;

create policy "El personal ve las facturas" on storage.objects
  for select to authenticated using (bucket_id = 'facturas' and (select private.is_staff()));
create policy "El personal sube facturas" on storage.objects
  for insert to authenticated with check (bucket_id = 'facturas' and (select private.is_staff()));
-- Solo se pueden borrar archivos que ya no pertenecen a ninguna factura.
create policy "El personal borra facturas quitadas" on storage.objects
  for delete to authenticated
  using (bucket_id = 'facturas' and (select private.is_staff()) and not private.invoice_file_in_use(name));
