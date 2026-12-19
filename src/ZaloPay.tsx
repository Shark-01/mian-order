import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { Copy, Share2, QrCode, Upload, CheckCircle2, AlertCircle } from 'lucide-react';
import { supabase } from './supabase';
import type { Order } from './types';
import { money } from './types';
import { Modal, Msg } from './ui';
import './zalopay.css';

type ZpSettings = { zalopay_enabled: boolean; zalopay_qr_path: string | null };

function explain(message: string) {
  if (/does not exist|schema cache/i.test(message))
    return 'Chưa tạo phần ZaloPay trong Supabase. Hãy chạy file zalopay.sql trong SQL Editor.';
  return message;
}

async function loadSettings(): Promise<{ data: ZpSettings | null; error: string }> {
  if (!supabase) return { data: null, error: '' };
  const { data, error } = await supabase
    .from('shop_payment_settings')
    .select('zalopay_enabled,zalopay_qr_path')
    .eq('id', 1)
    .maybeSingle();
  if (error) return { data: null, error: explain(error.message) };
  return { data: (data as ZpSettings | null) ?? null, error: '' };
}

async function signedUrl(path: string): Promise<string> {
  if (!supabase) return '';
  const { data } = await supabase.storage.from('payment-qr').createSignedUrl(path, 3600);
  return data?.signedUrl || '';
}

