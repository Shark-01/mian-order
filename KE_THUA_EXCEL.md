# Ánh xạ nghiệp vụ từ Excel cũ sang Mian.Order

Đã xem các workbook trong Library của shop, đặc biệt:
- `Bang_quan_ly_order_Taobao_bo_sung_coc_lai.xlsx`
- `MIAN_ORDER_Quan_ly_kinh_doanh_von_2tr5_gom_ship.xlsx`

Các trường Excel được đưa vào thiết kế dữ liệu:

| Excel cũ | Ý nghĩa | Mian.Order |
|---|---|---|
| Giá shop (CNY) | Giá mua từ shop Trung Quốc | `order_financials.shop_price_cny` |
| Ship TQ (CNY) | Phí nội địa Trung Quốc | `order_financials.china_shipping_cny` |
| Phí khác (CNY) | Chi phí phát sinh bằng tệ | `order_financials.other_cost_cny` |
| Tỷ giá | Tỷ giá quy đổi | `order_financials.exchange_rate` |
| Tổng giá vốn | Giá vốn thực tế | `order_financials.actual_cost_vnd` |
| Giá bán / Tổng báo khách | Giá báo khách | `orders.quoted_price` |
| Tỷ lệ cọc | 30%, 50%, 100% | `orders.deposit_rate` |
| Đã thu | Tổng thanh toán đã nhận | `orders.amount_paid`, cộng từ `order_payments` |
| Còn phải thu | Giá chốt trừ tổng đã thu | Tính từ `final_price` hoặc `quoted_price` trừ `amount_paid` |
| Mã đợt gom | Mã đợt hàng | `inbound_batches.batch_code` |
| Tổng ship đợt | Cước thực tế của cả lô | `inbound_batches.total_freight` |
| Ship phân bổ/đơn | Phần cước chia đều cho đơn | `inbound_batch_orders.allocated_freight` |
| Lãi thực tế sau phí | Lãi/lỗ sau chi phí | `order_financials.actual_profit` |

Lưu ý nghiệp vụ: số tiền khách thanh toán là dòng tiền thu, không tự động đồng nghĩa lợi nhuận. Giá báo khách và giá chốt cuối cùng được lưu riêng để giữ lịch sử điều chỉnh. Phần tiền khách trả thừa chỉ được tính vào kết quả lãi/lỗ một lần khi chốt đơn, không ghi nhận trùng như một khoản thu thứ hai.
