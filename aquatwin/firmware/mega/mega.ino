// AquaTwin — Arduino Mega 2560: đọc cảm biến, điều khiển bơm, nói chuyện với NodeMCU qua Serial1.
// Logic an toàn lấy từ WaterTankSimulator (js/sim.js, firmware/tests/T7) và viết lại theo sơ đồ đấu nối của đồ án:
//   HC-SR04 TRIG D9, ECHO D10 · Water Sensor + D7, S A0 · YF-S401 vàng D2 · LCD I2C SDA D20, SCL D21
//   Buzzer S D8 · Relay IN D6 · NodeMCU D8 → D19 (RX1), D18 (TX1) → 1k → NodeMCU D7 (2k xuống GND)
//
// Thư viện cần cài (Arduino IDE › Library Manager): "LiquidCrystal I2C" của Frank de Brabander.
// Serial Monitor (USB): 9600 baud, chọn "Newline". Gõ lệnh giống app, ví dụ: UNLOCK, MODE auto, TH 30 85, r (= UNLOCK).

#include <Wire.h>
#include <EEPROM.h>
#include <LiquidCrystal_I2C.h>

// ======================= PHẦN CỨNG — sửa ở đây nếu cần =======================
const byte PIN_TRIG = 9, PIN_ECHO = 10, PIN_WS_PWR = 7, PIN_WS_SIG = A0, PIN_RELAY = 6, PIN_BUZZ = 8, PIN_FLOW = 2;

// Relay: phần lớn module relay 1 kênh màu xanh kích MỨC THẤP (IN = LOW → relay đóng, đèn đỏ sáng, nghe "tách").
// Thử: nạp code, chưa có nước (mức thấp) → bơm phải CHẠY sau ~5 s. Nếu bơm lại chạy khi lẽ ra phải tắt
// (và ngược lại) thì đổi true ↔ false rồi nạp lại.
const bool RELAY_ACTIVE_LOW = false;   // module của đồ án kích mức CAO (đã thử: Mega ra TẮT mà đèn relay sáng, bơm chạy)
// Còi: đa số module còi 3 chân kêu khi S = HIGH. Nếu còi kêu liên tục khi không có lỗi → đổi thành true.
const bool BUZZ_ACTIVE_LOW = false;

const long ESP_BAUD = 38400;        // phải trùng NodeMCU. Không dùng 57600: Mega 16 MHz phát lệch +2,1 % ở tốc độ đó, ESP đọc sai

// ======================= HẰNG SỐ AN TOÀN (giống bản mô phỏng) =======================
const int HARD_MAX = 97;                       // % — giới hạn cứng, kể cả thủ công
const unsigned long RELAY_MIN_OFF_MS = 5000;   // relay nghỉ tối thiểu giữa 2 lần đóng
const unsigned long MAX_RUN_MS = 178000UL;     // bơm chạy liên tục tối đa (bản chi tiết)
const byte DRY_WINDOW_S = 20;                  // cửa sổ kiểm tra mực nước có tăng không
const float DRY_MIN_RISE_MM = 2;
const unsigned long FLOW_DRY_MS = 3000;        // relay đóng ≥ 3 s mà YF-S401 < 0,1 L/phút → chạy khô
const int FLOW_MIN_X100 = 10;                  // 0,10 L/phút
const int WS_WET = 300;                        // ngưỡng ADC Water Sensor
const unsigned long LINK_TIMEOUT_MS = 15000;   // thủ công mà mất app > 15 s → tự về TỰ ĐỘNG
const unsigned long BOOT_MS = 1500;
const float C_SOUND = 0.343;                   // mm/µs

// ======================= CÀI ĐẶT LƯU EEPROM (đổi được từ app) =======================
struct Settings { uint16_t magic; uint8_t low, high; uint16_t S, U, k10; uint8_t flowDry; };
const uint16_t MAGIC = 0xA7C1;
Settings cfg;
void cfgDefaults() { cfg = { MAGIC, 30, 85, 193, 163, 980, 1 }; }
void cfgLoad() {
  EEPROM.get(0, cfg);
  bool ok = cfg.magic == MAGIC && cfg.low >= 5 && cfg.high <= HARD_MAX - 2 && cfg.high >= cfg.low + 10
            && cfg.S >= 50 && cfg.S <= 1000 && cfg.U >= 30 && cfg.U < cfg.S && cfg.k10 >= 100 && cfg.k10 <= 5000 && cfg.flowDry <= 1;
  if (!ok) { cfgDefaults(); EEPROM.put(0, cfg); }
}
void cfgSave() { EEPROM.put(0, cfg); }

