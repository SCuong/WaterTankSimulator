// Kiểm tra va chạm hình học giữa ống, cáp và khối đặc — chạy trong Console của app (cần THREE và window.twin):
//   fetch('tests/clearance.js').then((r) => r.text()).then(eval)
// Đường cong dựng y như scene3d (Catmull-Rom centripetal qua các điểm trong design.js). Bỏ 12 mm đầu/cuối mỗi đường (chỗ cắm chủ đích).
// Còn lại phải trống, trừ các chỗ đi xuyên có chủ đích liệt kê trong ALLOW.
(function () {
  const ALLOW = ['ống pump × thân YF-S401', 'ống pump × thanh ngang', 'ống drain × khay (đáy+vách)']; // ống qua cảm biến, qua lỗ Ø8.5 thanh ngang, qua lỗ vách khay
  const report = (m) => {
    const V = (a) => new THREE.Vector3(a[0], a[1], a[2]), T = m.T, boxes = [], out = [];
    const B = (name, x0, x1, y0, y1, z0, z1) => boxes.push({ name, x0, x1, y0, y1, z0, z1 });
    const P = m.post, br = m.bridge, Tr = m.tray, Lp = m.E.lcdPanel;
    if (P) B('trụ', P.x - P.w / 2, P.x + P.w / 2, 0, P.h, P.z - P.d / 2, P.z + P.d / 2);
    B('thanh ngang', br.x - br.l / 2, br.x + br.l / 2, br.y, br.y + br.t, br.z - br.w / 2, br.z + br.w / 2);
    B('PCB HC', m.tank.x - 22.5, m.tank.x + 22.5, br.y + br.t, br.y + br.t + 5, m.tank.z - 10, m.tank.z + 10);
    if (m.plat) B('bục', m.plat.x - m.plat.X / 2, m.plat.x + m.plat.X / 2, 0, m.plat.H, -m.plat.Z / 2, m.plat.Z / 2);
    if (m.splash) B('vách chắn', m.splash.x - T / 2, m.splash.x + T / 2, 0, m.splash.h, -m.splash.len / 2, m.splash.len / 2);
    if (Lp) B('khung LCD', Lp.x - Lp.w / 2, Lp.x + Lp.w / 2, 0, Lp.h, Lp.z + T / 2 - Lp.d, Lp.z + T / 2);
    if (m.E.megaBox) B('hộp Mega', m.E.megaBox.x - 57.5, m.E.megaBox.x + 57.5, 0, 28, m.E.megaBox.z - 33, m.E.megaBox.z + 33);
    { const x0 = Tr.x - Tr.outX / 2, x1 = Tr.x + Tr.outX / 2, z0 = Tr.z - Tr.outZ / 2, z1 = Tr.z + Tr.outZ / 2, y0 = Tr.y, y1 = Tr.y + T + Tr.wallH; // khay rỗng: đáy + 4 vách
      B('khay (đáy+vách)', x0, x1, y0, y0 + T, z0, z1); B('khay (đáy+vách)', x0, x0 + T, y0, y1, z0, z1); B('khay (đáy+vách)', x1 - T, x1, y0, y1, z0, z1);
      B('khay (đáy+vách)', x0, x1, y0, y1, z0, z0 + T); B('khay (đáy+vách)', x0, x1, y0, y1, z1 - T, z1); }
    { const F = m.flow, c = Math.cos(F.rot), s = Math.sin(F.rot), xs = [], zs = [];
      for (const [x, z] of [[-11, -13], [14, -13], [14, 13], [-11, 13]]) { xs.push(F.x + x * c + z * s); zs.push(F.z - x * s + z * c); }
      B('thân YF-S401', Math.min(...xs), Math.max(...xs), F.y0 + 12, F.y1 - 12, Math.min(...zs), Math.max(...zs)); }
    const cyls = [{ name: 'chai bình chứa', x: m.tank.x, z: m.tank.z, r: m.tank.OD / 2, y0: m.tank.y0, y1: m.tank.rim }, { name: 'chai nguồn', x: m.res.x, z: m.res.z, r: m.res.OD / 2, y0: 0, y1: m.res.H + m.res.wall }];
    const curves = {};
    for (const k in m.tubes) curves['ống ' + k] = { c: new THREE.CatmullRomCurve3(m.tubes[k].pts.map(V), false, 'centripetal'), r: m.SPEC.tube.od / 2 };
    for (const k in m.wires) curves['cáp ' + k] = { c: new THREE.CatmullRomCurve3(m.wires[k].pts.map(V), false, 'centripetal'), r: 1.2 };
    for (const [cn, { c, r }] of Object.entries(curves)) {
      const L = c.getLength(), hit = {};
      c.getSpacedPoints(Math.ceil(L / 2)).forEach((p, i) => {
        if (i * 2 < 12 || i * 2 > L - 12) return;
        for (const b of boxes) { const d = Math.hypot(Math.max(b.x0 - p.x, 0, p.x - b.x1), Math.max(b.y0 - p.y, 0, p.y - b.y1), Math.max(b.z0 - p.z, 0, p.z - b.z1)); if (d < r && (!hit[b.name] || r - d > hit[b.name][0])) hit[b.name] = [r - d, p]; }
        for (const cy of cyls) { if (p.y < cy.y0 || p.y > cy.y1) continue; const g = Math.abs(Math.hypot(p.x - cy.x, p.z - cy.z) - cy.r); if (g < r && (!hit[cy.name] || r - g > hit[cy.name][0])) hit[cy.name] = [r - g, p]; }
      });
      for (const k in hit) { const key = cn + ' × ' + k; if (!ALLOW.includes(key)) out.push(`${key}: lấn ${hit[k][0].toFixed(1)} mm tại ${hit[k][1].toArray().map(Math.round)}`); }
    }
    const names = Object.keys(curves), pts = Object.fromEntries(names.map((n) => [n, curves[n].c.getSpacedPoints(Math.ceil(curves[n].c.getLength() / 3))]));
    for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) {
      let best = Infinity, at = null; for (const a of pts[names[i]]) for (const b of pts[names[j]]) { const d = a.distanceTo(b); if (d < best) { best = d; at = a; } }
      const need = curves[names[i]].r + curves[names[j]].r; if (best < need) out.push(`${names[i]} × ${names[j]}: tâm cách ${best.toFixed(1)} < ${need} mm tại ${at.toArray().map(Math.round)}`);
    }
    return out;
  };
  const res = {}; for (const v of ['detailed', 'simple']) res[v] = report(Design.compute(Design.defaults(), v));
  return res;
})();
