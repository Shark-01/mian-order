import { useMemo, useState } from 'react';
import type { Order } from './types';
import { money } from './types';
import { Empty } from './ui';
import { Search, Users } from 'lucide-react';

export default function CustomersPage({ orders }: { orders: Order[] }) {
  const [q, setQ] = useState('');
  const list = useMemo(() => {
    const m = new Map<
      string,
      { name: string; phone: string; n: number; quoted: number; paid: number; due: number; last: string }
    >();
    for (const o of orders) {
      const key = (o.customer_phone || '').replace(/\D/g, '') || o.customer_name.trim().toLowerCase();
      const c = m.get(key) || {
        name: o.customer_name,
        phone: o.customer_phone || '',
        n: 0,
        quoted: 0,
        paid: 0,
        due: 0,
        last: o.created_at,
      };
      const price = o.final_price ?? o.quoted_price;
      c.n++;
      c.quoted += price;
      c.paid += o.amount_paid;
      c.due += Math.max(0, price - o.amount_paid);
      if (o.created_at > c.last) {
        c.last = o.created_at;
        c.name = o.customer_name;
      }
      m.set(key, c);
    }
    return [...m.values()].sort((a, b) => b.last.localeCompare(a.last));
  }, [orders]);
  const rows = list.filter((c) => (c.name + c.phone).toLowerCase().includes(q.toLowerCase()));
  return (
    <section className="panel">
      <div className="panel-head table-tools">
        <div>
          <h3>Khách hàng</h3>
          <p>{rows.length} khách · tổng hợp tự động từ đơn hàng (gộp theo số điện thoại)</p>
        </div>
        <div className="search">
          <Search size={16} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm tên hoặc SĐT…" />
        </div>
      </div>
      {rows.length === 0 ? (
        <Empty icon={<Users />} title="Chưa có khách hàng" text="Khách sẽ xuất hiện khi có đơn hàng." />
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Khách hàng</th>
                <th>SĐT</th>
                <th>Số đơn</th>
                <th>Tổng giá trị</th>
                <th>Đã thu</th>
                <th>Còn phải thu</th>
                <th>Đơn gần nhất</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((c, i) => (
                <tr key={i}>
                  <td>
                    <b>{c.name}</b>
                  </td>
                  <td>{c.phone || '—'}</td>
                  <td>{c.n}</td>
                  <td>{money(c.quoted)}</td>
                  <td>{money(c.paid)}</td>
                  <td>
                    <b className={c.due ? 'due' : 'paid'}>{money(c.due)}</b>
                  </td>
                  <td>{new Date(c.last).toLocaleDateString('vi-VN')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