// ======================= TRẠNG THÁI =======================
LiquidCrystal_I2C *lcd = nullptr;

// Gom cả dòng rồi gửi NodeMCU một mạch, kèm "*XX" (XOR các byte) để NodeMCU bỏ dòng bị nhiễu trên dây.
// Gửi từng byte nhỏ giọt (chờ USB 9600) làm dây Serial1 nghỉ giữa các byte → ESP dễ đọc sai.
class LineOut : public Print {
  char buf[400]; uint16_t n = 0; bool usb;
public:
  LineOut(bool toUsb) : usb(toUsb) {}
  size_t write(uint8_t c) override {
    if (c == '\n') send();
    else if (c != '\r' && n < sizeof(buf)) buf[n++] = c;
    return 1;
  }
  void send() {
    uint8_t ck = 0;
    for (uint16_t i = 0; i < n; i++) ck ^= (uint8_t)buf[i];
    char tail[5]; snprintf(tail, sizeof tail, "*%02X", ck);
    Serial1.write((const uint8_t *)buf, n); Serial1.print(tail); Serial1.write('\n');
    if (usb) { Serial.write((const uint8_t *)buf, n); Serial.write('\n'); }
    n = 0;
  }
};
LineOut out(true);      // sự kiện, ack: NodeMCU + USB
LineOut stOut(false);   // trạng thái 2 lần/giây: chỉ NodeMCU

enum Lock : byte { L_NONE, L_LEAK, L_SENSOR, L_DRY, L_TIMEOUT };
const char *const LOCK_CODE[] = { "", "LEAK", "SENSOR", "DRY", "TIMEOUT" };
const char *const LOCK_LCD[] = { "", "!! RO RI NUOC", "!! LOI CAM BIEN", "!! BOM CHAY KHO", "!! BOM QUA GIO" };
Lock lockCode = L_NONE;
unsigned long lockAt = 0;

bool manualMode = false, manualCmd = false, pump = false;
unsigned long pumpOnAt = 0, pumpOffAt = 0, holdOffMs = 0;
unsigned int relayCycles = 0;

// HC-SR04
float buf[5]; byte nBuf = 0, spikes = 0, noEcho = 0;
float filt = -1, levelMm = -1, pct = -1, rawMm = -1;
byte badHist[25]; byte badN = 0, badIdx = 0;
float riseLog[DRY_WINDOW_S + 1]; byte riseN = 0; unsigned long riseT = 0;

// Water Sensor, YF-S401
int wsAdc = 0; bool wet = false;
volatile unsigned long flowPulses = 0;
unsigned long lastPulses = 0, lastFlowT = 0; int flowX100 = 0;

// Liên kết NodeMCU / app
unsigned long lastHbMs = 0, lastAppMs = 0, ipShownAt = 0;
bool espSeen = false, espWifi = false, appActive = false;
char ipStr[16] = "";

void flowIsr() { flowPulses++; }

// ======================= TIỆN ÍCH =======================
void relayOut(bool on) { digitalWrite(PIN_RELAY, (on ^ RELAY_ACTIVE_LOW) ? HIGH : LOW); }
void buzzOut(bool on) { digitalWrite(PIN_BUZZ, (on ^ BUZZ_ACTIVE_LOW) ? HIGH : LOW); }

void evBegin(const char *lv) { out.print(F("{\"lv\":\"")); out.print(lv); out.print(F("\",\"ev\":\"")); }
void evEnd() { out.println(F("\"}")); }
void ev(const char *lv, const __FlashStringHelper *msg) { evBegin(lv); out.print(msg); evEnd(); }
void printPct() { if (pct < 0) out.print(F("—")); else { out.print((int)(pct + 0.5)); out.print(F(" %")); } }

void setPump(bool on, const __FlashStringHelper *why) {
  if (on == pump) return;
  pump = on; relayOut(on);
  if (on) { pumpOnAt = millis(); riseN = 0; riseT = 0; relayCycles++; } else pumpOffAt = millis();
  evBegin("info"); out.print(on ? F("Bật bơm — ") : F("Tắt bơm — ")); out.print(why); out.print(F(" (mức ")); printPct(); out.print(F(")")); evEnd();
}

