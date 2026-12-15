export type Profile = { id: string; role: 'owner' | 'staff'; full_name: string | null };
export type Order = {
  id: string;
  order_code: string;
  created_at: string;
  customer_name: string;
  customer_phone: string | null;
  product_name: string;
  quantity: number;
  source: string;
  status: string;
  deposit_rate: number;
  quoted_price: number;
  final_price: number | null;
  amount_paid: number;
  note: string | null;
};
export type Batch = {
  id: string;
  batch_code: string;
  status: string;
  total_weight_kg: number;
  price_per_kg: number;
  route_fee: number;
  total_freight: number;
  created_at: string;
};
export const money = (n: number) =>
  new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND', maximumFractionDigits: 0 }).format(
    n || 0,
  );
export const pct = (n: number) => `${Math.round(n * 100)}%`;
export type Payment = {
  id: string;
  order_id: string;
  amount: number;
  method: string;
  paid_at: string;
  note: string | null;
};
export type Financials = {
  order_id: string;
  shop_price_cny: number | null;
  china_shipping_cny: number | null;
  other_cost_cny: number | null;
  exchange_rate: number | null;
  actual_cost_vnd: number | null;
  allocated_inbound_freight: number;
  packaging_cost: number;
  actual_profit: number | null;
  cost_note: string | null;
};
export type BatchMember = { batch_id: string; order_id: string; allocated_freight: number };
export const STATUSES = [
  'Chờ xác nhận',
  'Đã xác nhận',
  'Đang đặt hàng',
  'Đang vận chuyển về VN',
  'Đã về kho',
  'Chờ giao hàng',
  'Đang giao',
  'Hoàn thành',
  'Đã hủy',
  'Đổi trả',
];
