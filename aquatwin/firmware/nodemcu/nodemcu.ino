// AquaTwin — NodeMCU V3 LoLin (ESP8266): cầu Wi-Fi giữa app iPhone và Arduino Mega.
//   Mega  → NodeMCU: dòng JSON trạng thái (2 lần/giây), sự kiện, phản hồi lệnh.
//   App   → NodeMCU: HTTP  GET /status?since=<id sự kiện cuối>   và   GET /cmd?c=<lệnh>
//   NodeMCU → Mega: lệnh của app + "HB <wifi> <app>" mỗi giây + "IP <địa chỉ>" để Mega hiện lên LCD.
//
// Nối dây: NodeMCU D8 (TX) → D19 (RX1) Mega · Mega D18 (TX1) → 1k → NodeMCU D7 (RX), từ D7 2k xuống GND · G ↔ GND Mega.
// Dùng D7/D8 (Serial.swap) chứ không dùng chân RX/TX: chân RX gốc bị chip USB giữ, và nạp code không cần rút dây.
// Arduino IDE: Board "NodeMCU 1.0 (ESP-12E Module)". Không cần cài thêm thư viện (có sẵn trong gói ESP8266).

#include <ESP8266WiFi.h>
#include <ESP8266WebServer.h>
#include <ESP8266mDNS.h>

// ======================= SỬA Ở ĐÂY =======================
// Wi-Fi mà iPhone và laptop cùng dùng (ví dụ hotspot của iPhone). iPhone: Cài đặt › Điểm truy cập cá nhân,
// bật "Tối đa hóa tương thích" để phát 2,4 GHz — ESP8266 không bắt được 5 GHz.
const char *WIFI_SSID = "TEN_WIFI";
const char *WIFI_PASS = "MAT_KHAU_WIFI";

// Điểm phát dự phòng của chính NodeMCU (luôn bật): nối iPhone vào "AquaTwin", app dùng địa chỉ 192.168.4.1
const char *AP_SSID = "AquaTwin";
const char *AP_PASS = "12345678";   // tối thiểu 8 ký tự

const char *HOSTNAME = "aquatwin";  // app có thể dùng aquatwin.local
const long MEGA_BAUD = 38400;       // phải trùng với firmware Mega (38400: Mega 16 MHz chỉ lệch 0,16 %)
// =========================================================

ESP8266WebServer server(80);

String lastStatus; unsigned long lastStatusMs = 0;
struct Ev { uint32_t id; unsigned long ms; String json; };
const int EV_MAX = 40;
Ev evs[EV_MAX]; uint32_t evNext = 1;
String lastAck; bool ackReady = false;
unsigned long lastAppMs = 0, tHb = 0, tIp = 0;
bool staWasUp = false;

char line[512]; size_t n = 0;

// Mega gắn "*XX" (XOR các byte trước nó) vào cuối dòng. Sai mã = dòng bị nhiễu trên dây → bỏ.
bool checkLine() {
  char *star = strrchr(line, '*');
  if (!star || star[1] == 0 || star[2] == 0 || star[3] != 0) return false;
  uint8_t ck = 0;
  for (char *p = line; p < star; p++) ck ^= (uint8_t)*p;
  if (ck != (uint8_t)strtoul(star + 1, nullptr, 16)) return false;
  *star = 0;
  return true;
}

void onLine() {
  if (!checkLine()) return;
  if (line[0] != '{') return;                                   // bỏ dòng rác / chữ thường
  if (strstr(line, "\"st\":1")) { lastStatus = line; lastStatusMs = millis(); }
  else if (strstr(line, "\"ack\"")) { lastAck = line; ackReady = true; }
  else if (strstr(line, "\"ev\"")) { Ev &e = evs[evNext % EV_MAX]; e.id = evNext++; e.ms = millis(); e.json = line; }
}

void pumpSerial() {
  while (Serial.available()) {
    char c = Serial.read();
    if (c == '\n') { line[n] = 0; if (n) onLine(); n = 0; }
    else if (c != '\r') { if (n < sizeof(line) - 1) line[n++] = c; else n = 0; }
  }
}

void sendMega(const String &s) { Serial.print(s); Serial.print('\n'); }

bool staUp() { return WiFi.status() == WL_CONNECTED; }

void cors() { server.sendHeader("Access-Control-Allow-Origin", "*"); server.sendHeader("Cache-Control", "no-store"); }