void lockPump(byte c, const __FlashStringHelper *detail) {
  if (lockCode != L_NONE) return;
  lockCode = (Lock)c; lockAt = millis(); manualCmd = false;
  setPump(false, F("khóa an toàn"));
  evBegin("danger"); out.print(F("KHÓA ")); out.print(LOCK_CODE[c]); out.print(F(": ")); out.print(detail); evEnd();
}

float median() {
  float s[5]; for (byte i = 0; i < nBuf; i++) s[i] = buf[i];
  for (byte i = 1; i < nBuf; i++) for (byte j = i; j > 0 && s[j] < s[j - 1]; j--) { float t = s[j]; s[j] = s[j - 1]; s[j - 1] = t; }
  return s[nBuf / 2];
}

// ======================= CẢM BIẾN =======================
// HC-SR04 mỗi 200 ms: lọc trung vị 5 mẫu, bỏ xung nhảy > 40 mm (chấp nhận nếu lặp lại 4 lần liền)
void ping() {
  digitalWrite(PIN_TRIG, LOW); delayMicroseconds(2);
  digitalWrite(PIN_TRIG, HIGH); delayMicroseconds(10); digitalWrite(PIN_TRIG, LOW);
  unsigned long us = pulseIn(PIN_ECHO, HIGH, 30000UL);
  bool ok = false;
  if (us == 0) { if (noEcho < 255) noEcho++; rawMm = -1; }
  else {
    noEcho = 0;
    float mm = us * C_SOUND / 2; rawMm = mm;
    if (mm >= 20 && mm <= cfg.S + 20) {
      ok = true;
      if (filt >= 0 && fabs(mm - filt) > 40) { ok = ++spikes >= 4; if (ok) nBuf = 0; }
      if (ok) {
        spikes = 0;
        if (nBuf == 5) { for (byte i = 0; i < 4; i++) buf[i] = buf[i + 1]; nBuf = 4; }
        buf[nBuf++] = mm;
        filt = median();
        levelMm = constrain(cfg.S - filt, 0, cfg.S);
        pct = levelMm * 100.0 / cfg.U;
      }
    }
  }
  badHist[badIdx] = ok ? 0 : 1; badIdx = (badIdx + 1) % 25; if (badN < 25) badN++;
  byte bad = 0; for (byte i = 0; i < badN; i++) bad += badHist[i];
  if (noEcho >= 5) lockPump(L_SENSOR, F("Không nhận được tiếng vọng 5 lần liên tiếp (đứt dây ECHO/TRIG?)."));
  else if (badN >= 25 && bad > 15) lockPump(L_SENSOR, F("Nhiễu nặng: hơn 60 % số đo bị loại."));
}

// Water Sensor chỉ cấp điện lúc đo (giảm ăn mòn bản cực)
void readWs() {
  digitalWrite(PIN_WS_PWR, HIGH); delay(10); wsAdc = analogRead(PIN_WS_SIG); digitalWrite(PIN_WS_PWR, LOW);
  bool w = wsAdc > WS_WET;
  if (w && !wet) { evBegin("warn"); out.print(F("Water Sensor phát hiện nước trong khay (A0 = ")); out.print(wsAdc); out.print(F(").")); evEnd(); }
  wet = w;
  if (wet) lockPump(L_LEAK, F("Có nước trong khay hứng. Lau khô khay, kiểm tra mối silicone rồi mở khóa."));
}

// YF-S401: số xung trong 1 s ÷ K = L/phút (K = k10 / 10, mặc định 98)
void readFlow() {
  noInterrupts(); unsigned long p = flowPulses; interrupts();
  unsigned long now = millis(), dt = now - lastFlowT;
  if (dt == 0) return;
  // (xung/ms × 1000 = xung/s) ÷ (k10/10) × 100 → L/phút × 100
  flowX100 = (int)((float)(p - lastPulses) * 1000.0 / dt * 1000.0 / cfg.k10 + 0.5);
  lastPulses = p; lastFlowT = now;
}
unsigned long volumeMl() { noInterrupts(); unsigned long p = flowPulses; interrupts(); return (unsigned long)(p * 10000.0 / (cfg.k10 * 60.0)); }

