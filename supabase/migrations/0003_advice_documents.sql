-- Attachments on the payment advice (proof of payment, bank transfer slip,
-- remittance confirmation) are kept in the same table as the requestor's
-- supporting documents, separated by kind.
--
-- 'support' - attached by the requestor while the invoice is still open
-- 'advice'  - attached by Finance against the payment advice, after routing

alter table invoice_documents
  add column if not exists kind text not null default 'support';

alter table invoice_documents
  drop constraint if exists invoice_documents_kind_check;

alter table invoice_documents
  add constraint invoice_documents_kind_check
  check (kind in ('support', 'advice'));

create index if not exists invoice_documents_kind_idx
  on invoice_documents (invoice_id, kind);
