import { useEffect, useMemo, useState } from 'react';
import { supabase } from './supabase';
import type { Financials, Order } from './types';
import { money } from './types';
import { Empty, Stat } from './ui';
import { downloadCsv } from './csv';
import { Wallet, TrendingUp, Clock3, AlertCircle, Download } from 'lucide-react';

export default function FinancePage({ orders, isDemo }: { orders: Order[]; isDemo: boolean }) {
  const [fins, setFins] = useState<Financials[]>([]);
  const [err, setErr] = useState('');
  useEffect(() => {
    (async () => {
      if (!supabase) return;
      const { data, error } = await supabase.from('order_financials').select('*');
      if (error) setErr(error.message);
      else setFins((data || []) as Financials[]);
    })();
  }, [orders]);
  const map = useMemo(() => new Map(fins.map((f) => [f.order_id, f])), [fins]);
  const rows = orders.map((o) => ({ o, f: map.get(o.id) }));
  const paid = orders.reduce((s, o) => s + Number(o.amount_paid || 0), 0);
  const receivable = orders.reduce(
    (s, o) => s + Math.max(0, Number(o.quoted_price) - Number(o.amount_paid)),
    0,
  );
  const totalCost = (f?: Financials) =>
    f?.actual_cost_vnd == null
      ? null
      : Number(f.actual_cost_vnd) + Number(f.allocated_inbound_freight || 0) + Number(f.packaging_cost || 0);
  const costed = rows.filter((r) => r.f?.actual_profit != null);
  const profit = costed.reduce((s, r) => s + Number(r.f!.actual_profit), 0);
  const cost = costed.reduce((s, r) => s + Number(totalCost(r.f) || 0), 0);
  const missing = rows.length - costed.length;
  if (isDemo)
    return (
      <section className="panel">
        <Empty
          icon={<Wallet />}
          title="Cần kết nối Supabase"
          text="Báo cáo tài chính đọc từ bảng giá vốn của Chủ shop nên chỉ chạy khi đã kết nối Supabase và đăng nhập tài khoản Owner."
        />
      </section>
    );
  return (
    <>
      {err && (
        <div className="alert error">
          <AlertCircle size={17} />
          {err}
        </div>
      )}
      <div className="stats-grid">
        <Stat
          label="Tiền đã thu"
          value={money(paid)}
          sub="Dòng tiền khách đã trả (chưa phải lãi)"
          icon={<Wallet />}
        />
        <Stat
          label="Còn phải thu"
          value={money(receivable)}
          sub="Theo giá báo khách"
          icon={<Clock3 />}
        />
        <Stat
          label="Lãi/lỗ đã tính"
          value={money(profit)}
          sub={`${costed.length} đơn đã đủ giá vốn · vốn ${money(cost)}`}
          icon={<TrendingUp />}
        />
        <Stat
          label="Chưa nhập giá vốn"
          value={String(missing)}
          sub="Đơn chưa tính được lãi/lỗ"
          icon={<AlertCircle />}
        />
      </div>
      <section className="panel">
        <div className="panel-head">
          <div>
            <h3>Lãi/lỗ từng đơn</h3>
            <p>Giá vốn = giá tệ × tỷ giá + cước cân + cước lô + đóng gói · Lãi/lỗ = giá báo khách − giá vốn</p>
          </div>
          <button
            className="secondary"
            onClick={() =>
              downloadCsv(`lai-lo-${new Date().toISOString().slice(0, 10)}.csv`, [
                [
                  'Mã đơn',
                  'Khách',
                  'Trạng thái',
                  'Giá báo khách',
                  'Đã thu',
                  'Giá hàng (tệ x tỷ giá)',
                  'Cước cân',
                  'Cước lô',
                  'Đóng gói',
                  'Giá vốn',
                  'Lãi/lỗ',
                ],
                ...rows.map(({ o, f }) => [
                  o.order_code,
                  o.customer_name,
                  o.status,
                  o.quoted_price,
                  o.amount_paid,
                  f?.actual_cost_vnd == null ? '' : Number(f.actual_cost_vnd) - Number(f.weight_freight_vnd || 0),
                  f?.weight_freight_vnd,
                  f?.allocated_inbound_freight,
                  f?.packaging_cost,
                  totalCost(f) ?? '',
                  f?.actual_profit,
                ]),
              ])
            }
          >
            <Download size={15} /> Xuất CSV
          </button>
        </div>
        {rows.length === 0 ? (
          <Empty icon={<Wallet />} title="Chưa có đơn" text="Tạo đơn và nhập giá vốn để xem báo cáo." />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Mã đơn</th>
                  <th>Khách</th>
                  <th>Giá báo khách</th>
                  <th>Đã thu</th>
                  <th>Giá hàng</th>
                  <th>Cước cân</th>
                  <th>Cước lô</th>
                  <th>Đóng gói</th>
                  <th>Giá vốn</th>
                  <th>Lãi/lỗ</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ o, f }) => (
                  <tr key={o.id}>
                    <td>
                      <b className="order-code">{o.order_code}</b>
                      <small>{o.status}</small>
                    </td>
                    <td>{o.customer_name}</td>
                    <td>{money(o.quoted_price)}</td>
                    <td>{money(o.amount_paid)}</td>
                    <td>
                      {f?.actual_cost_vnd == null
                        ? '—'
                        : money(Number(f.actual_cost_vnd) - Number(f.weight_freight_vnd || 0))}
                    </td>
                    <td>{money(f?.weight_freight_vnd || 0)}</td>
                    <td>{money(f?.allocated_inbound_freight || 0)}</td>
                    <td>{money(f?.packaging_cost || 0)}</td>
                    <td>{totalCost(f) == null ? '—' : <b>{money(totalCost(f) as number)}</b>}</td>
                    <td>
                      {f?.actual_profit == null ? (
                        '—'
                      ) : (
                        <b className={f.actual_profit >= 0 ? 'paid' : 'due'}>{money(f.actual_profit)}</b>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <p className="muted" style={{ marginTop: 14 }}>
        Sổ dư CNY, đổi tệ, quỹ lợi nhuận và đối soát ngân hàng chưa có trong bản này.
      </p>
    </>
  );
}