// ======================= ĐIỀU KHIỂN =======================
void control() {
  unsigned long now = millis();
  if (now < BOOT_MS) return;

  appActive = lastAppMs && now - lastAppMs < 5000;
  if (manualMode && now - lastAppMs > LINK_TIMEOUT_MS) {
    manualMode = false; manualCmd = false;
    ev("warn", F("Mất kết nối app > 15 s khi đang thủ công → tự chuyển TỰ ĐỘNG."));
  }

  bool want = pump; const __FlashStringHelper *why = F("giữ");
  if (lockCode != L_NONE || pct < 0) { want = false; why = F("chưa có số đo hợp lệ"); }
  else if (!manualMode) {
    if (pct <= cfg.low) { want = true; why = F("mức ≤ ngưỡng bật"); }
    else if (pct >= cfg.high) { want = false; why = F("mức ≥ ngưỡng tắt"); }
  } else {
    want = manualCmd; why = F("lệnh thủ công");
    if (pct >= HARD_MAX) {
      if (want) ev("warn", F("Chạm giới hạn cứng 97 % → tự tắt bơm."));
      want = false; manualCmd = false; why = F("giới hạn cứng");
    }
  }

  if (want && pump) {
    if (now - riseT >= 1000) {   // ghi mức mỗi giây, giữ DRY_WINDOW_S giây gần nhất
      riseT = now;
      if (riseN == DRY_WINDOW_S + 1) { for (byte i = 0; i < DRY_WINDOW_S; i++) riseLog[i] = riseLog[i + 1]; riseN = DRY_WINDOW_S; }
      riseLog[riseN++] = levelMm;
    }
    float rise = 0;
    if (riseN == DRY_WINDOW_S + 1) rise = (riseLog[riseN - 1] + riseLog[riseN - 2] + riseLog[riseN - 3]) / 3 - (riseLog[0] + riseLog[1] + riseLog[2]) / 3;
    if (cfg.flowDry && now - pumpOnAt >= FLOW_DRY_MS && lastFlowT - pumpOnAt >= 1000 && flowX100 < FLOW_MIN_X100)
      lockPump(L_DRY, F("Relay đóng 3 s mà YF-S401 không có xung (< 0,1 L/phút): nguồn cạn, bơm hỏng hoặc tắc ống."));
    else if (now - pumpOnAt >= DRY_WINDOW_S * 1000UL && riseN == DRY_WINDOW_S + 1 && rise < DRY_MIN_RISE_MM)
      lockPump(L_DRY, F("Mực nước tăng < 2 mm trong 20 s: nguồn cạn, tắc ống hoặc cảm biến treo."));
    else if (now - pumpOnAt > MAX_RUN_MS)
      lockPump(L_TIMEOUT, F("Bơm chạy liên tục quá 178 s."));
    if (lockCode != L_NONE) want = false;
  }

  holdOffMs = (!pump && want && now - pumpOffAt < RELAY_MIN_OFF_MS) ? RELAY_MIN_OFF_MS - (now - pumpOffAt) : 0;
  if (holdOffMs) want = false;   // relay nghỉ đủ 5 s
  setPump(want, why);
}

// ======================= LCD =======================
char shown[2][17] = { "", "" };
void lcdLine(byte row, const char *s) {
  char p[17]; snprintf(p, 17, "%-16s", s);
  if (lcd && strcmp(p, shown[row])) { strcpy(shown[row], p); lcd->setCursor(0, row); lcd->print(p); }
}
bool wifiOk() { return espSeen && millis() - lastHbMs < 5000 && espWifi; }

void showLcd() {
  unsigned long now = millis();
  char l1[17], l2[17];
  const char *w = wifiOk() ? "WiFi" : "NoWiFi";
  if (now < BOOT_MS) { lcdLine(0, "AquaTwin Mega"); lcdLine(1, "Khoi dong..."); return; }
  if (lockCode != L_NONE) { lcdLine(0, LOCK_LCD[lockCode]); snprintf(l2, 17, "Bom KHOA %s", w); lcdLine(1, l2); return; }
  if (pct < 0) snprintf(l1, 17, "Muc --%%  --mm");
  else snprintf(l1, 17, "Muc%3d%% %3dmm", (int)(pct + 0.5), (int)(levelMm + 0.5));
  lcdLine(0, l1);
  // IP của NodeMCU: hiện 10 s khi mới nhận, sau đó 3 s mỗi 30 s
  if (ipStr[0] && (now - ipShownAt < 10000 || (now / 1000) % 30 < 3)) { snprintf(l2, 17, "IP%s", ipStr); lcdLine(1, l2); return; }
  char st[6];
  if (holdOffMs) snprintf(st, 6, "CHO%lu", (holdOffMs + 999) / 1000); else strcpy(st, pump ? "BAT" : "TAT");
  snprintf(l2, 17, "Bom:%s %s %s", st, manualMode ? "TC" : "TD", w);
  lcdLine(1, l2);
}

