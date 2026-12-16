import { useEffect, useMemo, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { Truck, Package, CheckCircle2, AlertCircle, Plus, Search, RefreshCw, Trash2 } from 'lucide-react';
import { supabase } from './supabase';
import type { Order, Shipment, SpxStatus } from './types';
import { SPX_STATUSES, money } from './types';
import { Stat, Empty, Modal, Msg } from './ui';
import './spx.css';

type Filter = 'all' | 'pending_pickup' | 'in_transit' | 'delivered' | 'issue';
type Form = {
  tracking_code: string;
  order_id: string;
  receiver_name: string;
  receiver_phone: string;
  cod_amount: number;
  status: SpxStatus;
  note: string;
};

const emptyForm: Form = {
  tracking_code: '',
  order_id: '',
  receiver_name: '',
  receiver_phone: '',
  cod_amount: 0,
  status: 'pending_pickup',
  note: '',
};

const demoRows: Shipment[] = [
  {
    id: 'spx-demo-1',
    tracking_code: 'SPXVN0000001',
    order_id: 'demo1',
    receiver_name: 'Nguyễn Hà',
    receiver_phone: '09xx xxx 123',
    status: 'in_transit',
    cod_amount: 210000,
    note: null,
    delivered_at: null,
    created_at: new Date().toISOString(),
  },
  {
    id: 'spx-demo-2',
    tracking_code: 'SPXVN0000002',
    order_id: 'demo2',
    receiver_name: 'Linh Chi',
    receiver_phone: '08xx xxx 456',
    status: 'delivered',
    cod_amount: 0,
    note: null,
    delivered_at: new Date().toISOString(),
    created_at: new Date().toISOString(),
  },
  {
    id: 'spx-demo-3',
    tracking_code: 'SPXVN0000003',
    order_id: null,
    receiver_name: 'Khách lẻ',
    receiver_phone: null,
    status: 'pending_pickup',
    cod_amount: 150000,
    note: 'Gói nhỏ, để ở quầy',
    delivered_at: null,
    created_at: new Date().toISOString(),
  },
];

const statusOf = (v: SpxStatus) => SPX_STATUSES.find((s) => s.value === v) ?? SPX_STATUSES[0];

function explain(error: { code?: string; message: string }) {
  if (error.code === '23505') return 'Mã vận đơn này đã có trong hệ thống.';
  if (error.code === '42P01' || /schema cache|does not exist/i.test(error.message))
    return 'Chưa có bảng vận đơn SPX trong Supabase. Hãy chạy file spx.sql trong SQL Editor.';
  return error.message;
}

export default function SpxPage({
  orders,
  isOwner,
  isDemo,
}: {
  orders: Order[];
  isOwner: boolean;
  isDemo: boolean;
}) {
  const [rows, setRows] = useState<Shipment[]>(isDemo ? demoRows : []);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [editing, setEditing] = useState<Shipment | 'new' | null>(null);
  const [form, setForm] = useState<Form>(emptyForm);
  const [confirmDel, setConfirmDel] = useState(false);

  const orderById = useMemo(() => new Map(orders.map((o) => [o.id, o])), [orders]);

  async function load() {
    if (!supabase) return;
    setLoading(true);
    setErr('');
    const { data, error } = await supabase
      .from('spx_shipments')
      .select('*')
      .order('created_at', { ascending: false });
    setLoading(false);
    if (error) {
      setErr(explain(error));
      return;
    }
    setRows((data || []) as Shipment[]);
  }
  useEffect(() => {
    if (!isDemo) load();
  }, [isDemo]);

  const count = (list: SpxStatus[]) => rows.filter((r) => list.includes(r.status)).length;
  const tiles: { key: Filter; label: string; sub: string; icon: ReactNode; n: number }[] = [
    { key: 'pending_pickup', label: 'Chờ lấy hàng', sub: 'SPX chưa đến lấy', icon: <Package />, n: count(['pending_pickup']) },
    { key: 'in_transit', label: 'Đang vận chuyển', sub: 'Đang trên đường giao', icon: <Truck />, n: count(['in_transit']) },
    { key: 'delivered', label: 'Đã giao', sub: 'Khách đã nhận hàng', icon: <CheckCircle2 />, n: count(['delivered']) },
    { key: 'issue', label: 'Cần xử lý', sub: 'Giao thất bại hoặc hoàn', icon: <AlertCircle />, n: count(['failed', 'returned']) },
  ];
  const toggle = (k: Filter) => setFilter((f) => (f === k ? 'all' : k));

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((r) => {
      const okFilter =
        filter === 'all' ||
        (filter === 'issue' ? r.status === 'failed' || r.status === 'returned' : r.status === filter);
      if (!okFilter) return false;
      if (!q) return true;
      const o = r.order_id ? orderById.get(r.order_id) : undefined;
      return [r.tracking_code, r.receiver_name || '', r.receiver_phone || '', r.note || '', o?.order_code || '']
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [rows, query, filter, orderById]);

  function openNew() {
    setForm(emptyForm);
    setErr('');
    setConfirmDel(false);
    setEditing('new');
  }
  function openEdit(r: Shipment) {
    setForm({
      tracking_code: r.tracking_code,
      order_id: r.order_id || '',
      receiver_name: r.receiver_name || '',
      receiver_phone: r.receiver_phone || '',
      cod_amount: r.cod_amount,
      status: r.status,
      note: r.note || '',
    });
    setErr('');
    setConfirmDel(false);
    setEditing(r);
  }
  function pickOrder(id: string) {
    const o = orderById.get(id);
    setForm((f) => ({
      ...f,
      order_id: id,
      receiver_name: f.receiver_name || o?.customer_name || '',
      receiver_phone: f.receiver_phone || o?.customer_phone || '',
      cod_amount: f.cod_amount || (o ? Math.max(0, (o.final_price ?? o.quoted_price) - o.amount_paid) : 0),
    }));
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    const cur = editing;
    if (cur === null) return;
    setErr('');
    setOk('');
    const code = form.tracking_code.replace(/\s+/g, '').toUpperCase();
    if (!code) {
      setErr('Nhập mã vận đơn SPX.');
      return;
    }
    const payload = {
      tracking_code: code,
      order_id: form.order_id || null,
      receiver_name: form.receiver_name.trim() || null,
      receiver_phone: form.receiver_phone.trim() || null,
      status: form.status,
      cod_amount: Number(form.cod_amount) || 0,
      note: form.note.trim() || null,
    };
    if (isDemo || !supabase) {
      const now = new Date().toISOString();
      if (cur === 'new') {
        setRows((rs) => [
          {
            ...payload,
            id: crypto.randomUUID(),
            created_at: now,
            delivered_at: payload.status === 'delivered' ? now : null,
          },
          ...rs,
        ]);
      } else {
        setRows((rs) =>
          rs.map((r) =>
            r.id === cur.id
              ? { ...r, ...payload, delivered_at: payload.status === 'delivered' ? (r.delivered_at ?? now) : null }
              : r,
          ),
        );
      }
      setEditing(null);
      setOk('Đã lưu trên trình duyệt (bản xem thử). Kết nối Supabase để lưu thật.');
      return;
    }
    setSaving(true);
    const res =
      cur === 'new'
        ? await supabase.from('spx_shipments').insert(payload)
        : await supabase.from('spx_shipments').update(payload).eq('id', cur.id);
    setSaving(false);
    if (res.error) {
      setErr(explain(res.error));
      return;
    }
    setEditing(null);
    setOk(cur === 'new' ? 'Đã thêm vận đơn.' : 'Đã cập nhật vận đơn.');
    load();
  }

  async function remove(r: Shipment) {
    setErr('');
    if (isDemo || !supabase) {
      setRows((rs) => rs.filter((x) => x.id !== r.id));
      setEditing(null);
      setOk('Đã xóa vận đơn.');
      return;
    }
    const { error } = await supabase.from('spx_shipments').delete().eq('id', r.id);
    if (error) {
      setErr(explain(error));
      return;
    }
    setEditing(null);
    setOk('Đã xóa vận đơn.');
    load();
  }

  const activeTile = tiles.find((t) => t.key === filter);

  return (
    <>
      <div className="stats-grid">
        {tiles.map((t) => (
          <div
            key={t.key}
            className={`spx-stat ${filter === t.key ? 'on' : ''}`}
            role="button"
            tabIndex={0}
            aria-pressed={filter === t.key}
            onClick={() => toggle(t.key)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                toggle(t.key);
              }
            }}
          >
            <Stat label={t.label} value={String(t.n)} sub={t.sub} icon={t.icon} />
          </div>
        ))}
      </div>

      {(err || ok) && editing === null && <Msg err={err} ok={ok} />}

      <section className="panel">
        <div className="panel-head table-tools">
          <div>
            <h3>Quản lý vận đơn SPX</h3>
            <p>
              {filtered.length} vận đơn{activeTile ? ` · ${activeTile.label}` : ''}
              {filter !== 'all' && (
                <button className="text-btn spx-clear" onClick={() => setFilter('all')}>
                  Bỏ lọc
                </button>
              )}
            </p>
          </div>
          <div className="search">
            <Search size={16} />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm mã vận đơn, người nhận, mã đơn…"
            />
          </div>
          <button className="icon-btn" title="Tải lại" onClick={load} disabled={loading || isDemo}>
            <RefreshCw size={17} />
          </button>
          <button className="primary" onClick={openNew}>
            <Plus size={17} /> Thêm vận đơn
          </button>
        </div>

        {!rows.length ? (
          <Empty
            icon={<Truck />}
            title="Chưa có vận đơn SPX"
            text="Thêm mã vận đơn đầu tiên để theo dõi hành trình giao hàng."
          />
        ) : !filtered.length ? (
          <Empty icon={<Search />} title="Không có vận đơn phù hợp" text="Thử đổi từ khóa hoặc bỏ bộ lọc trạng thái." />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Mã vận đơn</th>
                  <th>Đơn hàng / Người nhận</th>
                  <th>Thu hộ (COD)</th>
                  <th>Trạng thái</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((r) => {
                  const o = r.order_id ? orderById.get(r.order_id) : undefined;
                  const st = statusOf(r.status);
                  return (
                    <tr
                      key={r.id}
                      tabIndex={0}
                      style={{ cursor: 'pointer' }}
                      onClick={() => openEdit(r)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') openEdit(r);
                      }}
                    >
                      <td>
                        <div className="spx-cell">
                          <span className="spx-cell-icon">
                            <Truck />
                          </span>
                          <div>
                            <b className="spx-code">{r.tracking_code}</b>
                            <small>Tạo {new Date(r.created_at).toLocaleDateString('vi-VN')}</small>
                          </div>
                        </div>
                      </td>
                      <td>
                        {o ? <b className="order-code">{o.order_code}</b> : <span className="spx-muted">Chưa gắn đơn</span>}
                        <small>{[r.receiver_name || o?.customer_name, r.receiver_phone].filter(Boolean).join(' · ')}</small>
                      </td>
                      <td>
                        {r.cod_amount > 0 ? (
                          <b>{money(r.cod_amount)}</b>
                        ) : (
                          <span className="spx-muted">Không thu hộ</span>
                        )}
                      </td>
                      <td>
                        <span className={`spx-badge ${st.tone}`}>{st.label}</span>
                        {r.status === 'delivered' && r.delivered_at && (
                          <small>Giao ngày {new Date(r.delivered_at).toLocaleDateString('vi-VN')}</small>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {editing !== null && (
        <Modal
          title={editing === 'new' ? 'Thêm vận đơn SPX' : `Vận đơn ${editing.tracking_code}`}
          close={() => setEditing(null)}
        >
          <form className="form-grid" onSubmit={save}>
            <div className="span-2">
              <Msg err={err} ok="" />
            </div>
            <label>
              Mã vận đơn
              <input
                required
                autoFocus={editing === 'new'}
                value={form.tracking_code}
                onChange={(e) => setForm({ ...form, tracking_code: e.target.value })}
                placeholder="SPXVN…"
              />
            </label>
            <label>
              Gắn với đơn hàng
              <select value={form.order_id} onChange={(e) => pickOrder(e.target.value)}>
                <option value="">Không gắn đơn</option>
                {orders.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.order_code} · {o.customer_name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Người nhận
              <input
                value={form.receiver_name}
                onChange={(e) => setForm({ ...form, receiver_name: e.target.value })}
              />
            </label>
            <label>
              Số điện thoại
              <input
                value={form.receiver_phone}
                onChange={(e) => setForm({ ...form, receiver_phone: e.target.value })}
              />
            </label>
            <label className="span-2">
              Tiền thu hộ COD (VNĐ)
              <input
                type="number"
                min="0"
                value={form.cod_amount}
                onChange={(e) => setForm({ ...form, cod_amount: Number(e.target.value) })}
              />
            </label>
            <div className="span-2">
              <div className="spx-group-label">Trạng thái</div>
              <div className="spx-chips">
                {SPX_STATUSES.map((s) => (
                  <button
                    type="button"
                    key={s.value}
                    className={`spx-badge spx-chip ${s.tone} ${form.status === s.value ? 'on' : ''}`}
                    aria-pressed={form.status === s.value}
                    onClick={() => setForm({ ...form, status: s.value })}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>
            <label className="span-2">
              Ghi chú
              <textarea value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
            </label>
            {form.order_id && (
              <div className="span-2 form-hint">
                Khi chọn đơn hàng, tên người nhận và tiền COD được điền sẵn theo số tiền còn phải thu. Bạn có
                thể sửa lại.
              </div>
            )}
            <div className="span-2 modal-actions">
              {editing !== 'new' && isOwner && (
                <button
                  type="button"
                  className="spx-danger"
                  onClick={() => (confirmDel ? remove(editing) : setConfirmDel(true))}
                >
                  <Trash2 size={16} />
                  {confirmDel ? 'Bấm lần nữa để xóa' : 'Xóa vận đơn'}
                </button>
              )}
              <button type="button" className="secondary" onClick={() => setEditing(null)}>
                Hủy
              </button>
              <button className="primary" disabled={saving}>
                {saving ? 'Đang lưu…' : 'Lưu vận đơn'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