/* ------------------------------------------------------------------ */
/* Cửa sổ thanh toán ZaloPay (Chủ shop và Nhân viên cùng dùng được)    */
/* ------------------------------------------------------------------ */
export function ZaloPayModal({
  order,
  isDemo,
  close,
  onDone,
}: {
  order: Order;
  isDemo: boolean;
  close: () => void;
  onDone: () => void;
}) {
  const total = order.quoted_price;
  const due = Math.max(0, total - order.amount_paid);
  const [cfg, setCfg] = useState<ZpSettings | null>(null);
  const [qrUrl, setQrUrl] = useState('');
  const [loading, setLoading] = useState(!isDemo);
  const [err, setErr] = useState('');
  const [amount, setAmount] = useState<number>(due);
  const [note, setNote] = useState('');
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [paidAmount, setPaidAmount] = useState<number | null>(null);
  const [hint, setHint] = useState('');
  // Mã xác nhận duy nhất cho lần mở cửa sổ này: gửi lại nhiều lần vẫn chỉ ghi một khoản.
  const requestId = useRef(crypto.randomUUID());

  useEffect(() => {
    if (isDemo) return;
    let alive = true;
    (async () => {
      const r = await loadSettings();
      if (!alive) return;
      if (r.error) {
        setErr(r.error);
        setLoading(false);
        return;
      }
      setCfg(r.data);
      if (r.data?.zalopay_qr_path) {
        const url = await signedUrl(r.data.zalopay_qr_path);
        if (!alive) return;
        setQrUrl(url);
      }
      setLoading(false);
    })();
    return () => {
      alive = false;
    };
  }, [isDemo]);

  function flash(text: string) {
    setHint(text);
    window.setTimeout(() => setHint(''), 2500);
  }
  async function copy(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      flash(`Đã sao chép ${label}`);
    } catch {
      flash('Không sao chép được, bạn hãy chép thủ công.');
    }
  }
  async function shareQr() {
    if (!qrUrl) return;
    const text = `Mian.Order – đơn ${order.order_code}: vui lòng thanh toán ${money(due)} qua ZaloPay, ghi nội dung chuyển khoản là mã đơn ${order.order_code}.`;
    try {
      const blob = await (await fetch(qrUrl)).blob();
      const file = new File([blob], `zalopay-${order.order_code}.png`, { type: blob.type || 'image/png' });
      const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
      if (nav.canShare && nav.canShare({ files: [file] })) {
        await navigator.share({ files: [file], text });
        return;
      }
    } catch (e) {
      if ((e as DOMException)?.name === 'AbortError') return;
    }
    window.open(qrUrl, '_blank', 'noopener');
    flash('Máy này chưa hỗ trợ chia sẻ trực tiếp, đã mở ảnh QR để bạn lưu hoặc gửi.');
  }

  async function confirmPaid() {
    if (!supabase || isDemo) return;
    setErr('');
    const amt = Math.round(Number(amount));
    if (!amt || amt <= 0) {
      setErr('Nhập số tiền thực nhận lớn hơn 0.');
      return;
    }
    if (amt > due && !note.trim()) {
      setErr('Số tiền nhiều hơn số còn phải thu. Hãy ghi chú lý do (ví dụ: khách chuyển dư, trả trước cho đơn sau).');
      return;
    }
    setBusy(true);
    const { error } = await supabase.rpc('confirm_zalopay_payment', {
      p_request_id: requestId.current,
      p_order_id: order.id,
      p_amount: amt,
      p_note: note.trim() || null,
    });
    setBusy(false);
    if (error) {
      setErr(explain(error.message));
      return;
    }
    setPaidAmount(amt);
    onDone();
  }

  const title = `Thanh toán ZaloPay · ${order.order_code}`;

  let body;
  if (paidAmount !== null) {
    body = (
      <div className="zp-done">
        <CheckCircle2 />
        <b>Đã ghi nhận {money(paidAmount)}</b>
        <p>
          Khoản thu ZaloPay đã vào lịch sử thanh toán của đơn {order.order_code}. Công nợ được tính lại tự động.
        </p>
        <button className="primary" onClick={close}>
          Đóng
        </button>
      </div>
    );
  } else if (isDemo) {
    body = (
      <div className="zp-block">
        <AlertCircle />
        <b>Bản xem thử</b>
        <span>Kết nối Supabase để dùng thanh toán ZaloPay thật.</span>
      </div>
    );
  } else if (loading) {
    body = <div className="zp-block">Đang tải…</div>;
  } else if (!cfg) {
    body = (
      <div className="zp-block">
        <AlertCircle />
        <b>Chưa thiết lập ZaloPay</b>
        <span>{err || 'Chủ shop cần chạy file zalopay.sql và thiết lập trong Cài đặt.'}</span>
      </div>
    );
  } else if (!cfg.zalopay_enabled) {
    body = (
      <div className="zp-block">
        <AlertCircle />
        <b>ZaloPay đang tắt</b>
        <span>Chủ shop bật phương thức này trong Cài đặt → Thanh toán ZaloPay.</span>
      </div>
    );
  } else if (order.status === 'Đã hủy') {
    body = (
      <div className="zp-block">
        <AlertCircle />
        <b>Đơn đã hủy</b>
        <span>Không ghi nhận thanh toán cho đơn đã hủy.</span>
      </div>
    );
  } else if (due <= 0) {
    body = (
      <div className="zp-block">
        <CheckCircle2 />
        <b>Đơn này đã thu đủ</b>
        <span>Không còn số tiền cần thanh toán.</span>
      </div>
    );
  } else {
    body = (
      <div className="zp">
        <div className="zp-summary">
          <div>
            <small>Tổng tiền đơn</small>
            <b>{money(total)}</b>
          </div>
          <div>
            <small>Đã thanh toán</small>
            <b className="zp-paid">{money(order.amount_paid)}</b>
          </div>
          <div>
            <small>Còn phải thu</small>
            <b className="zp-due">{money(due)}</b>
          </div>
        </div>
        <div className="zp-body">
          <div className="zp-qr">
            {qrUrl ? (
              <img src={qrUrl} alt="Mã QR ZaloPay" />
            ) : (
              <div className="zp-qr-empty">
                <QrCode />
              </div>
            )}
            {!qrUrl && <small>Chưa có ảnh QR. Chủ shop tải QR trong Cài đặt.</small>}
            <div className="zp-qr-actions">
              <button className="zp-pill" disabled={!qrUrl} onClick={shareQr}>
                <Share2 /> Chia sẻ QR
              </button>
            </div>
          </div>
          <div className="zp-side">
            <div className="zp-amount">
              <small>Số tiền khách cần thanh toán · {order.customer_name}</small>
              <strong>{money(due)}</strong>
              <div className="zp-chips">
                <button className="zp-pill" onClick={() => copy(String(due), 'số tiền')}>
                  <Copy /> Sao chép số tiền
                </button>
                <button className="zp-pill" onClick={() => copy(order.order_code, 'mã đơn')}>
                  <Copy /> Sao chép mã đơn
                </button>
              </div>
            </div>
            <ol className="zp-steps">
              <li>Mở app ZaloPay, đặt số tiền trên QR hoặc báo khách nhập đúng số tiền ở trên.</li>
              <li>Nhờ khách ghi nội dung là mã đơn {order.order_code} để dễ đối chiếu.</li>
              <li>Khi tiền về, mở app ZaloPay kiểm tra giao dịch rồi bấm xác nhận bên dưới.</li>
            </ol>
            <div className="zp-confirm">
              <Msg err={err} ok="" />
              <label>
                Số tiền thực nhận (VNĐ)
                <input
                  type="number"
                  min="1"
                  value={amount}
                  onChange={(e) => setAmount(Number(e.target.value))}
                />
              </label>
              {amount > due && (
                <div className="zp-note warn">
                  Nhiều hơn số còn phải thu {money(amount - due)}. Hãy ghi chú lý do bên dưới.
                </div>
              )}
              {amount > 0 && amount < due && (
                <div className="zp-note info">
                  Khách chuyển thiếu. Sau khi ghi nhận, đơn còn nợ {money(due - amount)}.
                </div>
              )}
              <label>
                Ghi chú {amount > due ? '(bắt buộc)' : '(không bắt buộc)'}
                <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ví dụ: khách chuyển lần 2" />
              </label>
              <label className="zp-check">
                <input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} />
                <span>Tôi đã kiểm tra giao dịch trong app ZaloPay và tiền đã về.</span>
              </label>
              <button className="primary" disabled={busy || !checked} onClick={confirmPaid}>
                {busy ? 'Đang ghi nhận…' : 'Xác nhận đã nhận tiền'}
              </button>
              <div className="zp-hint">{hint}</div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <Modal title={title} close={close} wide>
      {body}
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Mục cài đặt ZaloPay (chỉ hiện trong trang Cài đặt của Chủ shop)     */
/* ------------------------------------------------------------------ */
export function ZaloPaySettings({ isDemo }: { isDemo: boolean }) {
  const [cfg, setCfg] = useState<ZpSettings | null>(null);
  const [qrUrl, setQrUrl] = useState('');
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  async function reload() {
    if (isDemo) return;
    const r = await loadSettings();
    if (r.error) {
      setErr(r.error);
      return;
    }
    setCfg(r.data);
    setQrUrl(r.data?.zalopay_qr_path ? await signedUrl(r.data.zalopay_qr_path) : '');
  }
  useEffect(() => {
    reload();
  }, [isDemo]);

  async function toggle(on: boolean) {
    if (!supabase) return;
    setErr('');
    setOk('');
    setBusy(true);
    const { data, error } = await supabase
      .from('shop_payment_settings')
      .update({ zalopay_enabled: on })
      .eq('id', 1)
      .select('id');
    setBusy(false);
    if (error) {
      setErr(explain(error.message));
      return;
    }
    if (!data || !data.length) {
      setErr('Không lưu được cài đặt. Hãy chắc chắn đã chạy file zalopay.sql và đăng nhập bằng tài khoản Chủ shop.');
      return;
    }
    setOk(on ? 'Đã bật thanh toán ZaloPay.' : 'Đã tắt thanh toán ZaloPay.');
    reload();
  }

  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !supabase) return;
    setErr('');
    setOk('');
    if (!/^image\/(png|jpe?g|webp)$/.test(file.type)) {
      setErr('Chỉ nhận ảnh PNG, JPG hoặc WEBP.');
      return;
    }
    if (file.size > 3 * 1024 * 1024) {
      setErr('Ảnh quá lớn, tối đa 3 MB.');
      return;
    }
    setBusy(true);
    const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
    const path = `zalopay/qr-${Date.now()}.${ext}`;
    const up = await supabase.storage.from('payment-qr').upload(path, file, { contentType: file.type });
    if (up.error) {
      setBusy(false);
      setErr(explain(up.error.message));
      return;
    }
    const upd = await supabase
      .from('shop_payment_settings')
      .update({ zalopay_qr_path: path })
      .eq('id', 1)
      .select('id');
    if (upd.error || !upd.data || !upd.data.length) {
      await supabase.storage.from('payment-qr').remove([path]);
      setBusy(false);
      setErr(upd.error ? explain(upd.error.message) : 'Không lưu được ảnh QR. Hãy chạy file zalopay.sql trước.');
      return;
    }
    const old = cfg?.zalopay_qr_path;
    if (old && old !== path) await supabase.storage.from('payment-qr').remove([old]);
    setBusy(false);
    setOk('Đã lưu ảnh QR ZaloPay.');
    reload();
  }

  return (
    <>
      <div className="setting-row">
        <div>
          <b>Thanh toán ZaloPay</b>
          <small>
            Dùng QR ZaloPay cá nhân. Web không tự xác minh giao dịch: người xác nhận phải kiểm tra trong app ZaloPay.
          </small>
        </div>
        <label className="zp-switch" title="Bật/tắt ZaloPay">
          <input
            type="checkbox"
            checked={!!cfg?.zalopay_enabled}
            disabled={isDemo || busy || !cfg}
            onChange={(e) => toggle(e.target.checked)}
          />
          <span />
        </label>
      </div>
      <div className="zp-set-qr">
        {qrUrl ? (
          <img src={qrUrl} alt="QR ZaloPay hiện tại" />
        ) : (
          <div className="zp-set-empty">
            <QrCode />
          </div>
        )}
        <div className="zp-set-info">
          <b>Mã QR nhận tiền</b>
          <small>
            {isDemo
              ? 'Bản xem thử: kết nối Supabase để tải QR.'
              : qrUrl
                ? 'Đang dùng ảnh QR này. Chọn ảnh khác để thay.'
                : 'Chưa có ảnh QR. Tải ảnh QR ZaloPay của bạn lên (PNG, JPG, WEBP, tối đa 3 MB).'}
          </small>
          <input
            ref={fileRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            hidden
            onChange={onFile}
          />
          <button
            type="button"
            className="secondary"
            disabled={isDemo || busy}
            onClick={() => fileRef.current?.click()}
          >
            <Upload size={16} /> {qrUrl ? 'Thay ảnh QR' : 'Tải ảnh QR'}
          </button>
        </div>
      </div>
      <Msg err={err} ok={ok} />
    </>
  );
}