void initLcd() {
  Wire.begin();
  Wire.setWireTimeout(25000, true);   // nhiễu động cơ bơm làm kẹt I2C: mặc định Wire chờ mãi → cả Mega đứng hình
  byte addr = 0;
  const byte cand[] = { 0x27, 0x3F, 0x20, 0x38 };
  for (byte a : cand) { Wire.beginTransmission(a); if (Wire.endTransmission() == 0) { addr = a; break; } }
  if (!addr) { Serial.println(F("Khong tim thay LCD I2C (kiem tra SDA D20, SCL D21, nguon 5V).")); return; }
  lcd = new LiquidCrystal_I2C(addr, 16, 2);
  lcd->init(); lcd->backlight();
  Serial.print(F("LCD I2C o dia chi 0x")); Serial.println(addr, HEX);
}

// ======================= TRẠNG THÁI GỬI NODEMCU =======================
void sendStatus() {
  Print &o = stOut; unsigned long now = millis();
  o.print(F("{\"st\":1,\"up\":")); o.print(now / 1000);
  o.print(F(",\"boot\":")); o.print(now < BOOT_MS ? 1 : 0);
  o.print(F(",\"pct\":")); o.print(pct < 0 ? -1 : (int)(pct + 0.5));
  o.print(F(",\"mm\":")); o.print(levelMm < 0 ? -1 : (int)(levelMm + 0.5));
  o.print(F(",\"raw\":")); o.print(rawMm < 0 ? -1 : (int)(rawMm + 0.5));
  o.print(F(",\"pump\":")); o.print(pump ? 1 : 0);
  o.print(F(",\"mode\":\"")); o.print(manualMode ? F("manual") : F("auto"));
  o.print(F("\",\"man\":")); o.print(manualCmd ? 1 : 0);
  o.print(F(",\"lo\":")); o.print(cfg.low);
  o.print(F(",\"hi\":")); o.print(cfg.high);
  o.print(F(",\"hard\":")); o.print(HARD_MAX);
  o.print(F(",\"lock\":\"")); o.print(LOCK_CODE[lockCode]);
  o.print(F("\",\"lockS\":")); o.print(lockCode ? (now - lockAt) / 1000 : 0);
  o.print(F(",\"ws\":")); o.print(wsAdc);
  o.print(F(",\"wet\":")); o.print(wet ? 1 : 0);
  o.print(F(",\"fq\":")); o.print(flowX100);
  o.print(F(",\"vol\":")); o.print(volumeMl());
  o.print(F(",\"hold\":")); o.print((holdOffMs + 999) / 1000);
  o.print(F(",\"run\":")); o.print(pump ? (now - pumpOnAt) / 1000 : 0);
  o.print(F(",\"maxRun\":")); o.print(MAX_RUN_MS / 1000);
  o.print(F(",\"S\":")); o.print(cfg.S);
  o.print(F(",\"U\":")); o.print(cfg.U);
  o.print(F(",\"k\":")); o.print(cfg.k10);
  o.print(F(",\"fd\":")); o.print(cfg.flowDry);
  o.print(F(",\"cyc\":")); o.print(relayCycles);
  o.println(F("}"));
}

// ======================= LỆNH (từ NodeMCU hoặc Serial Monitor) =======================
void ack(const char *cmd, bool ok, const __FlashStringHelper *msg) {
  out.print(F("{\"ack\":\"")); out.print(cmd); out.print(F("\",\"ok\":")); out.print(ok ? 1 : 0);
  out.print(F(",\"msg\":\"")); out.print(msg); out.println(F("\"}"));
}

