-- =====================================================================
-- CRS Invoice Automation - complete setup
-- Paste this whole file into Supabase > SQL Editor > New query > Run.
-- Safe to run once on a fresh project.
-- =====================================================================

-- =====================================================================
-- CRS Invoice Automation - initial schema
-- Implements the data model in spec section 16, plus auth/RLS/audit.
-- =====================================================================

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------- enums
create type invoice_type as enum (
  'payment_request','cash_advance','general_journal','liquidation','cash_receipt'
);

create type stage_key as enum (
  'requestor','checked','verified','pm','hoops','entered','country','finance'
);

create type invoice_state as enum ('draft','in_review','returned','routed');

create type finance_status as enum ('pending_payment','approved','paid');

create type poet_list_key as enum (
  'project','task','contract','eorg','etype','bu','entity'
);

create type stage_state as enum ('awaiting','signed','returned');

-- ------------------------------------------------------- users & roles
create table profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  full_name   text not null default '',
  email       text not null,
  department  text,
  is_admin    boolean not null default false,
  created_at  timestamptz not null default now()
);

create table user_roles (
  user_id  uuid not null references profiles(id) on delete cascade,
  role     stage_key not null,
  primary key (user_id, role)
);

-- Spec section 15: role is derived from the account, never selected in the UI.
create or replace function has_role(r stage_key) returns boolean
language sql stable security definer set search_path = public as $fn$
  select exists (select 1 from user_roles where user_id = auth.uid() and role = r);
$fn$;

create or replace function is_admin() returns boolean
language sql stable security definer set search_path = public as $fn$
  select coalesce((select is_admin from profiles where id = auth.uid()), false);
$fn$;

-- ---------------------------------------------------------- master data
create table requestors (
  id serial primary key,
  ext_id text not null,               -- drives Reference_Ops, zero-padded to 5
  name text not null,
  email text,
  department text,
  active boolean not null default true
);

create table employees (
  id serial primary key,
  ext_id text not null,
  name text not null,
  department text,
  email text,
  active boolean not null default true
);

create table vendors (
  id serial primary key,
  ext_id text not null,
  name text not null,
  email text,
  active boolean not null default true
);

create table procurement_staff (
  id serial primary key,
  name text not null,
  department text,
  email text,
  active boolean not null default true
);

create table bank_accounts (
  id serial primary key,
  title text not null,
  number text not null,
  active boolean not null default true
);

-- Spec section 5: each entry is "CODE Description"; exports take the leading token.
create table poet_values (
  id serial primary key,
  list_key poet_list_key not null,
  value text not null,
  active boolean not null default true,
  unique (list_key, value)
);

create table approvers (
  id serial primary key,
  stage stage_key not null,
  name text not null,
  email text,
  active boolean not null default true,
  unique (stage, name)
);

create table routing_recipients (
  id serial primary key,
  name text not null,
  email text not null
);

create table app_settings (
  id int primary key default 1 check (id = 1),
  app_url text not null default '',
  entity_label text not null default 'CRS Liberia'
);
insert into app_settings (id) values (1) on conflict do nothing;

-- ------------------------------------------------- reference numbering
-- Spec sections 2-3. PR/CA/Liquidation share the TF counter; GJ has its own.
create table ref_counters (
  prefix text not null,
  period text not null,               -- MMYY (fiscal)
  last_seq int not null default 0,
  primary key (prefix, period)
);

create or replace function next_reference(p_prefix text, p_period text)
returns int language plpgsql security definer set search_path = public as $fn$
declare n int;
begin
  insert into ref_counters (prefix, period, last_seq)
  values (p_prefix, p_period, 1)
  on conflict (prefix, period)
  do update set last_seq = ref_counters.last_seq + 1
  returning last_seq into n;
  return n;
end;
$fn$;

-- ------------------------------------------------------------ invoices
create table invoices (
  id uuid primary key default gen_random_uuid(),
  type invoice_type not null,

  finance_ref text unique,
  reference_ops text,
  fiscal_year int,
  fiscal_month int,
  seq int,

  date_of_request date not null default current_date,
  priority text default 'Routine',
  payment_justification text default '',
  accounting_period text,             -- YYYY-MM
  voucher_date date,

  state invoice_state not null default 'draft',
  current_stage int not null default 0,
  routed_at timestamptz,

  created_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version int not null default 1,     -- optimistic locking (spec section 17)

  -- return handling (spec section 6)
  was_returned boolean not null default false,
  last_return_reason text,
  last_returned_by text,
  last_returned_stage stage_key,

  -- finance (spec section 7)
  finance_status finance_status,
  finance_status_date date,
  finance_status_by uuid references profiles(id),
  payment_advice_note text,
  payment_advice_sent_at timestamptz,

  -- payment request
  requestor_id int references requestors(id),
  budget_number text,
  kind_of_payment text,               -- Single Payment | Bulk Payment
  type_of_payment text,               -- Wire Transfer | Check | Mobile Money | Orange Money
  vendor_id int references vendors(id),
  vendor_invoice_number text,
  currency text not null default 'USD',
  wire_title text, wire_account text, wire_bank text, wire_address text,

  -- cash advance / liquidation
  bank_account_id int references bank_accounts(id),
  insight_reference text,
  employee_id int references employees(id),
  cash_advance_reference text,
  cash_advance_taken numeric(14,2),

  -- general journal
  gj_type text,
  prepayment_amount numeric(14,2),
  payment_request_reference text,

  -- liquidation
  liq_type text,                      -- Liquidation | Reimbursement

  -- cash receipt voucher
  cr_type text,                       -- Employee | Vendor | Donor | Beneficiary
  receipt_number text,
  accounting_date date,
  receipt_date date,
  customer_name text,
  customer_id text
);

