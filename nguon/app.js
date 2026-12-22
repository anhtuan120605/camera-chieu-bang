// ============================================================================
// Camera chiếu bảng (teaching-cam) - phần ứng dụng (script 3).
// Phụ thuộc global: CV (cv.js), AR (aruco.trim.js, từ điển ARUCO_4X4_14).
// Toạ độ: video chuẩn hoá (x,y) 0..1 y xuống; bảng (u,v) 0..1 (0,0)=trái-trên.
// ============================================================================
(() => {
  'use strict';

  // ---- Trang in marker: ?print=1 ----
  if (/[?&]print=1/.test(location.search)) { printPage(); return; }

  // ===== Hằng số / mặc định =====
  const KEY = 'teachcam.v2';
  const DEF = {
    corners: null,        // [[x,y]*4] toạ độ video chuẩn hoá: TL,TR,BR,BL
    calAspect: 0,         // tỉ lệ video (vw/vh) lúc căn
    boardAspect: 1.5,     // tỉ lệ rộng/cao của bảng thật
    zones: [],            // vùng cài sẵn: [{name, rect:[u0,v0,u1,v1]}]
    mode: 'full',         // full | manual | marker | follow
    manualRect: null,     // [u0,v0,u1,v1] trong toạ độ bảng
    smooth: 0.18,         // hệ số làm mượt vùng (0=đứng yên, 1=nhảy ngay)
    detW: 960,            // bề rộng canvas thu nhỏ để nhận marker
    showDot: true,        // chấm trạng thái góc màn hình
    toast: true,          // thông báo nhỏ
    fill: false,          // lấp đầy màn hình (cover, cắt viền đen) thay vì contain
    res: '1920x1080',
    camId: ''
  };
  const SAVE_KEYS = Object.keys(DEF);

  // ===== Trạng thái =====
  const S = Object.assign({}, DEF, load());
  let ui = 'run';         // run | calib | edit | autocal
  let locked = false;     // khoá cập nhật tgt (không lưu)

  const FULL = [0, 0, 1, 1];
  let tgt = region(S);    // vùng mục tiêu (toạ độ bảng)
  let cur = tgt.slice();  // vùng đang hiển thị (đã làm mượt)

  // ===== Toán ma trận (homography 3x3 hàng-trước) =====
  const M = {
    squareToQuad(q) {
      const x0 = q[0][0], y0 = q[0][1], x1 = q[1][0], y1 = q[1][1],
            x2 = q[2][0], y2 = q[2][1], x3 = q[3][0], y3 = q[3][1];
      const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3;
      const dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
      let a11, a12, a13, a21, a22, a23, a31, a32;
      if (Math.abs(dx3) < 1e-12 && Math.abs(dy3) < 1e-12) {
        a11 = x1 - x0; a21 = x2 - x1; a31 = x0;
        a12 = y1 - y0; a22 = y2 - y1; a32 = y0; a13 = 0; a23 = 0;
      } else {
        const den = dx1 * dy2 - dx2 * dy1;
        a13 = (dx3 * dy2 - dx2 * dy3) / den;
        a23 = (dx1 * dy3 - dx3 * dy1) / den;
        a11 = x1 - x0 + a13 * x1; a21 = x3 - x0 + a23 * x3; a31 = x0;
        a12 = y1 - y0 + a13 * y1; a22 = y3 - y0 + a23 * y3; a32 = y0;
      }
      return [a11, a21, a31, a12, a22, a32, a13, a23, 1];
    },
    identity() { return [1, 0, 0, 0, 1, 0, 0, 0, 1]; },
    apply(H, u, v) {
      const w = H[6] * u + H[7] * v + H[8];
      return [(H[0] * u + H[1] * v + H[2]) / w, (H[3] * u + H[4] * v + H[5]) / w];
    },
    invert(H) {
      const a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7], i = H[8];
      const A = e * i - f * h, B = f * g - d * i, C = d * h - e * g;
      const det = a * A + b * B + c * C, id = 1 / det;
      return [A * id, (c * h - b * i) * id, (b * f - c * e) * id,
              B * id, (a * i - c * g) * id, (c * d - a * f) * id,
              C * id, (b * g - a * h) * id, (a * e - b * d) * id];
    },
    toGL(H) { return [H[0], H[3], H[6], H[1], H[4], H[7], H[2], H[5], H[8]]; }
  };

  // ===== DOM =====
  const $ = id => document.getElementById(id);
  const video = $('cam'), glc = $('view'), ov = $('ov');
  const octx = ov.getContext('2d');
  const panel = $('panel'), infoEl = $('info'), errEl = $('err');
  const devSel = $('devSel'), resSel = $('resSel'), startBtn = $('startBtn');
  const aspInput = $('aspInput'), aspChips = $('aspChips');
  const smoothInput = $('smoothInput'), smoothVal = $('smoothVal'), detSel = $('detSel');
  const dotChk = $('dotChk'), toastChk = $('toastChk'), fillChk = $('fillChk');
  const lockBtn = $('lockBtn'), calibBtn = $('calibBtn'), autocalBtn = $('autocalBtn');
  const editBtn = $('editBtn'), zoneSel = $('zoneSel'), saveZoneBtn = $('saveZoneBtn');
  const clearZoneBtn = $('clearZoneBtn'), clearCalBtn = $('clearCalBtn');
  const modeGrid = $('modeGrid'), modeCards = Array.from(modeGrid.querySelectorAll('.modecard'));
  const scrim = $('scrim'), fab = $('fab'), actbar = $('actbar');
  const actTitle = $('actTitle'), actHint = $('actHint'), closeBtn = $('closeBtn');

  resSel.value = S.res; aspInput.value = S.boardAspect;
  smoothInput.value = Math.round(S.smooth * 100); detSel.value = String(S.detW);
  dotChk.checked = S.showDot; toastChk.checked = S.toast; fillChk.checked = S.fill;
  function refreshModeCards() { modeCards.forEach(c => c.classList.toggle('on', c.dataset.mode === S.mode)); }
  function refreshAspChips() { Array.from(aspChips.children).forEach(c => c.classList.toggle('on', Math.abs(+c.dataset.asp - S.boardAspect) < 0.02)); }
  function refreshSmooth() { smoothVal.textContent = Math.round(S.smooth * 100) + '%'; }
  refreshModeCards(); refreshAspChips(); refreshSmooth();

  // ===== Camera =====
  let stream = null, track = null, running = false, loopGen = 0;
  let frames = 0, fps = 0, lastFpsT = performance.now();
  let wakeLock = null;

  async function listDevices() {
    try {
      const devs = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput');
      const cur2 = devSel.value || S.camId;
      devSel.innerHTML = '<option value="">Camera sau (mặc định)</option>';
      devs.forEach((d, i) => {
        const o = document.createElement('option');
        o.value = d.deviceId; o.textContent = d.label || ('Camera ' + (i + 1));
        devSel.appendChild(o);
      });
      devSel.value = cur2;
    } catch (e) { /* bỏ qua */ }
  }

  async function startCamera() {
    errEl.textContent = '';
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      errEl.textContent = 'Trình duyệt không hỗ trợ camera, hoặc trang chưa chạy qua HTTPS/localhost.';
      return;
    }
    stopCamera();
    S.res = resSel.value; S.camId = devSel.value;
    const [w, h] = S.res.split('x').map(Number);
    const v = { width: { ideal: w }, height: { ideal: h }, frameRate: { ideal: 30 } };
    if (S.camId) v.deviceId = { exact: S.camId }; else v.facingMode = { ideal: 'environment' };
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: v, audio: false });
    } catch (e) {
      errEl.textContent = 'Không mở được camera: ' + (e.name || '') + ' ' + (e.message || ''); return;
    }
    track = stream.getVideoTracks()[0];
    video.srcObject = stream;
    try { await video.play(); } catch (e) { errEl.textContent = 'Không phát được video: ' + e.message; return; }
    await listDevices();
    save();
    running = true; hidePanel();
    toast('Nút ⚙️ sẽ tự ẩn · chạm màn hình để hiện lại');
    requestWake();
    const gen = ++loopGen; loop(gen);
  }

  function stopCamera() {
    running = false; loopGen++;
    if (stream) stream.getTracks().forEach(t => t.stop());
    stream = track = null;
  }

  // ===== WebGL =====
  let gl, prog, uH, uReg, uScale, uTex, tex, vbuf, glReady = false;
  const VS = `attribute vec2 aPos; varying vec2 vUV; uniform vec2 uScale;
    void main(){ vUV=aPos; gl_Position=vec4((aPos.x*2.0-1.0)*uScale.x,(1.0-aPos.y*2.0)*uScale.y,0.0,1.0); }`;
  const FS = `precision mediump float; varying vec2 vUV; uniform mat3 uH; uniform vec4 uReg; uniform sampler2D uTex;
    void main(){
      vec2 b = vec2(uReg.x + vUV.x*uReg.z, uReg.y + vUV.y*uReg.w);
      vec3 p = uH * vec3(b, 1.0);
      vec2 vid = p.xy / p.z;
      if(vid.x<0.0||vid.x>1.0||vid.y<0.0||vid.y>1.0){ gl_FragColor=vec4(0.0,0.0,0.0,1.0); return; }
      gl_FragColor = texture2D(uTex, vec2(vid.x, vid.y));
    }`;
  function initGL() {
    gl = glc.getContext('webgl', { alpha: false, antialias: true }) ||
         glc.getContext('experimental-webgl', { alpha: false });
    if (!gl) { errEl.textContent = 'Trình duyệt không hỗ trợ WebGL.'; return false; }
    const vs = sh(gl.VERTEX_SHADER, VS), fs = sh(gl.FRAGMENT_SHADER, FS);
    prog = gl.createProgram(); gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { errEl.textContent = 'Lỗi shader: ' + gl.getProgramInfoLog(prog); return false; }
    gl.useProgram(prog);
    vbuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vbuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    const ap = gl.getAttribLocation(prog, 'aPos');
    gl.enableVertexAttribArray(ap); gl.vertexAttribPointer(ap, 2, gl.FLOAT, false, 0, 0);
    uH = gl.getUniformLocation(prog, 'uH'); uReg = gl.getUniformLocation(prog, 'uReg');
    uScale = gl.getUniformLocation(prog, 'uScale'); uTex = gl.getUniformLocation(prog, 'uTex');
    tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.uniform1i(uTex, 0);
    glReady = true; return true;
  }
  function sh(t, src) { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); return s; }

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const W = Math.round(innerWidth * dpr), H = Math.round(innerHeight * dpr);
    if (glc.width !== W || glc.height !== H) { glc.width = W; glc.height = H; }
    if (ov.width !== W || ov.height !== H) { ov.width = W; ov.height = H; }
    if (gl) gl.viewport(0, 0, W, H);
  }

  // ===== Homography bảng =====
  function calValid() {
    if (!S.corners || !S.calAspect) return false;
    const vw = video.videoWidth, vh = video.videoHeight;
    if (!vw || !vh) return true;
    return Math.abs(vw / vh - S.calAspect) / S.calAspect <= 0.03;
  }
  function boardH() { return (calValid() && S.corners) ? M.squareToQuad(S.corners) : M.identity(); }
  function boardAspectNow() {
    if (calValid() && S.corners) return S.boardAspect;
    const vw = video.videoWidth, vh = video.videoHeight;
    return (vw && vh) ? vw / vh : 16 / 9;
  }

  // ===== Vùng hiển thị hiện tại theo ui/mode =====
  let disp = { dx: 0, dy: 0, dw: 0, dh: 0 };  // chữ nhật hiển thị (CSS px)
  function currentDisplay() {
    if (ui === 'calib' || ui === 'autocal')
      return { H: M.identity(), aspect: (video.videoWidth / video.videoHeight) || 16 / 9, reg: FULL };
    if (ui === 'edit')
      return { H: boardH(), aspect: boardAspectNow(), reg: FULL };
    return { H: boardH(), aspect: boardAspectNow(), reg: cur };
  }
  function regAspect(reg, ba) { return ((reg[2] - reg[0]) * ba) / (reg[3] - reg[1]); }

  // ===== Vẽ =====
  function draw() {
    resize();
    if (!glReady) return;
    const cw = glc.width, ch = glc.height;
    gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    const vw = video.videoWidth, vh = video.videoHeight;
    if (vw && vh && video.readyState >= 2) {
      gl.bindTexture(gl.TEXTURE_2D, tex);
      try { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video); } catch (e) { }
      const d = currentDisplay();
      const a = regAspect(d.reg, d.aspect);
      const screen = cw / ch;
      let sx, sy;
      if (S.fill) { // cover: lấp đầy màn hình, cắt bớt mép
        if (a > screen) { sy = 1; sx = a / screen; } else { sx = 1; sy = screen / a; }
      } else {      // contain: thấy trọn bảng, có viền đen
        if (a > screen) { sx = 1; sy = screen / a; } else { sy = 1; sx = a / screen; }
      }
      gl.uniform2f(uScale, sx, sy);
      gl.uniformMatrix3fv(uH, false, new Float32Array(M.toGL(d.H)));
      gl.uniform4f(uReg, d.reg[0], d.reg[1], d.reg[2] - d.reg[0], d.reg[3] - d.reg[1]);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      // lưu chữ nhật hiển thị (CSS px) cho overlay
      const dpr = cw / innerWidth;
      const dw = sx * innerWidth, dh = sy * innerHeight;
      disp = { dx: (innerWidth - dw) / 2, dy: (innerHeight - dh) / 2, dw, dh, reg: d.reg };
    }
    drawOverlay();
    frames++;
    const now = performance.now();
    if (now - lastFpsT >= 1000) {
      fps = frames * 1000 / (now - lastFpsT); frames = 0; lastFpsT = now;
      if (!panel.classList.contains('hidden')) updateInfo();
    }
  }

  function loop(gen) {
    if (!running || gen !== loopGen) return;
    const t = performance.now();
    draw();
    detectTick(t);
    if (ui === 'run') stepRegion();
    if ('requestVideoFrameCallback' in video) video.requestVideoFrameCallback(() => loop(gen));
    else requestAnimationFrame(() => loop(gen));
  }

  // ===== Làm mượt vùng =====
  function stepRegion() {
    if (locked) return;
    const k = Math.max(0.02, Math.min(1, S.smooth));
    for (let i = 0; i < 4; i++) cur[i] += (tgt[i] - cur[i]) * k;
  }

  // ===== Overlay 2D =====
  function b2s(u, v) { // bảng -> màn hình (CSS px) theo vùng đang hiển thị
    const r = disp.reg || FULL;
    const tx = (u - r[0]) / (r[2] - r[0]), ty = (v - r[1]) / (r[3] - r[1]);
    return [disp.dx + tx * disp.dw, disp.dy + ty * disp.dh];
  }
  function s2b(sx, sy) { // màn hình -> bảng
    const r = disp.reg || FULL;
    const tx = (sx - disp.dx) / disp.dw, ty = (sy - disp.dy) / disp.dh;
    return [r[0] + tx * (r[2] - r[0]), r[1] + ty * (r[3] - r[1])];
  }

  let toastMsg = '', toastT = 0;
  function toast(m) { if (!S.toast) return; toastMsg = m; toastT = performance.now(); }

  const ACC = '#5b8cff';
  function drawOverlay() {
    const dpr = ov.width / innerWidth;
    octx.setTransform(dpr, 0, 0, dpr, 0, 0);
    octx.clearRect(0, 0, innerWidth, innerHeight);

    if (ui === 'calib') {
      const pts = calPts.map(p => b2s(p[0], p[1]));
      if (pts.length === 4) maskPoly(pts);
      octx.strokeStyle = ACC; octx.lineWidth = 2.5; octx.setLineDash(pts.length === 4 ? [] : [9, 7]);
      if (pts.length >= 2) { octx.beginPath(); pts.forEach((s, i) => i ? octx.lineTo(s[0], s[1]) : octx.moveTo(s[0], s[1])); if (pts.length === 4) octx.closePath(); octx.stroke(); }
      octx.setLineDash([]);
      pts.forEach((s, i) => handle(s[0], s[1], i + 1));
      bannerB(pts.length < 4 ? 'Chạm góc ' + (pts.length + 1) + '/4' : 'Kéo để chỉnh · bấm Xong');
    }
    else if (ui === 'autocal') {
      const col = acStable >= 3 ? '#34d399' : '#fbbf24';
      if (acCorners) {
        const pts = acCorners.map(p => b2s(p[0], p[1])); maskPoly(pts);
        octx.strokeStyle = col; octx.lineWidth = 2.5; octx.beginPath();
        pts.forEach((s, i) => i ? octx.lineTo(s[0], s[1]) : octx.moveTo(s[0], s[1])); octx.closePath(); octx.stroke();
        pts.forEach(s => dot(s[0], s[1], 7, col));
      }
      bannerB('Nhận marker góc · ổn định ' + acStable + '/3');
    }
    else if (ui === 'edit') {
      const r = editRect || S.manualRect || [0.25, 0.25, 0.75, 0.75];
      const a = b2s(r[0], r[1]), b = b2s(r[2], r[3]);
      maskRect(a, b);
      octx.strokeStyle = ACC; octx.lineWidth = 2.5; octx.strokeRect(a[0], a[1], b[0] - a[0], b[1] - a[1]);
      [[a[0], a[1]], [b[0], a[1]], [b[0], b[1]], [a[0], b[1]]].forEach(p => handle(p[0], p[1]));
      bannerB('Kéo một khung · bấm Xong');
    }
    else if (S.showDot) statusPill();

    if (toastMsg) {
      const age = performance.now() - toastT;
      if (age < 1900) { octx.globalAlpha = Math.min(1, (1900 - age) / 450); toastPill(toastMsg); octx.globalAlpha = 1; }
      else toastMsg = '';
    }
  }
  function dot(x, y, r, c) { octx.fillStyle = c; octx.beginPath(); octx.arc(x, y, r, 0, 7); octx.fill(); }
  function maskPoly(pts) {
    octx.save(); octx.fillStyle = 'rgba(0,0,0,.52)'; octx.fillRect(0, 0, innerWidth, innerHeight);
    octx.globalCompositeOperation = 'destination-out'; octx.beginPath();
    pts.forEach((s, i) => i ? octx.lineTo(s[0], s[1]) : octx.moveTo(s[0], s[1])); octx.closePath(); octx.fill(); octx.restore();
  }
  function maskRect(a, b) { maskPoly([[a[0], a[1]], [b[0], a[1]], [b[0], b[1]], [a[0], b[1]]]); }
  function handle(x, y, n) {
    octx.fillStyle = ACC; octx.strokeStyle = '#fff'; octx.lineWidth = 3;
    octx.beginPath(); octx.arc(x, y, 11, 0, 7); octx.fill(); octx.stroke();
    if (n) {
      octx.fillStyle = '#fff'; octx.font = 'bold 13px -apple-system,system-ui,sans-serif';
      octx.textAlign = 'center'; octx.textBaseline = 'middle'; octx.fillText(n, x, y);
      octx.textAlign = 'start'; octx.textBaseline = 'alphabetic';
    }
  }
  function pill(text, cx, y, accent) {
    octx.font = '600 15px -apple-system,system-ui,sans-serif';
    const pad = accent ? 30 : 16, w = octx.measureText(text).width + pad, x = cx - w / 2;
    octx.fillStyle = 'rgba(14,16,22,.82)'; roundRect(x, y, w, 34, 17); octx.fill();
    if (accent) { octx.fillStyle = accent; octx.beginPath(); octx.arc(x + 16, y + 17, 4.5, 0, 7); octx.fill(); octx.fillStyle = '#fff'; octx.fillText(text, x + 27, y + 22.5); }
    else { octx.fillStyle = '#fff'; octx.fillText(text, x + 8, y + 22.5); }
  }
  function bannerB(t) { pill(t, innerWidth / 2, innerHeight - 70, ACC); }
  function toastPill(t) { pill(t, innerWidth / 2, (ui === 'run' ? innerHeight - 70 : innerHeight - 120), '#34d399'); }
  function statusPill() {
    const names = { full: 'Toàn bảng', manual: 'Vùng tự chọn', marker: 'Theo marker', follow: 'Theo chữ viết' };
    const t = (locked ? '🔒 ' : '') + names[S.mode];
    const col = locked ? '#fbbf24' : (S.mode === 'full' ? '#8b93a3' : '#34d399');
    octx.font = '600 13px -apple-system,system-ui,sans-serif';
    const w = octx.measureText(t).width + 30, x = 16, y = 16;
    octx.fillStyle = 'rgba(14,16,22,.55)'; roundRect(x, y, w, 28, 14); octx.fill();
    octx.fillStyle = col; octx.beginPath(); octx.arc(x + 14, y + 14, 4, 0, 7); octx.fill();
    octx.fillStyle = '#e9ecf2'; octx.fillText(t, x + 24, y + 19);
  }
  function label(x, y, t) { octx.fillStyle = '#fff'; octx.font = '13px -apple-system,system-ui,sans-serif'; octx.fillText(t, x, y + 4); }
  function roundRect(x, y, w, h, r) {
    octx.beginPath(); octx.moveTo(x + r, y); octx.arcTo(x + w, y, x + w, y + h, r);
    octx.arcTo(x + w, y + h, x, y + h, r); octx.arcTo(x, y + h, x, y, r); octx.arcTo(x, y, x + w, y, r); octx.closePath();
  }

  function updateInfo() {
    const s = track && track.getSettings ? track.getSettings() : {};
    infoEl.textContent =
      'Khung hình: ' + (video.videoWidth || '?') + '×' + (video.videoHeight || '?') +
      '  ·  vẽ ' + fps.toFixed(0) + ' fps\n' +
      'Track: ' + (s.width || '?') + '×' + (s.height || '?') + ' @ ' + (s.frameRate ? Math.round(s.frameRate) : '?') + 'fps\n' +
      'Căn chỉnh: ' + (calValid() && S.corners ? 'có (aspect ' + S.boardAspect + ')' : 'chưa') +
      '  ·  khoá: ' + (locked ? 'bật' : 'tắt') + '\n' +
      'Focus: ' + (s.focusMode || 'không điều khiển được trên trình duyệt');
  }

  // ===== Nhận marker / follow (dùng chung canvas thu nhỏ) =====
  const dc = document.createElement('canvas');
  const dctx = dc.getContext('2d', { willReadFrequently: true });
  const detector = new AR.Detector({ dictionaryName: 'ARUCO_4X4_14' });
  let lastDet = 0, lastFollow = 0;
  const grey = new CV.Image();

  function grabDetect() {
    const vw = video.videoWidth, vh = video.videoHeight;
    if (!vw || !vh) return null;
    const w = Math.min(S.detW, vw), h = Math.round(w * vh / vw);
    if (dc.width !== w || dc.height !== h) { dc.width = w; dc.height = h; }
    dctx.drawImage(video, 0, 0, w, h);
    return dctx.getImageData(0, 0, w, h);
  }

  function detectTick(t) {
    if (ui === 'autocal') { if (t - lastDet >= 120) { lastDet = t; autocalStep(); } return; }
    if (ui !== 'run' || locked) return;
    if (S.mode === 'marker' && t - lastDet >= 120) { lastDet = t; markerStep(); }
    if (S.mode === 'follow' && t - lastFollow >= 250) { lastFollow = t; followStep(); }
  }

  function detectMarkers() {
    const img = grabDetect(); if (!img) return null;
    const cvimg = new CV.Image(dc.width, dc.height, img.data);
    return { markers: detector.detect(cvimg), img, w: dc.width, h: dc.height };
  }

  // --- chế độ marker: ID 0 (trái-trên), ID 1 (phải-dưới) ---
  let mkHist = [], mkStable = 0;
  function markerStep() {
    const r = detectMarkers(); if (!r) return;
    const m0 = r.markers.find(m => m.id === 0), m1 = r.markers.find(m => m.id === 1);
    if (!m0 || !m1) { mkStable = 0; return; }   // mất marker: giữ tgt cũ
    const Hi = M.invert(boardH());
    const c0 = boardCorners(m0, Hi, r.w, r.h);
    const c1 = boardCorners(m1, Hi, r.w, r.h);
    const inner0 = extreme(c0, +1);   // góc max(u+v) của marker trái-trên
    const inner1 = extreme(c1, -1);   // góc min(u+v) của marker phải-dưới
    const push = (side(c0) + side(c1)) / 2 / 6;
    let u0 = inner0[0] + Math.sign(inner1[0] - inner0[0]) * push;
    let v0 = inner0[1] + Math.sign(inner1[1] - inner0[1]) * push;
    let u1 = inner1[0] - Math.sign(inner1[0] - inner0[0]) * push;
    let v1 = inner1[1] - Math.sign(inner1[1] - inner0[1]) * push;
    const rect = [Math.min(u0, u1), Math.min(v0, v1), Math.max(u0, u1), Math.max(v0, v1)].map(x => clamp01(x));
    acceptStable(rect);
  }
  function acceptStable(rect) {
    mkHist.push(rect); if (mkHist.length > 3) mkHist.shift();
    if (mkHist.length === 3 && spread(mkHist) < 0.015) {   // ổn định 3 lần, lệch <1.5%
      if (rectDiff(rect, tgt) > 0.004) { tgt = rect.slice(); toast('Cập nhật vùng'); }  // bỏ qua <0.4%
    }
  }

  // --- tự căn: marker 10 TL, 11 TR, 12 BR, 13 BL (góc ngoài cùng) ---
  let acCorners = null, acStable = 0, acLast = null;
  function autocalStep() {
    const r = detectMarkers(); if (!r) { acStable = 0; acCorners = null; return; }
    const ids = { 10: 0, 11: 1, 12: 2, 13: 3 };
    const got = {}; for (const m of r.markers) if (m.id in ids) got[m.id] = m;
    if (Object.keys(got).length < 4) { acStable = 0; acCorners = null; return; }
    const centers = [10, 11, 12, 13].map(id => center(got[id], r.w, r.h));
    const C = [avg(centers, 0), avg(centers, 1)];
    const corners = [10, 11, 12, 13].map(id => outer(got[id], C, r.w, r.h));  // video chuẩn hoá
    acCorners = corners;
    if (acLast && quadSpread(corners, acLast) < 0.01) acStable++; else acStable = 1;
    acLast = corners;
    if (acStable >= 3) {
      S.corners = corners; S.calAspect = video.videoWidth / video.videoHeight;
      save(); setUI('run'); toast('Đã tự căn góc');
    }
  }

  // --- helpers marker ---
  function boardCorners(m, Hi, w, h) { return m.corners.map(c => M.apply(Hi, c.x / w, c.y / h)); }
  function center(m, w, h) {
    let x = 0, y = 0; m.corners.forEach(c => { x += c.x / w; y += c.y / h; }); return [x / 4, y / 4];
  }
  function outer(m, C, w, h) {
    let best = null, bd = -1;
    m.corners.forEach(c => { const p = [c.x / w, c.y / h]; const d = (p[0] - C[0]) ** 2 + (p[1] - C[1]) ** 2; if (d > bd) { bd = d; best = p; } });
    return best;
  }
  function extreme(pts, sgn) { let b = pts[0], bv = -Infinity; pts.forEach(p => { const v = sgn * (p[0] + p[1]); if (v > bv) { bv = v; b = p; } }); return b; }
  function side(pts) { let s = 0; for (let i = 0; i < 4; i++) { const a = pts[i], b = pts[(i + 1) % 4]; s += Math.hypot(a[0] - b[0], a[1] - b[1]); } return s / 4; }
  function avg(a, i) { return a.reduce((s, p) => s + p[i], 0) / a.length; }
  function clamp01(x) { return Math.max(0, Math.min(1, x)); }
  function rectDiff(a, b) { let s = 0; for (let i = 0; i < 4; i++) s += Math.abs(a[i] - b[i]); return s / 4; }
  function spread(h) { let m = 0; for (let i = 0; i < 4; i++) { const v = h.map(r => r[i]); m = Math.max(m, Math.max(...v) - Math.min(...v)); } return m; }
  function quadSpread(a, b) { let m = 0; for (let i = 0; i < 4; i++) m = Math.max(m, Math.hypot(a[i][0] - b[i][0], a[i][1] - b[i][1])); return m; }

  // ===== Chế độ follow (tự theo chữ) =====
  const WSZ = 192;
  const F = { ref: null, prev: null, still: 0, warp: new CV.Image(WSZ, WSZ) };
  function followStep() {
    const r = detectMarkers(); if (!r) return;
    CV.grayscale(new CV.Image(r.w, r.h, r.img.data), grey);
    const H = boardH();
    const quad = [[0, 0], [1, 0], [1, 1], [0, 1]].map(p => { const v = M.apply(H, p[0], p[1]); return { x: v[0] * r.w, y: v[1] * r.h }; });
    try { CV.warp(grey, F.warp, quad, WSZ); } catch (e) { return; }
    const curW = F.warp.data.slice(0, WSZ * WSZ);
    if (!F.ref) { F.ref = curW.slice(); F.prev = curW.slice(); return; }
    const motion = frac(curW, F.prev, 24);
    F.prev = curW.slice();
    const changeRef = frac(curW, F.ref, 28);
    if (changeRef > 0.35) { F.ref = curW.slice(); F.still = 0; return; }  // ánh sáng/máy lệch
    if (motion > 0.012) { F.still = 0; return; }                          // đang chuyển động
    F.still++;
    if (F.still === 6) {                                                  // yên ~1.5s
      const bb = bbox(curW, F.ref, 28);
      if (bb) tgt = regionAround(bb[0], bb[1], bb[2], bb[3]);
      F.ref = curW.slice(); F.still = 0;
    }
  }
  function frac(a, b, thr) { let n = 0; for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > thr) n++; return n / a.length; }
  function bbox(a, b, thr) {
    const xs = [], ys = [];
    for (let y = 0; y < WSZ; y++) for (let x = 0; x < WSZ; x++) { const i = y * WSZ + x; if (Math.abs(a[i] - b[i]) > thr) { xs.push(x); ys.push(y); } }
    if (xs.length < WSZ * 2) return null;   // thay đổi quá nhỏ
    xs.sort((p, q) => p - q); ys.sort((p, q) => p - q);
    const lo = n => n[Math.floor(n.length * 0.02)], hi = n => n[Math.floor(n.length * 0.98)];
    return [lo(xs) / WSZ, lo(ys) / WSZ, hi(xs) / WSZ, hi(ys) / WSZ];
  }
  function regionAround(u0, v0, u1, v1) {
    const ba = boardAspectNow(), screen = innerWidth / innerHeight;
    const pad = 0.06; u0 -= pad; v0 -= pad; u1 += pad; v1 += pad;
    let cu = (u0 + u1) / 2, cv = (v0 + v1) / 2;
    let du = Math.max(u1 - u0, 0.08), dv = Math.max(v1 - v0, 0.08);
    const a = (du * ba) / dv;
    if (a < screen) du = dv * screen / ba; else dv = du * ba / screen;
    u0 = cu - du / 2; u1 = cu + du / 2; v0 = cv - dv / 2; v1 = cv + dv / 2;
    if (u0 < 0) { u1 -= u0; u0 = 0; } if (u1 > 1) { u0 -= (u1 - 1); u1 = 1; }
    if (v0 < 0) { v1 -= v0; v0 = 0; } if (v1 > 1) { v0 -= (v1 - 1); v1 = 1; }
    return [clamp01(u0), clamp01(v0), clamp01(u1), clamp01(v1)];
  }

  // ===== Vùng mục tiêu theo mode =====
  function region(st) {
    if (st.mode === 'manual' && st.manualRect) return st.manualRect.slice();
    return FULL.slice();
  }
  function applyMode() {
    if (S.mode === 'full') tgt = FULL.slice();
    else if (S.mode === 'manual') tgt = (S.manualRect || FULL).slice();
    else if (S.mode === 'marker') { mkHist = []; mkStable = 0; }
    else if (S.mode === 'follow') { F.ref = F.prev = null; F.still = 0; }
    save();
  }
  function setModeVal(m) { S.mode = m; refreshModeCards(); applyMode(); }

  // ===== Mở / đóng bảng điều khiển =====
  function openPanel() { setUI('run'); panel.classList.remove('hidden'); scrim.classList.add('show'); fab.classList.add('hide'); updateInfo(); refreshModeCards(); refreshAspChips(); }
  function hidePanel() { panel.classList.add('hidden'); scrim.classList.remove('show'); pokeFab(); }
  // Nút ⚙️ tự ẩn khi đang chiếu để không che hình; chạm màn hình thì hiện lại vài giây.
  let fabTimer = null;
  function pokeFab() {
    if (!running || ui !== 'run') return;
    fab.classList.remove('hide');
    clearTimeout(fabTimer);
    fabTimer = setTimeout(() => {
      if (running && ui === 'run' && panel.classList.contains('hidden')) fab.classList.add('hide');
    }, 3500);
  }

  // ===== UI states =====
  let calPts = [], editRect = null;
  const UIMETA = {
    calib: ['✥ Căn góc thủ công', 'Chạm lần lượt 4 góc bảng'],
    autocal: ['✨ Tự căn bằng marker', 'Đặt marker 10·11·12·13 ở 4 góc'],
    edit: ['⬚ Chọn vùng chiếu', 'Kéo một khung trên bảng']
  };
  function setUI(u) {
    ui = u;
    const active = (u !== 'run');
    if (active) { panel.classList.add('hidden'); scrim.classList.remove('show'); }
    actbar.classList.toggle('show', active);
    fab.classList.toggle('hide', active || !running);
    if (active && UIMETA[u]) { actTitle.textContent = UIMETA[u][0]; actHint.textContent = UIMETA[u][1]; }
    if (u === 'calib') calPts = (S.corners ? S.corners.map(p => p.slice()) : []);
    if (u === 'autocal') { acStable = 0; acCorners = null; acLast = null; }
    if (u === 'edit') editRect = (S.manualRect || [0.2, 0.2, 0.8, 0.8]).slice();
    if (!active && running) pokeFab();
  }

  // ===== Cảm ứng =====
  let pressTimer = null, dragPt = -1, dragStart = null, twoFinger = false;
  function evPos(e) {
    const t = e.touches ? e.touches[0] : e;
    return [t.clientX, t.clientY];
  }
  function onStart(e) {
    if (e.touches && e.touches.length >= 2) {   // 2 ngón: khoá/mở
      twoFinger = true; clearTimeout(pressTimer);
      if (ui === 'run') { locked = !locked; toast(locked ? 'Đã khoá vùng' : 'Mở khoá'); }
      return;
    }
    twoFinger = false;
    if (ui === 'run') pokeFab();   // chạm để hiện lại nút ⚙️
    const [x, y] = evPos(e);
    clearTimeout(pressTimer);
    pressTimer = setTimeout(() => { openPanel(); }, 900);
    if (ui === 'calib') {
      // kéo điểm gần nhất (nếu đủ 4), hoặc đặt điểm mới
      if (calPts.length === 4) { dragPt = nearestCal(x, y); dragStart = [x, y, calPts[dragPt].slice()]; }
      else { const b = s2b(x, y); calPts.push([clamp01(b[0]), clamp01(b[1])]); clearTimeout(pressTimer); }
    } else if (ui === 'edit') {
      const b = s2b(x, y); editRect = [clamp01(b[0]), clamp01(b[1]), clamp01(b[0]), clamp01(b[1])]; dragStart = true;
      clearTimeout(pressTimer);
    }
  }
  function onMove(e) {
    const [x, y] = evPos(e);
    if (dragPt >= 0 && ui === 'calib' && dragStart) {   // kéo tương đối
      const b = s2b(x, y), b0 = s2b(dragStart[0], dragStart[1]);
      calPts[dragPt] = [clamp01(dragStart[2][0] + (b[0] - b0[0])), clamp01(dragStart[2][1] + (b[1] - b0[1]))];
      clearTimeout(pressTimer);
    } else if (ui === 'edit' && dragStart) {
      const b = s2b(x, y); editRect[2] = clamp01(b[0]); editRect[3] = clamp01(b[1]); clearTimeout(pressTimer);
    } else clearTimeout(pressTimer);
  }
  function onEnd() { clearTimeout(pressTimer); dragPt = -1; dragStart = null; }
  function nearestCal(x, y) {
    let bi = 0, bd = Infinity; calPts.forEach((p, i) => { const s = b2s(p[0], p[1]); const d = Math.hypot(s[0] - x, s[1] - y); if (d < bd) { bd = d; bi = i; } }); return bi;
  }
  ov.addEventListener('touchstart', onStart, { passive: true });
  ov.addEventListener('touchmove', onMove, { passive: true });
  ov.addEventListener('touchend', onEnd);
  ov.addEventListener('touchcancel', onEnd);
  ov.addEventListener('mousedown', e => { onStart(e); ov.onmousemove = onMove; });
  ov.addEventListener('mouseup', () => { onEnd(); ov.onmousemove = null; });
  ov.addEventListener('contextmenu', e => e.preventDefault());

  // ===== Nút bảng điều khiển =====
  startBtn.addEventListener('click', () => { if (!gl && !initGL()) return; startCamera(); });
  modeCards.forEach(c => c.addEventListener('click', () => { setModeVal(c.dataset.mode); toast('Chế độ: ' + c.querySelector('b').textContent); }));
  fab.addEventListener('click', openPanel);
  closeBtn.addEventListener('click', hidePanel);
  scrim.addEventListener('click', hidePanel);
  function setAsp(v) { S.boardAspect = Math.max(0.3, Math.min(4, v || 1.5)); aspInput.value = +S.boardAspect.toFixed(3); refreshAspChips(); save(); }
  aspInput.addEventListener('change', () => setAsp(parseFloat(aspInput.value)));
  Array.from(aspChips.children).forEach(c => c.addEventListener('click', () => setAsp(+c.dataset.asp)));
  smoothInput.addEventListener('input', () => { S.smooth = smoothInput.value / 100; refreshSmooth(); save(); });
  detSel.addEventListener('change', () => { S.detW = parseInt(detSel.value, 10); save(); });
  dotChk.addEventListener('change', () => { S.showDot = dotChk.checked; save(); });
  toastChk.addEventListener('change', () => { S.toast = toastChk.checked; save(); });
  fillChk.addEventListener('change', () => { S.fill = fillChk.checked; save(); toast(S.fill ? 'Lấp đầy màn hình' : 'Thấy trọn bảng (có viền)'); if (running) draw(); });
  function refreshLock() { lockBtn.textContent = (locked ? '🔓 Mở khoá vùng' : '🔒 Khoá vùng'); }
  lockBtn.addEventListener('click', () => { locked = !locked; refreshLock(); toast(locked ? 'Đã khoá vùng' : 'Mở khoá'); });
  calibBtn.addEventListener('click', () => setUI('calib'));
  autocalBtn.addEventListener('click', () => setUI('autocal'));
  editBtn.addEventListener('click', () => { setModeVal('manual'); setUI('edit'); });
  clearCalBtn.addEventListener('click', () => { S.corners = null; S.calAspect = 0; save(); toast('Đã xoá căn chỉnh'); updateInfo(); });
  saveZoneBtn.addEventListener('click', () => {
    const name = 'Vùng ' + (S.zones.length + 1); S.zones.push({ name, rect: cur.slice() }); save(); fillZones(); toast('Đã lưu ' + name);
  });
  clearZoneBtn.addEventListener('click', () => { S.zones = []; save(); fillZones(); toast('Đã xoá vùng đã lưu'); });
  zoneSel.addEventListener('change', () => { const z = S.zones[zoneSel.value]; if (z) { S.manualRect = z.rect.slice(); setModeVal('manual'); toast('Dùng ' + z.name); } });

  // thanh thao tác (căn/chọn vùng)
  $('doneBtn').addEventListener('click', () => {
    if (ui === 'calib') {
      if (calPts.length < 4) { toast('Cần đủ 4 góc'); return; }
      S.corners = calPts.map(p => p.slice()); S.calAspect = video.videoWidth / video.videoHeight; save(); toast('✓ Đã căn góc');
    }
    if (ui === 'edit' && editRect) { S.manualRect = normRect(editRect); setModeVal('manual'); tgt = S.manualRect.slice(); toast('✓ Đã đặt vùng'); }
    setUI('run');
  });
  $('cancelBtn').addEventListener('click', () => setUI('run'));
  refreshLock();
  function normRect(r) { return [Math.min(r[0], r[2]), Math.min(r[1], r[3]), Math.max(r[0], r[2]), Math.max(r[1], r[3])]; }

  function fillZones() {
    zoneSel.innerHTML = '<option value="">— chọn vùng đã lưu —</option>';
    S.zones.forEach((z, i) => { const o = document.createElement('option'); o.value = i; o.textContent = z.name; zoneSel.appendChild(o); });
  }
  fillZones();

  // ===== Giữ sáng =====
  async function requestWake() {
    try { if ('wakeLock' in navigator && !wakeLock) { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); } } catch (e) { }
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && running) { requestWake(); video.play().catch(() => { }); } });

  // ===== Lưu trữ =====
  function load() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } }
  function save() { try { const o = {}; SAVE_KEYS.forEach(k => o[k] = S[k]); localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) { } }

  // ===== Hook kiểm thử =====
  window.__tc = {
    M, S,
    state: () => ({ ui, mode: S.mode, locked, cur: cur.slice(), tgt: tgt.slice(), corners: S.corners, calValid: calValid(), boardAspect: boardAspectNow() }),
    setCal: (corners, aspect) => { S.corners = corners; S.calAspect = aspect || (video.videoWidth / video.videoHeight) || 1; save(); },
    setMode: m => { setModeVal(m); },
    setLocked: v => { locked = !!v; },
    setUI, draw, detectMarkers, boardH, region,
    start: startCamera,
    // --- chỉ dùng cho kiểm thử: khởi tạo GL + chạy loop với video hiện có ---
    initGL: () => (gl ? true : initGL()),
    testRun: () => { if (!gl && !initGL()) return false; running = true; const gen = ++loopGen; loop(gen); return true; },
    stopRun: () => { running = false; loopGen++; },
    setTgt: r => { tgt = r.slice(); cur = r.slice(); }
  };

  window.addEventListener('resize', () => { if (running) draw(); });
  resize();
  listDevices();

  // ===== Trang in marker =====
  function printPage() {
    const dic = new AR.Dictionary('ARUCO_4X4_14');
    document.title = 'In marker · Camera chiếu bảng';
    const css = document.createElement('style');
    css.textContent = `body{background:#fff;color:#111;font-family:-apple-system,system-ui,sans-serif;margin:0;padding:16px}
      .bar{display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin-bottom:16px}
      label{font-size:14px} input{font-size:16px;width:70px;padding:6px}
      button{font-size:16px;padding:8px 16px;border-radius:8px;border:1px solid #2f7cf6;background:#2f7cf6;color:#fff}
      .grid{display:flex;flex-wrap:wrap;gap:20px} .mk{text-align:center}
      .mk svg{display:block;image-rendering:pixelated;border:1px solid #eee}
      .mk .cap{font-size:12px;margin-top:4px;color:#333}
      h2{font-size:16px;margin:18px 0 8px} @media print{.bar{display:none}}`;
    document.head.appendChild(css);
    document.body.innerHTML =
      '<div class="bar"><label>Kích thước mỗi marker: <input id="cm" type="number" value="10" min="3" max="30" step="0.5"> cm</label>' +
      '<button onclick="window.print()">In</button>' +
      '<span style="font-size:13px;color:#666">In thật 100% (không “vừa trang”). Giữ viền trắng quanh marker.</span></div>' +
      '<h2>Chế độ marker (2 góc chéo)</h2><div class="grid" id="g1"></div>' +
      '<h2>Tự căn góc (4 góc)</h2><div class="grid" id="g2"></div>';
    const mk = (id, name) => {
      const el = document.createElement('div'); el.className = 'mk';
      el.innerHTML = dic.generateSVG(id) + '<div class="cap">ID ' + id + ' · ' + name + '</div>';
      el.querySelector('svg').id = 'svg' + id; return el;
    };
    const g1 = document.getElementById('g1'), g2 = document.getElementById('g2');
    [[0, 'trái-trên'], [1, 'phải-dưới']].forEach(([i, n]) => g1.appendChild(mk(i, n)));
    [[10, 'trái-trên'], [11, 'phải-trên'], [12, 'phải-dưới'], [13, 'trái-dưới']].forEach(([i, n]) => g2.appendChild(mk(i, n)));
    const apply = () => { const cm = parseFloat(document.getElementById('cm').value) || 10; document.querySelectorAll('.mk svg').forEach(s => { s.style.width = cm + 'cm'; s.style.height = cm + 'cm'; }); };
    document.getElementById('cm').addEventListener('input', apply); apply();
  }
})();
