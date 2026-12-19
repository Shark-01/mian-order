import { useEffect, useMemo, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { supabase, isConfigured } from './supabase';
import type { Profile, Order, Batch } from './types';
import { money, pct } from './types';
import { Stat, Empty, Modal } from './ui';
import OrderDetail from './OrderDetail';
import BatchesPage from './BatchesPage';
import SpxPage from './SpxPage';
import { ZaloPayModal, ZaloPaySettings } from './ZaloPay';
import FinancePage from './FinancePage';
import CustomersPage from './CustomersPage';
import TrashModal from './TrashModal';
import { exportOrders } from './csv';
import {
  LayoutDashboard,
  ShoppingBag,
  Package,
  Users,
  Wallet,
  Settings,
  LogOut,
  Plus,
  Search,
  RefreshCw,
  LockKeyhole,
  CheckCircle2,
  AlertCircle,
  Menu,
  X,
  ArrowUpRight,
  Truck,
  Clock3,
  Download,
  Trash2,
  QrCode,
} from 'lucide-react';

const demoOrders: Order[] = [
  {
    id: 'demo1',
    order_code: 'MN-0001',
    created_at: new Date().toISOString(),
    customer_name: 'Nguyễn Hà',
    customer_phone: '09xx xxx 123',
    product_name: 'Áo khoác cotton',
    quantity: 2,
    source: 'Instagram',
    status: 'Đang đặt hàng',
    deposit_rate: 0.3,
    quoted_price: 300000,
    final_price: null,
    amount_paid: 90000,
    note: 'Demo giao diện',
  },
  {
    id: 'demo2',
    order_code: 'MN-0002',
    created_at: new Date().toISOString(),
    customer_name: 'Linh Chi',
    customer_phone: '08xx xxx 456',
    product_name: 'Giày trekking',
    quantity: 1,
    source: 'Shopee',
    status: 'Chờ giao hàng',
    deposit_rate: 1,
    quoted_price: 850000,
    final_price: 850000,
    amount_paid: 850000,
    note: '',
  },
];
const nav = [
  { id: 'dashboard', label: 'Tổng quan', icon: LayoutDashboard },
  { id: 'orders', label: 'Đơn hàng', icon: ShoppingBag },
  { id: 'batches', label: 'Lô hàng về Hà Nội', icon: Package, owner: true },
  { id: 'spx', label: 'Vận đơn SPX', icon: Truck },
  { id: 'customers', label: 'Khách hàng', icon: Users },
  { id: 'finance', label: 'Thu chi & công nợ', icon: Wallet, owner: true },
  { id: 'settings', label: 'Cài đặt', icon: Settings, owner: true },
];
const statuses = [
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

export default function App() {
  const [session, setSession] = useState<any>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [page, setPage] = useState('dashboard');
  const [orders, setOrders] = useState<Order[]>(demoOrders);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [showNew, setShowNew] = useState(false);
  const [showBatch, setShowBatch] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [zpId, setZpId] = useState<string | null>(null);
  const [trash, setTrash] = useState<Order[]>([]);
  const [showTrash, setShowTrash] = useState(false);
  const [form, setForm] = useState({
    customer_name: '',
    customer_phone: '',
    product_name: '',
    quantity: 1,
    source: 'Instagram',
    quoted_price: 0,
    deposit_rate: 0.3,
    note: '',
  });
  const [batchForm, setBatchForm] = useState({ total_weight_kg: 0, price_per_kg: 25000, route_fee: 20000 });
  const isDemo = !isConfigured;
  const role = profile?.role ?? 'owner';
  const isOwner = role === 'owner';
  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => subscription.unsubscribe();
  }, []);
  useEffect(() => {
    if (session?.user?.id) loadProfile(session.user.id);
    else setProfile(null);
  }, [session]);
  async function loadProfile(uid: string) {
    if (!supabase) return;
    const { data, error } = await supabase
      .from('profiles')
      .select('id,role,full_name')
      .eq('id', uid)
      .single();
    if (error) {
      setError('Không đọc được hồ sơ phân quyền. Hãy kiểm tra SQL và hồ sơ profiles.');
      return;
    }
    setProfile(data as Profile);
  }
  useEffect(() => {
    if (isDemo || !session || !profile) return;
    loadData();
  }, [session, profile]);
  async function loadData() {
    if (!supabase) return;
    setLoading(true);
    setError('');
    const { data, error } = await supabase
      .from('orders')
      .select(
        'id,order_code,created_at,customer_name,customer_phone,product_name,quantity,source,status,deposit_rate,quoted_price,final_price,amount_paid,note',
      )
      .is('deleted_at', null)
      .order('created_at', { ascending: false });
    if (error) setError(error.message);
    else setOrders((data || []) as Order[]);
    if (profile?.role === 'owner') {
      const t = await supabase
        .from('orders')
        .select('*')
        .not('deleted_at', 'is', null)
        .order('created_at', { ascending: false });
      if (!t.error) setTrash((t.data || []) as Order[]);
      const b = await supabase.from('inbound_batches').select('*').order('created_at', { ascending: false });
      if (!b.error) setBatches((b.data || []) as Batch[]);
    }
    setLoading(false);
  }
  async function login(e: FormEvent) {
    e.preventDefault();
    if (!supabase) {
      setError('Chưa cấu hình Supabase. Xem file HUONG_DAN.md để kết nối.');
      return;
    }
    setLoading(true);
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    setLoading(false);
    if (error) setError(error.message);
  }
  async function logout() {
    await supabase?.auth.signOut();
    setSession(null);
    setProfile(null);
  }
  async function createOrder(e: FormEvent) {
    e.preventDefault();
    if (!supabase) {
      const o: Order = {
        ...form,
        id: crypto.randomUUID(),
        order_code: `MN-${String(orders.length + 1).padStart(4, '0')}`,
        created_at: new Date().toISOString(),
        status: 'Chờ xác nhận',
        amount_paid: 0,
        final_price: null,
      };
      setOrders([o, ...orders]);
      setShowNew(false);
      setNotice('Đã thêm đơn demo trên trình duyệt. Kết nối Supabase để lưu thật.');
      return;
    }
    const { data, error } = await supabase.rpc('create_order', {
      p_customer_name: form.customer_name,
      p_customer_phone: form.customer_phone,
      p_product_name: form.product_name,
      p_quantity: form.quantity,
      p_source: form.source,
      p_quoted_price: form.quoted_price,
      p_deposit_rate: form.deposit_rate,
      p_note: form.note,
    });
    if (error) {
      setError(error.message);
      return;
    }
    setShowNew(false);
    setNotice('Đã tạo đơn hàng.');
    loadData();
  }
  async function createBatch(e: FormEvent) {
    e.preventDefault();
    if (!supabase) {
      setNotice('Chức năng lô hàng cần kết nối Supabase.');
      setShowBatch(false);
      return;
    }
    const { error } = await supabase.rpc('create_inbound_batch', {
      p_total_weight_kg: batchForm.total_weight_kg,
      p_price_per_kg: batchForm.price_per_kg,
      p_route_fee: batchForm.route_fee,
    });
    if (error) setError(error.message);
    else {
      setNotice('Đã tạo lô hàng mới.');
      setShowBatch(false);
      loadData();
    }
  }
  function patchLocal(id: string, p: Partial<Order>) {
    setOrders((os) => os.map((o) => (o.id === id ? { ...o, ...p } : o)));
  }
  async function restoreOrder(id: string): Promise<string | null> {
    if (!supabase) return 'Cần kết nối Supabase.';
    const { error } = await supabase.rpc('owner_restore_order', { p_order_id: id });
    if (error) return error.message;
    setNotice('Đã khôi phục đơn hàng.');
    loadData();
    return null;
  }
  async function purgeTrash(): Promise<{ error?: string; message?: string }> {
    if (!supabase) return { error: 'Cần kết nối Supabase.' };
    const { data, error } = await supabase.rpc('owner_purge_trash');
    if (error) return { error: error.message };
    const r = (data || {}) as { deleted?: number; skipped?: number };
    await loadData();
    return {
      message:
        `Đã xóa vĩnh viễn ${r.deleted ?? 0} đơn.` +
        (r.skipped ? ` ${r.skipped} đơn đang nằm trong lô hàng nên được giữ lại.` : ''),
    };
  }
  const selectedOrder = orders.find((o) => o.id === selectedId) || null;
  const zpOrder = orders.find((o) => o.id === zpId) || null;
  const filtered = useMemo(
    () =>
      orders.filter((o) =>
        [o.order_code, o.customer_name, o.product_name, o.customer_phone || '']
          .join(' ')
          .toLowerCase()
          .includes(query.toLowerCase()),
      ),
    [orders, query],
  );
  const totalQuoted = orders.reduce((s, o) => s + Number(o.quoted_price || 0), 0);
  const totalPaid = orders.reduce((s, o) => s + Number(o.amount_paid || 0), 0);
  const outstanding = orders.reduce(
    (s, o) => s + Math.max(0, Number(o.quoted_price || 0) - Number(o.amount_paid || 0)),
    0,
  );
  if (!isDemo && !session)
    return (
      <div className="auth-shell">
        <div className="auth-card">
          <img className="auth-logo" src="/mian-logo.png" alt="Mian.Order" />
          <div className="eyebrow">MIAN.ORDER</div>
          <h1>Chào mừng trở lại</h1>
          <p>Đăng nhập để quản lý đơn hàng của shop.</p>
          <form onSubmit={login}>
            <label>
              Email
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                placeholder="email@example.com"
              />
            </label>
            <label>
              Mật khẩu
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                placeholder="Mật khẩu"
              />
            </label>
            <button className="primary full" disabled={loading}>
              {loading ? 'Đang đăng nhập…' : 'Đăng nhập'}
            </button>
          </form>
          {error && <div className="error">{error}</div>}
          <small>
            Chưa có tài khoản? Chủ shop cần tạo tài khoản trong Supabase Auth và cấp vai trò theo hướng dẫn.
          </small>
        </div>
      </div>
    );
  if (!isDemo && session && !profile) return <div className="loading">Đang tải tài khoản…</div>;
  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileOpen ? 'open' : ''}`}>
        <div className="brand">
          <img className="sidebar-logo" src="/mian-logo.png" alt="Mian.Order" />
          <div>
            <b>
              Mian<span>.Order</span>
            </b>
            <small>SHOP MANAGEMENT</small>
          </div>
          <button className="icon-btn mobile-close" onClick={() => setMobileOpen(false)}>
            <X />
          </button>
        </div>
        <div className="workspace">
          <span className="avatar">M</span>
          <div>
            <b>Mian Order Shop</b>
            <small>{isDemo ? 'Bản xem thử' : isOwner ? 'Chủ shop' : 'Nhân viên'}</small>
          </div>
        </div>
        <nav>
          {nav
            .filter((n) => !n.owner || isOwner)
            .map((n) => (
              <button
                key={n.id}
                className={page === n.id ? 'active' : ''}
                onClick={() => {
                  setPage(n.id);
                  setMobileOpen(false);
                }}
              >
                <n.icon size={18} />
                <span>{n.label}</span>
                {n.id === 'orders' && <em>{orders.length}</em>}
              </button>
            ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="secure-note">
            <LockKeyhole size={16} />
            <span>Dữ liệu tài chính được bảo vệ theo quyền tài khoản.</span>
          </div>
          <button
            className="logout"
            onClick={isDemo ? () => setNotice('Bản demo chưa có đăng nhập.') : logout}
          >
            <LogOut size={17} />
            Đăng xuất
          </button>
        </div>
      </aside>
      <main className="main">
        <header className="topbar">
          <button className="icon-btn menu-btn" onClick={() => setMobileOpen(true)}>
            <Menu />
          </button>
          <div className="crumb">
            Cửa hàng <span>/</span> {nav.find((n) => n.id === page)?.label || 'Tổng quan'}
          </div>
          <div className="top-actions">
            <span className="live-dot"></span>
            <small>{isDemo ? 'Chế độ xem thử' : 'Đã kết nối'}</small>
            <div className="avatar top-avatar">{isOwner ? 'A' : 'NV'}</div>
            <button
              className="icon-btn"
              title="Đăng xuất"
              aria-label="Đăng xuất"
              onClick={isDemo ? () => setNotice('Bản demo chưa có đăng nhập.') : logout}
            >
              <LogOut size={18} />
            </button>
          </div>
        </header>
        <div className="content">
          <div className="page-heading">
            <div>
              <div className="eyebrow">
                {new Date().toLocaleDateString('vi-VN', { weekday: 'long' }).toUpperCase()} · QUẢN LÝ KINH
                DOANH
              </div>
              <h1>{page === 'dashboard' ? 'Tổng quan' : nav.find((n) => n.id === page)?.label}</h1>
              <p>
                {page === 'dashboard'
                  ? 'Theo dõi hoạt động kinh doanh của Mian.Order.'
                  : page === 'spx'
                    ? 'Theo dõi vận đơn Shopee Express của các đơn giao khách.'
                    : 'Quản lý và theo dõi thông tin cửa hàng.'}
              </p>
            </div>
            {page === 'orders' && (
              <button className="primary" onClick={() => setShowNew(true)}>
                <Plus size={17} /> Tạo đơn hàng
              </button>
            )}
            {page === 'batches' && isOwner && (
              <button className="primary" onClick={() => setShowBatch(true)}>
                <Plus size={17} /> Tạo lô mới
              </button>
            )}
          </div>
          {error && (
            <div className="alert error">
              <AlertCircle size={17} />
              {error}
              <button onClick={() => setError('')}>Đóng</button>
            </div>
          )}
          {notice && (
            <div className="alert success">
              <CheckCircle2 size={17} />
              {notice}
              <button onClick={() => setNotice('')}>Đóng</button>
            </div>
          )}
          {page === 'dashboard' && (
            <>
              <div className="stats-grid">
                <Stat
                  label="Tổng số đơn"
                  value={String(orders.length)}
                  sub="Tất cả đơn đang theo dõi"
                  icon={<ShoppingBag />}
                />
                <Stat
                  label="Tổng giá trị báo khách"
                  value={money(totalQuoted)}
                  sub="Theo giá báo khách"
                  icon={<ArrowUpRight />}
                />
                <Stat
                  label="Khách đã thanh toán"
                  value={money(totalPaid)}
                  sub="Tổng các khoản đã thu"
                  icon={<Wallet />}
                />
                <Stat
                  label="Còn phải thu"
                  value={money(outstanding)}
                  sub="Theo giá báo khách"
                  icon={<Clock3 />}
                />
              </div>
              <div className="dashboard-grid">
                <section className="panel">
                  <div className="panel-head">
                    <div>
                      <h3>Đơn hàng gần đây</h3>
                      <p>Các đơn mới nhất trong hệ thống</p>
                    </div>
                    <button className="text-btn" onClick={() => setPage('orders')}>
                      Xem tất cả
                    </button>
                  </div>
                  <OrdersTable rows={orders.slice(0, 5)} compact onOpen={(o) => setSelectedId(o.id)} />
                </section>
                <section className="panel side-panel">
                  <div className="panel-head">
                    <div>
                      <h3>Việc cần chú ý</h3>
                      <p>Những thông tin cần kiểm tra</p>
                    </div>
                    <span className="soft-pill">Hôm nay</span>
                  </div>
                  <div className="todo">
                    <span className="todo-icon amber">
                      <Clock3 />
                    </span>
                    <div>
                      <b>Đối chiếu công nợ</b>
                      <small>{money(outstanding)} đang chờ thu theo dữ liệu đơn</small>
                    </div>
                  </div>
                  <div className="todo">
                    <span className="todo-icon pink">
                      <Package />
                    </span>
                    <div>
                      <b>Lô hàng về Hà Nội</b>
                      <small>
                        {isOwner
                          ? `${batches.length} lô hàng đã ghi nhận`
                          : 'Mục quản lý lô hàng chỉ dành cho Chủ shop'}
                      </small>
                    </div>
                  </div>
                  <div className="todo">
                    <span className="todo-icon green">
                      <Truck />
                    </span>
                    <div>
                      <b>Theo dõi giao hàng</b>
                      <small>Kiểm tra các đơn đang chờ giao</small>
                    </div>
                  </div>
                </section>
              </div>
            </>
          )}
          {page === 'orders' && (
            <section className="panel">
              <div className="panel-head table-tools">
                <div>
                  <h3>Danh sách đơn hàng</h3>
                  <p>{filtered.length} đơn hàng</p>
                </div>
                <div className="search">
                  <Search size={16} />
                  <input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Tìm mã đơn, khách, sản phẩm…"
                  />
                </div>
                <button className="icon-btn" title="Tải lại" onClick={loadData}>
                  <RefreshCw size={17} />
                </button>
                <button
                  className="icon-btn"
                  title="Xuất CSV (mở được bằng Excel)"
                  onClick={() => exportOrders(filtered)}
                >
                  <Download size={17} />
                </button>
                {isOwner && !isDemo && (
                  <button className="icon-btn" title="Thùng rác" onClick={() => setShowTrash(true)}>
                    <Trash2 size={17} />
                    {trash.length > 0 && <sup>{trash.length}</sup>}
                  </button>
                )}
              </div>
              <OrdersTable rows={filtered} onOpen={(o) => setSelectedId(o.id)} onZalo={(o) => setZpId(o.id)} />
            </section>
          )}
          {page === 'batches' && isOwner && (
            <BatchesPage batches={batches} orders={orders} reload={loadData} />
          )}
          {page === 'spx' && <SpxPage orders={orders} isOwner={isOwner} isDemo={isDemo} />}
          {page === 'customers' && <CustomersPage orders={orders} />}
          {page === 'finance' && isOwner && <FinancePage orders={orders} isDemo={isDemo} />}
          {page === 'settings' && isOwner && (
            <section className="panel settings-panel">
              <h3>Cài đặt Mian.Order</h3>
              <div className="setting-row">
                <div>
                  <b>Công thức giá bán</b>
                  <small>Chủ shop cấu hình công thức và mức lãi mặc định.</small>
                </div>
                <span className="soft-pill">Chờ cấu hình</span>
              </div>
              <div className="setting-row">
                <div>
                  <b>Phân quyền nhân viên</b>
                  <small>Nhân viên không được xem giá vốn, tỷ giá, lợi nhuận và báo cáo tài chính.</small>
                </div>
                <span className="soft-pill">Owner kiểm soát</span>
              </div>
              <div className="setting-row">
                <div>
                  <b>Định dạng mã lô</b>
                  <small>A1, A2, A3… tăng liên tục, không đặt lại theo tháng.</small>
                </div>
                <span className="soft-pill">Đã thống nhất</span>
              </div>
              <ZaloPaySettings isDemo={isDemo} />
            </section>
          )}
        </div>
      </main>
      {showNew && (
        <Modal title="Tạo đơn hàng mới" close={() => setShowNew(false)}>
          <form className="form-grid" onSubmit={createOrder}>
            <label>
              Tên khách hàng
              <input
                required
                value={form.customer_name}
                onChange={(e) => setForm({ ...form, customer_name: e.target.value })}
              />
            </label>
            <label>
              Số điện thoại
              <input
                value={form.customer_phone}
                onChange={(e) => setForm({ ...form, customer_phone: e.target.value })}
              />
            </label>
            <label className="span-2">
              Tên sản phẩm
              <input
                required
                value={form.product_name}
                onChange={(e) => setForm({ ...form, product_name: e.target.value })}
              />
            </label>
            <label>
              Số lượng
              <input
                type="number"
                min="1"
                value={form.quantity}
                onChange={(e) => setForm({ ...form, quantity: Number(e.target.value) })}
              />
            </label>
            <label>
              Nguồn đơn
              <select value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })}>
                <option>Instagram</option>
                <option>Shopee</option>
                <option>Facebook</option>
                <option>Khác</option>
              </select>
            </label>
            <label>
              Giá báo khách (VNĐ)
              <input
                type="number"
                min="0"
                value={form.quoted_price}
                onChange={(e) => setForm({ ...form, quoted_price: Number(e.target.value) })}
              />
            </label>
            <label>
              Tỷ lệ cọc
              <select
                value={form.deposit_rate}
                onChange={(e) => setForm({ ...form, deposit_rate: Number(e.target.value) })}
              >
                <option value={0.3}>30%</option>
                <option value={0.5}>50%</option>
                <option value={1}>100% – Thanh toán đủ</option>
              </select>
            </label>
            <label className="span-2">
              Ghi chú
              <textarea value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
            </label>
            <div className="span-2 form-hint">
              Tiền cọc dự kiến: <b>{money(form.quoted_price * form.deposit_rate)}</b>. Khi khách thanh toán,
              ghi nhận từng lần thu để tự cộng dồn.
            </div>
            <div className="span-2 modal-actions">
              <button type="button" className="secondary" onClick={() => setShowNew(false)}>
                Hủy
              </button>
              <button className="primary">Lưu đơn hàng</button>
            </div>
          </form>
        </Modal>
      )}
      {showBatch && (
        <Modal title="Tạo lô hàng về Hà Nội" close={() => setShowBatch(false)}>
          <form className="form-grid" onSubmit={createBatch}>
            <label>
              Tổng cân nặng (kg)
              <input
                required
                type="number"
                min="0.01"
                step="0.01"
                value={batchForm.total_weight_kg || ''}
                onChange={(e) => setBatchForm({ ...batchForm, total_weight_kg: Number(e.target.value) })}
              />
            </label>
            <label>
              Giá kho / kg (VNĐ)
              <input
                type="number"
                value={batchForm.price_per_kg}
                onChange={(e) => setBatchForm({ ...batchForm, price_per_kg: Number(e.target.value) })}
              />
            </label>
            <label className="span-2">
              Phí Lào Cai – Hà Nội / lô (VNĐ)
              <input
                type="number"
                value={batchForm.route_fee}
                onChange={(e) => setBatchForm({ ...batchForm, route_fee: Number(e.target.value) })}
              />
            </label>
            <div className="span-2 batch-preview">
              Tổng cước dự kiến{' '}
              <b>{money(batchForm.total_weight_kg * batchForm.price_per_kg + batchForm.route_fee)}</b>
              <small>
                Phí được chia đều theo số đơn trong lô khi chốt lô. Đơn hủy vẫn giữ nguyên phần cước đã phân
                bổ.
              </small>
            </div>
            <div className="span-2 modal-actions">
              <button type="button" className="secondary" onClick={() => setShowBatch(false)}>
                Hủy
              </button>
              <button className="primary">Tạo lô</button>
            </div>
          </form>
        </Modal>
      )}
      {selectedOrder && (
        <OrderDetail
          order={selectedOrder}
          isOwner={isOwner}
          isDemo={isDemo}
          close={() => setSelectedId(null)}
          reload={loadData}
          patchLocal={patchLocal}
        />
      )}
      {zpOrder && (
        <ZaloPayModal order={zpOrder} isDemo={isDemo} close={() => setZpId(null)} onDone={loadData} />
      )}
      {showTrash && (
        <TrashModal rows={trash} close={() => setShowTrash(false)} onRestore={restoreOrder} onPurge={purgeTrash} />
      )}
    </div>
  );
}
function OrdersTable({
  rows,
  compact = false,
  onOpen,
  onZalo,
}: {
  rows: Order[];
  compact?: boolean;
  onOpen?: (o: Order) => void;
  onZalo?: (o: Order) => void;
}) {
  if (!rows.length)
    return (
      <Empty
        icon={<ShoppingBag />}
        title="Chưa có đơn hàng"
        text="Tạo đơn hàng đầu tiên để bắt đầu theo dõi."
      />
    );
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Mã đơn</th>
            <th>Khách hàng</th>
            <th>Sản phẩm</th>
            <th>Giá báo khách</th>
            <th>Đã thu</th>
            <th>Còn phải thu</th>
            <th>Trạng thái</th>
            {onZalo && <th>Thanh toán</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((o) => {
            const due = Math.max(0, o.quoted_price - o.amount_paid);
            return (
              <tr key={o.id} onClick={() => onOpen?.(o)} style={{ cursor: onOpen ? 'pointer' : undefined }}>
                <td>
                  <b className="order-code">{o.order_code}</b>
                  <small>{new Date(o.created_at).toLocaleDateString('vi-VN')}</small>
                </td>
                <td>
                  <b>{o.customer_name}</b>
                  <small>{o.customer_phone}</small>
                </td>
                <td>
                  {o.product_name}
                  <small>
                    SL: {o.quantity} · {o.source}
                  </small>
                </td>
                <td>{money(o.quoted_price)}</td>
                <td>
                  {money(o.amount_paid)}
                  <small>
                    {o.quoted_price > 0 ? pct(Math.min(1, o.amount_paid / o.quoted_price)) + ' đã thu' : ''}
                  </small>
                </td>
                <td>
                  <b className={due ? 'due' : 'paid'}>{money(due)}</b>
                </td>
                <td>
                  <span className="status-pill">{o.status}</span>
                </td>
                {onZalo && (
                  <td>
                    {due > 0 && o.status !== 'Đã hủy' ? (
                      <button
                        className="zp-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          onZalo(o);
                        }}
                      >
                        <QrCode /> ZaloPay
                      </button>
                    ) : null}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