create index on invoices (type);
create index on invoices (state);
create index on invoices (finance_status);
create index on invoices (created_at desc);

-- POET / journal lines (spec section 16 row shapes, unified)
create table invoice_lines (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references invoices(id) on delete cascade,
  line_no int not null,
  project text, task text, contract text, eorg text, etype text, bu text, entity text,
  supplier_vendor_id int references vendors(id),
  description text,
  amount numeric(14,2),
  amount_debit numeric(14,2),
  amount_credit numeric(14,2),
  receipt_number text
);
create index on invoice_lines (invoice_id);

-- One row per approval stage per invoice (spec section 6)
create table invoice_stages (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references invoices(id) on delete cascade,
  stage stage_key not null,
  stage_order int not null,
  state stage_state not null default 'awaiting',
  signer_name text,
  signer_user_id uuid references profiles(id),
  signed_at date,
  signature_path text,                -- Supabase Storage object path (spec section 8)
  unique (invoice_id, stage)
);
create index on invoice_stages (invoice_id);

create table invoice_documents (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references invoices(id) on delete cascade,
  file_name text not null,
  storage_path text not null,
  size_bytes bigint,
  content_type text,
  uploaded_by uuid references profiles(id),
  uploaded_at timestamptz not null default now()
);
create index on invoice_documents (invoice_id);

-- Append-only audit trail (spec section 17)
create table invoice_log (
  id bigserial primary key,
  invoice_id uuid not null references invoices(id) on delete cascade,
  at timestamptz not null default now(),
  actor text not null,
  actor_user_id uuid references profiles(id),
  action text not null,
  detail text
);
create index on invoice_log (invoice_id, at desc);

create rule invoice_log_no_update as on update to invoice_log do instead nothing;
create rule invoice_log_no_delete as on delete to invoice_log do instead nothing;

create table email_outbox (
  id bigserial primary key,
  invoice_id uuid references invoices(id) on delete set null,
  to_addresses text[] not null,
  subject text not null,
  body text not null,
  kind text not null,                 -- stage_notify | return | routed | payment_advice
  sent_at timestamptz,
  error text,
  created_at timestamptz not null default now()
);

create or replace function touch_invoice() returns trigger
language plpgsql as $fn$
begin
  new.updated_at = now();
  new.version = old.version + 1;
  return new;
end;
$fn$;
create trigger invoices_touch before update on invoices
for each row execute function touch_invoice();

-- ---------------------------------------------------------------- RLS
alter table profiles enable row level security;
alter table user_roles enable row level security;
alter table invoices enable row level security;
alter table invoice_lines enable row level security;
alter table invoice_stages enable row level security;
alter table invoice_documents enable row level security;
alter table invoice_log enable row level security;
alter table email_outbox enable row level security;

do $do$
declare t text;
begin
  foreach t in array array['requestors','employees','vendors','procurement_staff',
                           'bank_accounts','poet_values','approvers','routing_recipients',
                           'app_settings','ref_counters']
  loop
    execute format('alter table %I enable row level security', t);
    -- Spec section 13: Manage Lists is visible to everyone signed in.
    execute format('create policy %I on %I for select to authenticated using (true)', t||'_read', t);
    execute format('create policy %I on %I for all to authenticated using (is_admin()) with check (is_admin())', t||'_write', t);
  end loop;
end $do$;

create policy profiles_read on profiles for select to authenticated using (true);
create policy profiles_self on profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());
create policy user_roles_read on user_roles for select to authenticated using (true);
create policy user_roles_admin on user_roles for all to authenticated
  using (is_admin()) with check (is_admin());

-- Every signed-in CRS user can see invoices; write access is gated in the API
-- layer by whose turn it is (spec section 6), with these as the backstop.
create policy invoices_read on invoices for select to authenticated using (true);
create policy invoices_insert on invoices for insert to authenticated
  with check (created_by = auth.uid());
create policy invoices_update on invoices for update to authenticated using (true) with check (true);

create policy lines_read on invoice_lines for select to authenticated using (true);
create policy lines_write on invoice_lines for all to authenticated using (true) with check (true);
create policy stages_read on invoice_stages for select to authenticated using (true);
create policy stages_write on invoice_stages for all to authenticated using (true) with check (true);
create policy docs_read on invoice_documents for select to authenticated using (true);
create policy docs_write on invoice_documents for all to authenticated using (true) with check (true);
create policy log_read on invoice_log for select to authenticated using (true);
create policy log_insert on invoice_log for insert to authenticated with check (true);
create policy outbox_read on email_outbox for select to authenticated using (true);

