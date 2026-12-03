// Kết nối với NodeMCU: hỏi trạng thái mỗi giây, gom sự kiện và lịch sử mực nước (chỉ trong bộ nhớ, khi app đang mở).
import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { LogEvent, MegaStatus, Sample, StatusResponse, EspInfo } from './types';

export const DEFAULT_HOST = 'aquatwin.local';
const HOST_KEY = 'aquatwin.host';
const HISTORY_MS = 30 * 60 * 1000;
const FAILS_OFFLINE = 3;

export type Conn = 'connecting' | 'online' | 'offline';

interface Device {
  host: string;
  setHost: (h: string) => void;
  conn: Conn;
  megaOk: boolean;           // NodeMCU có nhận dữ liệu từ Mega trong 3 s gần nhất
  d: MegaStatus | null;      // trạng thái cuối cùng (giữ lại khi mất kết nối)
  esp: EspInfo | null;
  lastOkAt: number | null;
  error: string | null;
  events: LogEvent[];
  samples: Sample[];
  send: (cmd: string) => Promise<{ ok: boolean; msg: string }>;
  clearLog: () => void;
}

const Ctx = createContext<Device | null>(null);
export const useDevice = () => { const c = useContext(Ctx); if (!c) throw new Error('DeviceProvider missing'); return c; };

async function getJson(url: string, timeoutMs: number) {
  const ac = new AbortController();
  const to = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const r = await fetch(url, { signal: ac.signal, headers: { 'Cache-Control': 'no-store' } });
    const text = await r.text();
    try { return JSON.parse(text); } catch { throw new Error(`Phản hồi không phải JSON (HTTP ${r.status})`); }
  } catch (e: any) {
    if (e?.name === 'AbortError') throw new Error('Hết thời gian chờ');
    throw e;
  } finally { clearTimeout(to); }
}

export function DeviceProvider({ children }: { children: React.ReactNode }) {
  const [host, setHostState] = useState<string | null>(null);
  const [conn, setConn] = useState<Conn>('connecting');
  const [d, setD] = useState<MegaStatus | null>(null);
  const [esp, setEsp] = useState<EspInfo | null>(null);
  const [age, setAge] = useState(-1);
  const [lastOkAt, setLastOkAt] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [events, setEvents] = useState<LogEvent[]>([]);
  const [samples, setSamples] = useState<Sample[]>([]);
  const eid = useRef(0), fails = useRef(0), connRef = useRef<Conn>('connecting'), seq = useRef(0);

  const addEvents = useCallback((list: LogEvent[]) => {
    if (list.length) setEvents((prev) => [...list.reverse(), ...prev].slice(0, 300));
  }, []);
  const appEvent = useCallback((msg: string, lv: LogEvent['lv'] = 'app') => addEvents([{ key: `a${Date.now()}-${seq.current++}`, t: Date.now(), lv, msg }]), [addEvents]);

  useEffect(() => { AsyncStorage.getItem(HOST_KEY).then((h) => setHostState(h || DEFAULT_HOST)).catch(() => setHostState(DEFAULT_HOST)); }, []);

  const setHost = useCallback((h: string) => {
    const v = h.trim().replace(/^https?:\/\//, '').replace(/\/.*$/, '') || DEFAULT_HOST;
    setHostState(v); AsyncStorage.setItem(HOST_KEY, v).catch(() => {});
  }, []);

  useEffect(() => {
    if (!host) return;
    let stop = false, timer: ReturnType<typeof setTimeout> | undefined;
    eid.current = 0; fails.current = 0; connRef.current = 'connecting'; setConn('connecting');

    const tick = async () => {
      const t0 = Date.now();
      try {
        const r: StatusResponse = await getJson(`http://${host}/status?since=${eid.current}`, 2500);
        if (stop) return;
        const now = Date.now();
        fails.current = 0; setError(null); setLastOkAt(now); setEsp(r.esp); setAge(r.age);
        if (connRef.current !== 'online') { if (connRef.current === 'offline') appEvent('Đã kết nối lại với thiết bị.'); else appEvent(`Đã kết nối với ${host}.`); }
        connRef.current = 'online'; setConn('online');
        if (r.eid < eid.current) eid.current = 0;   // NodeMCU vừa khởi động lại
        else {
          addEvents(r.ev.map((x) => ({ key: `m${x.id}-${Math.round((now - x.ago) / 1000)}`, t: now - x.ago, lv: (['info', 'warn', 'danger'].includes(x.e.lv) ? x.e.lv : 'info') as LogEvent['lv'], msg: x.e.ev })));
          eid.current = r.eid;
        }
        if (r.d) {
          setD(r.d);
          const dd = r.d;
          if (dd.pct >= 0 && r.age >= 0 && r.age < 3000) setSamples((prev) => [...prev.filter((s) => now - s.t < HISTORY_MS), { t: now, pct: dd.pct, pump: !!dd.pump }]);
        }
      } catch (e: any) {
        if (stop) return;
        fails.current++;
        setError(String(e?.message || e));
        if (fails.current >= FAILS_OFFLINE && connRef.current !== 'offline') {
          if (connRef.current === 'online') appEvent('Mất kết nối với thiết bị. Mega vẫn tự điều khiển tại chỗ.', 'warn');
          connRef.current = 'offline'; setConn('offline');
        }
      } finally {
        if (!stop) timer = setTimeout(tick, Math.max(150, 1000 - (Date.now() - t0)));
      }
    };
    tick();
    return () => { stop = true; if (timer) clearTimeout(timer); };
  }, [host, addEvents, appEvent]);

  const send = useCallback(async (cmd: string) => {
    if (!host) return { ok: false, msg: 'Chưa có địa chỉ thiết bị' };
    if (connRef.current !== 'online') return { ok: false, msg: 'Mất kết nối với thiết bị — lệnh không được gửi.' };
    try {
      const r = await getJson(`http://${host}/cmd?c=${encodeURIComponent(cmd)}`, 3000);
      return { ok: !!r.ok, msg: String(r.msg ?? (r.ok ? 'OK' : 'Lỗi')) };
    } catch (e: any) { return { ok: false, msg: `Không gửi được lệnh: ${e?.message || e}` }; }
  }, [host]);

  const clearLog = useCallback(() => setEvents([]), []);

  const value: Device = {
    host: host || DEFAULT_HOST, setHost, conn, megaOk: conn === 'online' && age >= 0 && age < 3000,
    d, esp, lastOkAt, error, events, samples, send, clearLog,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
