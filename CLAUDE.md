# Camera chiếu bảng (teaching-cam)

## Mục đích
Web app một file (`index.html`) chạy trên Safari iPhone. Dùng camera sau quay bảng lớn, chỉ hiển thị vùng người dạy muốn (đã nắn thẳng góc nhìn) toàn màn hình. iPhone phản chiếu màn hình (AirPlay) lên TV. Mục tiêu: người dạy ít phải đụng vào điện thoại hay bảng.

Người dùng là dân IT, dạy học. Giao tiếp và giao diện bằng tiếng Việt.

## Cấu trúc file
`index.html` gồm 3 thẻ `<script>`:
1. `cv.js` của js-aruco2 (BSD/OpenCV license, giữ nguyên header)
2. `aruco.js` của js-aruco2 (MIT), đã cắt từ điển lớn, chỉ giữ `ARUCO_4X4_14` = 14 mã đầu của `DICT_4X4_1000` của OpenCV (ID 0..13). Tạo global `AR`, `CV`.
3. Code ứng dụng (IIFE, strict). Đây là phần cần sửa.

Không có bước build, không phụ thuộc mạng. Sửa trực tiếp thẻ script thứ 3.

## Mô hình tọa độ (quan trọng)
- **Tọa độ video chuẩn hóa**: (x,y) trong 0..1, y hướng xuống, theo khung hình camera.
- **Tọa độ bảng (u,v)**: 0..1, (0,0) là góc trái-trên bảng. Bảng thật có tỉ lệ rộng/cao `S.boardAspect`; đơn vị thực: rộng = boardAspect, cao = 1.
- `boardH()` = ma trận homography 3x3 (hàng trước) từ bảng sang video, tính từ 4 góc `S.corners` bằng `M.squareToQuad`. Chưa căn thì là ma trận đơn vị và bảng = cả khung hình (aspect = vw/vh).
- `S.calAspect` lưu tỉ lệ video lúc căn. Nếu xoay máy hoặc đổi độ phân giải làm tỉ lệ lệch >3% thì `calValid()` = false và bỏ căn chỉnh.
- Vùng chiếu = chữ nhật `[u0,v0,u1,v1]` trong tọa độ bảng. `tgt` là mục tiêu, `cur` là giá trị đang hiển thị (làm mượt bằng hàm mũ trong `stepRegion`).
- Tỉ lệ hiển thị = `((u1-u0)*boardAspect)/(v1-v0)`, vẽ kiểu "contain" (có viền đen).

## Vẽ
WebGL1, một quad. Fragment shader nhận `u_H` (bảng→video) và `u_reg` (vùng), lấy mẫu texture video. Video là `<video>` ẩn (opacity .01, không dùng display:none vì iOS có thể ngừng phát). Vòng lặp dùng `requestVideoFrameCallback` (fallback rAF), có `loopGen` để tránh chạy trùng khi khởi động lại camera. `#ov` là canvas 2D phủ lên để vẽ điểm căn, khung kéo, chấm trạng thái, thông báo nhỏ, và nhận cảm ứng.

## Các chế độ (`S.mode`) và trạng thái giao diện (`ui`)
- `ui`: `run` | `calib` | `edit` | `autocal`
- `full`: toàn bảng
- `manual`: `S.manualRect` hoặc vùng cài sẵn `S.zones`
- `marker`: marker ID 0 và 1 ở 2 góc chéo. Nhận bằng `AR.Detector` trên canvas thu nhỏ `S.detW` (mặc định 960), mỗi ~120 ms. Chuyển góc marker sang tọa độ bảng bằng nghịch đảo `boardH()`. Vùng = góc trong của marker trái-trên và phải-dưới, đẩy vào thêm 1/6 cạnh marker (bằng viền trắng của marker in từ `generateSVG`). Chỉ nhận vùng mới sau 3 lần liên tiếp ổn định (sai lệch <1.5%), bỏ qua thay đổi <0.4%. Mất 1 trong 2 marker thì giữ `tgt` cũ.
- `follow`: tự theo chữ viết. Lấy mẫu bảng đã nắn thẳng về lưới 240xN xám, so với ảnh tham chiếu `F.ref`. Khi không có chuyển động ~1.5 s (6 tick, 250 ms) thì xét vùng thay đổi, lấy bbox (cắt 2%-98% theo histogram), tạo vùng theo tỉ lệ màn hình bằng `regionAround`. Thay đổi >35% bảng (ánh sáng, máy lệch) thì chỉ đặt lại tham chiếu. Hạn chế: người đứng yên trước bảng bị tính là thay đổi.
- `locked`: chặn cập nhật `tgt` của marker và follow. Bật bằng nút trong bảng hoặc chạm 2 ngón.