-- --------------------------------------------------------- new user hook
create or replace function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $fn$
begin
  insert into profiles (id, email, full_name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email,'@',1)))
  on conflict (id) do nothing;
  insert into user_roles (user_id, role) values (new.id, 'requestor')
  on conflict do nothing;
  return new;
end;
$fn$;
create trigger on_auth_user_created after insert on auth.users
for each row execute function handle_new_user();


-- =====================================================================
-- Reference / master data seed (spec section 13).
-- Replace these with real CRS Liberia values before production use.
-- =====================================================================

insert into requestors (ext_id, name, email, department) values
  ('10231','Musu Kollie','musu.kollie@example.org','Programs'),
  ('10488','Emmanuel Tarpeh','emmanuel.tarpeh@example.org','Operations'),
  ('10592','Bendu Sherman','bendu.sherman@example.org','Health'),
  ('10744','Joseph Nyumah','joseph.nyumah@example.org','Supply Chain'),
  ('10877','Korto Weah','korto.weah@example.org','Agriculture')
on conflict do nothing;

insert into employees (ext_id, name, department, email) values
  ('E-2201','Musu Kollie','Programs','musu.kollie@example.org'),
  ('E-2318','Emmanuel Tarpeh','Operations','emmanuel.tarpeh@example.org'),
  ('E-2405','Bendu Sherman','Health','bendu.sherman@example.org'),
  ('E-2517','Joseph Nyumah','Supply Chain','joseph.nyumah@example.org'),
  ('E-2688','Korto Weah','Agriculture','korto.weah@example.org')
on conflict do nothing;

insert into vendors (ext_id, name, email) values
  ('V-1001','Monrovia Office Supplies Ltd','sales@mos-lr.example.com'),
  ('V-1002','Bong County Transport Services','ops@bongtransport.example.com'),
  ('V-1003','Liberia Fuel Distributors','accounts@lfd.example.com'),
  ('V-1004','Kakata Hardware & Building','info@kakatahardware.example.com'),
  ('V-1005','West Point Catering Services','billing@westpointcatering.example.com'),
  ('V-1006','Ducor Print & Media','hello@ducorprint.example.com')
on conflict do nothing;

insert into procurement_staff (name, department, email) values
  ('Amos Gbessay','Supply Chain','amos.gbessay@example.org'),
  ('Yatta Dolo','Supply Chain','yatta.dolo@example.org')
on conflict do nothing;

insert into bank_accounts (title, number) values
  ('CRS Liberia - Operating USD','0011-4453-8890'),
  ('CRS Liberia - Program USD','0011-4453-9921'),
  ('CRS Liberia - Payroll LRD','0011-4454-1200')
on conflict do nothing;

-- POET coding lists: "CODE Description"; exports use the leading token only.
insert into poet_values (list_key, value) values
  ('project','412381 Resilience Food Security Activity'),
  ('project','412655 Maternal & Child Health Scale-Up'),
  ('project','413027 WASH Rural Access Program'),
  ('project','413390 Emergency Response Reserve'),
  ('task','1.1 Program Implementation'),
  ('task','1.2 Monitoring & Evaluation'),
  ('task','2.1 Training & Capacity Building'),
  ('task','3.4 Logistics & Distribution'),
  ('contract','2652 FFP-USAID Cooperative Agreement'),
  ('contract','2781 Private Donor Fund'),
  ('contract','2904 CRS Global Fund Subaward'),
  ('eorg','10794 CRS Liberia Country Program'),
  ('eorg','10802 CRS Liberia Field Office - Bong'),
  ('eorg','10815 CRS Liberia Field Office - Nimba'),
  ('etype','362 Office Supplies & Consumables'),
  ('etype','371 Vehicle Fuel & Maintenance'),
  ('etype','384 Training & Workshops'),
  ('etype','390 Professional Services'),
  ('etype','412 Travel & Per Diem'),
  ('bu','LR01 Liberia Country Program'),
  ('bu','LR02 Liberia Emergency Unit'),
  ('entity','2652 CRS Liberia'),
  ('entity','2660 CRS Liberia - Restricted')
on conflict do nothing;

insert into approvers (stage, name, email) values
  ('checked','Fatu Konneh','fatu.konneh@example.org'),
  ('checked','Peter Massaquoi','peter.massaquoi@example.org'),
  ('verified','Sekou Bility','sekou.bility@example.org'),
  ('verified','Grace Toe','grace.toe@example.org'),
  ('pm','Dr. Alfred Cooper','alfred.cooper@example.org'),
  ('pm','Hawa Jalloh','hawa.jalloh@example.org'),
  ('hoops','Nathaniel Barclay','nathaniel.barclay@example.org'),
  ('country','Sister Mary Doe','country.rep@example.org')
on conflict do nothing;

insert into routing_recipients (name, email) values
  ('Finance Shared Mailbox','finance.liberia@example.org'),
  ('Compliance Unit','compliance.liberia@example.org')
on conflict do nothing;

