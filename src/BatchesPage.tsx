import { useEffect, useMemo, useState } from 'react';
import { supabase } from './supabase';
import type { Batch, BatchMember, Order } from './types';
import { money } from './types';
import { Empty, Modal, Msg } from './ui';
import { Package, Trash2 } from 'lucide-react';

export default function BatchesPage({
  batches,
  orders,
  reload,
}: {
  batches: Batch[];
  orders: Order[];
  reload: () => void;
}) {
  const [members, setMembers] = useState<BatchMember[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [err, setErr] = useState('');
  async function loadMembers() {
    if (!supabase) return;
    const { data, error } = await supabase
      .from('inbound_batch_orders')
      .select('batch_id,order_id,allocated_freight');
    if (error) setErr(error.message);
    else setMembers((data || []) as BatchMember[]);
  }
  useEffect(() => {
    loadMembers();
  }, [batches]);
  const open = batches.find((b) => b.id === openId) || null;
  return (
    <section className="panel">
      <div className="panel-head">
        <div>
          <h3>Quản lý lô hàng về Hà Nội</h3>
          <p>
            Mỗi lô có mã A1, A2, A3… Bấm vào lô để thêm đơn, sửa cân nặng và chốt lô. Cước được chia đều cho
            các đơn trong lô.
          </p>
        </div>
      </div>
      {err && <div className="alert error">{err}</div>}
      {batches.length === 0 ? (
        <Empty
          icon={<Package />}
          title="Chưa có lô hàng nào"
          text="Tạo lô mới khi gom các đơn gửi từ kho về Hà Nội."
        />
      ) : (
        <div className="batch-grid">
          {batches.map((b) => {
            const n = members.filter((m) => m.batch_id === b.id).length;
            return (
              <div className="batch-card clickable" key={b.id} onClick={() => setOpenId(b.id)}>
                <div className="batch-top">
                  <b>{b.batch_code}</b>
                  <span className={b.status === 'closed' ? 'soft-pill' : 'status-pill'}>
                    {b.status === 'closed' ? 'Đã chốt' : 'Đang mở'}
                  </span>
                </div>
                <div className="batch-weight">
                  {b.total_weight_kg} kg <small>tổng cân · {n} đơn</small>
                </div>
                <div className="batch-line">
                  <span>Cước kho</span>
                  <b>{money(Math.round(b.total_weight_kg * b.price_per_kg))}</b>
                </div>
                <div className="batch-line">
                  <span>Lào Cai – Hà Nội</span>
                  <b>{money(b.route_fee)}</b>
                </div>
                <div className="batch-total">
                  <span>Tổng chi phí</span>
                  <b>{money(b.total_freight)}</b>
                </div>
              </div>
            );
          })}
        </div>
      )}
      {open && (
        <BatchDetail
          batch={open}
          members={members}
          orders={orders}
          close={() => setOpenId(null)}
          done={() => {
            loadMembers();
            reload();
          }}
        />
      )}
    </section>
  );
}

function BatchDetail({
  batch,
  members,
  orders,
  close,
  done,
}: {
  batch: Batch;
  members: BatchMember[];
  orders: Order[];
  close: () => void;
  done: () => void;
}) {
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');
  const [busy, setBusy] = useState(false);
  const [kg, setKg] = useState(String(batch.total_weight_kg));
  const [ppk, setPpk] = useState(String(batch.price_per_kg));
  const [route, setRoute] = useState(String(batch.route_fee));
  const [pick, setPick] = useState('');
  const isOpen = batch.status === 'open';
  const mine = members.filter((m) => m.batch_id === batch.id);
  const usedIds = useMemo(() => new Set(members.map((m) => m.order_id)), [members]);
  const free = orders.filter((o) => !usedIds.has(o.id));
  const total = Math.round(Number(kg || 0) * Number(ppk || 0)) + Number(route || 0);
  const share = mine.length ? Math.floor(total / mine.length) : 0;

  async function rpc(name: string, args: Record<string, unknown>, msg: string) {
    if (!supabase) return false;
    setBusy(true);
    setErr('');
    setOk('');
    const { error } = await supabase.rpc(name, args);
    setBusy(false);
    if (error) {
      setErr(error.message);
      return false;
    }
    setOk(msg);
    done();
    return true;
  }
  return (
    <Modal wide title={`Lô ${batch.batch_code} · ${isOpen ? 'Đang mở' : 'Đã chốt'}`} close={close}>
      <Msg err={err} ok={ok} />
      {isOpen && (
        <div className="form-grid">
          <label>
            Tổng cân nặng (kg)
            <input type="number" step="0.01" value={kg} onChange={(e) => setKg(e.target.value)} />
          </label>
          <label>
            Giá kho / kg (VNĐ)
            <input type="number" value={ppk} onChange={(e) => setPpk(e.target.value)} />
          </label>
          <label className="span-2">
            Phí Lào Cai – Hà Nội (VNĐ)
            <input type="number" value={route} onChange={(e) => setRoute(e.target.value)} />
          </label>
          <div className="span-2 modal-actions">
            <button
              className="secondary"
              disabled={busy}
              onClick={() =>
                rpc(
                  'owner_update_batch',
                  {
                    p_batch_id: batch.id,
                    p_total_weight_kg: Number(kg),
                    p_price_per_kg: Number(ppk),
                    p_route_fee: Number(route),
                  },
                  'Đã cập nhật lô.',
                )
              }
            >
              Lưu thông tin lô
            </button>
          </div>
        </div>
      )}
      <div className="batch-preview" style={{ margin: '12px 0' }}>
        Tổng cước: <b>{money(isOpen ? total : batch.total_freight)}</b> · {mine.length} đơn
        {isOpen && mine.length > 0 && (
          <>
            {' '}
            · Mỗi đơn khoảng <b>{money(share)}</b>
          </>
        )}
        <small>
          Khi chốt lô, cước chia đều cho mọi đơn trong lô (kể cả đơn hủy) và lãi/lỗ từng đơn được tính lại.
          Sau khi chốt không sửa được.
        </small>
      </div>

      {isOpen && (
        <div className="pay-form two">
          <select value={pick} onChange={(e) => setPick(e.target.value)}>
            <option value="">— Chọn đơn thêm vào lô —</option>
            {free.map((o) => (
              <option key={o.id} value={o.id}>
                {o.order_code} · {o.customer_name} · {o.product_name}
              </option>
            ))}
          </select>
          <button
            className="primary"
            disabled={!pick || busy}
            onClick={async () => {
              if (
                await rpc(
                  'owner_add_order_to_batch',
                  { p_batch_id: batch.id, p_order_id: pick },
                  'Đã thêm đơn vào lô.',
                )
              )
                setPick('');
            }}
          >
            Thêm
          </button>
        </div>
      )}
      {mine.length === 0 ? (
        <p className="muted">Lô chưa có đơn nào.</p>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Mã đơn</th>
                <th>Khách</th>
                <th>Trạng thái</th>
                <th>Cước phân bổ</th>
                {isOpen && <th></th>}
              </tr>
            </thead>
            <tbody>
              {mine.map((m) => {
                const o = orders.find((x) => x.id === m.order_id);
                return (
                  <tr key={m.order_id}>
                    <td>
                      <b className="order-code">{o?.order_code || '(đơn đã xóa)'}</b>
                    </td>
                    <td>{o?.customer_name}</td>
                    <td>{o && <span className="status-pill">{o.status}</span>}</td>
                    <td>{isOpen ? '—' : money(m.allocated_freight)}</td>
                    {isOpen && (
                      <td>
                        <button
                          className="icon-btn"
                          title="Bỏ khỏi lô"
                          onClick={() =>
                            rpc(
                              'owner_remove_order_from_batch',
                              { p_batch_id: batch.id, p_order_id: m.order_id },
                              'Đã bỏ đơn khỏi lô.',
                            )
                          }
                        >
                          <Trash2 size={14} />
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {isOpen && (
        <div className="modal-actions" style={{ marginTop: 16 }}>
          <button
            className="secondary danger"
            disabled={busy}
            onClick={async () => {
              const msg =
                mine.length > 0
                  ? `Xóa lô ${batch.batch_code}? ${mine.length} đơn trong lô sẽ được đưa ra khỏi lô (đơn hàng không bị xóa).`
                  : `Xóa lô ${batch.batch_code}?`;
              if (!confirm(msg)) return;
              if (await rpc('owner_delete_batch', { p_batch_id: batch.id }, 'Đã xóa lô.')) close();
            }}
          >
            <Trash2 size={14} /> Xóa lô
          </button>
          <button
            className="primary"
            disabled={busy || mine.length === 0}
            onClick={() => {
              if (
                confirm(
                  `Chốt lô ${batch.batch_code}? Cước ${money(total)} sẽ chia cho ${mine.length} đơn và không sửa được nữa.`,
                )
              )
                rpc('owner_close_batch', { p_batch_id: batch.id }, 'Đã chốt lô và phân bổ cước.');
            }}
          >
            Chốt lô &amp; phân bổ cước
          </button>
        </div>
      )}
    </Modal>
  );
}