void handle(char *line, bool fromEsp) {
  while (*line == ' ' || *line == '\r') line++;
  char *cmd = strtok(line, " \r");
  if (!cmd) return;
  char *a = strtok(nullptr, " \r"), *b = strtok(nullptr, " \r");
  unsigned long now = millis();

  if (!strcmp(cmd, "HB")) {                     // NodeMCU báo sống: HB <wifi 0/1> <app 0/1>
    if (!espSeen) ev("info", F("NodeMCU đã kết nối với Mega."));
    espSeen = true; lastHbMs = now;
    espWifi = a && a[0] == '1';
    if (b && b[0] == '1') lastAppMs = now;
    return;
  }
  if (!strcmp(cmd, "IP")) { if (a) { strncpy(ipStr, a, 15); ipStr[15] = 0; ipShownAt = now; } return; }
  if (!strcmp(cmd, "r") || !strcmp(cmd, "R")) cmd = (char *)"UNLOCK";
  if (fromEsp) lastAppMs = now;                  // lệnh từ app = app còn sống

  if (now < BOOT_MS) { ack(cmd, false, F("Thiết bị đang khởi động.")); return; }

  if (!strcmp(cmd, "MODE")) {
    bool m = a && !strcmp(a, "manual");
    if (m != manualMode) { manualMode = m; manualCmd = false; ev("info", m ? F("Chuyển chế độ THỦ CÔNG từ app.") : F("Chuyển chế độ TỰ ĐỘNG từ app.")); }
    ack(cmd, true, F("OK"));
  } else if (!strcmp(cmd, "PUMP")) {
    bool on = a && a[0] == '1';
    if (!manualMode) ack(cmd, false, F("Chuyển sang Thủ công để bật/tắt bơm."));
    else if (on && lockCode) ack(cmd, false, F("Bơm đang bị khóa an toàn. Xử lý sự cố rồi mở khóa."));
    else if (on && pct >= HARD_MAX) ack(cmd, false, F("Mức nước ≥ 97 %, không thể bật bơm."));
    else if (on && pct < 0) ack(cmd, false, F("Chưa có số đo mực nước hợp lệ."));
    else { manualCmd = on; ack(cmd, true, F("OK")); }
  } else if (!strcmp(cmd, "TH")) {
    int lo = a ? atoi(a) : -1, hi = b ? atoi(b) : -1;
    if (!(lo >= 5 && hi <= HARD_MAX - 2 && hi - lo >= 10)) ack(cmd, false, F("Ngưỡng không hợp lệ: cần 5 ≤ bật, tắt ≤ 95, cách nhau ≥ 10 %."));
    else {
      if (lo != cfg.low || hi != cfg.high) {
        cfg.low = lo; cfg.high = hi; cfgSave();
        evBegin("info"); out.print(F("Đặt ngưỡng: bật ≤ ")); out.print(lo); out.print(F(" %, tắt ≥ ")); out.print(hi); out.print(F(" %.")); evEnd();
      }
      ack(cmd, true, F("OK"));
    }
  } else if (!strcmp(cmd, "UNLOCK")) {
    if (lockCode == L_NONE) ack(cmd, true, F("Không có khóa."));
    else if (lockCode == L_LEAK && wsAdc > WS_WET) ack(cmd, false, F("Khay vẫn ướt — lau khô trước khi mở khóa."));
    else {
      lockCode = L_NONE; noEcho = 0; spikes = 0; badN = 0; badIdx = 0; manualCmd = false;
      ev("info", F("Đã mở khóa bơm."));
      ack(cmd, true, F("Đã mở khóa."));
    }
  } else if (!strcmp(cmd, "CAL")) {             // CAL <S mm: cảm biến → đáy> <U mm: chiều cao nước 100 %>
    int S = a ? atoi(a) : 0, U = b ? atoi(b) : 0;
    if (!(S >= 50 && S <= 1000 && U >= 30 && U <= S - 20)) ack(cmd, false, F("Kích thước không hợp lệ: 50 ≤ S ≤ 1000, 30 ≤ U ≤ S − 20 (vùng mù HC-SR04)."));
    else {
      cfg.S = S; cfg.U = U; cfgSave(); nBuf = 0; filt = -1; riseN = 0;
      evBegin("info"); out.print(F("Hiệu chuẩn bình: S = ")); out.print(S); out.print(F(" mm, 100 % = ")); out.print(U); out.print(F(" mm.")); evEnd();
      ack(cmd, true, F("OK"));
    }
  } else if (!strcmp(cmd, "FK")) {              // hệ số YF-S401 × 10 (980 = 98 xung/s ứng với 1 L/phút)
    int k = a ? atoi(a) : 0;
    if (k < 100 || k > 5000) ack(cmd, false, F("Hệ số K không hợp lệ (10,0 – 500,0)."));
    else { cfg.k10 = k; cfgSave(); ev("info", F("Đã đổi hệ số K của YF-S401.")); ack(cmd, true, F("OK")); }
  } else if (!strcmp(cmd, "FD")) {
    cfg.flowDry = a && a[0] == '1'; cfgSave();
    ev("info", cfg.flowDry ? F("Bật phát hiện chạy khô bằng YF-S401.") : F("Tắt phát hiện chạy khô bằng YF-S401 (vẫn kiểm tra mực nước)."));
    ack(cmd, true, F("OK"));
  } else if (!strcmp(cmd, "VOL0")) {
    noInterrupts(); flowPulses = 0; interrupts(); lastPulses = 0;
    ack(cmd, true, F("Đã đặt lại tổng lưu lượng."));
  } else if (!strcmp(cmd, "PING")) {
    ack(cmd, true, F("pong"));
  } else ack(cmd, false, F("Lệnh không rõ."));
}

