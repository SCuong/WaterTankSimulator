import React, { createContext, useCallback, useContext, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Pressable, StyleSheet, Text, View, ViewStyle } from 'react-native';
import Svg, { Line, Polyline, Rect, Text as SvgText } from 'react-native-svg';
import { useDevice } from './device';
import { clock, useTheme } from './theme';
import { LOCK_TEXT, Sample } from './types';

// ---------- Khung ----------
export function Card({ children, style, tone }: { children: React.ReactNode; style?: ViewStyle; tone?: 'danger' | 'warn' }) {
  const t = useTheme();
  const bg = tone === 'danger' ? t.dangerSoft : tone === 'warn' ? t.warnSoft : t.card;
  const bd = tone === 'danger' ? t.danger : tone === 'warn' ? t.warn : t.border;
  return <View style={[{ backgroundColor: bg, borderColor: bd, borderWidth: StyleSheet.hairlineWidth, borderRadius: 16, padding: 16 }, style]}>{children}</View>;
}

export function H({ children, style }: { children: React.ReactNode; style?: any }) {
  const t = useTheme();
  return <Text style={[{ color: t.muted, fontSize: 13, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.4, marginBottom: 8 }, style]}>{children}</Text>;
}

export function T({ children, style, muted, size = 15, bold }: { children: React.ReactNode; style?: any; muted?: boolean; size?: number; bold?: boolean }) {
  const t = useTheme();
  return <Text style={[{ color: muted ? t.muted : t.text, fontSize: size, fontWeight: bold ? '600' : '400', lineHeight: Math.round(size * 1.35) }, style]}>{children}</Text>;
}

export function Btn({ title, onPress, kind = 'primary', disabled, busy, style }: { title: string; onPress: () => void; kind?: 'primary' | 'secondary' | 'danger'; disabled?: boolean; busy?: boolean; style?: ViewStyle }) {
  const t = useTheme();
  const bg = kind === 'primary' ? t.accent : kind === 'danger' ? t.danger : t.cardAlt;
  const fg = kind === 'secondary' ? t.text : kind === 'danger' ? '#fff' : t.accentText;
  return (
    <Pressable accessibilityRole="button" onPress={onPress} disabled={disabled || busy}
      style={({ pressed }) => [{ backgroundColor: bg, borderRadius: 12, minHeight: 46, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.4 : pressed ? 0.75 : 1, borderWidth: kind === 'secondary' ? StyleSheet.hairlineWidth : 0, borderColor: t.border }, style]}>
      {busy ? <ActivityIndicator color={fg} /> : <Text style={{ color: fg, fontSize: 16, fontWeight: '600' }}>{title}</Text>}
    </Pressable>
  );
}

export function Segmented<V extends string>({ value, options, onChange, disabled }: { value: V; options: { v: V; label: string }[]; onChange: (v: V) => void; disabled?: boolean }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', backgroundColor: t.cardAlt, borderRadius: 12, padding: 3, opacity: disabled ? 0.5 : 1 }}>
      {options.map((o) => {
        const on = o.v === value;
        return (
          <Pressable key={o.v} disabled={disabled} onPress={() => onChange(o.v)} accessibilityRole="button" accessibilityState={{ selected: on }}
            style={{ flex: 1, minHeight: 40, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? t.card : 'transparent', shadowColor: '#000', shadowOpacity: on ? 0.08 : 0, shadowRadius: 3, shadowOffset: { width: 0, height: 1 } }}>
            <Text style={{ color: on ? t.text : t.muted, fontWeight: on ? '600' : '500', fontSize: 15 }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Stat({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: 'ok' | 'warn' | 'danger' | 'water' }) {
  const t = useTheme();
  const c = tone === 'ok' ? t.ok : tone === 'warn' ? t.warn : tone === 'danger' ? t.danger : tone === 'water' ? t.water : t.text;
  return (
    <View style={{ flexBasis: '47%', flexGrow: 1, backgroundColor: t.card, borderRadius: 14, padding: 14, borderWidth: StyleSheet.hairlineWidth, borderColor: t.border }}>
      <Text style={{ color: t.muted, fontSize: 13 }}>{label}</Text>
      <Text style={{ color: c, fontSize: 20, fontWeight: '600', marginTop: 4, fontVariant: ['tabular-nums'] }}>{value}</Text>
      {sub ? <Text style={{ color: t.muted, fontSize: 12, marginTop: 2 }}>{sub}</Text> : null}
    </View>
  );
}

export function Stepper({ label, value, onChange, min, max, step = 1, unit = '%' }: { label: string; value: number; onChange: (v: number) => void; min: number; max: number; step?: number; unit?: string }) {
  const t = useTheme();
  const b = (dir: -1 | 1) => {
    const nv = Math.min(max, Math.max(min, value + dir * step));
    return (
      <Pressable accessibilityLabel={`${dir < 0 ? 'Giảm' : 'Tăng'} ${label}`} onPress={() => onChange(nv)} disabled={nv === value}
        style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 12, backgroundColor: t.cardAlt, alignItems: 'center', justifyContent: 'center', opacity: nv === value ? 0.35 : pressed ? 0.6 : 1 })}>
        <Text style={{ color: t.text, fontSize: 22, fontWeight: '500' }}>{dir < 0 ? '−' : '+'}</Text>
      </Pressable>
    );
  };
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 6 }}>
      <Text style={{ color: t.text, fontSize: 15, flex: 1 }}>{label}</Text>
      {b(-1)}
      <Text style={{ color: t.text, fontSize: 18, fontWeight: '600', width: 64, textAlign: 'center', fontVariant: ['tabular-nums'] }}>{value}{unit ? ` ${unit}` : ''}</Text>
      {b(1)}
    </View>
  );
}

