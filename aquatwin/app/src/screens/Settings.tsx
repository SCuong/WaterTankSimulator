import React, { useEffect, useState } from 'react';
import { Pressable, Switch, Text, TextInput, View } from 'react-native';
import { DEFAULT_HOST, useDevice } from '../device';
import { fmtDur, useTheme } from '../theme';
import { Btn, Card, H, T, useCommand } from '../ui';

export default function Settings() {
  const t = useTheme();
  const { host, setHost, conn, error, d, esp } = useDevice();
  const { run, busy } = useCommand();
  const [h, setH] = useState(host);
  const [S, setS] = useState(''), [U, setU] = useState(''), [K, setK] = useState('');
  useEffect(() => setH(host), [host]);
  useEffect(() => { if (d && S === '' && U === '' && K === '') { setS(String(d.S)); setU(String(d.U)); setK((d.k / 10).toFixed(1).replace('.', ',')); } }, [d]);

  const online = conn === 'online';
  const input = { backgroundColor: t.cardAlt, color: t.text, borderRadius: 10, paddingHorizontal: 12, height: 44, fontSize: 16, borderWidth: 0.5, borderColor: t.border } as const;
  const sN = parseInt(S, 10), uN = parseInt(U, 10), kN = parseFloat(K.replace(',', '.'));
  const calValid = sN >= 50 && sN <= 1000 && uN >= 30 && uN <= sN - 20;

  const Chip = ({ v }: { v: string }) => (
    <Pressable onPress={() => { setH(v); setHost(v); }} style={({ pressed }) => ({ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 20, backgroundColor: host === v ? t.accent : t.cardAlt, opacity: pressed ? 0.7 : 1 })}>
      <Text style={{ color: host === v ? t.accentText : t.text, fontSize: 14 }}>{v}</Text>
    </Pressable>
  );

  return (
    <View style={{ gap: 12 }}>
      <Card>
        <H>Địa chỉ thiết bị (NodeMCU)</H>
        <TextInput value={h} onChangeText={setH} autoCapitalize="none" autoCorrect={false} keyboardType="url" returnKeyType="done"
          onSubmitEditing={() => setHost(h)} placeholder={DEFAULT_HOST} placeholderTextColor={t.muted} style={input} accessibilityLabel="Địa chỉ thiết bị" />
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
          <Chip v={DEFAULT_HOST} />
          <Chip v="192.168.4.1" />
          {esp?.ip && esp.ip !== host ? <Chip v={esp.ip} /> : null}
        </View>
        <Btn title="Kết nối" style={{ marginTop: 12 }} disabled={h.trim() === host} onPress={() => setHost(h)} />
        <Text style={{ color: online ? t.ok : conn === 'offline' ? t.danger : t.muted, marginTop: 10, fontSize: 14 }}>
          {online ? `Đã kết nối ${host}` : conn === 'offline' ? `Mất kết nối: ${error ?? ''}` : `Đang thử ${host}${error ? ` — ${error}` : '…'}`}
        </Text>
        <T muted size={13} style={{ marginTop: 6 }}>
          • Cùng Wi-Fi: dùng aquatwin.local, hoặc số IP hiện trên LCD (dòng “IP…”).{'\n'}
          • Không có Wi-Fi chung: nối iPhone vào Wi-Fi “AquaTwin” (mật khẩu 12345678) rồi chọn 192.168.4.1.
        </T>
      </Card>

      <Card>
        <H>Hiệu chuẩn bình chứa</H>
        <T muted size={14}>S: khoảng cách từ mặt HC-SR04 xuống đáy bình. U: chiều cao nước ứng với 100 % (phải nhỏ hơn S ít nhất 20 mm — vùng mù của cảm biến).</T>
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 10 }}>
          <View style={{ flex: 1 }}>
            <T muted size={13}>S (mm)</T>
            <TextInput value={S} onChangeText={setS} keyboardType="number-pad" returnKeyType="done" style={input} accessibilityLabel="S, mm" />
          </View>
          <View style={{ flex: 1 }}>
            <T muted size={13}>U (mm)</T>
            <TextInput value={U} onChangeText={setU} keyboardType="number-pad" returnKeyType="done" style={input} accessibilityLabel="U, mm" />
          </View>
        </View>
        {d && d.raw > 0 ? (
          <Pressable onPress={() => setS(String(d.raw))} style={{ marginTop: 10 }}>
            <Text style={{ color: t.accent, fontSize: 14 }}>Bình đang rỗng? Lấy S = số đo hiện tại ({d.raw} mm)</Text>
          </Pressable>
        ) : null}
        {!calValid && S !== '' ? <T size={13} style={{ color: t.danger, marginTop: 6 }}>Cần 50 ≤ S ≤ 1000 và 30 ≤ U ≤ S − 20.</T> : null}
        <Btn title="Gửi hiệu chuẩn" style={{ marginTop: 12 }} disabled={!online || !calValid || (d?.S === sN && d?.U === uN)} busy={busy?.startsWith('CAL')}
          onPress={() => run(`CAL ${sN} ${uN}`, 'Đã lưu kích thước bình vào Mega.')} />
        <T muted size={13} style={{ marginTop: 8 }}>Mặc định theo bản chi tiết: S = 193, U = 163. Đo lại bằng thước khi có số thật.</T>
      </Card>

      <Card>
        <H>Cảm biến lưu lượng YF-S401</H>
        <T muted size={14}>Hệ số K: số xung mỗi giây ứng với 1 L/phút (nhà bán ghi ≈ 98). Hiệu chuẩn bằng ca đong: bơm đúng 1 L, K mới = K cũ × (số lít app báo ÷ 1).</T>
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 10, alignItems: 'flex-end' }}>
          <View style={{ flex: 1 }}>
            <T muted size={13}>K</T>
            <TextInput value={K} onChangeText={setK} keyboardType="decimal-pad" returnKeyType="done" style={input} accessibilityLabel="Hệ số K" />
          </View>
          <Btn title="Lưu K" disabled={!online || !(kN >= 10 && kN <= 500) || Math.round(kN * 10) === d?.k} busy={busy?.startsWith('FK')}
            onPress={() => run(`FK ${Math.round(kN * 10)}`, 'Đã lưu hệ số K.')} />
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 14 }}>
          <View style={{ flex: 1, paddingRight: 10 }}>
            <T size={15}>Phát hiện chạy khô bằng YF-S401</T>
            <T muted size={13}>Bơm chạy 3 s mà không có xung → khóa. Tắt nếu cảm biến lưu lượng chưa lắp hoặc đang lỗi (vẫn còn kiểm tra theo mực nước).</T>
          </View>
          <Switch value={!!d?.fd} disabled={!online || !d} onValueChange={(v) => { run(`FD ${v ? 1 : 0}`); }} />
        </View>
        <Btn title="Đặt lại tổng lưu lượng" kind="secondary" style={{ marginTop: 12 }} disabled={!online} busy={busy === 'VOL0'} onPress={() => run('VOL0', 'Đã đặt lại tổng lưu lượng.')} />
      </Card>

      <Card>
        <H>Thiết bị</H>
        {[
          ['Wi-Fi NodeMCU', esp ? (esp.sta ? `${esp.ssid} · ${esp.ip} · ${esp.rssi} dBm` : `Chưa vào “${esp.ssid}”`) : '—'],
          ['Điểm phát dự phòng', esp ? `AquaTwin · ${esp.ap}` : '—'],
          ['NodeMCU chạy được', esp ? fmtDur(esp.up) : '—'],
          ['Mega chạy được', d ? fmtDur(d.up) : '—'],
          ['Số lần relay đóng', d ? String(d.cyc) : '—'],
        ].map(([k, v]) => (
          <View key={k} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 7, gap: 12 }}>
            <Text style={{ color: t.muted, fontSize: 14 }}>{k}</Text>
            <Text style={{ color: t.text, fontSize: 14, flexShrink: 1, textAlign: 'right' }}>{v}</Text>
          </View>
        ))}
      </Card>
    </View>
  );
}
