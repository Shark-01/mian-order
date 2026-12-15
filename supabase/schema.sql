-- MIAN.ORDER initial database schema
-- Run in Supabase SQL Editor as project owner. Never put service_role key in the browser.
create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  role text not null default 'staff' check (role in ('owner','staff')),
  created_at timestamptz not null default now()
);

create or replace function public.current_role() returns text
language sql stable security definer set search_path=public
as $$ select role from public.profiles where id=auth.uid() $$;
create or replace function public.is_owner() returns boolean
language sql stable security definer set search_path=public
as $$ select coalesce(public.current_role()='owner',false) $$;

create sequence if not exists public.order_code_seq start 1;
create sequence if not exists public.inbound_batch_seq start 1;

-- Operational fields only: staff can read these. Financial cost data is in a separate owner-only table.
create table if not exists public.orders (
 id uuid primary key default gen_random_uuid(),
 order_code text not null unique default ('MN-'||lpad(nextval('public.order_code_seq')::text,5,'0')),
 created_at timestamptz not null default now(),
 created_by uuid references auth.users(id),
 customer_name text not null,
 customer_phone text,
 product_name text not null,
 quantity integer not null default 1 check(quantity>0),
 source text not null default 'Instagram',
 status text not null default 'Chờ xác nhận',
 deposit_rate numeric(5,4) not null default 0.30 check(deposit_rate between 0 and 1),
 quoted_price bigint not null default 0 check(quoted_price>=0),
 final_price bigint check(final_price is null or final_price>=0),
 amount_paid bigint not null default 0 check(amount_paid>=0),
 note text,
 deleted_at timestamptz,
 updated_at timestamptz not null default now()
);

create table if not exists public.order_financials (
 order_id uuid primary key references public.orders(id) on delete cascade,
 shop_price_cny numeric(14,2),
 china_shipping_cny numeric(14,2) default 0,
 other_cost_cny numeric(14,2) default 0,
 exchange_rate numeric(14,4),
 actual_cost_vnd bigint,
 allocated_inbound_freight bigint not null default 0,
 packaging_cost bigint not null default 0,
 actual_profit bigint,
 cost_note text,
 updated_at timestamptz not null default now()
);

create table if not exists public.order_payments (
 id uuid primary key default gen_random_uuid(),
 order_id uuid not null references public.orders(id) on delete cascade,
 amount bigint not null check(amount>0),
 method text not null default 'Chuyển khoản',
 paid_at timestamptz not null default now(),
 note text,
 recorded_by uuid references auth.users(id)
);

create table if not exists public.inbound_batches (
 id uuid primary key default gen_random_uuid(),
 batch_code text not null unique default ('A'||nextval('public.inbound_batch_seq')::text),
 status text not null default 'open' check(status in ('open','closed')),
 total_weight_kg numeric(12,3) not null default 0 check(total_weight_kg>=0),
 price_per_kg bigint not null default 25000 check(price_per_kg>=0),
 route_fee bigint not null default 20000 check(route_fee>=0),
 total_freight bigint generated always as ((round(total_weight_kg*price_per_kg)::bigint)+route_fee) stored,
 created_at timestamptz not null default now(),
 closed_at timestamptz,
 created_by uuid references auth.users(id)
);
create table if not exists public.inbound_batch_orders (
 batch_id uuid not null references public.inbound_batches(id),
 order_id uuid not null references public.orders(id),
 allocated_freight bigint not null default 0,
 created_at timestamptz not null default now(),
 primary key(batch_id,order_id), unique(order_id)
);

