import { useState } from 'react';
import type { Order } from './types';
import { money } from './types';
import { Modal, Msg } from './ui';

export default function TrashModal({
  rows,
  close,
  onRestore,
}: {
  rows: Order[];
  close: () => void;
  onRestore: (id: string) => Promise<string | null>;
}) {
  const [err, setErr] = useState('');
  return (
    <Modal wide title="Thùng rác – đơn đã xóa" close={close}>
      <Msg err={err} ok="" />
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
                  <td>{money(o.final_price ?? o.quoted_price)}</td>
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
