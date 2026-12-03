// Dữ liệu NodeMCU trả về ở GET /status — khớp với firmware/mega/mega.ino (sendStatus) và firmware/nodemcu/nodemcu.ino

export type LockCode = '' | 'LEAK' | 'SENSOR' | 'DRY' | 'TIMEOUT';

export interface MegaStatus {
  st: 1;
  up: number;        // giây kể từ khi Mega khởi động
  boot: 0 | 1;
  pct: number;       // % mực nước, -1 = chưa có số đo
  mm: number;        // mm mực nước, -1 = chưa có
  raw: number;       // mm khoảng cách HC-SR04 đo thô, -1 = mất tín hiệu
  pump: 0 | 1;
  mode: 'auto' | 'manual';
  man: 0 | 1;        // lệnh thủ công đang yêu cầu bơm chạy
  lo: number;        // ngưỡng bật %
  hi: number;        // ngưỡng tắt %
  hard: number;      // giới hạn cứng %
  lock: LockCode;
  lockS: number;     // số giây đã khóa
  ws: number;        // ADC Water Sensor
  wet: 0 | 1;
  fq: number;        // lưu lượng × 100 (L/phút)
  vol: number;       // tổng đã bơm (mL)
  hold: number;      // giây còn phải chờ relay nghỉ
  run: number;       // giây bơm đã chạy liên tục
  maxRun: number;
  S: number;         // mm cảm biến → đáy
  U: number;         // mm chiều cao nước ứng với 100 %
  k: number;         // hệ số YF-S401 × 10
  fd: 0 | 1;         // dùng YF-S401 phát hiện chạy khô
  cyc: number;       // số lần relay đóng
}

export interface EspInfo { ip: string; ap: string; ssid: string; sta: 0 | 1; rssi: number; up: number }

export interface StatusResponse {
  ok: 1;
  esp: EspInfo;
  age: number;                 // ms kể từ dòng trạng thái cuối của Mega, -1 = chưa từng nhận
  d: MegaStatus | null;
  eid: number;
  ev: { id: number; ago: number; e: { lv: string; ev: string } }[];
}

export type Level = 'info' | 'warn' | 'danger' | 'app';
export interface LogEvent { key: string; t: number; lv: Level; msg: string }
export interface Sample { t: number; pct: number; pump: boolean }

export const LOCK_TEXT: Record<Exclude<LockCode, ''>, { title: string; fix: string }> = {
  LEAK: { title: 'Rò rỉ: có nước trong khay hứng', fix: 'Lau khô khay hứng, kiểm tra mối nối silicone rồi bấm Mở khóa.' },
  SENSOR: { title: 'Cảm biến HC-SR04 lỗi', fix: 'Kiểm tra dây TRIG (D9), ECHO (D10), nguồn 5V và mặt cảm biến không bị đọng nước.' },
  DRY: { title: 'Bơm chạy khô', fix: 'Bơm chạy mà không có nước lên: kiểm tra bình nguồn còn nước, ống không tắc hoặc gập, bơm ngập nước.' },
  TIMEOUT: { title: 'Bơm chạy quá thời gian cho phép', fix: 'Kiểm tra rò rỉ ở ống cấp hoặc van xả đang mở quá lớn.' },
};