create table if not exists public.audit_logs (
 id bigint generated always as identity primary key,
 actor_id uuid references auth.users(id),
 action text not null,
 entity text not null,
 entity_id text,
 details jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
alter table public.orders enable row level security;
alter table public.order_financials enable row level security;
alter table public.order_payments enable row level security;
alter table public.inbound_batches enable row level security;
alter table public.inbound_batch_orders enable row level security;
alter table public.audit_logs enable row level security;

-- Profile: user can read own role; only owner can manage profiles.
create policy "profile read self or owner" on public.profiles for select to authenticated using (id=auth.uid() or public.is_owner());
create policy "owner manages profiles" on public.profiles for all to authenticated using (public.is_owner()) with check (public.is_owner());

-- Operational order access: staff sees all orders and can create/update, but cannot delete rows.
create policy "authenticated read orders" on public.orders for select to authenticated using (public.current_role() in ('owner','staff'));
create policy "authenticated create orders" on public.orders for insert to authenticated with check (public.current_role() in ('owner','staff') and created_by=auth.uid());
create policy "authenticated update orders" on public.orders for update to authenticated using (public.current_role() in ('owner','staff')) with check (public.current_role() in ('owner','staff'));
-- Soft delete is an update; restrict setting deleted_at to owner via trigger below.
create or replace function public.guard_order_soft_delete() returns trigger language plpgsql security definer set search_path=public as $$
begin
 if new.deleted_at is distinct from old.deleted_at and not public.is_owner() then raise exception 'Chỉ Chủ shop được xóa/khôi phục đơn hàng'; end if;
 new.updated_at=now(); return new;
end $$;
drop trigger if exists trg_guard_order_soft_delete on public.orders;
create trigger trg_guard_order_soft_delete before update on public.orders for each row execute function public.guard_order_soft_delete();

-- Owner-only financial detail table: no staff policy exists.
create policy "owner reads order financials" on public.order_financials for select to authenticated using (public.is_owner());
create policy "owner inserts order financials" on public.order_financials for insert to authenticated with check (public.is_owner());
create policy "owner updates order financials" on public.order_financials for update to authenticated using (public.is_owner()) with check (public.is_owner());
create policy "owner deletes order financials" on public.order_financials for delete to authenticated using (public.is_owner());

-- Staff can record payments; payment records are operational. Owner can also read them.
create policy "staff reads payments" on public.order_payments for select to authenticated using (public.current_role() in ('owner','staff'));
create policy "staff records payments" on public.order_payments for insert to authenticated with check (public.current_role() in ('owner','staff') and recorded_by=auth.uid());
create policy "owner updates payments" on public.order_payments for update to authenticated using (public.is_owner()) with check (public.is_owner());

-- Inbound freight batches are owner-only, including membership and actual costs.
create policy "owner manages inbound batches" on public.inbound_batches for all to authenticated using (public.is_owner()) with check (public.is_owner());
create policy "owner manages batch orders" on public.inbound_batch_orders for all to authenticated using (public.is_owner()) with check (public.is_owner());
create policy "owner reads audit" on public.audit_logs for select to authenticated using (public.is_owner());
create policy "authenticated writes audit" on public.audit_logs for insert to authenticated with check (actor_id=auth.uid());

-- Keep payment ledger and operational paid total synchronized.
create or replace function public.sync_order_payment_total() returns trigger language plpgsql security definer set search_path=public as $$
begin
 update public.orders set amount_paid=(select coalesce(sum(amount),0) from public.order_payments where order_id=coalesce(new.order_id,old.order_id)) where id=coalesce(new.order_id,old.order_id);
 return null;
end $$;
drop trigger if exists trg_sync_payment_total on public.order_payments;
create trigger trg_sync_payment_total after insert or update or delete on public.order_payments for each row execute function public.sync_order_payment_total();

-- Create an order with its generated code; actual cost remains blank for owner to fill later.
create or replace function public.create_order(p_customer_name text,p_customer_phone text,p_product_name text,p_quantity integer,p_source text,p_quoted_price bigint,p_deposit_rate numeric,p_note text default null)
returns uuid language plpgsql security definer set search_path=public as $$
declare new_id uuid;
begin
 if auth.uid() is null or public.current_role() not in ('owner','staff') then raise exception 'Không có quyền tạo đơn'; end if;
 insert into public.orders(created_by,customer_name,customer_phone,product_name,quantity,source,quoted_price,deposit_rate,note)
 values(auth.uid(),p_customer_name,p_customer_phone,p_product_name,p_quantity,p_source,p_quoted_price,p_deposit_rate,p_note) returning id into new_id;
 insert into public.order_financials(order_id) values(new_id);
 insert into public.audit_logs(actor_id,action,entity,entity_id) values(auth.uid(),'create','order',new_id::text);
 return new_id;
end $$;
grant execute on function public.create_order(text,text,text,integer,text,bigint,numeric,text) to authenticated;

-- Owner creates a new inbound shipment batch. Sequential code A1, A2, A3...
create or replace function public.create_inbound_batch(p_total_weight_kg numeric,p_price_per_kg bigint default 25000,p_route_fee bigint default 20000)
returns uuid language plpgsql security definer set search_path=public as $$
declare new_id uuid;
begin
 if not public.is_owner() then raise exception 'Chỉ Chủ shop được tạo lô hàng'; end if;
 insert into public.inbound_batches(total_weight_kg,price_per_kg,route_fee,created_by)
 values(p_total_weight_kg,p_price_per_kg,p_route_fee,auth.uid()) returning id into new_id;
 insert into public.audit_logs(actor_id,action,entity,entity_id) values(auth.uid(),'create','inbound_batch',new_id::text);
 return new_id;
end $$;
grant execute on function public.create_inbound_batch(numeric,bigint,bigint) to authenticated;

-- Grants: authenticated users access operational tables; RLS decides rows. Financial table is separately granted but RLS denies staff.
grant usage on schema public to authenticated;
grant select,insert,update on public.orders to authenticated;
grant select,insert,update on public.order_payments to authenticated;
grant select,insert,update,delete on public.order_financials to authenticated;
grant select,insert,update,delete on public.inbound_batches,public.inbound_batch_orders to authenticated;
grant select,insert on public.audit_logs to authenticated;
grant select on public.profiles to authenticated;

-- Tighten writes: staff must use controlled RPCs so they cannot forge paid totals or soft-delete orders.
revoke insert,update on public.orders from authenticated;
revoke insert,update,delete on public.order_payments from authenticated;
grant insert on public.orders to authenticated; -- create_order RPC is preferred; trigger and RLS still validate creator.
grant update(customer_name,customer_phone,product_name,quantity,source,status,quoted_price,deposit_rate,note) on public.orders to authenticated;

create or replace function public.add_order_payment(p_order_id uuid,p_amount bigint,p_method text default 'Chuyển khoản',p_note text default null)
returns uuid language plpgsql security definer set search_path=public as $$
declare payment_id uuid;
begin
 if auth.uid() is null or public.current_role() not in ('owner','staff') then raise exception 'Không có quyền ghi nhận thanh toán'; end if;
 if p_amount<=0 then raise exception 'Số tiền phải lớn hơn 0'; end if;
 if not exists(select 1 from public.orders where id=p_order_id and deleted_at is null) then raise exception 'Không tìm thấy đơn hàng'; end if;
 insert into public.order_payments(order_id,amount,method,note,recorded_by) values(p_order_id,p_amount,p_method,p_note,auth.uid()) returning id into payment_id;
 insert into public.audit_logs(actor_id,action,entity,entity_id,details) values(auth.uid(),'add_payment','order',p_order_id::text,jsonb_build_object('amount',p_amount,'method',p_method));
 return payment_id;
end $$;
grant execute on function public.add_order_payment(uuid,bigint,text,text) to authenticated;

create or replace function public.owner_set_final_price(p_order_id uuid,p_final_price bigint)
returns void language plpgsql security definer set search_path=public as $$
begin
 if not public.is_owner() then raise exception 'Chỉ Chủ shop được chốt giá cuối cùng'; end if;
 update public.orders set final_price=p_final_price,updated_at=now() where id=p_order_id;
 insert into public.audit_logs(actor_id,action,entity,entity_id,details) values(auth.uid(),'set_final_price','order',p_order_id::text,jsonb_build_object('final_price',p_final_price));
end $$;
grant execute on function public.owner_set_final_price(uuid,bigint) to authenticated;

create or replace function public.owner_soft_delete_order(p_order_id uuid)
returns void language plpgsql security definer set search_path=public as $$
begin
 if not public.is_owner() then raise exception 'Chỉ Chủ shop được xóa đơn'; end if;
 update public.orders set deleted_at=now() where id=p_order_id;
 insert into public.audit_logs(actor_id,action,entity,entity_id) values(auth.uid(),'soft_delete','order',p_order_id::text);
end $$;
grant execute on function public.owner_soft_delete_order(uuid) to authenticated;


-- =====================================================
-- PHẦN BỔ SUNG: giá vốn, lãi/lỗ, lô hàng, thùng rác
-- =====================================================
-- 1) Nhân viên không thấy đơn đã xóa mềm; chỉ Chủ shop thấy (để khôi phục).
drop policy if exists "authenticated read orders" on public.orders;
create policy "authenticated read orders" on public.orders for select to authenticated
 using (public.current_role() in ('owner','staff') and (deleted_at is null or public.is_owner()));

