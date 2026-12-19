import { useState } from 'react';
import type { Order } from './types';
import { money } from './types';
import { Modal, Msg } from './ui';

export default function TrashModal({
  rows,
  close,
  onRestore,
  onPurge,
}: {
  rows: Order[];
  close: () => void;
  onRestore: (id: string) => Promise<string | null>;
  onPurge: () => Promise<{ error?: string; message?: string }>;
}) {
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');
  const [busy, setBusy] = useState(false);
  async function purge() {
    if (
      !confirm(
        `Xóa vĩnh viễn ${rows.length} đơn trong thùng rác?\nCác khoản thu và giá vốn của những đơn này cũng bị xóa và KHÔNG khôi phục được.`,
      )
    )
      return;
    setErr('');
    setOk('');
    setBusy(true);
    const r = await onPurge();
    setBusy(false);
    if (r.error) setErr(r.error);
    else setOk(r.message || 'Đã dọn sạch thùng rác.');
  }
  return (
    <Modal wide title="Thùng rác – đơn đã xóa" close={close}>
      <Msg err={err} ok={ok} />
      {rows.length > 0 && (
        <div className="modal-actions" style={{ marginBottom: 12 }}>
          <button className="secondary danger" disabled={busy} onClick={purge}>
            Dọn sạch thùng rác
          </button>
        </div>
      )}
      {rows.length === 0 ? (
        <p className="muted">Thùng rác trống.</p>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Mã đơn</th>
                <th>Khách</th>
                <th>Sản phẩm</th>
                <th>Giá</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((o) => (
                <tr key={o.id}>
                  <td>
                    <b className="order-code">{o.order_code}</b>
                  </td>
                  <td>{o.customer_name}</td>
                  <td>{o.product_name}</td>
                  <td>{money(o.quoted_price)}</td>
                  <td>
                    <button
                      className="secondary"
                      onClick={async () => {
                        const e = await onRestore(o.id);
                        if (e) setErr(e);
                      }}
                    >
                      Khôi phục
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Modal>
  );
}
