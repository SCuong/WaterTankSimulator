import { StatusBar } from 'expo-status-bar';
import React, { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { DeviceProvider, useDevice } from './src/device';
import Control from './src/screens/Control';
import History from './src/screens/History';
import Overview from './src/screens/Overview';
import Settings from './src/screens/Settings';
import { useTheme } from './src/theme';
import { ToastProvider } from './src/ui';

type Tab = 'overview' | 'control' | 'history' | 'settings';
const TABS: { k: Tab; label: string; title: string }[] = [
  { k: 'overview', label: 'Tổng quan', title: 'Bể nước' },
  { k: 'control', label: 'Điều khiển', title: 'Điều khiển' },
  { k: 'history', label: 'Lịch sử', title: 'Lịch sử' },
  { k: 'settings', label: 'Cài đặt', title: 'Cài đặt' },
];

function Icon({ k, color }: { k: Tab; color: string }) {
  const p = { stroke: color, strokeWidth: 1.8, fill: 'none', strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  return (
    <Svg width={24} height={24} viewBox="0 0 24 24">
      {k === 'overview' ? <><Rect x={6} y={3} width={12} height={18} rx={3} {...p} /><Path d="M6 13c2-1.2 4-1.2 6 0s4 1.2 6 0" {...p} /></> : null}
      {k === 'control' ? <><Path d="M12 3v8" {...p} /><Path d="M7.5 6.5a7 7 0 1 0 9 0" {...p} /></> : null}
      {k === 'history' ? <><Path d="M4 19h16" {...p} /><Path d="M5 15l4-5 4 3 6-7" {...p} /></> : null}
      {k === 'settings' ? <><Circle cx={12} cy={12} r={3} {...p} /><Path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7" {...p} /></> : null}
    </Svg>
  );
}

function ConnDot() {
  const t = useTheme();
  const { conn, megaOk } = useDevice();
  const c = conn === 'online' && megaOk ? t.ok : conn === 'connecting' ? t.muted : t.danger;
  const label = conn === 'online' ? (megaOk ? 'Trực tuyến' : 'Mega im lặng') : conn === 'offline' ? 'Mất kết nối' : 'Đang kết nối';
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: t.card, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 20, borderWidth: 0.5, borderColor: t.border }}
      accessibilityLabel={`Trạng thái kết nối: ${label}`}>
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: c }} />
      <Text style={{ color: t.text, fontSize: 13, fontWeight: '500' }}>{label}</Text>
    </View>
  );
}

function Shell() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState<Tab>('overview');
  const { d } = useDevice();
  const cur = TABS.find((x) => x.k === tab)!;

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <StatusBar style={t.dark ? 'light' : 'dark'} />
      <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 16, paddingBottom: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <View>
          <Text style={{ color: t.muted, fontSize: 13, fontWeight: '600' }}>AquaTwin</Text>
          <Text style={{ color: t.text, fontSize: 28, fontWeight: '700', letterSpacing: -0.5 }}>{cur.title}</Text>
        </View>
        <ConnDot />
      </View>

      <ScrollView key={tab} style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24 }} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        {tab === 'overview' ? <Overview /> : tab === 'control' ? <Control /> : tab === 'history' ? <History /> : <Settings />}
      </ScrollView>

      <View style={{ flexDirection: 'row', backgroundColor: t.tabBar, borderTopWidth: 0.5, borderTopColor: t.border, paddingBottom: Math.max(insets.bottom, 8), paddingTop: 6 }}>
        {TABS.map((x) => {
          const on = x.k === tab, color = on ? t.accent : t.muted;
          const badge = x.k === 'overview' && !!d?.lock;
          return (
            <Pressable key={x.k} onPress={() => setTab(x.k)} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={x.label}
              style={{ flex: 1, alignItems: 'center', paddingVertical: 4, minHeight: 48 }}>
              <View>
                <Icon k={x.k} color={color} />
                {badge ? <View style={{ position: 'absolute', top: -2, right: -4, width: 10, height: 10, borderRadius: 5, backgroundColor: t.danger, borderWidth: 1.5, borderColor: t.tabBar }} /> : null}
              </View>
              <Text style={{ color, fontSize: 11, fontWeight: on ? '600' : '500', marginTop: 2 }}>{x.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <DeviceProvider>
        <ToastProvider>
          <Shell />
        </ToastProvider>
      </DeviceProvider>
    </SafeAreaProvider>
  );
}
