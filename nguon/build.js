// Ráp index.html = HTML + 3 <script> nhúng (cv.js, aruco.trim.js, app.js).
// Không phải bước build bắt buộc: chỉ là công cụ gom file. index.html sau khi
// ráp là 1 file độc lập, không phụ thuộc mạng.
const fs = require('fs'), path = require('path');
const L = __dirname;
const cv = fs.readFileSync(path.join(L, 'cv.js'), 'utf8');
const aruco = fs.readFileSync(path.join(L, 'aruco.trim.js'), 'utf8');
const app = fs.readFileSync(path.join(L, 'app.js'), 'utf8');

const head = `<!doctype html>
<html lang="vi">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, user-scalable=no">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="theme-color" content="#0b0c10">
<link rel="manifest" href="manifest.json">
<title>Camera chiếu bảng</title>
<style>
  :root{
    --bg:#0b0c10; --sheet:rgba(20,22,28,.96); --card:rgba(255,255,255,.045);
    --line:rgba(255,255,255,.09); --tx:#eef1f6; --mut:#9aa3b4;
    --acc:#5b8cff; --acc2:#3b6ef5; --ok:#34d399; --warn:#fbbf24;
    --sb:env(safe-area-inset-bottom,0px); --st:env(safe-area-inset-top,0px);
  }
  *{ -webkit-tap-highlight-color:transparent; }
  html,body{ margin:0; height:100%; background:var(--bg); overflow:hidden;
    touch-action:none; -webkit-user-select:none; user-select:none; -webkit-touch-callout:none;
    font-family:-apple-system,BlinkMacSystemFont,system-ui,"Segoe UI",Roboto,sans-serif; color:var(--tx); }
  #view,#ov{ position:fixed; inset:0; width:100%; height:100%; display:block; }
  #view{ background:#000; } #ov{ background:transparent; }
  #cam{ position:fixed; left:0; top:0; width:2px; height:2px; opacity:.01; pointer-events:none; }

  /* màn phủ mờ sau bottom-sheet */
  #scrim{ position:fixed; inset:0; background:rgba(0,0,0,.5); backdrop-filter:blur(3px);
    opacity:0; pointer-events:none; transition:opacity .25s; z-index:20; }
  #scrim.show{ opacity:1; pointer-events:auto; }

  /* bottom sheet */
  #panel{ position:fixed; left:0; right:0; bottom:0; margin:0 auto; width:100%; max-width:560px;
    max-height:92vh; overflow-y:auto; -webkit-overflow-scrolling:touch; z-index:30;
    background:var(--sheet); backdrop-filter:blur(24px) saturate(1.3);
    border-radius:22px 22px 0 0; border-top:1px solid var(--line);
    box-shadow:0 -12px 50px rgba(0,0,0,.55); box-sizing:border-box;
    padding:8px 16px calc(24px + var(--sb)); transition:transform .28s cubic-bezier(.3,.8,.3,1); }
  #panel.hidden{ transform:translateY(112%); pointer-events:none; }
  .grip{ width:40px; height:5px; border-radius:3px; background:rgba(255,255,255,.22); margin:6px auto 10px; }
  .phead{ display:flex; align-items:center; justify-content:space-between; margin-bottom:6px; }
  .ptitle{ font-size:19px; font-weight:700; letter-spacing:.2px; }
  .icon{ width:36px; height:36px; border-radius:50%; border:none; background:rgba(255,255,255,.08);
    color:var(--tx); font-size:16px; line-height:1; display:grid; place-items:center; cursor:pointer; }

  .card{ background:var(--card); border:1px solid var(--line); border-radius:16px;
    padding:14px; margin-top:12px; }
  .ctitle{ font-size:12px; font-weight:700; text-transform:uppercase; letter-spacing:.8px;
    color:var(--mut); margin-bottom:10px; }
  label{ display:block; font-size:12.5px; color:var(--mut); margin:12px 0 6px; }
  label:first-child{ margin-top:0; }

  select,input[type=number]{ width:100%; box-sizing:border-box; font-size:16px; padding:11px 12px;
    border-radius:11px; border:1px solid var(--line); background:rgba(255,255,255,.05); color:var(--tx);
    appearance:none; }
  select{ background-image:linear-gradient(45deg,transparent 50%,var(--mut) 50%),linear-gradient(135deg,var(--mut) 50%,transparent 50%);
    background-position:calc(100% - 18px) center,calc(100% - 13px) center; background-size:5px 5px,5px 5px; background-repeat:no-repeat; }
  input[type=range]{ width:100%; height:30px; accent-color:var(--acc); }

  button{ cursor:pointer; font-family:inherit; }
  .btn,.ghost,.primary{ width:100%; box-sizing:border-box; font-size:15px; font-weight:600;
    padding:12px; border-radius:12px; border:1px solid var(--line); background:rgba(255,255,255,.06);
    color:var(--tx); transition:filter .1s,transform .05s; }
  .ghost:active,.primary:active,.modecard:active{ transform:scale(.98); }
  .primary{ border:none; background:linear-gradient(135deg,var(--acc),var(--acc2)); color:#fff;
    box-shadow:0 6px 18px rgba(59,110,245,.35); }
  .primary.big{ font-size:17px; padding:15px; margin-top:12px; }
  .brow{ display:flex; gap:8px; margin-top:8px; } .brow>*{ flex:1; }

  .modegrid{ display:grid; grid-template-columns:1fr 1fr; gap:8px; }
  .modecard{ display:flex; flex-direction:column; align-items:flex-start; gap:2px; text-align:left;
    padding:12px 12px; border-radius:14px; border:1px solid var(--line); background:rgba(255,255,255,.04);
    color:var(--tx); }
  .modecard .ic{ font-size:22px; margin-bottom:4px; }
  .modecard b{ font-size:14px; } .modecard small{ font-size:11px; color:var(--mut); }
  .modecard.on{ border-color:var(--acc); background:rgba(91,140,255,.16);
    box-shadow:0 0 0 1px var(--acc) inset; }
  .modecard.on small{ color:#bcd0ff; }

  .chips{ display:flex; gap:6px; flex-wrap:wrap; align-items:center; }
  .chip{ font-size:13px; padding:7px 12px; border-radius:20px; border:1px solid var(--line);
    background:rgba(255,255,255,.05); color:var(--tx); }
  .chip.on{ background:var(--acc); border-color:var(--acc); color:#fff; }
  .asprow{ display:flex; gap:8px; align-items:center; } .asprow input{ width:78px; flex:none; }

  .switch{ display:flex; align-items:center; justify-content:space-between; font-size:14px; margin-top:12px; }
  .tgl{ appearance:none; width:46px; height:28px; border-radius:14px; background:#3a3c47; position:relative;
    transition:background .18s; flex:none; }
  .tgl:checked{ background:var(--acc); }
  .tgl::after{ content:""; position:absolute; top:3px; left:3px; width:22px; height:22px; border-radius:50%;
    background:#fff; transition:transform .18s; box-shadow:0 1px 3px rgba(0,0,0,.4); }
  .tgl:checked::after{ transform:translateX(18px); }

  #info{ font:11.5px/1.5 ui-monospace,Menlo,monospace; color:#8fd; margin-top:12px; white-space:pre-wrap;
    background:rgba(0,0,0,.25); border-radius:10px; padding:10px; }
  #info:empty{ display:none; }
  #err{ color:#ff9c9c; font-size:13px; margin-top:10px; white-space:pre-wrap; }
  #err:empty{ display:none; }
  .hintcard{ font-size:12.5px; color:var(--mut); margin-top:14px; line-height:1.55; text-align:center; }
  a{ color:var(--acc); text-decoration:none; font-weight:600; }

  /* nút nổi mở bảng */
  #fab{ position:fixed; right:16px; bottom:calc(16px + var(--sb)); width:54px; height:54px; border-radius:50%;
    border:none; background:linear-gradient(135deg,var(--acc),var(--acc2)); color:#fff; font-size:24px;
    box-shadow:0 8px 22px rgba(0,0,0,.45); z-index:15; display:grid; place-items:center;
    transition:transform .2s,opacity .2s; }
  #fab.hide{ transform:scale(.4); opacity:0; pointer-events:none; }

  /* thanh thao tác khi căn góc / chọn vùng */
  #actbar{ position:fixed; left:0; right:0; top:0; margin:0 auto; width:100%; max-width:560px; z-index:25;
    display:flex; align-items:center; gap:10px; box-sizing:border-box;
    padding:calc(12px + var(--st)) 14px 12px; background:var(--sheet); backdrop-filter:blur(20px);
    border-radius:0 0 18px 18px; box-shadow:0 10px 30px rgba(0,0,0,.4);
    transform:translateY(-120%); transition:transform .26s cubic-bezier(.3,.8,.3,1); }
  #actbar.show{ transform:translateY(0); }
  #actbar .atxt{ flex:1; min-width:0; } #actbar .atxt b{ font-size:15px; display:block; }
  #actbar .atxt small{ font-size:12px; color:var(--mut); }
  #actbar button{ flex:none; width:auto; padding:10px 16px; }
  #actbar .primary{ box-shadow:none; }
</style>
</head>
<body>
<video id="cam" playsinline muted autoplay></video>
<canvas id="view"></canvas>
<canvas id="ov"></canvas>

<button id="fab" class="hide" aria-label="Mở bảng điều khiển">⚙️</button>

<div id="actbar">
  <div class="atxt"><b id="actTitle">Căn góc</b><small id="actHint"></small></div>
  <button class="ghost" id="cancelBtn">Huỷ</button>
  <button class="primary" id="doneBtn">Xong</button>
</div>

<div id="scrim"></div>

<div id="panel">
  <div class="grip"></div>
  <div class="phead">
    <div class="ptitle">📽️ Camera chiếu bảng</div>
    <button class="icon" id="closeBtn" aria-label="Đóng">✕</button>
  </div>

  <div class="card">
    <div class="ctitle">Camera &amp; chất lượng</div>
    <label for="devSel">Chọn camera</label>
    <select id="devSel"><option value="">Camera sau (mặc định)</option></select>
    <label for="resSel">Độ phân giải</label>
    <select id="resSel">
      <option value="3840x2160">4K — nét nhất (nặng)</option>
      <option value="1920x1080">Full HD — khuyên dùng</option>
      <option value="1280x720">HD — nhẹ nhất</option>
    </select>
    <button class="primary big" id="startBtn">▶  Bắt đầu</button>
  </div>

  <div class="card">
    <div class="ctitle">Chế độ hiển thị</div>
    <div class="modegrid" id="modeGrid">
      <button class="modecard" data-mode="full"><span class="ic">🖥️</span><b>Toàn bảng</b><small>Hiện cả bảng</small></button>
      <button class="modecard" data-mode="manual"><span class="ic">✂️</span><b>Vùng tự chọn</b><small>Kéo khung</small></button>
      <button class="modecard" data-mode="marker"><span class="ic">🎯</span><b>Theo marker</b><small>Dán ID 0 &amp; 1</small></button>
      <button class="modecard" data-mode="follow"><span class="ic">✍️</span><b>Theo chữ viết</b><small>Tự bám chữ</small></button>
    </div>
  </div>

  <div class="card">
    <div class="ctitle">Căn khung bảng</div>
    <div class="brow">
      <button class="ghost" id="calibBtn">✥ Căn thủ công</button>
      <button class="ghost" id="autocalBtn">✨ Tự căn</button>
    </div>
    <div class="brow">
      <button class="ghost" id="editBtn">⬚ Chọn vùng</button>
      <button class="ghost" id="clearCalBtn">↺ Xoá căn</button>
    </div>
    <label>Tỉ lệ bảng (rộng / cao)</label>
    <div class="asprow">
      <div class="chips" id="aspChips">
        <button class="chip" data-asp="1.333">4:3</button>
        <button class="chip" data-asp="1.5">3:2</button>
        <button class="chip" data-asp="1.778">16:9</button>
        <button class="chip" data-asp="2">2:1</button>
      </div>
      <input id="aspInput" type="number" step="0.05" min="0.3" max="4">
    </div>
    <label>Độ mượt khi đổi vùng · <span id="smoothVal"></span></label>
    <input id="smoothInput" type="range" min="2" max="60">
  </div>

  <div class="card">
    <div class="ctitle">Vùng đã lưu</div>
    <select id="zoneSel"><option value="">— chọn vùng đã lưu —</option></select>
    <div class="brow">
      <button class="ghost" id="saveZoneBtn">＋ Lưu vùng hiện tại</button>
      <button class="ghost" id="clearZoneBtn">Xoá hết</button>
    </div>
  </div>

  <div class="card">
    <div class="ctitle">Tùy chọn</div>
    <button class="ghost" id="lockBtn">🔒 Khoá vùng</button>
    <label for="detSel">Độ nét nhận marker</label>
    <select id="detSel"><option value="1280">Cao</option><option value="960">Vừa</option><option value="640">Thấp</option></select>
    <div class="switch"><span>Lấp đầy màn hình <small style="opacity:.6">(bỏ viền đen, cắt bớt mép)</small></span><input class="tgl" type="checkbox" id="fillChk"></div>
    <div class="switch"><span>Hiện chấm trạng thái</span><input class="tgl" type="checkbox" id="dotChk"></div>
    <div class="switch"><span>Hiện thông báo nhỏ</span><input class="tgl" type="checkbox" id="toastChk"></div>
  </div>

  <div id="info"></div>
  <div id="err"></div>
  <div class="hintcard">
    💡 Nhấn giữ ~1 giây ở bất kỳ đâu để mở bảng này · chạm <b>2 ngón</b> để khoá/mở vùng.<br>
    Nên khoá xoay màn hình &amp; xoay ngang máy trước khi phản chiếu lên TV.<br>
    <a href="?print=1">🖨️ In marker để dán lên bảng →</a>
  </div>
</div>

`;

const tail = `
<script>
  // Đăng ký Service Worker để chạy offline (chỉ chạy trên http/https, bỏ qua khi mở file trực tiếp).
  if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function () {});
    });
  }
</scr` + `ipt>
</body>
</html>
`;

const out = head +
  '<script>\n' + cv + '\n</scr' + 'ipt>\n' +
  '<script>\n' + aruco + '\n</scr' + 'ipt>\n' +
  '<script>\n' + app + '\n</scr' + 'ipt>\n' +
  tail;

fs.writeFileSync(path.join(L, '..', 'index.html'), out);
console.log('Đã ghi index.html,', out.length, 'bytes');
