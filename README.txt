CAMERA CHIẾU BẢNG — thư mục dự án
==================================

■ DÙNG HẰNG NGÀY
  index.html     — Ứng dụng chính. Mở bằng trình duyệt (Safari) QUA HTTPS mới dùng được camera.
  huongdan.html  — Hướng dẫn sử dụng đầy đủ (mở bằng trình duyệt).
  marker-in.pdf  — 6 marker để in dán lên bảng. In 100% (tắt "vừa trang"), giữ viền trắng.
                   → Chỉ cần khi dùng chế độ "Theo marker" hoặc "Tự căn góc".
                   → KHÔNG bắt buộc: có thể "Căn thủ công" trên màn hình, không dán gì cả.

■ KỸ THUẬT (bỏ qua nếu chỉ dùng app)
  CLAUDE.md      — Mô tả kỹ thuật của dự án.
  nguon/         — Mã nguồn tách rời + công cụ ráp:
     app.js      — Phần code ứng dụng (muốn sửa tính năng thì sửa ở đây).
     cv.js, aruco.js, aruco.trim.js — thư viện nhận marker (js-aruco2).
     build.js    — Ráp 3 script thành index.html.   Chạy:  node nguon/build.js
     genpdf.js   — Tạo lại marker-in.pdf.            Chạy:  node nguon/genpdf.js
     trim.js     — Sinh aruco.trim.js từ aruco.js.
     index.v1-backup.html — bản đầu tiên (lưu phòng khi cần quay lại).

■ CHẠY THỬ TRÊN MÁY TÍNH
  Mở thư mục này trong Terminal rồi chạy:
     python -m http.server 8000
  Sau đó mở trình duyệt:  http://localhost:8000/index.html

■ DÙNG TRÊN iPHONE / iPAD
  Đưa cả thư mục lên một nơi chạy HTTPS (ví dụ GitHub Pages) rồi mở index.html.
  (Safari chỉ cho phép dùng camera khi trang là HTTPS hoặc localhost.)
