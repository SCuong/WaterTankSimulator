# AquaTwin — Bể nước tự động + app iPhone

Đồ án Vi điều khiển: Arduino Mega 2560 đo mực nước (HC-SR04), phát hiện rò rỉ (Water Sensor), đo lưu lượng (YF-S401), điều khiển bơm qua relay, hiển thị LCD 1602 I2C, cảnh báo bằng còi; NodeMCU ESP8266 làm cầu Wi-Fi tới app iPhone.

```
aquatwin\
  firmware\mega\mega.ino        ← nạp vào Arduino Mega
  firmware\nodemcu\nodemcu.ino  ← nạp vào NodeMCU
  app\                          ← app iPhone (Expo / React Native)
  (repo gốc WaterTankSimulator chính là thư mục cha)
```

## Luồng dữ liệu

```
HC-SR04, Water Sensor, YF-S401 ─► Arduino Mega ──Serial1 38400──► NodeMCU ──Wi-Fi, HTTP──► App iPhone
                     Relay, LCD, còi ◄─┘        ◄── lệnh, HB, IP ──┘        ◄── /cmd ──────┘
```

- Mega gửi trạng thái dạng JSON 2 lần/giây, cộng với sự kiện (bật/tắt bơm, khóa an toàn…).
- App hỏi `http://<NodeMCU>/status` mỗi giây và gửi lệnh qua `http://<NodeMCU>/cmd?c=...`.
- **Mega tự điều khiển hoàn toàn.** Mất Wi-Fi hay tắt app thì bơm vẫn chạy theo ngưỡng. Nếu đang ở chế độ Thủ công mà mất app quá 15 s, Mega tự về Tự động.

---

## Bước 1 — Nạp Arduino Mega

1. Arduino IDE › **Library Manager**: cài **LiquidCrystal I2C** (tác giả Frank de Brabander).
2. Mở `firmware/mega/mega.ino`, chọn Board **Arduino Mega or Mega 2560**, đúng cổng COM, bấm Upload.
3. Mở Serial Monitor ở **9600 baud**, chọn "Newline". Mỗi 2 s sẽ có một dòng dạng `muc 45% 120mm | bom TAT TD | ws 12 | 0.00 L/ph | wifi khong`.

**Kiểm tra relay (10 giây):** bình chứa gần cạn thì sau khoảng 5 s bơm phải **chạy** (LCD hiện `Bom:BAT`).
- LCD báo `BAT` mà bơm **không** chạy, hoặc LCD báo `TAT` mà bơm **lại** chạy: mở `mega.ino`, đổi `RELAY_ACTIVE_LOW = true` thành `false` rồi nạp lại.
- Còi kêu liên tục dù không có lỗi: đổi `BUZZ_ACTIVE_LOW`.

**LCD:** code tự tìm địa chỉ I2C (0x27 / 0x3F). Màn sáng nhưng không có chữ thì vặn biến trở xanh sau module I2C để chỉnh độ tương phản.

## Bước 2 — Nạp NodeMCU

1. Arduino IDE › File › Preferences › *Additional boards manager URLs*: thêm
   `https://arduino.esp8266.com/stable/package_esp8266com_index.json`, rồi vào Boards Manager cài **esp8266**.
2. Mở `firmware/nodemcu/nodemcu.ino`, sửa 2 dòng ở đầu file:
   ```cpp
   const char *WIFI_SSID = "TEN_WIFI";       // tên Wi-Fi / hotspot
   const char *WIFI_PASS = "MAT_KHAU_WIFI";
   ```
3. Board **NodeMCU 1.0 (ESP-12E Module)**.
4. Không cần rút dây khi nạp: NodeMCU nói chuyện với Mega qua **D7 (RX) / D8 (TX)**, không qua chân RX/TX của cổng USB.
5. Khi NodeMCU vào được Wi-Fi, LCD của Mega sẽ hiện **`IP172.20.10.x`** (hoặc IP khác) trong 10 s, sau đó cứ 30 s hiện lại 3 s. Ghi lại số IP này.

**Wi-Fi dùng chung:** cách gọn nhất là bật **Điểm truy cập cá nhân** trên iPhone sẽ chạy app, và **bật "Tối đa hóa tương thích"** (ESP8266 chỉ bắt được sóng 2,4 GHz). Sau đó cho laptop và NodeMCU vào hotspot này. `WIFI_SSID` chính là tên iPhone hiện trong danh sách Wi-Fi.

**Dự phòng:** NodeMCU luôn tự phát Wi-Fi **`AquaTwin`** (mật khẩu `12345678`). Nếu iPhone nối vào đó thì địa chỉ là `192.168.4.1`.

**Kiểm tra nhanh:** từ máy cùng mạng, mở trình duyệt vào `http://<IP NodeMCU>/`. Trang phải hiện `Mega: dang gui du lieu`.

## Bước 3 — Chạy app trên iPhone (không cần Mac)

1. Trên iPhone: cài **Expo Go** từ App Store.
2. iPhone và laptop **chung một Wi-Fi** (ví dụ laptop vào hotspot của iPhone).
3. Trên laptop, mở terminal mới:
   ```bash
   cd aquatwin\app
   npx expo start
   ```
