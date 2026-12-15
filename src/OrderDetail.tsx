import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { supabase } from './supabase';
import type { Order, Payment, Financials } from './types';
import { money, pct, STATUSES } from './types';
import { Modal, Msg } from './ui';
import { Trash2 } from 'lucide-react';

type Props = {
  order: Order;
  isOwner: boolean;
  isDemo: boolean;
  close: () => void;
  reload: () => void;
  patchLocal: (id: string, p: Partial<Order>) => void;
};
const toNum = (s: string) => (s.trim() === '' ? null : Number(s));

export default function OrderDetail({ order, isOwner, isDemo, close, reload, patchLocal }: Props) {
  const [payments, setPayments] = useState<Payment[]>([]);
  const [fin, setFin] = useState<Financials | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('Chuyển khoản');
  const [payNote, setPayNote] = useState('');
  const [finalPrice, setFinalPrice] = useState(order.final_price == null ? '' : String(order.final_price));
  const [f, setF] = useState({ shop: '', ship: '', other: '', rate: '', pack: '', note: '' });
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');
  const [busy, setBusy] = useState(false);

  const price = order.final_price ?? order.quoted_price;
  const due = Math.max(0, price - order.amount_paid);
  const over = Math.max(0, order.amount_paid - price);
  const deposit = Math.round(order.quoted_price * order.deposit_rate);

  async function load() {
    if (!supabase) return;
    const p = await supabase
      .from('order_payments')
      .select('id,order_id,amount,method,paid_at,note')
      .eq('order_id', order.id)
      .order('paid_at', { ascending: false });
    if (p.error) setErr(p.error.message);
    else setPayments((p.data || []) as Payment[]);
    if (isOwner) {
      const r = await supabase.from('order_financials').select('*').eq('order_id', order.id).maybeSingle();
      if (r.error) setErr(r.error.message);
      else if (r.data) {
        const d = r.data as Financials;
        setFin(d);
        setF({
          shop: d.shop_price_cny == null ? '' : String(d.shop_price_cny),
          ship: d.china_shipping_cny == null ? '' : String(d.china_shipping_cny),
          other: d.other_cost_cny == null ? '' : String(d.other_cost_cny),
          rate: d.exchange_rate == null ? '' : String(d.exchange_rate),
          pack: String(d.packaging_cost ?? 0),
          note: d.cost_note || '',
        });
      }
    }
  }
  useEffect(() => {
    load();
  }, [order.id]);

  async function rpc(name: string, args: Record<string, unknown>, done: string) {
    if (!supabase) {
      setErr('Chức năng này cần kết nối Supabase.');
      return false;
    }
    setBusy(true);
    setErr('');
    setOk('');
    const { error } = await supabase.rpc(name, args);
    setBusy(false);
    if (error) {
      setErr(error.message);
      return false;
    }
    setOk(done);
    await load();
    reload();
    return true;
  }

  async function addPayment(e: FormEvent) {
    e.preventDefault();
    const amt = Number(payAmount);
    if (!(amt > 0)) {
      setErr('Nhập số tiền lớn hơn 0.');
      return;
    }
    if (isDemo) {
      patchLocal(order.id, { amount_paid: order.amount_paid + amt });
      setPayments([
        {
          id: crypto.randomUUID(),
          order_id: order.id,
          amount: amt,
          method: payMethod,
          paid_at: new Date().toISOString(),
          note: payNote || null,
        },
        ...payments,
      ]);
      setPayAmount('');
      setPayNote('');
      setOk('Đã ghi nhận (chỉ trong bản xem thử).');
      return;
    }
    if (
      await rpc(
        'add_order_payment',
        { p_order_id: order.id, p_amount: amt, p_method: payMethod, p_note: payNote || null },
        'Đã ghi nhận thanh toán.',
      )
    ) {
      setPayAmount('');
      setPayNote('');
    }
  }
  async function changeStatus(s: string) {
    setErr('');
    setOk('');
    if (isDemo) {
      patchLocal(order.id, { status: s });
      return;
    }
    const { error } = await supabase!.from('orders').update({ status: s }).eq('id', order.id);
    if (error) setErr(error.message);
    else {
      setOk('Đã cập nhật trạng thái.');
      reload();
    }
  }
  async function saveFinal() {
    const v = toNum(finalPrice);
    if (v != null && (!Number.isFinite(v) || v < 0)) {
      setErr('Giá chốt không hợp lệ.');
      return;
    }
    await rpc(
      'owner_set_final_price',
      { p_order_id: order.id, p_final_price: v },
      v == null ? 'Đã bỏ giá chốt (dùng giá báo khách).' : 'Đã chốt giá cuối cùng.',
    );
  }
  async function saveFin(e: FormEvent) {
    e.preventDefault();
    await rpc(
      'owner_save_financials',
      {
        p_order_id: order.id,
        p_shop: toNum(f.shop),
        p_ship: toNum(f.ship),
        p_other: toNum(f.other),
        p_rate: toNum(f.rate),
        p_packaging: toNum(f.pack) ?? 0,
        p_note: f.note || null,
      },
      'Đã lưu giá vốn và tính lại lãi/lỗ.',
    );
  }
  async function delOrder() {
    if (!confirm(`Xóa đơn ${order.order_code}? Đơn sẽ vào Thùng rác và có thể khôi phục.`)) return;
    if (await rpc('owner_soft_delete_order', { p_order_id: order.id }, 'Đã chuyển vào thùng rác.')) close();
  }
  async function delPayment(id: string) {
    if (!confirm('Xóa khoản thanh toán này? Tổng đã thu sẽ được tính lại.')) return;
    await rpc('owner_delete_payment', { p_payment_id: id }, 'Đã xóa khoản thanh toán.');
  }

  const s = toNum(f.shop),
    r = toNum(f.rate);
  const costPreview =
    s != null && r != null ? Math.round((s + (toNum(f.ship) || 0) + (toNum(f.other) || 0)) * r) : null;
  const profitPreview =
    costPreview == null
      ? null
      : price - costPreview - (fin?.allocated_inbound_freight || 0) - (toNum(f.pack) || 0);

  return (
    <Modal wide title={`Đơn ${order.order_code}`} close={close}>
      <Msg err={err} ok={ok} />
      <div className="detail-grid">
        <div>
          <small className="k">Khách hàng</small>
          <b>{order.customer_name}</b>
          <span>{order.customer_phone || '—'}</span>
        </div>
        <div>
          <small className="k">Sản phẩm</small>
          <b>{order.product_name}</b>
          <span>
            SL {order.quantity} · {order.source}
          </span>
        </div>
        <div>
          <small className="k">Trạng thái</small>
          <select value={order.status} onChange={(e) => changeStatus(e.target.value)}>
            {STATUSES.map((x) => (
              <option key={x}>{x}</option>
            ))}
            {!STATUSES.includes(order.status) && <option>{order.status}</option>}
          </select>
        </div>
      </div>
      {order.note && (
        <div className="form-hint" style={{ marginTop: 12 }}>
          Ghi chú: {order.note}
        </div>
      )}

      <div className="sum-row">
        <div>
          <small className="k">Giá báo khách</small>
          <b>{money(order.quoted_price)}</b>
        </div>
        <div>
          <small className="k">Giá chốt</small>
          <b>{order.final_price == null ? 'Chưa chốt' : money(order.final_price)}</b>
        </div>
        <div>
          <small className="k">
            Đã thu ({order.quoted_price > 0 ? pct(Math.min(1, order.amount_paid / price || 0)) : '0%'})
          </small>
          <b className="paid">{money(order.amount_paid)}</b>
        </div>
        <div>
          <small className="k">Còn phải thu</small>
          <b className={due ? 'due' : 'paid'}>{money(due)}</b>
        </div>
      </div>
      {over > 0 && (
        <div className="form-hint">
          Khách đang trả dư <b>{money(over)}</b> so với giá hiện tại. Nếu muốn giữ khoản này làm doanh thu,
          Chủ shop cập nhật giá chốt.
        </div>
      )}

      <h4 className="sec">Thanh toán</h4>
      <form className="pay-form" onSubmit={addPayment}>
        <input
          type="number"
          min="1"
          placeholder="Số tiền (VNĐ)"
          value={payAmount}
          onChange={(e) => setPayAmount(e.target.value)}
        />
        <select value={payMethod} onChange={(e) => setPayMethod(e.target.value)}>
          <option>Chuyển khoản</option>
          <option>Tiền mặt</option>
          <option>Khác</option>
        </select>
        <input placeholder="Ghi chú" value={payNote} onChange={(e) => setPayNote(e.target.value)} />
        <button className="primary" disabled={busy}>
          Ghi nhận
        </button>
      </form>
      <div className="quick">
        <button
          type="button"
          className="text-btn"
          onClick={() => setPayAmount(String(Math.max(0, deposit - order.amount_paid)))}
        >
          Điền tiền cọc còn thiếu ({pct(order.deposit_rate)} = {money(deposit)})
        </button>
        <button type="button" className="text-btn" onClick={() => setPayAmount(String(due))}>
          Điền số còn phải thu
        </button>
      </div>
      {payments.length === 0 ? (
        <p className="muted">Chưa có lần thanh toán nào.</p>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Ngày</th>
                <th>Số tiền</th>
                <th>Hình thức</th>
                <th>Ghi chú</th>
                {isOwner && <th></th>}
              </tr>
            </thead>
            <tbody>
              {payments.map((p) => (
                <tr key={p.id}>
                  <td>{new Date(p.paid_at).toLocaleString('vi-VN')}</td>
                  <td>
                    <b>{money(p.amount)}</b>
                  </td>
                  <td>{p.method}</td>
                  <td>{p.note}</td>
                  {isOwner && !isDemo && (
                    <td>
                      <button className="icon-btn" title="Xóa" onClick={() => delPayment(p.id)}>
                        <Trash2 size={14} />
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {isOwner && (
        <>
          <h4 className="sec">Giá chốt (Chủ shop)</h4>
          <div className="pay-form two">
            <input
              type="number"
              min="0"
              placeholder="Để trống = dùng giá báo khách"
              value={finalPrice}
              onChange={(e) => setFinalPrice(e.target.value)}
            />
            <button className="secondary" disabled={busy} onClick={saveFinal}>
              Lưu giá chốt
            </button>
          </div>
          <p className="muted">Đơn hủy: nhập giá chốt = số tiền shop giữ lại (ví dụ tiền cọc không hoàn).</p>

          <h4 className="sec">Giá vốn &amp; lãi/lỗ (chỉ Chủ shop)</h4>
          <form className="form-grid" onSubmit={saveFin}>
            <label>
              Giá shop (CNY)
              <input
                type="number"
                step="0.01"
                value={f.shop}
                onChange={(e) => setF({ ...f, shop: e.target.value })}
              />
            </label>
            <label>
              Ship nội địa TQ (CNY)
              <input
                type="number"
                step="0.01"
                value={f.ship}
                onChange={(e) => setF({ ...f, ship: e.target.value })}
              />
            </label>
            <label>
              Phí khác (CNY)
              <input
                type="number"
                step="0.01"
                value={f.other}
                onChange={(e) => setF({ ...f, other: e.target.value })}
              />
            </label>
            <label>
              Tỷ giá (VNĐ/CNY)
              <input
                type="number"
                step="0.01"
                value={f.rate}
                onChange={(e) => setF({ ...f, rate: e.target.value })}
              />
            </label>
            <label>
              Chi phí đóng gói (VNĐ)
              <input
                type="number"
                min="0"
                value={f.pack}
                onChange={(e) => setF({ ...f, pack: e.target.value })}
              />
            </label>
            <label>
              Cước lô đã phân bổ
              <input disabled value={money(fin?.allocated_inbound_freight || 0)} />
            </label>
            <label className="span-2">
              Ghi chú giá vốn
              <textarea value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
            </label>
            <div className="span-2 batch-preview">
              Giá vốn:{' '}
              <b>{costPreview == null ? 'Chưa đủ dữ liệu (cần giá shop và tỷ giá)' : money(costPreview)}</b>
              {profitPreview != null && (
                <>
                  {' '}
                  · Lãi/lỗ tạm tính:{' '}
                  <b className={profitPreview >= 0 ? 'paid' : 'due'}>{money(profitPreview)}</b>
                </>
              )}
              <small>
                Lãi/lỗ = giá chốt (hoặc giá báo) − giá vốn − cước lô − đóng gói. Cước lô chỉ có sau khi chốt
                lô. Lãi chính thức: {fin?.actual_profit == null ? 'chưa tính' : money(fin.actual_profit)}.
              </small>
            </div>
            <div className="span-2 modal-actions">
              <button className="primary" disabled={busy}>
                Lưu giá vốn
              </button>
            </div>
          </form>
          <div className="danger-zone">
            <button className="secondary danger" onClick={delOrder} disabled={isDemo}>
              <Trash2 size={14} /> Xóa đơn (vào thùng rác)
            </button>
          </div>
        </>
      )}
    </Modal>
  );
}
