import React from 'react';
import { Text, View } from 'react-native';
import { useDevice } from '../device';
import { fmtDur, fmtNum, useTheme } from '../theme';
import { Card, ConnBanner, H, LockCard, Stat, Tank } from '../ui';

export default function Overview() {
  const t = useTheme();
  const { d, conn, megaOk, esp } = useDevice();
  const stale = !(conn === 'online' && megaOk);

  if (!d) return <ConnBanner />;

  const pumpText = d.boot ? 'Khởi động' : d.pump ? 'Đang chạy' : d.hold > 0 ? `Chờ relay ${d.hold} s` : 'Tắt';
  const pumpSub = d.pump ? `${fmtDur(d.run)} / tối đa ${d.maxRun} s` : d.lock ? 'Đang khóa an toàn' : d.mode === 'auto' ? `Bật khi ≤ ${d.lo} %` : 'Theo lệnh thủ công';

  return (
    <View>
      <ConnBanner />
      <LockCard />

      <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 18 }}>
        <Tank pct={d.pct} lo={d.lo} hi={d.hi} pump={!!d.pump} stale={stale} />
        <View style={{ flex: 1 }}>
          <H>Mực nước</H>
          <Text style={{ color: stale ? t.muted : t.text, fontSize: 52, fontWeight: '700', fontVariant: ['tabular-nums'], letterSpacing: -1 }}>
            {d.pct < 0 ? '—' : d.pct}<Text style={{ fontSize: 24, fontWeight: '600' }}> %</Text>
          </Text>
          <Text style={{ color: t.muted, fontSize: 15, marginTop: 2 }}>{d.mm < 0 ? 'Chưa có số đo hợp lệ' : `${d.mm} mm / ${d.U} mm`}</Text>
          <Text style={{ color: t.muted, fontSize: 13, marginTop: 10 }}>HC-SR04 đo: {d.raw < 0 ? 'mất tín hiệu' : `${d.raw} mm`}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 10, gap: 6 }}>
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: d.mode === 'auto' ? t.ok : t.warn }} />
            <Text style={{ color: t.text, fontSize: 14, fontWeight: '600' }}>{d.mode === 'auto' ? 'Tự động' : 'Thủ công'}</Text>
          </View>
        </View>
      </Card>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 12 }}>
        <Stat label="Máy bơm" value={pumpText} sub={pumpSub} tone={d.pump ? 'ok' : d.lock ? 'danger' : undefined} />
        <Stat label="Lưu lượng (YF-S401)" value={`${fmtNum(d.fq / 100, 2)} L/ph`} sub={`Tổng đã bơm ${fmtNum(d.vol / 1000, 2)} L`} tone={d.fq > 0 ? 'water' : undefined} />
        <Stat label="Khay hứng (rò rỉ)" value={d.wet ? 'Có nước' : 'Khô'} sub={`Water Sensor A0 = ${d.ws}`} tone={d.wet ? 'danger' : 'ok'} />
        <Stat label="Kết nối" value={conn === 'online' ? (megaOk ? 'Ổn định' : 'Mega im lặng') : conn === 'offline' ? 'Mất kết nối' : 'Đang kết nối'}
          sub={esp ? (esp.sta ? `Wi-Fi ${esp.rssi} dBm` : 'Qua điểm phát AquaTwin') : undefined} tone={conn === 'online' && megaOk ? 'ok' : 'danger'} />
      </View>
    </View>
  );
}