4. Mở app **Camera** trên iPhone và quét mã QR hiện trong terminal. Expo Go sẽ mở app AquaTwin.
5. iOS hỏi quyền **Mạng cục bộ** thì bấm **Cho phép**. Không cho phép thì app không kết nối được NodeMCU. Muốn bật lại: Cài đặt › Expo Go › Mạng cục bộ.
6. App mặc định thử `aquatwin.local`. Không kết nối được thì vào tab **Cài đặt** và nhập IP hiện trên LCD.

Nếu quét QR không vào được (mạng chặn), dùng `npx expo start --tunnel` (cần Internet).

## App có gì

| Tab | Nội dung |
|---|---|
| Tổng quan | Mực nước (% và mm), hình bình với vạch ngưỡng, bơm, lưu lượng, tổng lít, khay rò rỉ, kết nối. Thẻ đỏ khi bị khóa an toàn, có nút Mở khóa |
| Điều khiển | Tự động / Thủ công, bật/tắt bơm, chỉnh ngưỡng bật/tắt (lưu EEPROM của Mega) |
| Lịch sử | Biểu đồ mực nước 5/15/30 phút (vùng xanh là lúc bơm chạy), nhật ký sự kiện. Chỉ lưu khi app đang mở |
| Cài đặt | Địa chỉ NodeMCU, hiệu chuẩn kích thước bình (S, U), hệ số K của YF-S401, bật/tắt chống chạy khô bằng lưu lượng, thông tin thiết bị |

Giao diện sáng/tối đổi theo cài đặt của iPhone.

## Logic an toàn trên Mega

| Tình huống | Mega làm gì |
|---|---|
| Mức ≤ ngưỡng bật (30 %) | Bật bơm (chế độ Tự động) |
| Mức ≥ ngưỡng tắt (85 %) | Tắt bơm |
| Thủ công và mức ≥ 97 % | Tự tắt, không cho bật |
| Relay vừa nhả | Chờ ≥ 5 s mới đóng lại |
| Water Sensor ướt (A0 > 300) | **Khóa LEAK**, còi báo. Phải lau khô khay mới mở khóa được |
| 5 lần liền không có ECHO, hoặc > 60 % số đo nhiễu | **Khóa SENSOR** |
| Bơm chạy 3 s mà YF-S401 < 0,1 L/phút | **Khóa DRY** (tắt được trong app nếu cảm biến lưu lượng có vấn đề) |
| Bơm chạy 20 s mà mực nước tăng < 2 mm | **Khóa DRY** |
| Bơm chạy liên tục > 178 s | **Khóa TIMEOUT** |
| Thủ công, mất app > 15 s | Tự về Tự động |
| NodeMCU mất Wi-Fi | Còi kêu ngắn mỗi 10 s, LCD hiện `NoWiFi` |

Mở khóa: nút trong app, hoặc gõ `r` trong Serial Monitor của Mega, hoặc nhấn RESET.

## Hiệu chuẩn (làm khi có số đo thật)

- **S:** khoảng cách từ mặt HC-SR04 xuống đáy bình. Cách nhanh: để bình rỗng, vào app › Cài đặt › bấm "Lấy S = số đo hiện tại".
- **U:** chiều cao nước tính là 100 %. Phải nhỏ hơn S ít nhất 20 mm (vùng mù của HC-SR04).
- **K (YF-S401):** bơm vào ca đong đúng 1 L, xem app báo bao nhiêu lít, rồi tính K mới = K cũ × số lít app báo.

Mặc định đang dùng số của bản chi tiết trong repo gốc: S = 193 mm, U = 163 mm, K = 98.

## Lệnh (Serial Monitor của Mega hoặc `/cmd?c=`)

`MODE auto` · `MODE manual` · `PUMP 1` · `PUMP 0` · `TH 30 85` · `UNLOCK` (hoặc `r`) · `CAL 193 163` · `FK 980` · `FD 1` / `FD 0` · `VOL0` · `PING`

## Gỡ lỗi nhanh

| Hiện tượng | Kiểm tra |
|---|---|
| App "Đang kết nối…" mãi | iPhone và NodeMCU có cùng Wi-Fi không; thử nhập IP trên LCD thay cho aquatwin.local; quyền Mạng cục bộ của Expo Go |
| App báo "Mega im lặng" | Dây NodeMCU D8 → D19, D18 → 1k → D7 NodeMCU (2k xuống GND), GND chung; Mega có điện |
| LCD luôn `NoWiFi` | Sai SSID/mật khẩu; hotspot iPhone chưa bật "Tối đa hóa tương thích" |
| Khóa DRY ngay khi bơm chạy | YF-S401 chưa có xung: kiểm tra dây vàng → D2; tạm tắt "Phát hiện chạy khô bằng YF-S401" trong app |
| Mức nước nhảy lung tung | HC-SR04 phải thẳng đứng, không chạm thành chai, cách mặt nước ≥ 20 mm |
