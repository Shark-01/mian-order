import type { Order } from './types';
type Cell = string | number | null | undefined;
export function downloadCsv(name: string, rows: Cell[][]) {
  const esc = (v: Cell) => {
    const s = v == null ? '' : String(v);
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const text = '\ufeff' + rows.map((r) => r.map(esc).join(',')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}
export function exportOrders(rows: Order[]) {
  downloadCsv(`don-hang-${new Date().toISOString().slice(0, 10)}.csv`, [
    [
      'Mã đơn',
      'Ngày tạo',
      'Khách hàng',
      'SĐT',
      'Sản phẩm',
      'SL',
      'Nguồn',
      'Trạng thái',
      'Giá báo khách',
      'Giá chốt',
      'Đã thu',
      'Còn phải thu',
      'Ghi chú',
    ],
    ...rows.map((o) => [
      o.order_code,
      new Date(o.created_at).toLocaleDateString('vi-VN'),
      o.customer_name,
      o.customer_phone,
      o.product_name,
      o.quantity,
      o.source,
      o.status,
      o.quoted_price,
      o.final_price,
      o.amount_paid,
      Math.max(0, (o.final_price ?? o.quoted_price) - o.amount_paid),
      o.note,
    ]),
  ]);
}
