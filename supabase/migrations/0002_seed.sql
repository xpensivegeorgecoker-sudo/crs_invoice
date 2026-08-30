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