-- 2) Tính lại lãi/lỗ một đơn (hàm nội bộ, không cho client gọi trực tiếp).
create or replace function public.recalc_order_profit(p_order_id uuid) returns void
language plpgsql security definer set search_path=public as $$
begin
 update public.order_financials f set
  actual_profit = case when f.actual_cost_vnd is null then null
   else coalesce(o.final_price,o.quoted_price) - f.actual_cost_vnd - f.allocated_inbound_freight - f.packaging_cost end,
  updated_at = now()
 from public.orders o where o.id=f.order_id and f.order_id=p_order_id;
end $$;
revoke all on function public.recalc_order_profit(uuid) from public, anon, authenticated;

-- Giá báo/giá chốt đổi thì lãi/lỗ tự tính lại.
create or replace function public.trg_recalc_on_price() returns trigger
language plpgsql security definer set search_path=public as $$
begin
 if new.quoted_price is distinct from old.quoted_price or new.final_price is distinct from old.final_price then
  perform public.recalc_order_profit(new.id);
 end if;
 return null;
end $$;
drop trigger if exists trg_recalc_on_price on public.orders;
create trigger trg_recalc_on_price after update on public.orders for each row execute function public.trg_recalc_on_price();

-- 3) Chủ shop lưu giá vốn. Giá vốn VNĐ = (giá shop + ship TQ + phí khác) × tỷ giá.
create or replace function public.owner_save_financials(p_order_id uuid,p_shop numeric,p_ship numeric,p_other numeric,p_rate numeric,p_packaging bigint,p_note text)
returns void language plpgsql security definer set search_path=public as $$
declare cost bigint;
begin
 if not public.is_owner() then raise exception 'Chỉ Chủ shop được nhập giá vốn'; end if;
 if not exists(select 1 from public.orders where id=p_order_id) then raise exception 'Không tìm thấy đơn hàng'; end if;
 if p_rate is not null and p_rate<=0 then raise exception 'Tỷ giá phải lớn hơn 0'; end if;
 if coalesce(p_shop,0)<0 or coalesce(p_ship,0)<0 or coalesce(p_other,0)<0 or coalesce(p_packaging,0)<0 then raise exception 'Số tiền không được âm'; end if;
 if p_shop is not null and p_rate is not null then cost := round((p_shop+coalesce(p_ship,0)+coalesce(p_other,0))*p_rate)::bigint; end if;
 insert into public.order_financials(order_id,shop_price_cny,china_shipping_cny,other_cost_cny,exchange_rate,actual_cost_vnd,packaging_cost,cost_note)
 values(p_order_id,p_shop,coalesce(p_ship,0),coalesce(p_other,0),p_rate,cost,coalesce(p_packaging,0),p_note)
 on conflict (order_id) do update set shop_price_cny=excluded.shop_price_cny,china_shipping_cny=excluded.china_shipping_cny,
  other_cost_cny=excluded.other_cost_cny,exchange_rate=excluded.exchange_rate,actual_cost_vnd=excluded.actual_cost_vnd,
  packaging_cost=excluded.packaging_cost,cost_note=excluded.cost_note,updated_at=now();
 perform public.recalc_order_profit(p_order_id);
 insert into public.audit_logs(actor_id,action,entity,entity_id) values(auth.uid(),'save_financials','order',p_order_id::text);