void handleStatus() {
  lastAppMs = millis();
  uint32_t since = server.hasArg("since") ? strtoul(server.arg("since").c_str(), nullptr, 10) : 0;
  unsigned long now = millis();
  String r; r.reserve(1200 + EV_MAX * 120);
  r += F("{\"ok\":1,\"esp\":{\"ip\":\""); r += staUp() ? WiFi.localIP().toString() : String("");
  r += F("\",\"ap\":\""); r += WiFi.softAPIP().toString();
  r += F("\",\"ssid\":\""); r += WIFI_SSID;
  r += F("\",\"sta\":"); r += staUp() ? 1 : 0;
  r += F(",\"rssi\":"); r += staUp() ? WiFi.RSSI() : 0;
  r += F(",\"up\":"); r += now / 1000;
  r += F("},\"age\":"); r += lastStatusMs ? (long)(now - lastStatusMs) : -1L;
  r += F(",\"d\":"); r += lastStatus.length() ? lastStatus : String("null");
  r += F(",\"eid\":"); r += evNext - 1;
  r += F(",\"ev\":[");
  bool first = true;
  uint32_t from = evNext > EV_MAX ? evNext - EV_MAX : 1;
  if (since + 1 > from) from = since + 1;
  for (uint32_t id = from; id < evNext; id++) {
    Ev &e = evs[id % EV_MAX];
    if (e.id != id) continue;
    if (!first) r += ','; first = false;
    r += F("{\"id\":"); r += id; r += F(",\"ago\":"); r += now - e.ms; r += F(",\"e\":"); r += e.json; r += '}';
  }
  r += F("]}");
  cors(); server.send(200, "application/json", r);
}

void handleCmd() {
  lastAppMs = millis();
  String c = server.arg("c"); c.trim();
  bool ok = c.length() > 0 && c.length() < 48;
  for (size_t i = 0; ok && i < c.length(); i++) if (c[i] < 32 || c[i] > 126) ok = false;
  cors();
  if (!ok) { server.send(400, "application/json", F("{\"ok\":0,\"msg\":\"Lệnh không hợp lệ\"}")); return; }
  // Gửi lại tối đa 3 lần nếu ack bị nhiễu mất; mọi lệnh đều lặp lại an toàn (PUMP 1 hai lần vẫn là bật). 3 × 600 ms < 3 s app chờ.
  ackReady = false;
  for (int attempt = 0; attempt < 3 && !ackReady; attempt++) {
    sendMega(c);
    unsigned long t0 = millis();
    while (!ackReady && millis() - t0 < 600) { pumpSerial(); delay(2); }
  }
  if (!ackReady) { server.send(504, "application/json", F("{\"ok\":0,\"msg\":\"Mega không phản hồi (kiểm tra dây TX/RX, GND chung)\"}")); return; }
  server.send(200, "application/json", lastAck);
}

void handleRoot() {
  cors();
  String r = F("AquaTwin NodeMCU OK\nMega: ");
  r += lastStatusMs && millis() - lastStatusMs < 3000 ? F("dang gui du lieu") : F("KHONG co du lieu (kiem tra day)");
  r += F("\nIP Wi-Fi: "); r += staUp() ? WiFi.localIP().toString() : String("chua ket noi");
  r += F("\nIP diem phat AquaTwin: "); r += WiFi.softAPIP().toString();
  r += F("\nTrang thai: /status\n");
  server.send(200, "text/plain; charset=utf-8", r);
}

void setup() {
  Serial.setRxBufferSize(2048);
  Serial.begin(MEGA_BAUD);
  Serial.swap();   // UART0 sang D7 (RX) / D8 (TX): chân RX gốc bị chip USB CH340 giữ qua 470Ω, cầu chia 1k của Mega không kéo xuống nổi
  WiFi.persistent(false);
  WiFi.mode(WIFI_AP_STA);
  WiFi.hostname(HOSTNAME);
  WiFi.softAP(AP_SSID, AP_PASS);
  if (strcmp(WIFI_SSID, "TEN_WIFI") != 0) { WiFi.setAutoReconnect(true); WiFi.begin(WIFI_SSID, WIFI_PASS); }
  MDNS.begin(HOSTNAME);
  MDNS.addService("http", "tcp", 80);

  server.on("/", handleRoot);
  server.on("/status", handleStatus);
  server.on("/cmd", handleCmd);  server.onNotFound([]() { cors(); server.send(404, "text/plain", "404"); });
  server.begin();
}

void loop() {
  pumpSerial();
  server.handleClient();
  MDNS.update();
  unsigned long now = millis();

  bool up = staUp();
  if (now - tHb >= 1000) {
    tHb = now;
    bool wifi = up || WiFi.softAPgetStationNum() > 0;
    bool app = lastAppMs && now - lastAppMs < 5000;
    sendMega(String("HB ") + (wifi ? '1' : '0') + ' ' + (app ? '1' : '0'));
  }
  // Báo IP cho Mega hiện lên LCD: ngay khi có mạng, rồi nhắc lại mỗi 30 s (phòng khi Mega khởi động lại)
  if (up && (!staWasUp || now - tIp >= 30000)) { tIp = now; sendMega("IP " + WiFi.localIP().toString()); MDNS.notifyAPChange(); }
  if (!up && staWasUp) sendMega("IP " + WiFi.softAPIP().toString());
  staWasUp = up;
}
