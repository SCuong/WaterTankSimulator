import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { useDevice } from '../device';
import { useTheme } from '../theme';
import { Btn, Card, ConnBanner, H, LockCard, Segmented, Stepper, T, useCommand } from '../ui';

export default function Control() {
  const t = useTheme();
  const { d, conn } = useDevice();
  const { run, busy } = useCommand();
  const [lo, setLo] = useState(30), [hi, setHi] = useState(85), [dirty, setDirty] = useState(false);

  useEffect(() => { if (d && !dirty) { setLo(d.lo); setHi(d.hi); } }, [d?.lo, d?.hi, dirty]);

  if (!d) return <ConnBanner />;
  const online = conn === 'online';
  const hard = d.hard;
  const thValid = lo >= 5 && hi <= hard - 2 && hi - lo >= 10;
  const canStart = d.mode === 'manual' && !d.lock && d.pct >= 0 && d.pct < hard;

  return (
    <View style={{ gap: 12 }}>
      <ConnBanner />
      <LockCard />

      <Card>
        <H>Chế độ</H>
        <Segmented value={d.mode} disabled={!online || !!busy} onChange={(m) => run(`MODE ${m}`)}
          options={[{ v: 'auto', label: 'Tự động' }, { v: 'manual', label: 'Thủ công' }]} />
        <T muted size={14} style={{ marginTop: 10 }}>
          {d.mode === 'auto'
            ? `Mega tự bật bơm khi mực nước ≤ ${d.lo} % và tắt khi ≥ ${d.hi} %.`
            : `Bạn bật/tắt bơm bằng tay. Mega vẫn tự tắt ở giới hạn cứng ${hard} % và khi có sự cố. Mất kết nối app quá 15 s thì Mega tự về Tự động.`}
        </T>
      </Card>

      <Card>
        <H>Máy bơm</H>
        <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12 }}>
          <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: d.pump ? t.ok : t.border, marginRight: 8 }} />
          <Text style={{ color: t.text, fontSize: 18, fontWeight: '600' }}>
            {d.pump ? 'Đang chạy' : d.hold > 0 && d.man ? `Chờ relay nghỉ ${d.hold} s` : 'Đang tắt'}
          </Text>
        </View>
        {d.mode === 'manual' ? (
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Btn title="Bật bơm" style={{ flex: 1 }} disabled={!online || !canStart || !!d.man} busy={busy === 'PUMP 1'} onPress={() => run('PUMP 1')} />
            <Btn title="Tắt bơm" kind="secondary" style={{ flex: 1 }} disabled={!online || (!d.man && !d.pump)} busy={busy === 'PUMP 0'} onPress={() => run('PUMP 0')} />
          </View>
        ) : (
          <T muted size={14}>Chuyển sang Thủ công để bật/tắt bơm bằng tay.</T>
        )}
        {d.mode === 'manual' && d.pct >= hard ? <T size={14} style={{ color: t.warn, marginTop: 8 }}>Mực nước ≥ {hard} %, không thể bật bơm.</T> : null}
      </Card>

      <Card>
        <H>Ngưỡng tự động</H>
        <Stepper label="Bật bơm khi mức ≤" value={lo} min={5} max={hard - 12} onChange={(v) => { setLo(v); setDirty(true); }} />
        <Stepper label="Tắt bơm khi mức ≥" value={hi} min={15} max={hard - 2} onChange={(v) => { setHi(v); setDirty(true); }} />
        {!thValid ? <T size={14} style={{ color: t.danger, marginTop: 4 }}>Cần 5 ≤ bật, tắt ≤ {hard - 2} và hai ngưỡng cách nhau ≥ 10 %.</T> : null}
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 10 }}>
          <Btn title="Lưu ngưỡng" style={{ flex: 1 }} disabled={!online || !dirty || !thValid} busy={busy?.startsWith('TH')}
            onPress={async () => { if (await run(`TH ${lo} ${hi}`, `Đã lưu: bật ≤ ${lo} %, tắt ≥ ${hi} %.`)) setDirty(false); }} />
          {dirty ? <Btn title="Hủy" kind="secondary" onPress={() => { setLo(d.lo); setHi(d.hi); setDirty(false); }} /> : null}
        </View>
        <T muted size={13} style={{ marginTop: 8 }}>Ngưỡng lưu trong EEPROM của Mega, giữ nguyên khi mất điện.</T>
      </Card>
    </View>
  );
}