// ---------- Thông báo nổi ----------
const ToastCtx = createContext<(msg: string, ok?: boolean) => void>(() => {});
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const t = useTheme();
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const op = useRef(new Animated.Value(0)).current;
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const show = useCallback((text: string, ok = false) => {
    setMsg({ text, ok });
    Animated.timing(op, { toValue: 1, duration: 150, useNativeDriver: true }).start();
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => Animated.timing(op, { toValue: 0, duration: 200, useNativeDriver: true }).start(() => setMsg(null)), 3500);
  }, [op]);
  return (
    <ToastCtx.Provider value={show}>
      {children}
      {msg ? (
        <Animated.View pointerEvents="none" style={{ position: 'absolute', left: 16, right: 16, bottom: 100, opacity: op, backgroundColor: t.dark ? '#E8EDF3' : '#1C2430', borderRadius: 12, padding: 14, borderLeftWidth: 4, borderLeftColor: msg.ok ? t.ok : t.danger }}>
          <Text style={{ color: t.dark ? '#0B0F14' : '#fff', fontSize: 15 }}>{msg.text}</Text>
        </Animated.View>
      ) : null}
    </ToastCtx.Provider>
  );
}

// Gửi lệnh + hiện kết quả
export function useCommand() {
  const { send } = useDevice();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const run = useCallback(async (cmd: string, okMsg?: string) => {
    setBusy(cmd);
    const r = await send(cmd);
    setBusy(null);
    if (!r.ok) toast(r.msg); else if (okMsg) toast(okMsg, true);
    return r.ok;
  }, [send, toast]);
  return { run, busy };
}

// ---------- Trạng thái kết nối ----------
export function ConnBanner() {
  const t = useTheme();
  const { conn, megaOk, lastOkAt, host, error, d } = useDevice();
  if (conn === 'online' && megaOk) return null;
  let title: string, body: string, tone: 'warn' | 'danger' = 'warn';
  if (conn === 'connecting') { title = `Đang kết nối tới ${host}…`; body = error ? `Chưa được: ${error}. Kiểm tra iPhone và NodeMCU cùng mạng Wi-Fi, hoặc đổi địa chỉ trong Cài đặt.` : 'Chờ NodeMCU phản hồi.'; }
  else if (conn === 'offline') { tone = 'danger'; title = `Mất kết nối${lastOkAt ? ` · dữ liệu cuối lúc ${clock(lastOkAt)}` : ''}`; body = d ? 'Số liệu bên dưới là dữ liệu cũ. Mega vẫn tự điều khiển bơm tại chỗ; quá 15 s ở chế độ Thủ công thì Mega tự về Tự động.' : 'Kiểm tra NodeMCU có điện và cùng mạng Wi-Fi với iPhone.'; }
  else { title = 'NodeMCU không nhận được dữ liệu từ Mega'; body = 'Kiểm tra dây NodeMCU TX → D19, D18 → cầu chia 1k/2k → NodeMCU RX, và GND chung. Mega có điện không?'; }
  return (
    <Card tone={tone} style={{ marginBottom: 12 }}>
      <Text style={{ color: tone === 'danger' ? t.danger : t.warn, fontWeight: '700', fontSize: 15 }}>{title}</Text>
      <Text style={{ color: t.text, fontSize: 14, marginTop: 4, lineHeight: 19 }}>{body}</Text>
    </Card>
  );
}

export function LockCard() {
  const t = useTheme();
  const { d, conn, events } = useDevice();
  const { run, busy } = useCommand();
  if (!d || !d.lock) return null;
  const info = LOCK_TEXT[d.lock];
  const detail = events.find((e) => e.lv === 'danger' && e.msg.includes(d.lock))?.msg.replace(/^KHÓA \w+: /, '');
  const stillWet = d.lock === 'LEAK' && d.wet === 1;
  return (
    <Card tone="danger" style={{ marginBottom: 12 }}>
      <Text style={{ color: t.danger, fontWeight: '700', fontSize: 16 }}>Bơm bị khóa an toàn</Text>
      <Text style={{ color: t.text, fontSize: 15, fontWeight: '600', marginTop: 6 }}>{info.title}</Text>
      {detail ? <Text style={{ color: t.text, fontSize: 14, marginTop: 4, lineHeight: 19 }}>{detail}</Text> : null}
      <Text style={{ color: t.muted, fontSize: 14, marginTop: 6, lineHeight: 19 }}>{info.fix}</Text>
      {stillWet ? <Text style={{ color: t.danger, fontSize: 14, marginTop: 6 }}>Khay vẫn ướt (A0 = {d.ws}). Lau khô trước rồi mới mở khóa được.</Text> : null}
      <Btn title="Đã xử lý · Mở khóa" kind="danger" style={{ marginTop: 12 }} disabled={conn !== 'online' || stillWet} busy={busy === 'UNLOCK'} onPress={() => run('UNLOCK', 'Đã mở khóa bơm.')} />
    </Card>
  );
}