end $$;
grant execute on function public.owner_save_financials(uuid,numeric,numeric,numeric,numeric,bigint,text) to authenticated;

-- Chốt giá: cho phép null (bỏ giá chốt, quay về giá báo khách). Lãi/lỗ tự tính lại qua trigger.
create or replace function public.owner_set_final_price(p_order_id uuid,p_final_price bigint)
returns void language plpgsql security definer set search_path=public as $$
begin
 if not public.is_owner() then raise exception 'Chỉ Chủ shop được chốt giá cuối cùng'; end if;
 if p_final_price is not null and p_final_price<0 then raise exception 'Giá chốt không được âm'; end if;
 update public.orders set final_price=p_final_price,updated_at=now() where id=p_order_id;
 insert into public.audit_logs(actor_id,action,entity,entity_id,details) values(auth.uid(),'set_final_price','order',p_order_id::text,jsonb_build_object('final_price',p_final_price));
end $$;
grant execute on function public.owner_set_final_price(uuid,bigint) to authenticated;

-- 4) Khôi phục đơn, xóa khoản thanh toán nhập nhầm (đều chỉ Chủ shop, có ghi nhật ký).
create or replace function public.owner_restore_order(p_order_id uuid) returns void
language plpgsql security definer set search_path=public as $$
begin
 if not public.is_owner() then raise exception 'Chỉ Chủ shop được khôi phục đơn'; end if;
 update public.orders set deleted_at=null where id=p_order_id;
 insert into public.audit_logs(actor_id,action,entity,entity_id) values(auth.uid(),'restore','order',p_order_id::text);
