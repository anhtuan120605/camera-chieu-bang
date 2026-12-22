// Cắt aruco.js của js-aruco2: bỏ các từ điển lớn, chỉ giữ ARUCO_4X4_14
// = 14 mã đầu (ID 0..13) của DICT_4X4_1000 (OpenCV).
const fs = require('fs');
const path = require('path');
const src = fs.readFileSync(path.join(__dirname, 'aruco.js'), 'utf8');

const startMark = 'AR.DICTIONARIES = {';
const start = src.indexOf(startMark);
if (start < 0) throw new Error('Không tìm thấy AR.DICTIONARIES');
// kết thúc khối = dòng "};" đầu tiên ở cột 0 sau vị trí start
const endRel = src.indexOf('\n};', start);
if (endRel < 0) throw new Error('Không tìm thấy kết thúc khối từ điển');
const end = endRel + 3; // gồm "\n};"

const newBlock =
`AR.DICTIONARIES = {
  // 14 mã đầu (ID 0..13) của OpenCV DICT_4X4_1000. nBits=16 -> marker 4x4, viền 1 ô.
  ARUCO_4X4_14: {
    nBits: 16,
    tau: null,
    codeList: [[181,50],[15,154],[51,45],[153,70],[84,158],[121,205],[158,46],[196,242],[254,218],[207,86],[249,145],[17,167],[14,183],[42,15]]
  }
};`;

let out = src.slice(0, start) + newBlock + src.slice(end);
// đổi từ điển mặc định của Detector
out = out.replace("config.dictionaryName || 'ARUCO_MIP_36h12'", "config.dictionaryName || 'ARUCO_4X4_14'");

fs.writeFileSync(path.join(__dirname, 'aruco.trim.js'), out);
console.log('Đã ghi aruco.trim.js, dài', out.length, 'bytes');

// Kiểm tra load + dựng Detector + sinh SVG marker ID 0
const CV = require('./cv').CV;
const AR = require('./aruco.trim').AR;
const det = new AR.Detector({ dictionaryName: 'ARUCO_4X4_14' });
console.log('Detector OK, số mã trong từ điển =', det.dictionary.codeList.length, 'tau =', det.dictionary.tau);
const dic = new AR.Dictionary('ARUCO_4X4_14');
console.log('SVG marker 0 có', (dic.generateSVG(0).match(/<rect/g)||[]).length, 'rect');
console.log('markSize =', dic.markSize);
