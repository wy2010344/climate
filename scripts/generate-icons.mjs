/**
 * 生成 PWA 图标(纯 Node,无第三方图像库)。
 * 图形语义：墨色底 + 温度色带（蓝→绿→黄→橙→红）+ 一条气温曲线 + 末端探针点。
 * maskable 版本满底铺满方形、图案按 0.72 缩进安全区，避免被 Android 圆形遮罩裁掉。
 * 运行：node scripts/generate-icons.mjs
 */
import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";

const crcTable = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const name = Buffer.from(type, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([name, data])), 0);
  return Buffer.concat([len, name, data, crc]);
}

function encodePNG(size, rgba) {
  const stride = size * 4;
  const raw = Buffer.alloc((stride + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (stride + 1)] = 0; // filter: none
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function insideRoundRect(x, y, x0, y0, w, h, r) {
  const cx = Math.max(x0 + r, Math.min(x, x0 + w - r));
  const cy = Math.max(y0 + r, Math.min(y, y0 + h - r));
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
}

const RAMP = [
  [0.0, [31, 108, 159]], // 蓝
  [0.25, [52, 101, 56]], // 绿
  [0.5, [149, 100, 0]], // 黄
  [0.75, [154, 84, 17]], // 橙
  [1.0, [159, 47, 45]], // 红
];

function colorAt(t) {
  t = Math.max(0, Math.min(1, t));
  for (let i = 1; i < RAMP.length; i++) {
    if (t <= RAMP[i][0]) {
      const [p0, c0] = RAMP[i - 1];
      const [p1, c1] = RAMP[i];
      const k = (t - p0) / (p1 - p0);
      return c0.map((v, j) => Math.round(v + (c1[j] - v) * k));
    }
  }
  return RAMP[RAMP.length - 1][1];
}

/**
 * @param {number} size
 * @param {{ maskable?: boolean }} [opts]
 */
function makeIcon(size, { maskable = false } = {}) {
  const buf = Buffer.alloc(size * size * 4);
  const set = (x, y, r, g, b, a = 255) => {
    x = Math.round(x);
    y = Math.round(y);
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    const i = (y * size + x) * 4;
    if (a === 255) {
      buf[i] = r;
      buf[i + 1] = g;
      buf[i + 2] = b;
      buf[i + 3] = 255;
    } else {
      const k = a / 255;
      buf[i] = Math.round(buf[i] * (1 - k) + r * k);
      buf[i + 1] = Math.round(buf[i + 1] * (1 - k) + g * k);
      buf[i + 2] = Math.round(buf[i + 2] * (1 - k) + b * k);
      buf[i + 3] = Math.max(buf[i + 3], a);
    }
  };

  // 图案围绕画布中心缩放:maskable 收进 72% 安全区,普通图标保持满幅。
  const art = maskable ? 0.72 : 1;
  const mid = size / 2;
  const sx = (v) => mid + (v - mid) * art;
  const sw = (v) => v * art;

  // 背景:maskable 铺满整张(系统再裁成圆 / 圆角),普通图标留边并做圆角。
  if (maskable) {
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) set(x, y, 33, 31, 27);
    }
  } else {
    const pad = size * 0.04;
    const rad = size * 0.22;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (insideRoundRect(x, y, pad, pad, size - 2 * pad, size - 2 * pad, rad)) set(x, y, 33, 31, 27);
      }
    }
  }

  // 温度色带
  const bx = sx(size * 0.22);
  const by = sx(size * 0.2);
  const bw = sw(size * 0.56);
  const bh = sw(size * 0.52);
  const br = sw(size * 0.12);
  for (let y = Math.floor(by); y < by + bh; y++) {
    for (let x = Math.floor(bx); x < bx + bw; x++) {
      if (insideRoundRect(x, y, bx, by, bw, bh, br)) {
        const t = 1 - (y - by) / bh; // 下蓝上红
        set(x, y, ...colorAt(t));
      }
    }
  }

  // 气温曲线 + 末端探针:先按整幅坐标算曲线点,再统一缩放到安全区。
  const pts = [];
  for (let i = 0; i <= 48; i++) {
    const t = i / 48;
    const cx0 = size * 0.22 + size * 0.56 * 0.08 + t * size * 0.56 * 0.84;
    const cy0 =
      size * 0.2 + size * 0.52 * 0.72 - Math.sin(t * Math.PI * 1.6) * size * 0.52 * 0.38 - t * size * 0.52 * 0.1;
    pts.push([sx(cx0), sx(cy0)]);
  }
  const lw = Math.max(2.5, size * 0.022 * art);
  for (const [cx, cy] of pts) {
    for (let dy = -Math.ceil(lw / 2); dy <= Math.ceil(lw / 2); dy++) {
      for (let dx = -Math.ceil(lw / 2); dx <= Math.ceil(lw / 2); dx++) {
        if (dx * dx + dy * dy <= (lw / 2) ** 2) set(cx + dx, cy + dy, 255, 255, 255, 235);
      }
    }
  }
  const [ex, ey] = pts[pts.length - 1];
  const er = Math.max(5, size * 0.045 * art);
  for (let dy = -Math.ceil(er); dy <= Math.ceil(er); dy++) {
    for (let dx = -Math.ceil(er); dx <= Math.ceil(er); dx++) {
      if (dx * dx + dy * dy <= er * er) set(ex + dx, ey + dy, 255, 255, 255);
    }
  }
  return encodePNG(size, buf);
}

mkdirSync("public/icons", { recursive: true });
for (const size of [192, 512]) {
  const out = `public/icons/icon-${size}.png`;
  writeFileSync(out, makeIcon(size));
  console.log(`✓ ${out}`);
}
const maskOut = "public/icons/icon-maskable-512.png";
writeFileSync(maskOut, makeIcon(512, { maskable: true }));
console.log(`✓ ${maskOut}`);
