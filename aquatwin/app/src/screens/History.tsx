import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { useDevice } from '../device';
import { clock, useTheme } from '../theme';
import { Btn, Card, H, LevelChart, Segmented, T } from '../ui';

type Win = '5' | '15' | '30';

export default function History() {
  const t = useTheme();
  const { samples, events, d, clearLog } = useDevice();
  const [win, setWin] = useState<Win>('5');
  const [, force] = useState(0);
  useEffect(() => { const id = setInterval(() => force((x) => x + 1), 2000); return () => clearInterval(id); }, []);

  const dot = { info: t.accent, warn: t.warn, danger: t.danger, app: t.muted };

  return (
    <View style={{ gap: 12 }}>
      <Card>
        <H>Mực nước (%)</H>
        <Segmented value={win} onChange={setWin} options={[{ v: '5', label: '5 phút' }, { v: '15', label: '15 phút' }, { v: '30', label: '30 phút' }]} />
        <View style={{ marginTop: 12 }}>
          <LevelChart samples={samples} windowMs={Number(win) * 60000} lo={d?.lo} hi={d?.hi} />
        </View>
        <View style={{ flexDirection: 'row', gap: 14, marginTop: 8, flexWrap: 'wrap' }}>
          <Legend color={t.water} label="Mực nước" />
          <Legend color={t.ok} label="Bơm chạy" box />
          <Legend color={t.warn} label="Ngưỡng bật/tắt" dashed />
        </View>
        <T muted size={13} style={{ marginTop: 8 }}>Lịch sử chỉ lưu khi app đang mở (tối đa 30 phút gần nhất).</T>
      </Card>

      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <H style={{ marginBottom: 0 }}>Nhật ký ({events.length})</H>
          {events.length ? <Btn title="Xóa" kind="secondary" style={{ minHeight: 34, paddingHorizontal: 12 }} onPress={clearLog} /> : null}
        </View>
        {events.length === 0 ? <T muted size={14} style={{ marginTop: 8 }}>Chưa có sự kiện.</T> : null}
        {events.map((e) => (
          <View key={e.key} style={{ flexDirection: 'row', paddingVertical: 9, borderBottomWidth: 0.5, borderBottomColor: t.border, gap: 10 }}>
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: dot[e.lv], marginTop: 6 }} />
            <View style={{ flex: 1 }}>
              <Text style={{ color: e.lv === 'danger' ? t.danger : t.text, fontSize: 14, lineHeight: 19, fontWeight: e.lv === 'danger' ? '600' : '400' }}>{e.msg}</Text>
              <Text style={{ color: t.muted, fontSize: 12, marginTop: 2 }}>{clock(e.t)}{e.lv === 'app' ? ' · app' : ''}</Text>
            </View>
          </View>
        ))}
      </Card>
    </View>
  );
}

function Legend({ color, label, box, dashed }: { color: string; label: string; box?: boolean; dashed?: boolean }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <View style={box ? { width: 12, height: 12, backgroundColor: color, opacity: 0.3, borderRadius: 2 } : { width: 16, height: 0, borderTopWidth: 2, borderColor: color, borderStyle: dashed ? 'dashed' : 'solid' }} />
      <Text style={{ color: t.muted, fontSize: 12 }}>{label}</Text>
    </View>
  );
}