// ---------- Bình nước ----------
export function Tank({ pct, lo, hi, pump, stale }: { pct: number; lo: number; hi: number; pump: boolean; stale: boolean }) {
  const t = useTheme();
  const H = 190, W = 108;
  const y = (p: number) => H - (Math.min(105, Math.max(0, p)) / 105) * H;
  const fillTop = pct < 0 ? H : y(pct);
  return (
    <View style={{ width: W, height: H, borderRadius: 18, borderWidth: 2, borderColor: t.border, overflow: 'hidden', backgroundColor: t.cardAlt }}
      accessible accessibilityLabel={`Bình chứa, mực nước ${pct < 0 ? 'chưa có số đo' : pct + ' phần trăm'}`}>
      <View style={{ position: 'absolute', left: 0, right: 0, top: fillTop, bottom: 0, backgroundColor: t.water, opacity: stale ? 0.4 : pump ? 0.95 : 0.85 }} />
      {[{ p: hi, label: `Tắt ${hi}%` }, { p: lo, label: `Bật ${lo}%` }].map((m) => (
        <View key={m.label} style={{ position: 'absolute', left: 0, right: 0, top: y(m.p) - 1, borderTopWidth: 1.5, borderStyle: 'dashed', borderColor: t.dark ? 'rgba(255,255,255,0.55)' : 'rgba(15,23,42,0.45)' }}>
          <Text style={{ position: 'absolute', right: 6, top: -16, fontSize: 11, color: t.muted, fontWeight: '600' }}>{m.label}</Text>
        </View>
      ))}
    </View>
  );
}

// ---------- Biểu đồ mực nước ----------
export function LevelChart({ samples, windowMs, lo, hi }: { samples: Sample[]; windowMs: number; lo?: number; hi?: number }) {
  const t = useTheme();
  const [w, setW] = useState(0);
  const H = 190, padL = 30, padB = 18;
  const now = Date.now(), t0 = now - windowMs;
  const data = samples.filter((s) => s.t >= t0);
  const cw = Math.max(1, w - padL), ch = H - padB;
  const X = (tt: number) => padL + ((tt - t0) / windowMs) * cw;
  const Y = (p: number) => ch - (Math.min(110, Math.max(0, p)) / 110) * ch;
  const bands: { a: number; b: number }[] = [];
  data.forEach((s, i) => {
    if (!s.pump) return;
    const next = data[i + 1]?.t ?? s.t + 1000;
    const last = bands[bands.length - 1];
    if (last && s.t - last.b < 3000) last.b = next; else bands.push({ a: s.t, b: next });
  });
  const mins = Math.round(windowMs / 60000);
  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ height: H }}>
      {w > 0 ? (
        <Svg width={w} height={H}>
          {[0, 50, 100].map((p) => (
            <React.Fragment key={p}>
              <Line x1={padL} x2={w} y1={Y(p)} y2={Y(p)} stroke={t.border} strokeWidth={1} />
              <SvgText x={padL - 6} y={Y(p) + 4} fontSize={11} fill={t.muted} textAnchor="end">{p}</SvgText>
            </React.Fragment>
          ))}
          {bands.map((b, i) => <Rect key={i} x={X(Math.max(b.a, t0))} y={0} width={Math.max(1, X(b.b) - X(Math.max(b.a, t0)))} height={ch} fill={t.ok} opacity={0.14} />)}
          {lo != null ? <Line x1={padL} x2={w} y1={Y(lo)} y2={Y(lo)} stroke={t.warn} strokeDasharray="4 4" strokeWidth={1} /> : null}
          {hi != null ? <Line x1={padL} x2={w} y1={Y(hi)} y2={Y(hi)} stroke={t.warn} strokeDasharray="4 4" strokeWidth={1} /> : null}
          {data.length > 1 ? <Polyline points={data.map((s) => `${X(s.t).toFixed(1)},${Y(s.pct).toFixed(1)}`).join(' ')} fill="none" stroke={t.water} strokeWidth={2} strokeLinejoin="round" /> : null}
          <SvgText x={padL} y={H - 3} fontSize={11} fill={t.muted}>−{mins} phút</SvgText>
          <SvgText x={w - 2} y={H - 3} fontSize={11} fill={t.muted} textAnchor="end">bây giờ</SvgText>
        </Svg>
      ) : null}
      {data.length < 2 ? <Text style={{ position: 'absolute', top: H / 2 - 20, left: padL, right: 0, textAlign: 'center', color: t.muted }}>Chưa có dữ liệu trong khoảng này</Text> : null}
    </View>
  );
}