char lineEsp[64], lineUsb[64]; byte nEsp = 0, nUsb = 0;
void readPort(Stream &s, char *line, byte &n, bool fromEsp) {
  while (s.available()) {
    char c = s.read();
    if (c == '\n') { line[n] = 0; if (n) handle(line, fromEsp); n = 0; }
    else if (c >= 32 && c < 127) { if (n < 63) line[n++] = c; else n = 0; }   // bỏ rác khởi động của ESP
  }
}

// ======================= SETUP / LOOP =======================
void setup() {
  relayOut(false); pinMode(PIN_RELAY, OUTPUT); buzzOut(false); pinMode(PIN_BUZZ, OUTPUT);
  pinMode(PIN_TRIG, OUTPUT); digitalWrite(PIN_TRIG, LOW); pinMode(PIN_ECHO, INPUT);
  pinMode(PIN_WS_PWR, OUTPUT); digitalWrite(PIN_WS_PWR, LOW);
  pinMode(PIN_FLOW, INPUT_PULLUP);
  attachInterrupt(digitalPinToInterrupt(PIN_FLOW), flowIsr, FALLING);

  Serial.begin(9600); Serial1.begin(ESP_BAUD);
  cfgLoad();
  initLcd();
  showLcd();
  pumpOffAt = millis();   // vừa khởi động coi như relay vừa nhả → nghỉ đủ 5 s
  ev("info", F("Mega khởi động — chế độ TỰ ĐỘNG, bơm TẮT chờ số đo hợp lệ."));
}

unsigned long tPing = 0, tWs = 0, tCtl = 0, tLcd = 0, tSt = 0, tFlow = 0, tDbg = 0;
void loop() {
  unsigned long now = millis();
  readPort(Serial1, lineEsp, nEsp, true);
  readPort(Serial, lineUsb, nUsb, false);
  if (now - tPing >= 200) { tPing = now; ping(); }
  if (now - tWs >= 500) { tWs = now; readWs(); }
  if (now - tFlow >= 1000) { tFlow = now; readFlow(); }
  if (now - tCtl >= 100) { tCtl = now; control(); }
  if (now - tLcd >= 250) { tLcd = now; showLcd(); }
  if (now - tSt >= 500) { tSt = now; sendStatus(); }

  // Còi: báo động khi khóa an toàn; kêu ngắn mỗi 10 s khi NodeMCU mất Wi-Fi
  bool chirp = espSeen && !wifiOk() && now % 10000 < 120;
  buzzOut(lockCode != L_NONE ? (now / 250) % 2 : chirp);

  if (now - tDbg >= 2000) {
    tDbg = now;
    Serial.print(F("muc ")); Serial.print(pct, 0); Serial.print(F("% ")); Serial.print(levelMm, 0);
    Serial.print(F("mm | bom ")); Serial.print(pump ? F("BAT") : F("TAT")); Serial.print(manualMode ? F(" TC") : F(" TD"));
    Serial.print(F(" | ws ")); Serial.print(wsAdc); Serial.print(F(" | ")); Serial.print(flowX100 / 100.0, 2);
    Serial.print(F(" L/ph | wifi ")); Serial.println(wifiOk() ? F("co") : F("khong"));
  }
}
