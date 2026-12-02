/* Mô hình thiết kế tham số — NGUỒN SỰ THẬT DUY NHẤT cho 3D, bản vẽ, BOM, cắt vật liệu, sơ đồ điện và mô phỏng.
   Hai phương án: 'detailed' (bục + ống xả/tràn + đế) và 'simple' (đặt trên bàn, tự thi công nhanh).
   Đơn vị: mm. Trục: X sang phải, Y lên trên, Z hướng về người xem. y = 0 là mặt đế (chi tiết) hoặc mặt bàn (đơn giản). */
(function (root) {
  'use strict';

  // Linh kiện mua sẵn: kích thước DANH NGHĨA, sai lệch giữa các lô hàng ±1–2 mm → đo lại trước khi khoan/cắt.
  const SPEC = {
    hc: { pcbL: 45, pcbW: 20, canD: 16, canH: 12, pitch: 26, deadZone: 30, halfAngle: 15 },
    pump: { l: 45, w: 24, h: 33, outletOD: 7.5, minSubmerge: 15, qMax: 1.5, hMax: 1.0 }, // qMax L/phút ở cột áp 0, hMax m — ƯỚC TÍNH
    tube: { id: 6, od: 8 },
    mega: { l: 101.6, w: 53.3, h: 15 },
    megaBox: { l: 115, w: 66, h: 28 },
    relay: { l: 50, w: 26, h: 19 },
    // NodeMCU LoLin V3 (CH340G): 58 × 31, 2 hàng 15 chân cách 1,1″ (27,94 mm) — bản V3 rộng hơn V2 (0,9″), che kín cả test board
    node: { l: 58, w: 31, rowGap: 27.94, standoff: 25 },
    // YF-S401: dài kể cả 2 đầu ống 58, rộng 26, cao 35 (kể cả gờ ra dây); đầu ống Ø7 vừa ống ID 6. F ≈ 98 × Q (L/phút) — số nhà bán, hiệu chuẩn lại
    flow: { l: 58, w: 26, h: 35, barbOD: 7, barbL: 12, k: 98, qMin: 0.3, qMax: 6 },
    tbS: { l: 47, w: 35, h: 9 },
    // Khung cơ khí bản chi tiết (kích thước nhóm đang chế tạo): đế, bục, khung LCD, trụ sau + thanh ngang đỡ HC-SR04
    frame: { baseL: 600, baseW: 300, platX: 180, platZ: 180, lcdW: 120, lcdD: 50, lcdH: 80, barW: 60, barGap: 10 },
    lcd: { l: 80, w: 36, h: 22, winL: 72, winW: 25 },
    buzz: { l: 33, w: 13, h: 12 },
    ws: { l: 62, w: 20, t: 1.6 },
    abs: { l: 250, w: 80, h: 70, wall: 2.5 },
    sheet: { w: 600, h: 400 },
  };

  // Hai bình là chai Aquafina 1,5 L cắt bỏ phần cổ (cắt ở chân vai). Nhà sản xuất không công bố kích thước: số mặc định là danh nghĩa, đo chai thật rồi nhập lại.
  const PARAMS = [
    { key: 'tankD', label: 'Đường kính trong chai bình chứa', min: 70, max: 200, step: 1, def: 87, kind: 'measure', hint: 'Chai Aquafina 1,5 L ~87 mm. Đo thước kẹp ở đoạn thân thẳng' },
    { key: 'tankH', label: 'Chiều cao chai bình chứa sau khi cắt (đáy trong → mép cắt)', min: 120, max: 350, step: 1, def: 220, kind: 'measure', hint: 'Cắt ngang ở chân vai chai, chỗ thân hết thẳng' },
    { key: 'tankWall', label: 'Độ dày thành chai', min: 0.2, max: 4, step: 0.05, def: 0.3, kind: 'measure', hint: 'Chai PET nước suối ~0,25–0,35 mm' },
    { key: 'resD', label: 'Đường kính trong chai bình nguồn', min: 70, max: 200, step: 1, def: 87, kind: 'measure', hint: 'Chai Aquafina 1,5 L thứ hai' },
    { key: 'resH', label: 'Chiều cao chai bình nguồn sau khi cắt', min: 80, max: 350, step: 1, def: 220, kind: 'measure', hint: 'Cắt cùng chỗ với bình chứa' },
    { key: 'platformH', label: 'Chiều cao bục đỡ bình', min: 100, max: 400, step: 5, def: 200, kind: 'design', hint: 'Chỉ bản chi tiết. Lỗ xả phải cao hơn mặt nước tối đa của bình nguồn để nước tự chảy về', only: 'detailed' },
    { key: 'sheetT', label: 'Độ dày tấm Formex', options: [3, 5], def: 5, kind: 'design', hint: '5 mm cứng hơn, 3 mm dễ cắt hơn' },
  ];
  const VARIANTS = { detailed: 'Bản chi tiết', simple: 'Bản đơn giản' };

  const CLUSTERS = [
    { id: 'frame', name: 'Đế & khung', off: [0, -80, 0] },
    { id: 'source', name: 'Bình nguồn & bơm', off: [-170, 0, 110] },
    { id: 'tank', name: 'Bình chứa & khay hứng', off: [0, 110, 0] },
    { id: 'sensor', name: 'Giá đỡ & HC-SR04', off: [0, 240, 0] },
    { id: 'tubes', name: 'Ống dẫn nước', off: [0, 40, 230] },
    { id: 'elec', name: 'Mạch điều khiển', off: [190, 40, 0] },
  ];

  const KIND = {
    design: 'Thiết kế đề xuất — cắt/gia công theo số này',
    measure: 'Cần đo thực tế — số đang dùng là giả định, đo vật thật rồi nhập lại',
    nominal: 'Danh nghĩa nhà sản xuất — đo lại trước khi khoan/cắt',
  };

  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const r1 = (v) => Math.round(v * 10) / 10;
  const r0 = Math.round;

  function sanitize(input) {
    const p = {};
    for (const d of PARAMS) {
      let v = Number(input && input[d.key]);
      if (!Number.isFinite(v)) v = d.def;
      if (d.options) v = d.options.includes(v) ? v : d.def;
      else v = clamp(v, d.min, d.max);
      p[d.key] = v;
    }
    return p;
  }

  const polyLen = (pts) => pts.slice(1).reduce((s, q, i) => s + Math.hypot(q[0] - pts[i][0], q[1] - pts[i][1], q[2] - pts[i][2]), 0);

  // Xếp các miếng cắt lên tấm 600×400 theo kệ (shelf), mạch cắt 3 mm. Đủ tốt cho ≤ 15 miếng.
  function pack(pieces, SW, SH, kerf) {
    const items = [];
    pieces.forEach((pc) => {
      for (let i = 0; i < pc.qty; i++) items.push({ code: pc.qty > 1 ? `${pc.code}.${i + 1}` : pc.code, id: pc.id, name: pc.name, w: Math.max(pc.w, pc.h), h: Math.min(pc.w, pc.h) });
    });
    items.sort((a, b) => b.h - a.h || b.w - a.w);
    const sheets = [];
    for (const it of items) {
      if (it.w > SW || it.h > SH) { sheets.push({ oversize: true, w: it.w, h: it.h, pieces: [{ ...it, x: 0, y: 0 }] }); continue; }
      let placed = false;
      for (const sh of sheets) {
        if (sh.oversize) continue;
        for (const shelf of sh.shelves) {
          if (it.h <= shelf.h && shelf.x + it.w <= SW) { sh.pieces.push({ ...it, x: shelf.x, y: shelf.y }); shelf.x += it.w + kerf; placed = true; break; }
        }
        if (!placed && sh.y + it.h <= SH) {
          sh.shelves.push({ y: sh.y, h: it.h, x: it.w + kerf });
          sh.pieces.push({ ...it, x: 0, y: sh.y }); sh.y += it.h + kerf; placed = true;
        }
        if (placed) break;
      }
      if (!placed) sheets.push({ w: SW, h: SH, y: it.h + kerf, shelves: [{ y: 0, h: it.h, x: it.w + kerf }], pieces: [{ ...it, x: 0, y: 0 }] });
    }
    return sheets.map((s) => ({ oversize: !!s.oversize, w: s.w, h: s.h, pieces: s.pieces }));
  }

  // Sơ đồ chân Arduino Mega 2560 — dùng chung cho sơ đồ nối dây, bảng chân và mô phỏng.
  const PINS = [
    { from: 'HC-SR04 VCC / GND', to: '5V / GND (domino nguồn)', color: 'Đỏ / Đen', note: 'HC-SR04 chạy 5 V, cùng mức logic với Mega → không cần chia áp' },
    { from: 'HC-SR04 TRIG', to: 'D9', color: 'Vàng', note: 'Xung 10 µs' },
    { from: 'HC-SR04 ECHO', to: 'D10', color: 'Xanh lá', note: 'pulseIn(…, 30000) — quá 30 ms coi là mất tín hiệu' },
    { from: 'Water Sensor S', to: 'A0', color: 'Cam', note: 'Analog 0–1023; ướt khi > 300 (hiệu chỉnh thực tế)' },
    { from: 'Water Sensor +', to: 'D7', color: 'Đỏ', note: 'Chỉ cấp điện khi đọc (10 ms) → giảm ăn mòn điện phân' },
    { from: 'Relay IN', to: 'D6', color: 'Xanh dương', note: 'Module kích mức THẤP: ghi HIGH trước khi pinMode OUTPUT để bơm không nháy lúc khởi động' },
    { from: 'Relay VCC / GND', to: '5V / GND', color: 'Đỏ / Đen', note: 'Cuộn relay ~70 mA lấy từ nguồn 5 V chung, không qua chân I/O' },
    { from: 'Relay COM → NO', to: '+5V → Bơm (+)', color: 'Đỏ', note: 'Dùng tiếp điểm NO: mất điện/treo mạch → bơm TẮT' },
    { from: 'Bơm (−)', to: 'GND', color: 'Đen', note: 'Diode 1N4007 song song bơm, vạch về (+)' },
    { from: 'Buzzer I/O', to: 'D8', color: 'Nâu', note: 'Module còi 5 V' },
    { from: 'LCD I2C SDA / SCL', to: 'D20 / D21', color: 'Trắng / Xám', note: 'Địa chỉ 0x27 hoặc 0x3F — quét I2C để biết' },
    { from: 'YF-S401 đỏ / đen', to: '5V / GND (domino nguồn)', color: 'Đỏ / Đen', note: 'Cảm biến lưu lượng trên ống cấp, ~15 mA' },
    { from: 'YF-S401 vàng (xung)', to: 'D2 (ngắt ngoài)', color: 'Vàng', note: `attachInterrupt(digitalPinToInterrupt(2), …, FALLING) + INPUT_PULLUP. Q (L/phút) = số xung trong 1 s ÷ ${SPEC.flow.k} — hiệu chuẩn bằng ca đong` },
    { from: 'Mega TX1 (D18)', to: '1 kΩ → nút chia → NodeMCU RX', color: 'Tím nhạt', note: 'Nút chia nối 2 kΩ xuống GND: 5 V × 2/3 = 3,33 V. BẮT BUỘC — ESP8266 không chịu 5 V' },
    { from: 'NodeMCU TX', to: 'Mega RX1 (D19)', color: 'Hồng', note: '3,3 V đủ mức HIGH của Mega (≥ 3 V) → nối thẳng' },
    { from: 'NodeMCU VIN / GND', to: '5V / GND (domino nguồn)', color: 'Đỏ / Đen', note: 'Ổn áp 3,3 V có sẵn trên board. KHÔNG cấp 5 V vào chân 3V. Rút dây RX khi nạp code qua Micro USB (CH340G cũng nối vào RX)' },
    { from: 'Adapter 5 V 3 A', to: 'Jack DC → domino 5V/GND → chân 5V Mega', color: 'Đỏ / Đen', note: 'Rút adapter khi cắm USB nạp code (tránh 2 nguồn 5 V nối song song)' },
  ];

  // Ngân sách dòng trên nguồn 5 V và 3,3 V (giá trị điển hình từ datasheet/đo phổ biến — đo lại bằng đồng hồ).
  const POWER = [
    { name: 'Bơm chìm 5 V (chạy / khởi động)', rail: '5V', typ: 0.30, peak: 0.80 },
    { name: 'Cuộn relay 5 V', rail: '5V', typ: 0.07, peak: 0.07 },
    { name: 'Arduino Mega 2560', rail: '5V', typ: 0.08, peak: 0.10 },
    { name: 'LCD 1602 + đèn nền', rail: '5V', typ: 0.03, peak: 0.04 },
    { name: 'HC-SR04', rail: '5V', typ: 0.015, peak: 0.015 },
    { name: 'Còi buzzer', rail: '5V', typ: 0.03, peak: 0.03 },
    { name: 'Water Sensor (cấp khi đọc)', rail: '5V', typ: 0.01, peak: 0.02 },
    { name: 'NodeMCU V3 (VIN, ổn áp trên board)', rail: '5V', typ: 0.08, peak: 0.35 },
    { name: 'Cảm biến lưu lượng YF-S401', rail: '5V', typ: 0.015, peak: 0.015 },
  ];

  function compute(input, variantIn) {
    const v = variantIn === 'simple' ? 'simple' : 'detailed';
    const S_ = v === 'simple';
    const p = sanitize(input);
    const T = p.sheetT, m = 20, F = SPEC.frame, FL = SPEC.flow;
    const tankOD = p.tankD + 2 * p.tankWall, resOD = p.resD + 2 * p.tankWall;
    const has = { base: !S_, platform: !S_, drain: !S_, overflow: !S_, valve: !S_, splash: !S_ };

    // Khay hứng: chừa 15 mm quanh bình + dải phía trước đặt Water Sensor 62×20.
    const strip = 40;
    const tray = { inX: tankOD + 30, inZ: tankOD + 30 + strip, wallH: 25 };
    tray.outX = tray.inX + 2 * T; tray.outZ = tray.inZ + 2 * T;
    // Bình nguồn: chai trụ đứng thẳng trên đế/bàn, lòng chai từ y = thành đáy
    const res = { D: p.resD, OD: resOD, H: p.resH, wall: p.tankWall, yIn: p.tankWall };
    let base = null, plat = null, splash = null, x0, ctl, elecW = 0;
    const gapRP = 50, gapPE = 30;

    if (!S_) {
      plat = { X: F.platX, Z: F.platZ, H: p.platformH, z: 0 };
      x0 = -F.baseL / 2;
      base = { L: F.baseL, W: F.baseW, x0 };
      res.x = x0 + m + 20 + resOD / 2;
      plat.x = res.x + resOD / 2 + gapRP + plat.X / 2;
      splash = { x: plat.x + plat.X / 2 + gapPE / 2, z: 0, h: 80, len: base.W - 2 * m };
      elecW = x0 + base.L - m - (splash.x + gapPE / 2); // vùng mạch = phần đế còn lại bên phải vách chắn
      tray.x = plat.x; tray.y = p.platformH;
    } else {
      const gap = 40, A = SPEC.abs;
      const total = resOD + gap + tray.outX + gap + A.w;
      x0 = -total / 2;
      res.x = x0 + resOD / 2;
      tray.x = x0 + resOD + gap + tray.outX / 2; tray.y = 0;
      ctl = { x: x0 + total - A.w / 2, z: 0, L: A.l, W: A.w, H: A.h, wall: A.wall }; // hộp ABS: dài theo Z, LCD trên nắp
    }
    tray.z = 0;
    const tank = { x: tray.x, z: tray.z - strip / 2, D: p.tankD, OD: tankOD, H: p.tankH, wall: p.tankWall, y0: tray.y + T };
    tank.yIn = tank.y0 + p.tankWall; tank.rim = tank.yIn + p.tankH;
    res.z = tank.z;

    // Giá đỡ HC-SR04. Đơn giản: thanh mica 3 mm gác ngang miệng chai, 2 cữ hai bên.
    // Chi tiết: một trụ sau (3 lớp Formex dán chồng) sau vách B3 của bục + thanh ngang vươn ra trên miệng chai, cách mép cắt barGap.
    // Lỗ trên thanh đo từ tâm thanh; tâm chai nằm ở (0, dz).
    const bT = S_ ? 3 : T;
    const hcHoles = (dz) => [{ x: -SPEC.hc.pitch / 2, z: dz, d: 16.5, use: 'Đầu phát T' }, { x: SPEC.hc.pitch / 2, z: dz, d: 16.5, use: 'Đầu thu R' }, { x: 0, z: dz + 18, d: 8.5, use: 'Ống cấp nước' }];
    let bridge, post = null;
    if (S_) bridge = { l: r0(tankOD + 30), w: 60, t: bT, x: tank.x, z: tank.z, y: tank.rim, holes: hcHoles(0) };
    else {
      post = { w: F.barW, d: 3 * T, x: tank.x, z: plat.z - plat.Z / 2 - 1.5 * T, h: tank.rim + F.barGap };
      const z0 = post.z - post.d / 2, z1 = tank.z + 18 + 15; // từ mặt sau trụ tới quá lỗ ống cấp 15 mm
      bridge = { l: F.barW, w: r0(z1 - z0), t: bT, x: tank.x, z: (z0 + z1) / 2, y: post.h, post };
      bridge.holes = hcHoles(r1(tank.z - bridge.z));
    }
    const faceY = bridge.y + bT - SPEC.hc.canH;
    const S = faceY - tank.yIn;
    const measMax = Math.floor(S - SPEC.hc.deadZone);   // giới hạn đo được của HC-SR04 = 100 %
    const overflowH = has.overflow ? measMax : null;
    const drainH = 12;
    const usableH = measMax;

    // Bơm nằm giữa đáy chai nguồn (thân 45×24, đường chéo 51 < Ø trong chai)
    const pump = { l: SPEC.pump.l, w: SPEC.pump.w, h: SPEC.pump.h, x: res.x, z: res.z, y: res.yIn };
    pump.outletY = pump.y + pump.h + 8;
    const inlet = { x: tank.x, z: tank.z + 18 };
    const resEdge = res.x + resOD / 2;
    const trayLeft = tray.x - tray.outX / 2;
    const resMaxY = p.resH - 25; // mặt nước cao nhất nên châm trong chai nguồn

    // YF-S401 trên ống cấp, đứng thẳng, nước đi lên (đuổi hết bọt khí khỏi cánh quạt). rot: hướng mặt nắp của cảm biến (ra ngoài).
    // Chi tiết: dán vào mặt trái trụ sau. Đơn giản: ngay trên miệng chai nguồn, dây rút vào mép chai.
    const flow = S_ ? { x: pump.x, z: pump.z, y0: p.resH + 12, rot: -Math.PI / 2 }
      : { x: post.x - post.w / 2 - 11.5, z: post.z, y0: Math.max(p.resH, p.platformH) + 60, rot: Math.PI };
    flow.y1 = flow.y0 + FL.l;
    { const c = Math.cos(flow.rot), s = Math.sin(flow.rot), lx = 6, lz = FL.w / 2 + 3; // gờ ra dây: mặt bên (+z cục bộ), gần đầu ra
      flow.boss = [flow.x + lx * c + lz * s, flow.y0 + 40, flow.z - lx * s + lz * c]; }

    const tubes = {};
    let resInY = null;
    if (!S_) {
      const xEdge = plat.x - plat.X / 2, barTop = bridge.y + bT;
      // Ống cấp: miệng chai nguồn → dọc mặt trái trụ, qua YF-S401 → men cạnh trái thanh ngang → xuống lỗ Ø8.5
      tubes.pump = { pts: [[pump.x, pump.outletY, pump.z], [pump.x, p.resH - 20, pump.z], [pump.x, p.resH + 25, pump.z], [flow.x, flow.y0 - 25, flow.z], [flow.x, flow.y0, flow.z], [flow.x, flow.y1, flow.z],
        [flow.x, barTop + 6, flow.z], [flow.x, barTop + 6, inlet.z - 12], [inlet.x, barTop + 8, inlet.z], [inlet.x, tank.rim - 15, inlet.z]] };
      // Ống xả vào chai nguồn qua lỗ Ø8.5 khoét ở thành phải (chai cao hơn lỗ xả nên không đi qua miệng được), dốc xuống ≥ 30 mm
      resInY = r0(Math.min(p.resH - 15, tank.yIn + drainH - 30));
      tubes.drain = { pts: [[tank.x - tankOD / 2 + 2, tank.yIn + drainH, tank.z], [xEdge - 10, tank.yIn + drainH, tank.z], [resEdge + 14, resInY + 8, res.z], [resEdge - 6, resInY, res.z]] };
      const zo = tank.z - tankOD / 2 - 16; // ra sau 16 mm, còn cách mặt trước trụ
      tubes.overflow = { pts: [[tank.x, tank.yIn + overflowH, tank.z - tankOD / 2 + 2], [tank.x, tank.yIn + overflowH - 5, zo], [xEdge - 12, (tank.yIn + overflowH + p.resH) / 2, (zo + res.z) / 2], [res.x + 16, p.resH + 18, res.z + 18], [res.x + 16, resMaxY, res.z + 18]] };
    } else {
      // Đầu ống cấp nằm trên mức tối đa → không xi-phông ngược khi bơm tắt (hai bình cùng mặt bàn).
      tubes.pump = { pts: [[pump.x, pump.outletY, pump.z], [pump.x, flow.y0, pump.z], [pump.x, flow.y1, pump.z], [(resEdge + trayLeft) / 2, Math.max(flow.y1 + 25, tank.rim + 50), (pump.z + inlet.z) / 2], [inlet.x, tank.rim + 50, inlet.z], [inlet.x, tank.rim - 15, inlet.z]] };
    }
    // YF-S401 chiếm FL.l mm của tuyến ống cấp → ống cấp cắt 2 đoạn nối vào hai đầu cảm biến
    for (const k in tubes) { tubes[k].len = r0(polyLen(tubes[k].pts) - (k === 'pump' ? FL.l : 0)); tubes[k].cuts = k === 'pump' ? 2 : 1; }
    if (tubes.drain) { const d1 = tubes.drain.pts[1], d2 = tubes.drain.pts[2]; tubes.drain.valveAt = [(d1[0] + d2[0]) / 2, (d1[1] + d2[1]) / 2, (d1[2] + d2[2]) / 2]; }
    const tubeKeys = Object.keys(tubes);
    const tubeCut = (k) => r0(tubes[k].len * 1.1 + 50 * tubes[k].cuts);
    const tubeCutTotal = tubeKeys.reduce((s, k) => s + tubeCut(k), 0);
    const tubeBuyM = Math.ceil(tubeCutTotal / 500) * 0.5;

    // ---- Vị trí linh kiện điện tử ----
    const E = {};
    if (!S_) {
      const ex = splash.x + gapPE / 2 + elecW / 2, zb = base.W / 2 - m;
      E.zone = { x: ex, w: elecW };
      E.megaBox = { x: ex, z: -zb + SPEC.megaBox.w / 2, y: 0, rot: 0 };
      E.mega = { x: ex, z: E.megaBox.z, y: 3, rot: 0 };
      // NodeMCU trên 4 cọc đồng 25 mm (chân đực chĩa xuống, đầu Dupont cái chụp từ dưới); test board mini chỉ cắm cầu chia áp 1 kΩ / 2 kΩ
      E.node = { x: ex - 42, z: -30, y: 0, rot: 0 };
      E.tb = { x: ex - 42, z: 18, y: 0, l: SPEC.tbS.l, w: SPEC.tbS.w };
      E.relay = { x: ex + 55, z: 0, y: 0, rot: Math.PI / 2 };
      E.buzz = { x: ex + 52, z: 48, y: 0, rot: 0 };
      E.jack = { x: ex - 62, z: 50, y: 0 };
      // Khung LCD 120×50×80: mặt trước (cửa sổ) + 2 vách bên + nắp trên, hở lưng và đáy để luồn dây. z = tâm tấm mặt trước.
      E.lcdPanel = { x: ex, z: zb - 5 - T / 2, w: F.lcdW, h: F.lcdH, d: F.lcdD };
      E.lcd = { x: ex, z: E.lcdPanel.z - T / 2, y: 42, face: 'front' };
      // Kênh đi dây trên mặt đế (như bó dây gọn trên mô hình thật): dây nằm sát mặt đế, chạy vuông góc trong khe giữa các module,
      // xếp song song thành bó, buộc dây rút; chỉ rời kênh ngay cạnh chân cần cắm. Cáp ngoài vào vùng mạch dọc vách chắn.
      const left = splash.x + 10, back = -zb + SPEC.megaBox.w + 7, front = E.lcdPanel.z + T / 2 - F.lcdD - 6;
      E.harness = { y: 0, lines: [
        { id: 'back', axis: 'z', c: back, name: 'Kênh sau (trước hộp Mega)' },
        { id: 'mid', axis: 'z', c: (E.node.z + SPEC.node.w / 2 + E.tb.z - SPEC.tbS.w / 2) / 2, name: 'Kênh giữa (giữa NodeMCU và test board)' },
        { id: 'front', axis: 'z', c: front, name: 'Kênh trước (sau khung LCD)' },
        { id: 'left', axis: 'x', c: left, name: 'Kênh trái (dọc vách chắn)' },
        { id: 'center', axis: 'x', c: ex + 24, name: 'Kênh giữa NodeMCU – relay' },
        { id: 'right', axis: 'x', c: ex + 80, name: 'Kênh phải (mép đế)' },
      ], entry: { hc: [left, back], flow: [left, -30], ws: [left, 10], pumpW: [left, front] } };
    } else {
      const c = ctl, fl = c.wall;
      E.mega = { x: c.x, z: -c.L / 2 + fl + 8 + SPEC.mega.l / 2, y: fl + 6, rot: Math.PI / 2 };
      E.relay = { x: c.x - 20, z: 30, y: fl, rot: Math.PI / 2 };
      // Hộp chật, không đủ chỗ test board: NodeMCU nằm chỗ test board cũ, cầu chia áp hàn trên dây (bọc co nhiệt)
      E.node = { x: c.x + 19, z: 30, y: fl, rot: Math.PI / 2 };
      E.tb = null;
      E.buzz = { x: c.x, z: 82, y: fl, rot: Math.PI / 2 };
      E.jack = { x: c.x, z: c.L / 2 - fl - 12, y: fl };
      E.lcd = { x: c.x, z: -c.L / 2 + 60, y: c.H - fl, face: 'up' };
      E.boxHoles = [-60, -20, 20, 60]; // lỗ luồn cáp H2 trên vách trái: HC-SR04, Water Sensor, YF-S401, bơm
      const left = c.x - c.W / 2 + 2.5 + fl; // hộp chật: kênh sát thành, kênh giữa luồn khe relay – NodeMCU
      E.harness = { y: fl, lines: [
        { id: 'back', axis: 'z', c: E.mega.z + SPEC.mega.l / 2 + 6, name: 'Kênh ngang trước Mega' },
        { id: 'mid', axis: 'z', c: 61.5, name: 'Kênh ngang giữa (trước relay, NodeMCU)' },
        { id: 'front', axis: 'z', c: c.L / 2 - 24, name: 'Kênh ngang sau còi' },
        { id: 'left', axis: 'x', c: left, name: 'Kênh dọc thành trái (lỗ luồn cáp)' },
        { id: 'center', axis: 'x', c: E.relay.x + 16, name: 'Kênh dọc khe relay – NodeMCU' },
        { id: 'right', axis: 'x', c: c.x + c.W / 2 - 2.5 - fl, name: 'Kênh dọc thành phải' },
      ], entry: { hc: [left, -60], ws: [left, -20], flow: [left, 20], pumpW: [left, 60] } };
    }
    const wsPlate = { x: tank.x, z: tray.z + tray.inZ / 2 - strip / 2, y: tray.y + T };
    const megaTop = [E.mega.x, E.mega.y + 14, E.mega.z];
    const hcTop = faceY + SPEC.hc.canH + 4;
    let wires;
    const en = E.harness.entry;
    if (!S_) {
      // HC-SR04 và YF-S401: cáp men thanh ngang rồi dọc trụ sau (mặt phải / mặt lưng) xuống, chạy sau vách B3 của bục, vượt vách chắn
      const pr = post.x + post.w / 2 + 4, pb = post.z - post.d / 2 - 4, barTop = bridge.y + bT;
      wires = {
        hc: { name: 'Cáp HC-SR04 (4 lõi)', pts: [[tank.x + 18, hcTop, tank.z - 8], [pr + 3, barTop + 3, tank.z - 22], [pr, barTop - 12, post.z], [pr, barTop - 40, post.z], [pr, splash.h + 40, post.z], [pr, splash.h + 12, post.z], [pr + 14, splash.h + 12, post.z], [splash.x, splash.h + 12, post.z], [en.hc[0], splash.h - 20, en.hc[1]], [en.hc[0], 1.3, en.hc[1]]] },
        flow: { name: 'Cáp YF-S401 (3 lõi)', pts: [flow.boss, [flow.boss[0], flow.boss[1] - 8, flow.boss[2] - 3], [post.x - post.w / 2 + 8, flow.y0 + 8, flow.boss[2] - 3], [post.x, flow.y0 - 20, pb], [post.x + 10, splash.h + 40, pb], [post.x + 14, splash.h + 22, pb], [splash.x, splash.h + 14, post.z - 8], [en.flow[0], splash.h - 20, en.flow[1]], [en.flow[0], 1.2, en.flow[1]]] },
        ws: { name: 'Cáp Water Sensor (3 lõi)', pts: [[wsPlate.x + 28, wsPlate.y + 2, wsPlate.z], [tray.x + tray.outX / 2 + 6, tray.y + T + tray.wallH + 8, wsPlate.z], [plat.x + plat.X / 2 - 3, tray.y + 7, wsPlate.z], [plat.x + plat.X / 2 + 6, tray.y - 5, wsPlate.z], [plat.x + plat.X / 2 + 6, tray.y - 30, wsPlate.z], [splash.x, splash.h + 12, 14], [en.ws[0], splash.h - 20, en.ws[1]], [en.ws[0], 1.1, en.ws[1]]] },
        pumpW: { name: 'Dây nguồn bơm (2 lõi)', pts: [[pump.x - 14, pump.y + pump.h, pump.z], [pump.x - 14, p.resH - 30, pump.z], [pump.x - 14, p.resH + 8, pump.z + 18], [res.x - 8, p.resH + 6, res.z + resOD / 2 + 5], [res.x, p.resH - 40, res.z + resOD / 2 + 6], [resEdge + 12, 35, base.W / 2 - 30], [splash.x, splash.h + 10, base.W / 2 - 34], [en.pumpW[0], splash.h - 20, en.pumpW[1] + 2], [en.pumpW[0], 1.2, en.pumpW[1]]] },
      };
    } else {
      const hx = ctl.x - ctl.W / 2;
      wires = {
        hc: { name: 'Cáp HC-SR04 (4 lõi)', pts: [[tank.x + 18, hcTop, tank.z - 8], [tank.x + 18, tank.rim + 30, tank.z - 30], [hx - 25, tank.rim * 0.5, -60], [hx, 40, -60], [hx + 4, 12, -60], [en.hc[0], ctl.wall + 1.3, -60]] },
        flow: { name: 'Cáp YF-S401 (3 lõi)', pts: [flow.boss, [flow.boss[0] - 4, flow.boss[1] - 6, flow.boss[2]], [res.x - resOD / 2 - 6, p.resH + 8, res.z], [res.x - resOD / 2 - 6, 30, res.z + 20], [res.x - 15, 6, res.z + resOD / 2 + 14], [trayLeft - 6, 6, tray.outZ / 2 + 10], [hx - 15, 8, tray.outZ / 2 + 10], [hx, 40, 20], [hx + 4, 12, 20], [en.flow[0], ctl.wall + 1.2, 20]] },
        ws: { name: 'Cáp Water Sensor (3 lõi)', pts: [[wsPlate.x + 28, wsPlate.y + 2, wsPlate.z], [tray.x + tray.outX / 2 + 5, tray.y + T + tray.wallH + 8, wsPlate.z], [hx - 12, 12, -20], [hx, 40, -20], [hx + 4, 12, -20], [en.ws[0], ctl.wall + 1.1, -20]] },
        pumpW: { name: 'Dây nguồn bơm (2 lõi)', pts: [[pump.x - 14, pump.y + pump.h, pump.z], [pump.x - 14, p.resH - 30, pump.z], [pump.x - 14, p.resH + 8, pump.z + 18], [res.x - 8, p.resH + 6, res.z + resOD / 2 + 5], [res.x, p.resH - 40, res.z + resOD / 2 + 6], [resEdge + 10, 8, tray.outZ / 2 + 25], [hx - 12, 8, tray.outZ / 2 + 25], [hx, 40, 60], [hx + 4, 12, 60], [en.pumpW[0], ctl.wall + 1.2, 60]] },
      };
    }
    // Cáp ngoài tới điểm vào kênh + lõi đi theo kênh tới chân xa nhất (ước theo Manhattan) + 100 mm dư
    const dest = { hc: megaTop, ws: megaTop, flow: megaTop, pumpW: [E.relay.x, 0, E.relay.z] };
    for (const k in wires) { const e = en[k]; wires[k].len = r0(polyLen(wires[k].pts)); wires[k].coreLen = r0(Math.abs(dest[k][0] - e[0]) + Math.abs(dest[k][2] - e[1]) + 40); }
    const cut = (w) => Math.ceil((w.len + w.coreLen + 100) / 100) / 10;
    const cable4M = cut(wires.hc) + cut(wires.ws) + cut(wires.flow);
    const cable2M = cut(wires.pumpW);

    // ---- Danh sách cắt (Formex: xếp tấm; mica và gia công hộp: liệt kê riêng) ----
    const pieces = [];
    if (!S_) {
      const wallH = p.platformH - T;
      pieces.push(
        { code: 'A', id: 'base', name: 'Đế', w: r0(base.L), h: r0(base.W), qty: 1, holes: [], note: 'Bo góc R5, dán 4 chân cao su' },
        { code: 'B1', id: 'platform', name: 'Mặt bục', w: r0(plat.X), h: r0(plat.Z), qty: 1, holes: [], note: 'Dán lên 3 vách B2, B3' },
        { code: 'B2', id: 'platform', name: 'Vách bục trái/phải', w: r0(plat.Z), h: r0(wallH), qty: 2, holes: [], note: 'Đứng theo phương Z' },
        { code: 'B3', id: 'platform', name: 'Vách bục sau', w: r0(plat.X - 2 * T), h: r0(wallH), qty: 1, holes: [], note: 'Mặt trước để hở đi dây' });
    }
    pieces.push(
      { code: 'C1', id: 'tray', name: 'Đáy khay hứng', w: r0(tray.outX), h: r0(tray.outZ), qty: 1, holes: [], note: 'Trét silicone mép trong' },
      { code: 'C2', id: 'tray', name: 'Vách khay dọc (trái/phải)', w: r0(tray.outZ), h: tray.wallH, qty: 2, holes: has.drain ? [{ x: r0(tray.outZ / 2 + (tank.z - tray.z)), y: r0(p.tankWall + drainH), d: 8.5, note: 'chỉ vách TRÁI, đo từ đầu sau' }] : [], note: 'Dán đứng trên mép đáy C1' },
      { code: 'C3', id: 'tray', name: 'Vách khay ngang (trước/sau)', w: r0(tray.outX - 2 * T), h: tray.wallH, qty: 2, holes: [], note: 'Kẹp giữa hai vách C2' });
    if (!S_) {
      pieces.push(
        { code: 'D1', id: 'bridge', name: 'Thanh ngang đỡ HC-SR04', w: bridge.w, h: bridge.l, qty: 1, holes: bridge.holes, note: 'Lỗ Ø16.5 cách tâm 26 — đo lại HC-SR04. Dán lên đỉnh trụ D2' },
        { code: 'D2', id: 'bridge', name: 'Thanh trụ sau', w: r0(post.h), h: post.w, qty: 3, holes: [], note: `Dán chồng 3 lớp thành trụ ${post.w}×${post.d} mm, dán vào lưng vách B3` },
        { code: 'D3', id: 'bridge', name: 'Ke góc trụ – thanh ngang', w: 40, h: 40, qty: 1, holes: [], note: 'Cắt chéo thành 2 tam giác, dán dưới mối D1–D2' },
        { code: 'E', id: 'splash', name: 'Vách chắn nước', w: r0(splash.len), h: splash.h, qty: 1, holes: [], note: 'Ngăn nước bắn sang mạch' },
        { code: 'E2', id: 'lcdPanel', name: 'Mặt trước khung LCD', w: F.lcdW, h: F.lcdH, qty: 1, holes: [{ x: 0, z: 0, d: 0, rect: [SPEC.lcd.winL, SPEC.lcd.winW], use: 'Cửa sổ LCD' }], note: 'Cửa sổ 72×25, 4 lỗ Ø3 cách 75×31 (đo lại LCD)' },
        { code: 'E3', id: 'lcdPanel', name: 'Vách bên khung LCD', w: F.lcdD - T, h: F.lcdH - T, qty: 2, holes: [], note: 'Dán sau mép trái/phải của E2' },
        { code: 'E4', id: 'lcdPanel', name: 'Nắp trên khung LCD', w: F.lcdW, h: F.lcdD - T, qty: 1, holes: [], note: 'Phủ lên 2 vách E3; lưng và đáy để hở luồn dây' });
    }
    const micaPieces = S_ ? [
      { code: 'M1', id: 'bridge', name: 'Thanh đỡ HC-SR04 (mica 3 mm)', w: bridge.l, h: bridge.w, qty: 1, holes: bridge.holes, note: 'Khoan mũi khoét Ø16.5; mica giòn — khoan chậm, kê gỗ phía dưới' },
      { code: 'M2', id: 'bridge', name: 'Cữ chặn (mica 3 mm)', w: 15, h: 10, qty: 2, holes: [], note: 'Dán keo 502 dưới M1, sát ngoài miệng bình' },
    ] : [];
    const boxMods = S_ ? [
      { code: 'H1', where: 'Nắp hộp ABS', what: `Cửa sổ LCD ${SPEC.lcd.winL}×${SPEC.lcd.winW} mm + 4 lỗ Ø3 (lỗ bắt LCD cách 75×31)`, how: 'Khoan 4 lỗ góc Ø4 rồi cắt bằng dao rọc nóng/cưa lọng mini, dũa phẳng' },
      { code: 'H2', where: 'Vách hộp phía bình chứa', what: `${E.boxHoles.length} lỗ Ø8 cách nhau 40 mm, cao 40 mm từ đáy`, how: 'Luồn cáp HC-SR04, Water Sensor, dây bơm, YF-S401; bọc gen hoặc keo nến chống nước' },
      { code: 'H3', where: 'Vách đầu hộp', what: '1 lỗ Ø8 cho dây adapter', how: 'Thắt nút dây bên trong chống giật' },
      { code: 'H4', where: 'Đáy hộp', what: '4 lỗ Ø3 bắt cọc đồng Mega (theo lỗ trên board)', how: 'Đặt Mega lên, chấm bút qua lỗ board rồi khoan' },
    ] : [{ code: 'H1', where: 'Hộp mica Mega', what: '1 lỗ Ø8 cạnh hộp cho bó dây tín hiệu', how: 'Khoan chậm, kê gỗ' },
      { code: 'H2', where: 'Chai bình nguồn, thành phải', what: `1 lỗ Ø8.5, tâm cao ${resInY} mm từ đáy chai`, how: 'Đục bằng que kim loại hơ nóng; luồn ống xả 10 mm vào trong, trét silicone kín' }];
    const sheets = pack(pieces, SPEC.sheet.w, SPEC.sheet.h, 3);
    const stdSheets = sheets.filter((s) => !s.oversize).length;
    const bigPieces = sheets.filter((s) => s.oversize);
    const formexArea = pieces.reduce((s, pc) => s + pc.w * pc.h * pc.qty, 0);

    // ---- Thể tích & cảnh báo kỹ thuật ----
    const tankArea = Math.PI * (p.tankD / 2) ** 2;
    const resArea = Math.PI * (p.resD / 2) ** 2;
    const tankUsableL = tankArea * usableH / 1e6;
    const resUsableL = resArea * (resMaxY - SPEC.pump.minSubmerge) / 1e6;
    const inletY = Math.max(...tubes.pump.pts.map((q) => q[1])) + SPEC.tube.od / 2; // đỉnh cao nhất của ống cấp
    // Hệ kín: nước xả/tràn về lại bình nguồn. Tổng nước nên châm = bình chứa ở giới hạn cứng 97 % + bơm còn ngập (minSub + 10 mm);
    // bình chứa cạn thì toàn bộ số nước đó phải nằm gọn trong chai nguồn (dưới miệng 5 mm).
    const waterL = (tankArea * 0.97 * usableH + resArea * (SPEC.pump.minSubmerge + 10)) / 1e6, fillY = r0(waterL * 1e6 / resArea);
    const headTypM = (inletY - (fillY + SPEC.pump.minSubmerge + 10) / 2) / 1000; // cột áp lúc mặt nước chai nguồn ở giữa tầm
    const qTyp = Math.max(0.05, SPEC.pump.qMax * (1 - headTypM / SPEC.pump.hMax));
    const warnings = [];
    if (resUsableL < 0.85 * tankUsableL) warnings.push({ lvl: 'danger', msg: `Bình nguồn chỉ chứa ~${r1(resUsableL)} L hữu dụng, chưa đủ nâng bình chứa tới 85 % (${r1(0.85 * tankUsableL)} L): bơm sẽ chạy khô.` });
    else if (resUsableL < 1.2 * tankUsableL) warnings.push({ lvl: fillY > p.resH - 5 ? 'danger' : 'warn', msg: `Hai chai gần bằng nhau (nguồn ~${r1(resUsableL)} L hữu dụng, bình chứa ${r1(tankUsableL)} L): châm đúng tổng ~${r1(waterL)} L — bình chứa cạn thì nước trong chai nguồn tới vạch ${fillY} mm (miệng ${p.resH} mm). Ít hơn thì bơm hút khô trước khi đầy, nhiều hơn thì nước xả về tràn chai nguồn.` });
    if (!S_ && tank.yIn + drainH < resMaxY + 15) warnings.push({ lvl: 'danger', msg: `Bục thấp: lỗ xả (${r0(tank.yIn + drainH)} mm) phải cao hơn mặt nước tối đa trong chai nguồn + 15 mm (${resMaxY + 15} mm) để nước tự chảy về.` });
    if (!S_ && (tray.outX > plat.X || tray.outZ > plat.Z)) warnings.push({ lvl: 'danger', msg: `Khay ${r0(tray.outX)}×${r0(tray.outZ)} mm không nằm gọn trên mặt bục ${plat.X}×${plat.Z} mm: chai quá to.` });
    if (!S_ && elecW < 175) warnings.push({ lvl: 'danger', msg: `Vùng mạch trên đế còn ${r0(elecW)} mm, cần ≥ 175 mm cho hộp Mega và khung LCD: chai nguồn quá to so với đế ${F.baseL} mm.` });
    const beamR = S * Math.tan(SPEC.hc.halfAngle * Math.PI / 180);
    if (beamR > p.tankD / 2 - 5) warnings.push({ lvl: 'warn', msg: `Chùm siêu âm (±15°) rộng ${r0(2 * beamR)} mm ở đáy, sát thành bình Ø${p.tankD} (khe < 5 mm mỗi bên): có thể dội từ thành khi nước cạn. Giữ ngưỡng thấp ≥ 20 % hoặc dùng bình rộng hơn.` });
    if (headTypM > 0.7 * SPEC.pump.hMax) warnings.push({ lvl: 'warn', msg: `Cột áp ~${r1(headTypM * 100)} cm gần giới hạn bơm mini: lưu lượng còn ~${r1(qTyp)} L/phút. Hạ bục hoặc bình thấp hơn.` });
    if (usableH < 60) warnings.push({ lvl: 'warn', msg: 'Mức hữu dụng < 60 mm: dải điều khiển quá hẹp so với sai số ±3 mm của HC-SR04.' });
    if (S_) warnings.push({ lvl: 'info', msg: `Bản đơn giản không có ống tràn: nếu điều khiển hỏng, nước tràn miệng bình xuống khay → Water Sensor báo rò rỉ và khóa bơm. Đầu ống cấp nằm cao hơn mức tối đa ${r0(tank.rim - 15 - tank.yIn - usableH)} mm nên không xi-phông ngược.` });
    if (bigPieces.length) warnings.push({ lvl: 'info', msg: `Có miếng lớn hơn tấm 600×400 (${bigPieces.map((s) => s.pieces[0].name).join(', ')}): nhờ tiệm quảng cáo cắt từ tấm khổ 1220×2440.` });
    // Mọi tải lấy từ adapter 5 V (NodeMCU tự hạ 3,3 V bằng ổn áp trên board)
    const peak5 = POWER.reduce((s, x) => s + x.peak, 0);
    const typ5 = POWER.reduce((s, x) => s + x.typ, 0);

    // ---- BOM (giá Điện tử Spider tra ngày 18/11/2026; mục khác: tham khảo thị trường) ----
    const SPd = 'Điện tử Spider';
    const sp = (slug) => 'https://dientuspider.com/shop/product/' + slug;
    const mk = 'Thị trường';
    const sheetPrice = T === 5 ? 35000 : 22000;
    const bom = [
      { id: 'mega', cat: 'Điện tử', name: 'Arduino Mega 2560 R3 (chip nạp CH340, kèm cáp)', spec: '5 V logic, 54 I/O, 4 UART', qty: 1, unit: 'cái', price: 350000, where: SPd, url: sp('arduino-mega2560-chip-nap-ch34'), kind: 'nominal' },
      { id: 'hcsr04', cat: 'Điện tử', name: 'Cảm biến siêu âm HC-SR04', spec: '5 V, 2–400 cm, góc ±15°', qty: 1, unit: 'cái', price: 25000, where: SPd, url: sp('cam-bien-sieu-am-hc-sr04'), kind: 'nominal' },
      { id: 'ws', cat: 'Điện tử', name: 'Module Water Sensor (cảm biến mực nước 62×20 mm)', spec: 'Analog S, +, −. Spider không bán — thay được bằng “Cảm biến mưa” 18.000 đ', qty: 1, unit: 'cái', price: 15000, where: mk + ' (Shopee, Hshop, Nhật Tảo)', kind: 'nominal' },
      { id: 'relay', cat: 'Điện tử', name: 'Module 1 Relay 5VDC', spec: 'Kích mức thấp, tiếp điểm 10 A', qty: 1, unit: 'cái', price: 20000, where: SPd, url: sp('module-1-relay-5vdc'), kind: 'nominal' },
      { id: 'pump', cat: 'Điện tử', name: 'Bơm chìm mini 5V', spec: 'Đầu ra Ø7.5 mm, ~0.2–0.4 A', qty: 1, unit: 'cái', price: 20000, where: SPd, url: sp('bom-chim-mini-5v'), kind: 'nominal' },
      { id: 'nodemcu', cat: 'Điện tử', name: 'Kit Wi-Fi NodeMCU LoLin V3 ESP8266 (CH340G)', spec: 'ESP-12E, Micro USB nạp trực tiếp, ổn áp 3,3 V trên board. Board 58×31 mm, 2 hàng chân cách 27,9 mm (bản rộng)', qty: 1, unit: 'cái', price: 75000, where: mk + ' (Spider, Hshop, Shopee)', kind: 'nominal' },
      { id: 'flow', cat: 'Điện tử', name: 'Cảm biến lưu lượng nước YF-S401', spec: `0,3–6 L/phút, Hall 3 dây, đầu ống Ø7 vừa ống ID 6. F ≈ ${SPEC.flow.k} × Q (hiệu chuẩn lại)`, qty: 1, unit: 'cái', price: 72000, where: 'Nshop', url: 'https://nshopvn.com/product/cam-bien-luu-luong-nuoc-may-pha-che', kind: 'nominal' },
      { id: 'lcd', cat: 'Điện tử', name: 'LCD 1602 xanh lá', spec: '16×2 ký tự, 5 V', qty: 1, unit: 'cái', price: 45000, where: SPd, url: sp('lcd-1602-xanh-la'), kind: 'nominal' },
      { id: 'i2c', cat: 'Điện tử', name: 'Module I2C LCD (PCF8574)', spec: 'Hàn sau LCD, chỉ 4 dây', qty: 1, unit: 'cái', price: 20000, where: SPd, url: sp('module-i2c-lcd'), kind: 'nominal' },
      { id: 'buzzer', cat: 'Điện tử', name: 'Module còi buzzer 5V', spec: 'Còi chip có transistor', qty: 1, unit: 'cái', price: 12000, where: SPd, url: sp('module-coi-buzzer-5v'), kind: 'nominal' },
      { id: 'adapter', cat: 'Điện tử', name: 'Adapter 5V 3A', spec: `Đủ dòng: đỉnh ~${r1(peak5)} A, điển hình ~${r1(typ5)} A`, qty: 1, unit: 'cái', price: 55000, where: SPd, url: sp('adapter-5v-3a'), kind: 'nominal' },
      { id: 'jackDC', cat: 'Điện tử', name: 'Mạch ra chân jack DC cái', spec: '5.5×2.1 mm', qty: 1, unit: 'cái', price: 8000, where: SPd, url: sp('mach-ra-chan-jack-dc-cai'), kind: 'nominal' },
      { id: 'domino', cat: 'Điện tử', name: 'Domino 2P KF301 5.08 mm', spec: 'Chia nguồn 5V/GND', qty: 3, unit: 'cái', price: 1500, where: SPd, url: sp('domino-2p-xanh-duong-kf301-508'), kind: 'nominal' },
      { id: 'diode', cat: 'Điện tử', name: 'Diode 1N4007', spec: 'Dập xung ngược song song bơm', qty: 2, unit: 'cái', price: 500, where: SPd, url: sp('diode-1n4007'), kind: 'nominal' },
      { id: 'cap', cat: 'Điện tử', name: 'Tụ 470 µF 25 V', spec: 'Đặt ngay tại domino nguồn 5 V', qty: 1, unit: 'cái', price: 1000, where: SPd, url: sp('tu-470uf-25v'), kind: 'nominal' },
      { id: 'res', cat: 'Điện tử', name: 'Trở 1/4W (gói 50 con)', spec: `1 gói 1 kΩ + 1 gói 2 kΩ: chia áp TX Mega → RX NodeMCU (3,33 V)${S_ ? ', hàn trên dây, bọc co nhiệt' : ''}`, qty: 2, unit: 'gói', price: 5000, where: SPd, url: sp('tro-14w-50-con'), kind: 'nominal' },
      ...(S_ ? [] : [{ id: 'tb', cat: 'Điện tử', name: 'Test board nhựa mini SYB-170', spec: '47×35 mm, cắm cầu chia áp 1 kΩ / 2 kΩ (không cần hàn)', qty: 1, unit: 'cái', price: 7000, where: SPd, url: sp('test-board-nhua-mini-syb-170'), kind: 'nominal' }]),
      { id: 'jumpMM', cat: 'Điện tử', name: 'Dây cắm testboard đực–đực 20 cm', spec: '20 sợi', qty: 1, unit: 'bó', price: 10000, where: SPd, url: sp('day-cam-testboard-duc-duc-20cm'), kind: 'nominal' },
      { id: 'jumpMF', cat: 'Điện tử', name: 'Dây cắm testboard đực–cái 20 cm', spec: '20 sợi', qty: 1, unit: 'bó', price: 10000, where: SPd, url: sp('day-cam-testboard-duc-cai-20cm'), kind: 'nominal' },
      { id: 'jumpFF', cat: 'Điện tử', name: 'Dây cắm testboard cái–cái 20 cm', spec: '20 sợi, chụp lên chân đực NodeMCU', qty: 1, unit: 'bó', price: 10000, where: SPd, url: sp('day-cam-testboard-cai-cai-20cm'), kind: 'nominal' },
      { id: 'cable4', cat: 'Điện tử', name: 'Cáp chống nhiễu 4 lõi', spec: `HC-SR04 ${r0(wires.hc.len)} mm + Water Sensor ${r0(wires.ws.len)} mm + YF-S401 ${r0(wires.flow.len)} mm, đã cộng 100 mm/đầu`, qty: r1(cable4M), unit: 'm', price: 8000, where: SPd, url: sp('cap-chong-nhieu-4-loi-1-met'), kind: 'design' },
      { id: 'cable2', cat: 'Điện tử', name: 'Dây đôi đỏ–đen 2×0.5 mm²', spec: `Nối dài dây bơm, tuyến ${r0(wires.pumpW.len)} mm`, qty: r1(cable2M), unit: 'm', price: 6000, where: mk + ' (cửa hàng điện)', kind: 'design' },
      { id: 'heatshrink', cat: 'Điện tử', name: 'Ống co nhiệt', spec: 'Bọc mối hàn dây cảm biến', qty: 1, unit: 'm', price: 3000, where: SPd, url: sp('ong-co-nhiet'), kind: 'nominal' },
      { id: 'standoff', cat: 'Điện tử', name: 'Cọc đồng M3 + ốc (bộ 10)', spec: `Bắt Mega, LCD và NodeMCU (4 cọc ${SPEC.node.standoff} mm)`, qty: 2, unit: 'bộ', price: 15000, where: mk, kind: 'nominal' },
      { id: 'usb', cat: 'Điện tử', name: 'Cáp Micro USB có dây dữ liệu', spec: 'Nạp firmware NodeMCU (cáp chỉ sạc không nạp được)', qty: 1, unit: 'sợi', price: 15000, where: mk, kind: 'nominal', have: true },
      S_ ? { id: 'absBox', cat: 'Khung & vật liệu', name: 'Hộp nhựa ABS chống nước 250×80×70', spec: 'Hộp mạch điều khiển, LCD gắn trên nắp', qty: 1, unit: 'cái', price: 85000, where: SPd, url: sp('hop-nhua-abs-chong-nuoc-250x80'), kind: 'nominal' }
        : { id: 'megaBox', cat: 'Khung & vật liệu', name: 'Hộp mica đựng Arduino Mega2560', spec: '~115×66×28 mm (đo lại)', qty: 1, unit: 'cái', price: 28000, where: SPd, url: sp('hop-mica-dung-arduino-mega2560'), kind: 'nominal' },

      { id: 'tank', cat: 'Nước & ống', name: 'Chai Aquafina 1,5 L (cắt bỏ cổ) — bình chứa', spec: `Ø trong ${p.tankD} × cao ${p.tankH} mm sau khi cắt, thành ${p.tankWall} mm`, qty: 1, unit: 'chai', price: 9000, where: mk + ' (tạp hóa)', kind: 'measure' },
      { id: 'reservoir', cat: 'Nước & ống', name: 'Chai Aquafina 1,5 L (cắt bỏ cổ) — bình nguồn', spec: `Ø trong ${p.resD} × cao ${p.resH} mm sau khi cắt, ~${r1(resArea * p.resH / 1e6)} L`, qty: 1, unit: 'chai', price: 9000, where: mk + ' (tạp hóa)', kind: 'measure' },
      { id: 'tube', cat: 'Nước & ống', name: 'Ống silicone ID 6 / OD 8 mm', spec: tubeKeys.map((k) => ({ pump: 'cấp (2 đoạn qua YF-S401)', drain: 'xả', overflow: 'tràn' })[k] + ' ' + tubes[k].len).join(' + ') + ' mm (+10 % +50 mm/đoạn)', qty: tubeBuyM, unit: 'm', price: 12000, where: mk + ' (cá cảnh – thủy sinh)', kind: 'design' },
      ...(S_ ? [] : [{ id: 'valve', cat: 'Nước & ống', name: 'Van khóa nhựa cho ống 6 mm', spec: 'Chỉnh lưu lượng xả', qty: 1, unit: 'cái', price: 8000, where: mk + ' (cá cảnh)', kind: 'nominal' }]),
      { id: 'silicone', cat: 'Nước & ống', name: 'Keo silicone trong chống thấm', spec: 'Tuýp nhỏ, khô 24 h', qty: 1, unit: 'tuýp', price: 25000, where: mk + ' (điện nước)', kind: 'nominal' },

      { id: 'formex', cat: 'Khung & vật liệu', name: `Tấm Formex (PVC foam) ${T} mm`, spec: `Khổ 600×400 mm — ${pieces.reduce((s, pc) => s + pc.qty, 0)} miếng, ${r1(formexArea / 1e4)} dm²`, qty: stdSheets, unit: 'tấm', price: sheetPrice, where: mk + ' (tiệm quảng cáo, văn phòng phẩm)', kind: 'design' },
      ...bigPieces.map((s, i) => ({ id: 'formexBig' + i, cat: 'Khung & vật liệu', name: `Formex ${T} mm cắt riêng (${s.pieces[0].name})`, spec: `${s.w}×${s.h} mm từ tấm 1220×2440`, qty: 1, unit: 'miếng', price: r0(sheetPrice * s.w * s.h / 240000 / 1000) * 1000 + 5000, where: mk + ' (tiệm quảng cáo)', kind: 'design' })),
      ...(S_ ? [{ id: 'mica', cat: 'Khung & vật liệu', name: 'Mica trong 3 mm (miếng nhỏ, nhờ cắt)', spec: `M1 ${bridge.l}×${bridge.w} + M2 15×10 ×2`, qty: 1, unit: 'bộ', price: 15000, where: mk + ' (tiệm quảng cáo, cắt laser)', kind: 'design' }] : []),
      { id: 'glue', cat: 'Khung & vật liệu', name: 'Keo nến Ø7 mm', spec: 'Dán khung, cố định dây', qty: 10, unit: 'thanh', price: 1500, where: mk, kind: 'nominal' },
      { id: 'tape', cat: 'Khung & vật liệu', name: 'Băng keo xốp 2 mặt', spec: 'Dán module', qty: 1, unit: 'cuộn', price: 12000, where: mk, kind: 'nominal' },
      { id: 'ties', cat: 'Khung & vật liệu', name: 'Dây rút nhựa 3×100 mm', spec: 'Gom ống và dây', qty: 1, unit: 'túi', price: 10000, where: mk, kind: 'nominal' },
      ...(S_ ? [] : [{ id: 'feet', cat: 'Khung & vật liệu', name: 'Chân đế cao su dán Ø20 mm', spec: 'Chống trượt', qty: 4, unit: 'cái', price: 2000, where: mk, kind: 'nominal' }]),

      { id: 'glueGun', cat: 'Dụng cụ', name: 'Súng bắn keo nến 20 W', spec: '', qty: 1, unit: 'cái', price: 45000, where: mk, kind: 'nominal', have: true },
      { id: 'cutter', cat: 'Dụng cụ', name: 'Dao rọc giấy + thước thép 30 cm', spec: 'Rạch 3–4 lần rồi bẻ tấm Formex', qty: 1, unit: 'bộ', price: 30000, where: mk, kind: 'nominal', have: true },
      { id: 'solder', cat: 'Dụng cụ', name: 'Mỏ hàn + thiếc', spec: 'Hàn I2C vào LCD, nối dây cảm biến', qty: 1, unit: 'bộ', price: 120000, where: 'Phòng thí nghiệm khoa', kind: 'nominal', have: true },
      { id: 'meter', cat: 'Dụng cụ', name: 'Đồng hồ vạn năng', spec: 'Đo 5 V ở VIN và 3,3 V ở nút chia áp trước khi nối RX NodeMCU', qty: 1, unit: 'cái', price: 120000, where: 'Phòng thí nghiệm khoa', kind: 'nominal', have: true },
      { id: 'drill', cat: 'Dụng cụ', name: 'Khoan tay mini + mũi Ø3–8 mm, mũi khoét Ø16', spec: 'Hoặc đục lỗ PET bằng que kim loại hơ nóng', qty: 1, unit: 'bộ', price: 60000, where: mk, kind: 'nominal', have: true },
    ];
    bom.forEach((b) => { b.total = r0(b.qty * b.price); });

    // ---- Bộ phận 3D ↔ thông tin chế tạo ----
    const fx = `Formex ${T} mm (PVC foam, không thấm nước)`;
    const parts = {};
    const add = (id, o) => { parts[id] = o; };
    if (!S_) {
      const wallH = p.platformH - T;
      add('base', { cluster: 'frame', name: 'Đế mô hình', func: 'Mặt bằng chung giữ cố định mọi cụm, chống đổ khi bình đầy nước.', where: 'Dưới cùng, đặt trên bàn.', dims: [['Dài', `${r0(base.L)} mm`], ['Rộng', `${r0(base.W)} mm`], ['Dày', `${T} mm`]], kind: 'design', qty: '1 tấm (miếng A)', material: fx, process: 'Kẻ bút chì, rạch dao rọc theo thước thép 3–4 lượt, bẻ gập, chà nhám mép.', fix: 'Dán 4 chân cao su ở 4 góc, cách mép 15 mm.', cut: `A: ${r0(base.L)} × ${r0(base.W)} mm`, bom: ['formex', 'feet'], explode: [0, 0, 0], anchor: [x0 + 40, 0, base.W / 2] });
      add('platform', { cluster: 'frame', name: 'Bục đỡ bình chứa', func: `Nâng bình chứa lên ${p.platformH} mm để nước xả và nước tràn tự chảy về chai nguồn.`, where: 'Giữa đế, bên phải chai nguồn.', dims: [['Mặt', `${r0(plat.X)}×${r0(plat.Z)} mm`], ['Cao', `${p.platformH} mm`], ['Vách', `${T} mm`]], kind: 'design', qty: '4 miếng: B1 ×1, B2 ×2, B3 ×1', material: fx, process: 'Cắt 4 miếng, dán thành hộp chữ U úp ngược (hở mặt trước để luồn dây).', fix: 'Keo nến dọc mép trong; dán xuống đế.', cut: `B1 ${r0(plat.X)}×${r0(plat.Z)} · B2 ${r0(plat.Z)}×${r0(wallH)} ×2 · B3 ${r0(plat.X - 2 * T)}×${r0(wallH)}`, bom: ['formex', 'glue'], explode: [0, 70, 0], anchor: [plat.x, p.platformH / 2, plat.Z / 2] });
      add('splash', { cluster: 'frame', name: 'Vách chắn nước', func: 'Ngăn nước bắn/tràn từ cụm bình sang mạch điện.', where: 'Giữa bục và vùng mạch.', dims: [['Dài', `${r0(splash.len)} mm`], ['Cao', `${splash.h} mm`], ['Dày', `${T} mm`]], kind: 'design', qty: '1 miếng (E)', material: fx, process: 'Cắt thẳng.', fix: 'Dán đứng bằng keo nến, gia cố 2 tam giác vụn ở chân.', cut: `E: ${r0(splash.len)} × ${splash.h} mm`, bom: ['formex'], explode: [60, 40, 0], anchor: [splash.x, splash.h, -splash.len / 2 + 20] });
      add('lcdPanel', { cluster: 'frame', name: 'Khung LCD', func: 'Hộp Formex giữ LCD 1602 đứng, quay ra phía người xem; che mạch I2C và dây phía sau.', where: 'Mép trước vùng mạch.', dims: [['Khung', `${F.lcdW}×${F.lcdD}×${F.lcdH} mm (rộng × sâu × cao)`], ['Cửa sổ', `${SPEC.lcd.winL}×${SPEC.lcd.winW} mm`], ['Tâm cửa sổ', `cao ${E.lcd.y} mm`]], kind: 'design', qty: '4 miếng: E2 ×1, E3 ×2, E4 ×1', material: fx, process: 'Khoét cửa sổ trên E2 bằng dao rọc, khoan 4 lỗ Ø3; dán 2 vách E3 sau mép E2, phủ nắp E4. Lưng và đáy để hở luồn dây.', fix: 'Keo nến dọc chân khung xuống đế.', cut: `E2 ${F.lcdW}×${F.lcdH} · E3 ${F.lcdD - T}×${F.lcdH - T} ×2 · E4 ${F.lcdW}×${F.lcdD - T}`, bom: ['formex', 'standoff'], explode: [0, 30, 60], anchor: [E.lcdPanel.x - 50, E.lcdPanel.h, E.lcdPanel.z] });
    }
    add('tray', { cluster: 'tank', name: 'Khay hứng nước', func: 'Hứng nước rò rỉ/tràn từ bình; dải trước chứa Water Sensor.', where: S_ ? 'Đặt trên bàn, giữa bình nguồn và hộp mạch.' : 'Trên mặt bục, bình chứa đặt bên trong.', dims: [['Lòng khay', `${r0(tray.inX)}×${r0(tray.inZ)} mm`], ['Thành cao', `${tray.wallH} mm`], ['Dung tích', `~${r0(tray.inX * tray.inZ * tray.wallH / 1000 - tankArea * tray.wallH / 1000)} mL`]], kind: 'design', qty: '5 miếng: C1 ×1, C2 ×2, C3 ×2', material: fx, process: has.drain ? `Khoan lỗ Ø8.5 trên vách C2 trái, tâm cao ${r0(p.tankWall + drainH)} mm từ mặt đáy khay.` : 'Không khoan lỗ.', fix: 'Dán vách lên đáy bằng keo nến, trét silicone kín mép trong. Thử nước 30 phút trước khi lắp điện.', cut: `C1 ${r0(tray.outX)}×${r0(tray.outZ)} · C2 ${r0(tray.outZ)}×${tray.wallH} ×2 · C3 ${r0(tray.outX - 2 * T)}×${tray.wallH} ×2`, bom: ['formex', 'silicone'], explode: [0, 0, 0], anchor: [tray.x + tray.outX / 2, tray.y + tray.wallH, tray.z + tray.outZ / 2] });
    add('ws', { cluster: 'tank', name: 'Water Sensor (phát hiện rò rỉ)', func: 'Nước chạm các vạch đồng → điện áp chân S tăng → Mega đọc A0 > 300 thì khóa bơm, bật còi.', where: 'Nằm phẳng ở dải trước khay, mặt vạch hướng lên.', dims: [['Board', '62×20×1.6 mm'], ['Vùng dò', '~40×16 mm']], kind: 'nominal', qty: '1 cái', material: 'PCB phủ thiếc', process: 'Phủ keo nến/sơn móng tay phần linh kiện và chân header (không phủ vùng vạch).', fix: 'Dán 2 mẩu băng keo xốp ở đầu header; vùng vạch cách đáy ~1 mm.', cut: 'Không cắt', bom: ['ws'], explode: [0, 45, 70], anchor: [wsPlate.x, wsPlate.y, wsPlate.z + 15] });
    add('tank', { cluster: 'tank', name: 'Bình chứa (chai Aquafina 1,5 L)', func: 'Bể chứa cần giữ mực nước trong khoảng hai ngưỡng; chai PET trong suốt để quan sát.', where: 'Trong khay hứng, lệch về phía sau.', dims: [['Ø trong', `${p.tankD} mm`], ['Cao sau khi cắt', `${p.tankH} mm`], ['Thành', `${p.tankWall} mm`], ['Mức 100 %', `${usableH} mm ≈ ${r1(tankUsableL)} L`]], kind: 'measure', qty: '1 chai', material: 'PET trong (chai nước suối)', process: `Bóc nhãn, cắt ngang chai ở chân vai (còn cao ${p.tankH} mm) bằng dao rọc hơ nóng, chà nhám mép cắt.${has.overflow ? ` Đục nóng 2 lỗ Ø7.5: xả tâm cao ${drainH} mm, tràn tâm cao ${overflowH} mm (từ đáy trong).` : ''} Dán thước giấy dọc thân.`, fix: 'Đáy chai dán 3 chấm keo nến xuống khay.', cut: has.overflow ? 'Cắt cổ chai + khoan lỗ' : 'Cắt cổ chai', bom: ['tank'], explode: [0, 90, 0], anchor: [tank.x - tankOD / 2, tank.yIn + p.tankH * 0.6, tank.z + tankOD / 2] });
    add('bridge', S_ ? { cluster: 'sensor', name: 'Giá đỡ HC-SR04', func: 'Giữ HC-SR04 thẳng đứng, đúng tâm bình; có lỗ cho ống cấp nước.', where: 'Gác ngang miệng chai.', dims: [['Dài', `${bridge.l} mm`], ['Rộng', `${bridge.w} mm`], ['Dày', `${bT} mm`], ['Lỗ', '2×Ø16.5 cách 26 + 1×Ø8.5']], kind: 'design', qty: '3 miếng mica: M1 ×1, M2 ×2', material: 'Mica trong 3 mm', process: 'Nhờ tiệm cắt laser theo bản vẽ, hoặc khoan mũi khoét Ø16 rồi dũa rộng.', fix: 'Không dán chết vào chai: 2 cữ dưới tấm giữ đúng vị trí, nhấc ra được.', cut: `M1 ${bridge.l}×${bridge.w} · M2 15×10 ×2`, bom: ['mica'], explode: [0, 0, 0], anchor: [bridge.x + bridge.l / 2, bridge.y + bT, bridge.z] }
      : { cluster: 'sensor', name: 'Trụ sau + thanh ngang đỡ HC-SR04', func: `Một trụ đứng sau bục giữ thanh ngang vươn ra trên miệng chai. HC-SR04 nhìn thẳng xuống đúng tâm; thanh cách mép cắt ${F.barGap} mm nên rút chai ra được mà không tháo cảm biến. Ống cấp và cáp đi dọc trụ.`, where: 'Sau vách B3 của bục, thẳng trục bình chứa.', dims: [['Trụ', `${post.w}×${post.d}×${r0(post.h)} mm (3 lớp)`], ['Thanh ngang', `${bridge.w}×${bridge.l}×${bT} mm`], ['Lỗ', '2×Ø16.5 cách 26 + 1×Ø8.5'], ['Thanh → đáy trong', `${r0(bridge.y - tank.yIn)} mm`]], kind: 'design', qty: '5 miếng: D1 ×1, D2 ×3, D3 ×1', material: fx, process: 'Dán chồng 3 thanh D2 thành trụ (kẹp chặt khi keo nguội). Khoét 2 lỗ Ø16.5 và lỗ Ø8.5 trên D1. Dán D1 lên đỉnh trụ cho vuông góc, 2 ke tam giác D3 bên dưới.', fix: 'Chân trụ dán xuống đế, thân trụ dán vào lưng vách B3 suốt chiều cao bục.', cut: `D1 ${bridge.w}×${bridge.l} · D2 ${r0(post.h)}×${post.w} ×3 · D3 40×40`, bom: ['formex', 'glue'], explode: [0, 0, 0], anchor: [bridge.x + bridge.l / 2, bridge.y + bT, bridge.z] });
    add('hcsr04', { cluster: 'sensor', name: 'Cảm biến siêu âm HC-SR04', func: 'Đo khoảng cách tới mặt nước; Mega suy ra mực nước = S − khoảng cách.', where: `Đầu dò hướng xuống, mặt dò cách đáy trong S = ${r0(S)} mm.`, dims: [['PCB', '45×20 mm'], ['Đầu dò', 'Ø16 × 12 mm'], ['Tâm–tâm', '26 mm'], ['Vùng mù', `${SPEC.hc.deadZone} mm`]], kind: 'nominal', qty: '1 cái', material: 'Module điện tử', process: 'Hàn cáp 4 lõi: VCC, TRIG, ECHO, GND. Bọc co nhiệt. Phủ mỏng keo nến mặt sau PCB chống hơi ẩm.', fix: `Đầu dò lọt qua 2 lỗ Ø16.5, PCB nằm trên ${S_ ? 'thanh mica' : 'thanh ngang'}, 2 chấm keo nến ở mép PCB.`, cut: 'Không cắt', bom: ['hcsr04', 'cable4'], explode: [0, 70, 0], anchor: [tank.x, bridge.y + bT + 4, tank.z] });
    add('reservoir', { cluster: 'source', name: 'Bình nguồn (chai Aquafina 1,5 L)', func: 'Chứa nước nguồn cho bơm; nhận lại nước xả/tràn → chạy tuần hoàn, không tốn nước.', where: S_ ? 'Bên trái khay, trên bàn.' : 'Bên trái bục, trên đế.', dims: [['Ø trong', `${p.resD} mm`], ['Cao sau khi cắt', `${p.resH} mm`], ['Dung tích', `${r1(resArea * p.resH / 1e6)} L`], ['Hữu dụng', `${r1(resUsableL)} L`], ['Châm khi bình chứa cạn', `tới vạch ${fillY} mm, tổng ~${r1(waterL)} L`]], kind: 'measure', qty: '1 chai', material: 'PET trong (chai nước suối)', process: S_ ? 'Bóc nhãn, cắt ngang ở chân vai như bình chứa. Ống cấp và dây bơm đi qua miệng chai.' : `Cắt ngang ở chân vai như bình chứa. Đục nóng lỗ Ø8.5 ở thành phải, tâm cao ${resInY} mm cho ống xả; ống cấp, ống tràn, dây bơm đi qua miệng chai.`, fix: '3 chấm keo nến dưới đáy chai (đáy chai không phẳng hẳn).', cut: S_ ? 'Cắt cổ chai' : 'Cắt cổ chai + 1 lỗ', bom: ['reservoir'], explode: [0, 0, 0], anchor: [res.x - resOD / 2, p.resH, res.z + resOD / 2] });
    add('pump', { cluster: 'source', name: 'Bơm chìm mini 5V', func: 'Bơm nước từ bình nguồn lên bình chứa khi relay đóng.', where: 'Nằm giữa đáy chai nguồn, ngập ≥ 15 mm.', dims: [['Thân', '~45×24×33 mm'], ['Đầu ra', 'Ø7.5 mm'], ['Lưu lượng', `~${r1(qTyp)} L/phút ở cột áp ${r0(headTypM * 100)} cm (ước tính)`]], kind: 'nominal', qty: '1 cái', material: 'Nhựa ABS, motor DC', process: 'Hiệu chuẩn: bơm vào ca đong 30 s, nhân 2 → L/phút thật; so với số YF-S401 báo.', fix: 'Đế hút chân không hoặc 1 chấm keo nến.', cut: 'Không cắt', bom: ['pump', 'diode', 'cable2'], explode: [0, 150, 0], anchor: [pump.x, pump.y + pump.h, pump.z] });
    add('tubePump', { cluster: 'tubes', name: 'Ống cấp (bơm → YF-S401 → bình)', func: `Dẫn nước bơm lên qua cảm biến lưu lượng, qua lỗ Ø8.5 trên ${S_ ? 'thanh mica' : 'thanh ngang'}, xả vào bình từ trên xuống.`, where: S_ ? 'Từ đầu ra bơm, qua YF-S401 trên miệng chai nguồn, tới miệng bình chứa.' : 'Từ đầu ra bơm sang trụ sau, lên dọc trụ qua YF-S401, men cạnh thanh ngang tới miệng bình.', dims: [['Ống', 'ID 6 / OD 8 mm'], ['Dài tuyến (trừ YF-S401)', `${tubes.pump.len} mm`], ['Cắt', `${tubeCut('pump')} mm, 2 đoạn`]], kind: 'design', qty: '2 đoạn', material: 'Silicone thực phẩm', process: 'Cắt vuông góc, chia 2 đoạn tại YF-S401. Đầu trong bình hướng vào thành để giảm sóng làm nhiễu cảm biến.', fix: S_ ? 'Đầu bơm ép chặt (ngâm nước nóng cho mềm).' : 'Dây rút ống vào trụ mỗi ~80 mm; đầu bơm ép chặt (ngâm nước nóng cho mềm).', cut: `${tubeCut('pump')} mm`, bom: ['tube'], explode: [0, 40, 0], anchor: tubes.pump.pts[3] });
    add('flow', { cluster: 'tubes', name: 'Cảm biến lưu lượng YF-S401', func: `Đo lưu lượng thật trên ống cấp: cánh quạt quay, cảm biến Hall phát xung (F ≈ ${FL.k} × Q). Mega đếm xung ở D2 — relay đóng mà không có xung là bơm chạy khô hoặc tắc ống, khóa ngay không chờ mực nước.`, where: S_ ? 'Ngay trên miệng chai nguồn, đứng thẳng, mũi tên hướng lên.' : 'Dán vào mặt trái trụ sau, đứng thẳng, mũi tên hướng lên (nước đi lên).', dims: [['Thân', `${FL.l}×${FL.w}×${FL.h} mm (kể cả đầu ống)`], ['Đầu ống', `Ø${FL.barbOD} mm, vừa ống ID 6`], ['Dải đo', `${FL.qMin}–${FL.qMax} L/phút`], ['Xung', `≈ ${FL.k * 60} xung/L (hiệu chuẩn)`]], kind: 'nominal', qty: '1 cái', material: 'Nhựa, rôto nam châm + Hall', process: 'Ép 2 đầu ống silicone vào 2 đầu cảm biến, đúng chiều mũi tên. Hiệu chuẩn: bơm 30 s vào ca đong, chia số xung đếm được cho số lít.', fix: S_ ? 'Dây rút ống vào mép chai nguồn.' : 'Keo nến dán lưng cảm biến vào trụ + 1 dây rút.', cut: '—', bom: ['flow', 'cable4'], explode: S_ ? [0, 60, 0] : [-50, 0, 0], anchor: [flow.x, flow.y1, flow.z] });
    if (has.drain) {
      add('tubeDrain', { cluster: 'tubes', name: 'Ống xả (bình → chai nguồn)', func: 'Mô phỏng tiêu thụ nước; chỉnh bằng van.', where: `Lỗ xả cao ${drainH} mm ở thành trái bình, xuyên vách khay, vào lỗ thành phải chai nguồn (cao ${resInY} mm).`, dims: [['Ống', 'ID 6 / OD 8 mm'], ['Dài tuyến', `${tubes.drain.len} mm`], ['Cắt', `${tubeCut('drain')} mm`]], kind: 'design', qty: '1 đoạn + 1 van', material: 'Silicone', process: 'Cắt đôi tại vị trí van. Dốc xuống liên tục về chai nguồn.', fix: 'Silicone kín tại lỗ bình, lỗ khay và lỗ chai nguồn.', cut: `${tubeCut('drain')} mm`, bom: ['tube', 'silicone'], explode: [-40, 0, 0], anchor: tubes.drain.pts[2] });
      add('tubeOverflow', { cluster: 'tubes', name: 'Ống tràn an toàn', func: 'Nếu điều khiển hỏng, nước tràn về chai nguồn thay vì ra bàn.', where: `Lỗ tràn cao ${overflowH} mm ở thành sau bình, vào miệng chai nguồn.`, dims: [['Ống', 'ID 6 / OD 8 mm'], ['Dài tuyến', `${tubes.overflow.len} mm`], ['Cắt', `${tubeCut('overflow')} mm`]], kind: 'design', qty: '1 đoạn', material: 'Silicone', process: 'Đi dốc xuống liên tục, không võng; đi trước trụ sau.', fix: 'Silicone tại lỗ bình.', cut: `${tubeCut('overflow')} mm`, bom: ['tube'], explode: [0, 0, -50], anchor: tubes.overflow.pts[2] });
      add('valve', { cluster: 'tubes', name: 'Van xả', func: 'Chỉnh lưu lượng xả để thử thuật toán.', where: 'Giữa ống xả, ngoài mép bục.', dims: [['Ống vừa', 'Ø6 mm']], kind: 'nominal', qty: '1 cái', material: 'Nhựa', process: '—', fix: 'Dây rút vào mép bục.', cut: '—', bom: ['valve'], explode: [-50, 0, 60], anchor: tubes.drain.valveAt });
    }
    add('mega', { cluster: 'elec', name: 'Arduino Mega 2560 R3', func: 'Đọc HC-SR04 và Water Sensor, chạy thuật toán hai ngưỡng, đóng/ngắt relay, hiển thị LCD, đếm xung YF-S401, gửi dữ liệu qua NodeMCU.', where: S_ ? 'Đáy hộp ABS, trên 4 cọc đồng M3.' : 'Trong hộp mica, phía sau vùng mạch.', dims: [['Board', '101.6×53.3 mm'], ['Lỗ bắt', '4 lỗ Ø3.2']], kind: 'nominal', qty: '1 cái', material: 'Module', process: 'Nạp firmware qua USB (rút adapter khi nạp).', fix: S_ ? 'Cọc đồng M3 cao 6 mm.' : 'Đặt trong hộp mica, dán hộp xuống đế.', cut: '—', bom: ['mega', 'standoff'], explode: [0, S_ ? 60 : 80, 0], anchor: megaTop });
    if (!S_) add('megaBox', { cluster: 'elec', name: 'Hộp mica Mega', func: 'Bảo vệ board khỏi nước bắn và chạm chập.', where: 'Phía sau vùng mạch.', dims: [['Hộp', '~115×66×28 mm']], kind: 'nominal', qty: '1 bộ', material: 'Mica', process: 'Khoan 1 lỗ Ø8 cho bó dây.', fix: 'Băng keo xốp 2 mặt.', cut: '—', bom: ['megaBox'], explode: [0, 0, 0], anchor: [E.megaBox.x + 50, SPEC.megaBox.h, E.megaBox.z] });
    add('relay', { cluster: 'elec', name: 'Module 1 Relay 5V', func: 'Công tắc cơ khí đóng/ngắt nguồn 5 V cho bơm theo tín hiệu D6. Dùng tiếp điểm NO → mất điện là bơm tắt.', where: 'Cạnh Mega.', dims: [['PCB', '~50×26 mm'], ['Tiếp điểm', '10 A']], kind: 'nominal', qty: '1 cái', material: 'Module', process: 'Bắt dây vào cầu đấu vít: COM ← +5 V, NO → bơm (+).', fix: 'Băng keo xốp / ốc M3.', cut: '—', bom: ['relay', 'diode'], explode: [40, 60, 0], anchor: [E.relay.x, 20, E.relay.z] });
    add('nodemcu', { cluster: 'elec', name: 'NodeMCU V3 (LoLin) + chia áp', func: 'ESP8266 nối Wi-Fi, gửi số liệu từ Mega lên điện thoại và chuyển lệnh về. Cấp 5 V vào VIN (ổn áp 3,3 V có sẵn trên board). TX1 của Mega qua cầu chia 1 kΩ / 2 kΩ → 3,33 V vào RX; TX NodeMCU nối thẳng RX1 Mega.', where: S_ ? 'Trong hộp, trên 4 cọc đồng, cạnh relay. Cầu chia áp hàn trên dây.' : 'Trên 4 cọc đồng, sau test board chia áp.', dims: [['Board', `${SPEC.node.l}×${SPEC.node.w} mm`], ['Chân', `2×15, hai hàng cách ${SPEC.node.rowGap} mm`], ['Cổng nạp', 'Micro USB (CH340G)'], ['Chia áp', '1 kΩ + 2 kΩ → 3,33 V']], kind: 'nominal', qty: '1 bộ', material: 'Module', process: 'Nạp firmware qua Micro USB khi CHƯA nối dây RX (CH340G cũng nối vào RX). Đo nút chia áp 3,2–3,4 V trước khi nối vào RX.', fix: `4 cọc đồng M3 cao ${SPEC.node.standoff} mm: chân đực chĩa xuống, đầu Dupont cái chụp từ dưới.`, cut: '—', bom: ['nodemcu', ...(S_ ? [] : ['tb']), 'res', 'jumpFF', 'usb'], explode: [-30, 80, 20], anchor: [E.node.x, SPEC.node.standoff + (E.node.y || 0), E.node.z] });
    add('lcd', { cluster: 'elec', name: 'LCD 1602 + I2C', func: 'Hiển thị tại chỗ mực nước, trạng thái bơm, chế độ, Wi-Fi và cảnh báo — vẫn đọc được khi mất mạng.', where: S_ ? 'Dưới nắp hộp, nhìn qua cửa sổ.' : 'Sau tấm gắn LCD.', dims: [['Module', '80×36 mm'], ['Cửa sổ', `${SPEC.lcd.winL}×${SPEC.lcd.winW} mm`], ['Dày (kèm I2C)', '~22 mm']], kind: 'nominal', qty: '1 bộ', material: 'Module', process: 'Hàn module I2C vào 16 chân LCD; chỉnh biến trở tương phản.', fix: '4 ốc M3 + cọc đồng.', cut: '—', bom: ['lcd', 'i2c'], explode: S_ ? [0, 150, 0] : [0, 40, 90], anchor: [E.lcd.x, E.lcd.y, E.lcd.z] });
    add('buzzer', { cluster: 'elec', name: 'Còi buzzer 5V', func: 'Kêu khi rò rỉ, cảm biến lỗi, bơm quá thời gian.', where: 'Cạnh relay.', dims: [['PCB', '~33×13 mm']], kind: 'nominal', qty: '1 cái', material: 'Module', process: '—', fix: 'Băng keo xốp.', cut: '—', bom: ['buzzer'], explode: [50, 65, 0], anchor: [E.buzz.x, 16, E.buzz.z] });
    add('power', { cluster: 'elec', name: 'Nguồn 5V: jack DC + domino', func: 'Nhận 5 V–3 A từ adapter, chia cho Mega, relay, bơm, LCD, NodeMCU, cảm biến.', where: S_ ? 'Đầu hộp, sát lỗ dây adapter.' : 'Góc trước vùng mạch.', dims: [['Jack', '5.5×2.1 mm'], ['Domino', '2P ×3']], kind: 'nominal', qty: '1 bộ', material: '—', process: 'Đo cực bằng đồng hồ trước khi nối Mega. Tụ 470 µF ngay tại domino.', fix: 'Keo nến.', cut: '—', bom: ['jackDC', 'adapter', 'domino', 'cap'], explode: [55, 20, 50], anchor: [E.jack.x, 10, E.jack.z] });
    if (S_) {
      add('ctrlBox', { cluster: 'elec', name: 'Hộp mạch ABS', func: 'Chứa toàn bộ mạch, tách xa nước.', where: 'Bên phải khay.', dims: [['Ngoài', `${ctl.L}×${ctl.W}×${ctl.H} mm`], ['Thành', `${ctl.wall} mm`]], kind: 'nominal', qty: '1 hộp', material: 'Nhựa ABS', process: 'Khoan lỗ theo bảng gia công H2–H4.', fix: 'Đặt trên bàn.', cut: 'H2, H3, H4', bom: ['absBox'], explode: [0, 0, 0], anchor: [ctl.x + ctl.W / 2, ctl.H * 0.6, ctl.z + ctl.L / 2] });
      add('ctrlLid', { cluster: 'elec', name: 'Nắp hộp (cửa sổ LCD)', func: 'Nắp có cửa sổ để nhìn LCD.', where: 'Trên hộp ABS.', dims: [['Cửa sổ', `${SPEC.lcd.winL}×${SPEC.lcd.winW} mm`]], kind: 'design', qty: '1', material: 'Nhựa ABS', process: 'Gia công H1.', fix: '4 vít nắp có sẵn.', cut: `H1 ${SPEC.lcd.winL}×${SPEC.lcd.winW}`, bom: ['absBox'], explode: [0, 120, 0], anchor: [ctl.x, ctl.H, ctl.z - ctl.L / 2 + 20] });
    }
    add('wires', { cluster: 'elec', name: 'Dây tín hiệu & nguồn', func: 'Nối cảm biến, bơm về mạch.', where: S_ ? 'Cáp đi trên mặt bàn, vào hộp qua lỗ H2; lõi đi theo kênh sát đáy hộp.' : 'Cáp HC-SR04 và YF-S401 xuống dọc trụ sau, chạy sau bục; mọi cáp vượt vách chắn rồi tách lõi đi theo kênh trên mặt đế, bó bằng dây rút.', dims: [['HC-SR04', `${wires.hc.len} mm`], ['YF-S401', `${wires.flow.len} mm`], ['Water Sensor', `${wires.ws.len} mm`], ['Bơm', `${wires.pumpW.len} mm`]], kind: 'design', qty: '4 tuyến', material: 'Cáp đồng bọc PVC', process: 'Hàn nối với dây testboard, bọc co nhiệt.', fix: 'Bó theo kênh, dây rút mỗi ~40 mm; cáp ngoài dây rút mỗi 80–100 mm.', cut: `Cáp 4 lõi ${r1(cable4M)} m · dây đôi ${r1(cable2M)} m`, bom: ['cable4', 'cable2', 'jumpMF', 'jumpMM', 'heatshrink', 'ties'], explode: [0, 0, 0], anchor: wires.hc.pts[2] });
    for (const id in parts) {
      const pt = parts[id];
      pt.id = id; pt.dimText = pt.dims.map(([k, val]) => `${k} ${val}`).join(' · ');
      const shared = new Set(['formex', 'silicone', 'glue', 'tube', 'ties', 'mica', 'absBox', 'standoff', 'cable4', 'cable2', 'diode', 'cap']);
      pt.price = pt.bom.reduce((s, b) => { const it = bom.find((x) => x.id === b); return s + (it && !shared.has(b) ? it.total : 0); }, 0);
      const src = pt.bom.map((b) => bom.find((x) => x.id === b)).filter(Boolean)[0];
      pt.where2 = src ? src.where : ''; pt.url = src && src.url;
    }

    // ---- Các bước lắp ráp (dùng chung cho hoạt ảnh 3D và hướng dẫn) ----
    const elecParts = ['mega', ...(S_ ? [] : ['megaBox']), 'relay', 'nodemcu', 'buzzer', 'power'];
    const cutBottle = `Bóc nhãn 2 chai Aquafina 1,5 L, cắt ngang ở chân vai (còn cao ${p.tankH} và ${p.resH} mm) bằng dao rọc hơ nóng, chà nhám mép cắt.`;
    const flowText = 'Ống cấp cắt 2 đoạn, ép vào 2 đầu YF-S401 đúng chiều mũi tên (nước đi lên).';
    const flashText = 'Nạp firmware Mega (rút adapter khi cắm USB) và NodeMCU qua cổng Micro USB — tháo dây RX của NodeMCU khi nạp.';
    const steps = S_ ? [
      { title: 'Gia công vật liệu', parts: ['tray'], text: [`Cắt 5 miếng Formex ${T} mm cho khay: đáy ${r0(tray.outX)}×${r0(tray.outZ)}, vách ${tray.wallH} mm.`, 'Dán vách lên đáy, trét silicone kín mép trong, chờ khô và thử nước 30 phút.', 'Nhờ tiệm quảng cáo cắt mica 3 mm: thanh M1 và 2 cữ M2 theo bản vẽ.'] },
      { title: 'Water Sensor vào khay', parts: ['ws'], text: ['Phủ keo nến phần linh kiện của Water Sensor, chừa vùng vạch đồng.', 'Đặt phẳng ở dải trước khay, vạch hướng lên, cách đáy ~1 mm.'] },
      { title: 'Cắt chai & đặt bình chứa', parts: ['tank'], text: [cutBottle, 'Dán thước giấy dọc thân bình, vạch 0 trùng đáy trong.', 'Đặt bình lệch về sau trong khay, chấm 3 điểm keo nến.'] },
      { title: 'Bình nguồn & bơm', parts: ['reservoir', 'pump'], text: ['Đặt chai nguồn bên trái khay, cách 40 mm.', `Thả bơm xuống giữa đáy chai, châm nước tới vạch ${fillY} mm khi bình chứa cạn.`] },
      { title: 'Ống cấp & cảm biến lưu lượng', parts: ['tubePump', 'flow'], text: [`Cắt ống silicone ${tubeCut('pump')} mm thành 2 đoạn; đoạn ngắn nối đầu ra bơm với đầu vào YF-S401 (dưới).`, flowText + ' Dây rút cảm biến vào mép chai nguồn.', 'Đầu còn lại luồn qua lỗ Ø8.5 trên thanh M1, thò xuống miệng bình 15 mm — luôn cao hơn mức nước tối đa để không xi-phông ngược.'] },
      { title: 'Thanh đỡ & HC-SR04', parts: ['bridge', 'hcsr04'], text: ['Dán 2 cữ M2 dưới M1, sát ngoài miệng chai.', `Lắp HC-SR04 qua 2 lỗ Ø16.5. Mặt đầu dò cách đáy trong S = ${r0(S)} mm — ghi số này vào firmware.`] },
      { title: 'Gia công hộp mạch', parts: ['ctrlBox', 'ctrlLid'], text: [`Khoét cửa sổ LCD 72×25 trên nắp (H1), khoan ${E.boxHoles.length} lỗ Ø8 vách trái (H2), 1 lỗ Ø8 vách đầu (H3), 4 lỗ Ø3 đáy (H4).`] },
      { title: 'Lắp mạch trong hộp', parts: elecParts, text: ['Bắt Mega lên 4 cọc đồng; NodeMCU lên 4 cọc đồng 25 mm. Dán relay, còi, jack DC + domino.', 'Hàn cầu chia áp trên dây: 1 kΩ nối tiếp từ D18 tới RX NodeMCU, 2 kΩ từ RX xuống GND; bọc co nhiệt. Đo 3,2–3,4 V ở RX khi Mega gửi dữ liệu.'] },
      { title: 'LCD & đấu dây', parts: ['lcd', 'wires'], text: ['Bắt LCD + I2C dưới nắp bằng 4 ốc M3.', 'Đấu dây theo sơ đồ đấu nối thực tế; luồn cáp qua lỗ H2, thắt nút chống giật.', 'Đi dây theo kênh (Hồ sơ › Điện & nối dây › Đi dây gọn): kẻ tim kênh, dây nguồn đỏ/đen trước, tín hiệu sau, dây rút mỗi ~40 mm.', 'Diode 1N4007 song song bơm (vạch về +). Kiểm tra không chạm 5 V–GND.'] },
      { title: 'Nạp code, châm nước, chạy thử', parts: [], text: [flashText, 'Đổ nước tới vạch 50 mm, so số trên LCD với thước giấy; chỉnh S nếu lệch > 3 mm.', 'Bơm 30 s vào ca đong, so với số YF-S401 báo; chỉnh hệ số xung nếu lệch > 10 %.', 'Thử từng sự cố như trong phòng thí nghiệm ảo.'] },
    ] : [
      { title: 'Cắt vật liệu & làm đế', parts: ['base'], text: [`Cắt ${pieces.reduce((s, pc) => s + pc.qty, 0)} miếng Formex ${T} mm theo sơ đồ (mạch dao 3 mm).`, `Đế A: ${r0(base.L)} × ${r0(base.W)} mm, dán 4 chân cao su.`, 'Kẻ vạch vị trí chai nguồn, bục, trụ sau và vùng mạch theo hình chiếu bằng.'] },
      { title: 'Dựng bục đỡ', parts: ['platform'], text: [`Dán 2 vách B2 và vách sau B3 (cao ${r0(p.platformH - T)} mm) lên mặt bục B1 ${plat.X}×${plat.Z} → hộp chữ U.`, `Đặt bục cách chai nguồn ${gapRP} mm; kiểm tra mặt bục phẳng.`] },
      { title: 'Khay hứng & Water Sensor', parts: ['tray', 'ws'], text: [`Khoan lỗ Ø8.5 trên vách trái C2, tâm cao ${r0(p.tankWall + drainH)} mm.`, 'Dán vách, trét silicone, thử nước 30 phút.', 'Đặt Water Sensor ở dải trước khay, vạch hướng lên.'] },
      { title: 'Cắt chai & đặt bình chứa', parts: ['tank'], text: [cutBottle, `Đục lỗ Ø7.5 trên chai bình chứa: xả tâm cao ${drainH} mm (thành trái), tràn tâm cao ${overflowH} mm (thành sau).`, 'Dán thước giấy dọc thân, đặt bình lệch về sau trong khay.'] },
      { title: 'Bình nguồn & bơm', parts: ['reservoir', 'pump'], text: [`Đục lỗ Ø8.5 ở thành phải chai nguồn, tâm cao ${resInY} mm (ống xả vào).`, `Đặt chai nguồn bên trái bục, cách ${gapRP} mm. Thả bơm xuống giữa đáy chai; châm nước tới vạch ${fillY} mm khi bình chứa cạn.`] },
      { title: 'Trụ sau & HC-SR04', parts: ['bridge', 'hcsr04'], text: [`Dán chồng 3 thanh D2 (${r0(post.h)}×${post.w} mm) thành trụ dày ${post.d} mm; dán trụ xuống đế, áp vào lưng vách B3, thẳng trục bình chứa.`, `Khoét 2 lỗ Ø16.5 cách tâm 26 mm và lỗ Ø8.5 trên thanh D1 ${bridge.w}×${bridge.l} mm; dán D1 lên đỉnh trụ, 2 ke D3 bên dưới. Thanh cách mép chai ${F.barGap} mm.`, `Lắp HC-SR04: S = ${r0(S)} mm — ghi vào firmware.`] },
      { title: 'Đi ống, van & cảm biến lưu lượng', parts: ['tubePump', 'flow', 'tubeDrain', 'valve', 'tubeOverflow'], text: [`Ống cấp ${tubeCut('pump')} mm (2 đoạn qua YF-S401), ống xả ${tubeCut('drain')} mm (qua van), ống tràn ${tubeCut('overflow')} mm dốc xuống liên tục.`, flowText + ' Dán YF-S401 vào mặt trái trụ sau bằng keo nến, dây rút ống vào trụ mỗi ~80 mm.', 'Trét silicone các lỗ xuyên thành; chờ 24 h rồi mới thử nước đầy.'] },
      { title: 'Vách chắn, khung LCD & mạch', parts: ['splash', 'lcdPanel', ...elecParts], text: [`Dán vách chắn E. Dán khung LCD ${F.lcdW}×${F.lcdD}×${F.lcdH} (E2 + 2 E3 + E4) ở mép trước vùng mạch.`, 'Đặt Mega trong hộp mica, relay, còi, jack DC + domino. NodeMCU lên 4 cọc đồng 25 mm; test board mini cắm 1 kΩ (D18 → nút chia) và 2 kΩ (nút chia → GND).', 'Đo nút chia áp 3,2–3,4 V khi Mega gửi dữ liệu, rồi mới nối vào RX NodeMCU.'] },
      { title: 'LCD & đấu dây', parts: ['lcd', 'wires'], text: ['Bắt LCD + I2C sau mặt E2 của khung.', 'Đấu dây theo sơ đồ đấu nối thực tế; diode 1N4007 song song bơm. Cáp HC-SR04 và YF-S401 dây rút dọc trụ sau.', 'Đi dây theo kênh (Hồ sơ › Điện & nối dây › Đi dây gọn): kẻ tim kênh trên đế, dây nguồn đỏ/đen trước, tín hiệu sau, dây rút mỗi ~40 mm.', 'Kiểm tra thông mạch, không chạm 5 V–GND trước khi cấp điện.'] },
      { title: 'Nạp code, châm nước, chạy thử', parts: [], text: [flashText, 'Đổ nước tới vạch 50 mm, so LCD với thước giấy; chỉnh S nếu lệch > 3 mm.', 'Bơm 30 s vào ca đong, so với số YF-S401 báo; chỉnh hệ số xung nếu lệch > 10 %.', 'Thử từng sự cố như trong phòng thí nghiệm ảo.'] },
    ];

    // ---- Kích thước hiển thị trên 3D ----
    const dims3d = [];
    if (!S_) {
      const xEdge = plat.x - plat.X / 2;
      dims3d.push(
        { a: [x0, -T, base.W / 2], b: [x0 + base.L, -T, base.W / 2], off: [0, -22, 22], label: `${r0(base.L)} mm` },
        { a: [x0 + base.L, -T, base.W / 2], b: [x0 + base.L, -T, -base.W / 2], off: [26, -22, 0], label: `${r0(base.W)} mm` },
        { a: [xEdge, 0, plat.Z / 2], b: [xEdge, p.platformH, plat.Z / 2], off: [0, 0, 26], label: `bục ${p.platformH}` },
        { a: [xEdge, p.platformH, plat.Z / 2], b: [xEdge + plat.X, p.platformH, plat.Z / 2], off: [0, 0, 26], label: `${plat.X}×${plat.Z}` },
        { a: [post.x + post.w / 2, 0, post.z - post.d / 2], b: [post.x + post.w / 2, post.h, post.z - post.d / 2], off: [30, 0, 0], label: `trụ ${r0(post.h)}` });
    } else {
      dims3d.push({ a: [tray.x - tray.outX / 2, 0, tray.outZ / 2], b: [tray.x + tray.outX / 2, 0, tray.outZ / 2], off: [0, 0, 26], label: `khay ${r0(tray.outX)}` },
        { a: [ctl.x - ctl.W / 2, 0, ctl.L / 2], b: [ctl.x + ctl.W / 2, 0, ctl.L / 2], off: [0, 0, 22], label: `hộp ${ctl.W}×${ctl.L}` });
    }
    dims3d.push(
      { a: [tank.x + tankOD / 2, tank.yIn, tank.z], b: [tank.x + tankOD / 2, tank.rim, tank.z], off: [34, 0, 0], label: `H ${p.tankH}` },
      { a: [tank.x - p.tankD / 2, tank.yIn + 30, tank.z + tankOD / 2 + 4], b: [tank.x + p.tankD / 2, tank.yIn + 30, tank.z + tankOD / 2 + 4], off: [0, 0, 0], label: `Ø${p.tankD}` },
      { a: [tank.x - tankOD / 2, tank.yIn, tank.z], b: [tank.x - tankOD / 2, faceY, tank.z], off: [-34, 0, 0], label: `S ${r0(S)}` },
      { a: [res.x - p.resD / 2, p.resH, res.z + resOD / 2 + 4], b: [res.x + p.resD / 2, p.resH, res.z + resOD / 2 + 4], off: [0, 18, 0], label: `Ø${p.resD}` },
      { a: [res.x - resOD / 2, 0, res.z], b: [res.x - resOD / 2, p.resH, res.z], off: [-22, 0, 0], label: `${p.resH}` });

    // ---- Chỉ số so sánh hai phương án ----
    const footX = S_ ? (resOD + 40 + tray.outX + 40 + SPEC.abs.w) : base.L;
    const footZ = S_ ? Math.max(resOD, tray.outZ, SPEC.abs.l) : base.W;
    const heightMax = Math.max(inletY, bridge.y + bT + 2) + 4;
    const holes = (has.drain ? 2 + 1 + 1 : 0) + 3 + (S_ ? E.boxHoles.length + 1 + 4 + 4 : 1 + 4); // chi tiết: + lỗ ống xả trên chai nguồn
    const pieceCount = pieces.reduce((s, pc) => s + pc.qty, 0) + micaPieces.reduce((s, pc) => s + pc.qty, 0);
    const cutMm = pieces.reduce((s, pc) => s + 2 * (pc.w + pc.h) * pc.qty, 0) + micaPieces.reduce((s, pc) => s + 2 * (pc.w + pc.h) * pc.qty, 0);
    const joints = tubeKeys.length * 2 + (has.valve ? 2 : 0) + 2; // + 2 đầu YF-S401
    const hours = r1(1 + pieceCount * 0.2 + holes * 0.1 + joints * 0.15 + 2.5);
    const metrics = { footX: r0(footX), footZ: r0(footZ), height: r0(heightMax), pieces: pieceCount, holes, cutM: r1(cutMm / 1000), tubeM: tubeBuyM, joints, steps: steps.length, hours, parts: Object.keys(parts).length };

    return {
      variant: v, variantName: VARIANTS[v], has, p, SPEC, T, m, KIND, CLUSTERS,
      base, res, plat, tray, tank, bridge, post, inlet, flow, S, faceY, overflowH, drainH, usableH, pump, splash, ctl, E, wsPlate, resInY, resMaxY,
      tubes, tubeBuyM, wires, cable4M, cable2M, pieces, micaPieces, boxMods, sheets, formexArea, bom, parts, steps, dims3d, warnings,
      pins: PINS, power: POWER, peak5, typ5, metrics,
      vol: { tankUsableL, resUsableL, resTotalL: resArea * p.resH / 1e6 },
      sim: { tankArea, resArea, trayArea: tray.inX * tray.inZ - Math.PI * (tankOD / 2) ** 2, trayWallH: tray.wallH, usableH, S, overflowH, drainH, tankH: p.tankH, hasOverflow: has.overflow, hasDrain: has.drain,
        inletY, tankInnerY: tank.yIn, qMax: SPEC.pump.qMax, hMax: SPEC.pump.hMax, minSub: SPEC.pump.minSubmerge, resH: p.resH, resMaxY, waterL, qTyp, flowK: SPEC.flow.k,
        // Quá giờ: 1,3× thời gian bơm đầy 0 → 100 % + 15 s. Bơm còn 30 % lưu lượng (tắc ống) phải chạm giới hạn này trước khi lên tới ngưỡng tắt.
        maxRun: Math.round(1.3 * tankUsableL / qTyp * 60 + 15) },
    };
  }

  const fmtVND = (n) => Math.round(n).toLocaleString('vi-VN') + ' đ';
  const Design = { SPEC, PARAMS, VARIANTS, CLUSTERS, KIND, PINS, POWER, compute, sanitize, pack, polyLen, fmtVND, defaults: () => Object.fromEntries(PARAMS.map((d) => [d.key, d.def])) };
  root.Design = Design;
  if (typeof module !== 'undefined') module.exports = Design;
})(typeof window !== 'undefined' ? window : globalThis);