## Căn góc
- Thủ công (`calib`): chạm 4 góc theo thứ tự trái-trên, phải-trên, phải-dưới, trái-dưới. Kéo một điểm là di chuyển tương đối (ngón không che điểm). Có bước xem trước và nhập tỉ lệ rộng/cao.
- Tự động (`autocal`): marker ID 10 (TL), 11 (TR), 12 (BR), 13 (BL), lấy góc ngoài cùng của mỗi marker. Cần ổn định 3 lần nhận.

## Giao diện / lưu trữ
- Bảng điều khiển `#panel`; nhấn giữ ~0.9 s ở bất kỳ đâu để mở.
- Cài đặt lưu `localStorage` key `teachcam.v2` (corners, calAspect, boardAspect, zones, mode, manualRect, smooth, detW, showDot, toast, res, camId). `locked` không lưu.
- Trang in marker: `index.html?print=1` (marker 0, 1, 10..13, chọn kích thước cm). Marker in ra đã kiểm tra đọc được bằng OpenCV `DICT_4X4_1000`.
- Hook kiểm thử: `window.__tc` (`M`, `S`, `state()`, `setCal(corners, aspect)`, `setMode(m)`, `setLocked(v)`, `start()`).

## Kiểm thử đã làm (Chrome headless, camera giả)
Dựng cảnh bảng bằng OpenCV (bảng có phối cảnh, marker 0, 1, 10..13, chữ), ghi ra file `.y4m`, chạy Chrome với:
`--use-fake-ui-for-media-stream --use-fake-device-for-media-stream --use-file-for-fake-video-capture=scene.y4m --use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader`
rồi điều khiển bằng Playwright, gọi `__tc.state()` để so sánh với tọa độ chuẩn. Kết quả: căn tự động sai số ~0.4%, vùng marker sai số ~1-2%, khóa vùng giữ đúng, kéo khung và theo chữ chạy đúng. Toán homography đã test riêng bằng Node.

## Chưa kiểm tra / giới hạn đã biết
- Chưa chạy trên iPhone và Safari thật, chưa thử AirPlay (độ trễ, độ nét trên TV).
- Safari không hỗ trợ điều khiển focus/exposure qua `getUserMedia`, nên camera có thể hunting. `track.getSettings().focusMode` chỉ để hiển thị.
- 4K qua `texImage2D(video)` mỗi khung có thể nặng trên iPhone; mặc định Full HD.
- Chưa có nhận diện lại khi người dạy đứng che hầu hết bảng ở chế độ follow.
- Marker nhỏ + bảng lớn + camera xa có thể không nhận được; khuyến nghị marker 10-12 cm cho bảng 2 m, camera cách 3 m.

## Hướng phát triển có thể làm tiếp
- Thêm chế độ nhận cử chỉ tay (MediaPipe) để chọn vùng.
- Bọc app bằng shell native (Capacitor/Swift) để khóa focus và exposure bằng AVFoundation nếu hunting gây khó chịu.
- Chế độ follow: loại người ra khỏi so sánh (phân đoạn người) để không bám theo người.
- Cho phép nhiều bảng/nhiều bộ marker với ID khác nhau.
