-- =====================================================
-- MIAN.ORDER – Vận đơn SPX (Shopee Express)
-- Chạy trong Supabase → SQL Editor. Chạy lại nhiều lần vẫn an toàn.
-- =====================================================

create table if not exists public.spx_shipments (
  id uuid primary key default gen_random_uuid(),
  tracking_code text not null,
  order_id uuid references public.orders(id) on delete set null,
  receiver_name text,
  receiver_phone text,
  status text not null default 'pending_pickup'
    check (status in ('pending_pickup','in_transit','delivered','failed','returned')),
  cod_amount bigint not null default 0 check (cod_amount >= 0),
  note text,
  delivered_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid default auth.uid() references auth.users(id)
);

create unique index if not exists spx_shipments_tracking_code_key on public.spx_shipments (tracking_code);
create index if not exists spx_shipments_order_id_idx on public.spx_shipments (order_id);
create index if not exists spx_shipments_status_idx on public.spx_shipments (status);

-- Chuẩn hóa mã (viết hoa, bỏ khoảng trắng), tự ghi ngày giao.
create or replace function public.spx_before_write() returns trigger
language plpgsql set search_path=public as $$
begin
  new.tracking_code := upper(regexp_replace(coalesce(new.tracking_code,''), '\s+', '', 'g'));
  if new.tracking_code = '' then raise exception 'Mã vận đơn không được để trống'; end if;
  new.updated_at := now();
  if new.status = 'delivered' then
    new.delivered_at := coalesce(new.delivered_at, now());
  else
    new.delivered_at := null;
  end if;
  return new;
end $$;
drop trigger if exists trg_spx_before_write on public.spx_shipments;
create trigger trg_spx_before_write before insert or update on public.spx_shipments
  for each row execute function public.spx_before_write();

-- Ghi nhật ký: tạo mới, đổi trạng thái, xóa.
create or replace function public.spx_audit() returns trigger
language plpgsql security definer set search_path=public as $$
begin
  if tg_op = 'INSERT' then
    insert into public.audit_logs(actor_id,action,entity,entity_id,details)
    values(auth.uid(),'create','spx_shipment',new.id::text,jsonb_build_object('tracking_code',new.tracking_code));
  elsif tg_op = 'UPDATE' then
    if new.status is distinct from old.status then
      insert into public.audit_logs(actor_id,action,entity,entity_id,details)
      values(auth.uid(),'change_status','spx_shipment',new.id::text,
             jsonb_build_object('tracking_code',new.tracking_code,'from',old.status,'to',new.status));
    end if;
  elsif tg_op = 'DELETE' then
    insert into public.audit_logs(actor_id,action,entity,entity_id,details)
    values(auth.uid(),'delete','spx_shipment',old.id::text,jsonb_build_object('tracking_code',old.tracking_code));
  end if;
  return null;
end $$;
drop trigger if exists trg_spx_audit on public.spx_shipments;
create trigger trg_spx_audit after insert or update or delete on public.spx_shipments
  for each row execute function public.spx_audit();

-- Phân quyền: Chủ shop và Nhân viên xem/thêm/sửa; chỉ Chủ shop được xóa.
alter table public.spx_shipments enable row level security;

drop policy if exists "spx read" on public.spx_shipments;
create policy "spx read" on public.spx_shipments for select to authenticated
  using (public.current_role() in ('owner','staff'));

drop policy if exists "spx insert" on public.spx_shipments;
create policy "spx insert" on public.spx_shipments for insert to authenticated
  with check (public.current_role() in ('owner','staff'));

drop policy if exists "spx update" on public.spx_shipments;
create policy "spx update" on public.spx_shipments for update to authenticated
  using (public.current_role() in ('owner','staff'))
  with check (public.current_role() in ('owner','staff'));

drop policy if exists "spx owner delete" on public.spx_shipments;
create policy "spx owner delete" on public.spx_shipments for delete to authenticated
  using (public.is_owner());

grant select, delete on public.spx_shipments to authenticated;
grant insert (tracking_code,order_id,receiver_name,receiver_phone,status,cod_amount,note)
  on public.spx_shipments to authenticated;
grant update (tracking_code,order_id,receiver_name,receiver_phone,status,cod_amount,note)
  on public.spx_shipments to authenticated;
