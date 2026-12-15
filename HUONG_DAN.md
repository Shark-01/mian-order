# Mian.Order – hướng dẫn chạy trên VS Code

Đây là **bộ khung phiên bản đầu** của Mian.Order: giao diện React, đăng nhập Supabase, danh sách/tạo đơn, phân quyền dữ liệu nền và khu vực lô hàng chỉ dành cho Chủ shop. Các màn hình tài chính nâng cao, phân bổ lô vào từng đơn, báo cáo và CRM sẽ được triển khai tiếp theo từng phần sau khi em chạy được bản nền.

## 1. Cài phần mềm
1. Cài **Node.js bản LTS**: https://nodejs.org/
2. Mở VS Code.
3. Giải nén thư mục `MianOrder` vào nơi dễ tìm, ví dụ Desktop.
4. Trong VS Code chọn **File → Open Folder…** rồi chọn thư mục `MianOrder`.
5. Chọn **Terminal → New Terminal**.

## 2. Cài thư viện và chạy giao diện
Gõ lần lượt:

```bash
npm install
```

Chờ cài xong, sau đó:

```bash
npm run dev
```

Mở địa chỉ Vite hiện trong terminal, thường là `http://localhost:5173`.

Nếu chưa cấu hình Supabase, trang sẽ mở ở **chế độ xem thử**. Dữ liệu demo chỉ nằm trong trình duyệt, không phải dữ liệu thật và có thể mất khi tải lại.

## 3. Tạo Supabase
1. Vào https://supabase.com/ và tạo project mới.
2. Chọn mật khẩu database mạnh và lưu ở nơi an toàn.
3. Mở **SQL Editor → New query**.
4. Mở file `supabase/schema.sql`, copy toàn bộ nội dung, dán vào SQL Editor rồi bấm **Run**.
   (File này đã gồm đầy đủ: bảng, phân quyền, thanh toán, giá vốn, lô hàng, thùng rác. Chỉ cần chạy 1 lần.)
5. Vào **Project Settings → API** lấy `Project URL` và `anon/public key`.
6. Trong thư mục dự án, tạo file tên `.env` (cùng cấp với `package.json`) theo mẫu:

```env
VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_KEY
```

Thay bằng URL và anon key thật. **Không đưa `service_role` key vào `.env` phía trình duyệt, không gửi key đó cho nhân viên.**
7. Dừng Vite bằng `Ctrl + C`, chạy lại `npm run dev`.

## 4. Tạo tài khoản Chủ shop và nhân viên
1. Trong Supabase mở **Authentication → Users → Add user**.
2. Tạo user bằng email của Chủ shop và nhân viên, đặt mật khẩu riêng.
3. Sau khi tạo, mở **SQL Editor** và chạy câu lệnh dưới đây, thay UUID bằng User UID ở Authentication → Users:

```sql
insert into public.profiles (id, full_name, role)
values
('UUID_CHU_SHOP', 'Chủ shop', 'owner'),
('UUID_NHAN_VIEN', 'Nhân viên', 'staff')
on conflict (id) do update set role=excluded.role, full_name=excluded.full_name;
```

Tạo đúng 1 tài khoản owner. Không cho nhân viên tự đăng ký công khai. Chỉ Chủ shop được thay đổi vai trò.

## 5. Kiểm tra phân quyền
- Đăng nhập Owner: thấy mục **Lô hàng về Hà Nội**, tài chính và cài đặt.
- Đăng nhập Staff: không thấy các mục trên.
- Bảng `order_financials` có chính sách RLS riêng chỉ Owner. Giá vốn/tỷ giá/lãi không được lưu trong bảng đơn hàng mà nhân viên đọc được.
- Staff không được xóa đơn; chức năng xóa mềm/khôi phục dành cho Owner.

> Lưu ý: RLS là lớp bảo vệ chính. Không chỉ dựa vào việc ẩn nút trên giao diện.

## 6. Đưa web lên Vercel
1. Đẩy source code lên GitHub (không đưa file `.env` lên GitHub).
2. Vào https://vercel.com/ → Add New → Project → import repository.
3. Framework preset: Vite; Build command `npm run build`; Output directory `dist`.
4. Trong Project Settings → Environment Variables thêm `VITE_SUPABASE_URL` và `VITE_SUPABASE_ANON_KEY`.
5. Deploy. Sau này mỗi lần push code lên GitHub, Vercel tự build lại.

Khi đã deploy, web chạy trên Vercel; **không cần bật VS Code hay giữ máy tính mở**. Supabase giữ dữ liệu trên cloud.

## 7. Hiện trạng và phần cần làm tiếp
- [x] Giao diện nền Mian.Order, responsive, tông hồng dusty rose/kem.
- [x] Đăng nhập Supabase email/mật khẩu; phân quyền Owner/Staff bằng RLS.
- [x] Tạo đơn, giá báo khách, cọc 30% / 50% / 100%; bấm vào đơn để xem chi tiết và đổi trạng thái.
- [x] Nhiều lần thanh toán + lịch sử thanh toán (nhân viên ghi nhận, chỉ Chủ shop xóa khoản nhập nhầm).
- [x] Chủ shop nhập giá vốn (CNY × tỷ giá), giá chốt, tự tính lãi/lỗ.
- [x] Lô hàng A1, A2…: thêm/bỏ đơn, sửa cân nặng, chốt lô, chia đều cước (đơn hủy vẫn giữ phần cước).
- [x] Báo cáo tài chính cơ bản: đã thu, còn phải thu, lãi/lỗ từng đơn; xuất CSV mở được bằng Excel.
- [x] Khách hàng tổng hợp tự động từ đơn (gộp theo SĐT); thùng rác và khôi phục đơn (Owner).
- [ ] Sổ dư CNY, đổi tệ, thu chi VND, quỹ lợi nhuận, đối soát ngân hàng.
- [ ] SPX, hoàn/đổi trả chi tiết, ảnh chứng từ, nhập từ Excel cũ, khóa sổ tháng, sao lưu.

Trước khi nhập dữ liệu thật, hãy chạy thử với hai tài khoản riêng (Owner và Staff) và kiểm tra Staff không thấy giá vốn, lô hàng, tài chính.