end $$;
grant execute on function public.owner_restore_order(uuid) to authenticated;

create or replace function public.owner_delete_payment(p_payment_id uuid) returns void
language plpgsql security definer set search_path=public as $$
declare pay record;
begin
 if not public.is_owner() then raise exception 'Chỉ Chủ shop được xóa khoản thanh toán'; end if;
 delete from public.order_payments where id=p_payment_id returning * into pay;
 if pay.id is null then raise exception 'Không tìm thấy khoản thanh toán'; end if;
 insert into public.audit_logs(actor_id,action,entity,entity_id,details)
 values(auth.uid(),'delete_payment','order',pay.order_id::text,jsonb_build_object('amount',pay.amount,'method',pay.method,'paid_at',pay.paid_at));
end $$;
grant execute on function public.owner_delete_payment(uuid) to authenticated;

-- 5) Lô hàng: sửa thông số, thêm/bỏ đơn, chốt lô và chia đều cước.
create or replace function public.owner_update_batch(p_batch_id uuid,p_total_weight_kg numeric,p_price_per_kg bigint,p_route_fee bigint) returns void
language plpgsql security definer set search_path=public as $$
declare st text;
begin
 if not public.is_owner() then raise exception 'Chỉ Chủ shop được sửa lô hàng'; end if;
 select status into st from public.inbound_batches where id=p_batch_id;
 if st is null then raise exception 'Không tìm thấy lô'; end if;
 if st<>'open' then raise exception 'Lô đã chốt, không thể sửa'; end if;
 update public.inbound_batches set total_weight_kg=p_total_weight_kg,price_per_kg=p_price_per_kg,route_fee=p_route_fee where id=p_batch_id;
 insert into public.audit_logs(actor_id,action,entity,entity_id) values(auth.uid(),'update','inbound_batch',p_batch_id::text);
end $$;
grant execute on function public.owner_update_batch(uuid,numeric,bigint,bigint) to authenticated;

