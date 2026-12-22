// Sinh file PDF vector chứa 6 marker ArUco (ID 0,1,10..13) để in dán lên bảng.
// In 100% (không "vừa trang"). Không cần thư viện ngoài.
const fs = require('fs'), path = require('path');
const AR = require('./aruco.trim.js').AR;
const dic = new AR.Dictionary('ARUCO_4X4_14');

const CM = 28.3464567;              // điểm (pt) mỗi cm
const A4W = 595.2756, A4H = 841.8898;
const TILE = 10 * CM;              // cả ô vuông (gồm viền trắng) = 10 cm; ô đen ~7,5 cm
const U = TILE / 8;

const f = n => (+n).toFixed(2);
const esc = s => s.replace(/[\\()]/g, m => '\\' + m);

function markerOps(id, mx, my) {
  const bits = dic.codeList[id];
  let s = `1 1 1 rg\n${f(mx)} ${f(my)} ${f(TILE)} ${f(TILE)} re f\n`;                       // nền trắng (quiet zone)
  s += `0 0 0 rg\n${f(mx + U)} ${f(my + U)} ${f(TILE - 2 * U)} ${f(TILE - 2 * U)} re f\n`;    // viền đen 6x6
  s += `1 1 1 rg\n`;
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) if (bits[y * 4 + x] === '1') {
    const cx = mx + (2 + x) * U, cy = my + TILE - (3 + y) * U;                                 // y=0 là hàng trên
    s += `${f(cx)} ${f(cy)} ${f(U)} ${f(U)} re f\n`;
  }
  return s;
}
function text(x, y, size, str) { return `BT /F1 ${size} Tf 0 0 0 rg ${f(x)} ${f(y)} Td (${esc(str)}) Tj ET\n`; }

// Nội dung từng trang: 2 marker, nhãn dưới mỗi cái; header tuỳ chọn ở trang đầu.
function pageContent(items, header) {
  const mx = (A4W - TILE) / 2;
  const tops = [A4H - 72 - TILE, A4H - 72 - TILE - 54 - TILE];
  let s = '';
  if (header) { s += text(mx, A4H - 44, 13, header[0]); s += text(mx, A4H - 62, 10, header[1]); }
  items.forEach((it, i) => {
    const my = tops[i];
    s += markerOps(it.id, mx, my);
    s += text(mx, my - 20, 13, it.label);
  });
  return s;
}

const pages = [
  pageContent(
    [{ id: 0, label: 'ID 0  -  CHE DO MARKER: dan goc TREN-TRAI' },
     { id: 1, label: 'ID 1  -  CHE DO MARKER: dan goc DUOI-PHAI' }],
    ['MARKER - Camera chieu bang', 'In 100% (tat "vua trang"). Giu nguyen vien trang quanh marker. O den ~7,5 cm.']),
  pageContent(
    [{ id: 10, label: 'ID 10  -  TU CAN GOC: dan goc TREN-TRAI' },
     { id: 11, label: 'ID 11  -  TU CAN GOC: dan goc TREN-PHAI' }]),
  pageContent(
    [{ id: 12, label: 'ID 12  -  TU CAN GOC: dan goc DUOI-PHAI' },
     { id: 13, label: 'ID 13  -  TU CAN GOC: dan goc DUOI-TRAI' }])
];

// ----- Dựng PDF -----
const objs = [];                     // objs[n] = chuỗi nội dung object n (1-based)
function add(n, body) { objs[n] = body; }

add(1, '<< /Type /Catalog /Pages 2 0 R >>');
add(3, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
const pageNums = [4, 6, 8], contNums = [5, 7, 9];
add(2, `<< /Type /Pages /Kids [${pageNums.map(n => n + ' 0 R').join(' ')}] /Count ${pageNums.length} >>`);
pages.forEach((c, i) => {
  add(pageNums[i], `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${f(A4W)} ${f(A4H)}] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contNums[i]} 0 R >>`);
  add(contNums[i], `<< /Length ${Buffer.byteLength(c, 'latin1')} >>\nstream\n${c}endstream`);
});

let pdf = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n';
const offsets = [];
const total = 9;
for (let n = 1; n <= total; n++) {
  offsets[n] = Buffer.byteLength(pdf, 'latin1');
  pdf += `${n} 0 obj\n${objs[n]}\nendobj\n`;
}
const xrefPos = Buffer.byteLength(pdf, 'latin1');
pdf += `xref\n0 ${total + 1}\n0000000000 65535 f \n`;
for (let n = 1; n <= total; n++) pdf += String(offsets[n]).padStart(10, '0') + ' 00000 n \n';
pdf += `trailer\n<< /Size ${total + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;

fs.writeFileSync(path.join(__dirname, '..', 'marker-in.pdf'), Buffer.from(pdf, 'latin1'));
console.log('Đã ghi marker-in.pdf,', Buffer.byteLength(pdf, 'latin1'), 'bytes · tile', (TILE / CM).toFixed(0), 'cm');