create or replace function public.owner_add_order_to_batch(p_batch_id uuid,p_order_id uuid) returns void
language plpgsql security definer set search_path=public as $$
declare st text;
begin
 if not public.is_owner() then raise exception 'Chỉ Chủ shop được quản lý lô hàng'; end if;
 select status into st from public.inbound_batches where id=p_batch_id;
 if st is null then raise exception 'Không tìm thấy lô'; end if;
 if st<>'open' then raise exception 'Lô đã chốt, không thể thêm đơn'; end if;
 if not exists(select 1 from public.orders where id=p_order_id and deleted_at is null) then raise exception 'Không tìm thấy đơn hàng'; end if;
 insert into public.inbound_batch_orders(batch_id,order_id) values(p_batch_id,p_order_id);
 insert into public.audit_logs(actor_id,action,entity,entity_id,details) values(auth.uid(),'add_to_batch','inbound_batch',p_batch_id::text,jsonb_build_object('order_id',p_order_id));
exception when unique_violation then raise exception 'Đơn này đã nằm trong một lô khác';
end $$;
grant execute on function public.owner_add_order_to_batch(uuid,uuid) to authenticated;

create or replace function public.owner_remove_order_from_batch(p_batch_id uuid,p_order_id uuid) returns void
language plpgsql security definer set search_path=public as $$
declare st text;
begin
 if not public.is_owner() then raise exception 'Chỉ Chủ shop được quản lý lô hàng'; end if;
 select status into st from public.inbound_batches where id=p_batch_id;
 if st is distinct from 'open' then raise exception 'Chỉ bỏ được đơn khỏi lô đang mở'; end if;
 delete from public.inbound_batch_orders where batch_id=p_batch_id and order_id=p_order_id;
 insert into public.audit_logs(actor_id,action,entity,entity_id,details) values(auth.uid(),'remove_from_batch','inbound_batch',p_batch_id::text,jsonb_build_object('order_id',p_order_id));
end $$;
grant execute on function public.owner_remove_order_from_batch(uuid,uuid) to authenticated;

-- Chốt lô: chia đều tổng cước cho mọi đơn trong lô (kể cả đơn đã hủy). Phần dư (đồng lẻ) chia cho các đơn đầu.
create or replace function public.owner_close_batch(p_batch_id uuid) returns void
language plpgsql security definer set search_path=public as $$
declare b record; n int; base bigint; rem bigint; r record; i int:=0; v bigint;
begin
 if not public.is_owner() then raise exception 'Chỉ Chủ shop được chốt lô'; end if;
 select * into b from public.inbound_batches where id=p_batch_id for update;
 if not found then raise exception 'Không tìm thấy lô'; end if;
 if b.status<>'open' then raise exception 'Lô đã được chốt'; end if;
 if b.total_weight_kg<=0 then raise exception 'Cần nhập tổng cân nặng trước khi chốt'; end if;
 select count(*) into n from public.inbound_batch_orders where batch_id=p_batch_id;
 if n=0 then raise exception 'Lô chưa có đơn nào'; end if;
 base := b.total_freight / n; rem := b.total_freight - base*n;
 for r in select order_id from public.inbound_batch_orders where batch_id=p_batch_id order by created_at, order_id loop
  i := i+1; v := base + case when i<=rem then 1 else 0 end;
  update public.inbound_batch_orders set allocated_freight=v where batch_id=p_batch_id and order_id=r.order_id;
  insert into public.order_financials(order_id,allocated_inbound_freight) values(r.order_id,v)
   on conflict (order_id) do update set allocated_inbound_freight=excluded.allocated_inbound_freight,updated_at=now();
  perform public.recalc_order_profit(r.order_id);
 end loop;
 update public.inbound_batches set status='closed',closed_at=now() where id=p_batch_id;
 insert into public.audit_logs(actor_id,action,entity,entity_id,details) values(auth.uid(),'close','inbound_batch',p_batch_id::text,jsonb_build_object('orders',n,'total_freight',b.total_freight));
end $$;
grant execute on function public.owner_close_batch(uuid) to authenticated;
