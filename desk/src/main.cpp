// LIFE Desk: настільний екран для LIFE starter на ESP32-2432S028 («Cheap Yellow Display», 2,8″, 320×240).
// Дані: GET <адреса джерела> з заголовком x-widget-key і ключем екрана (desk_key_new), той самий знімок дня, що й для віджета Mac (widget-feed).
// Адреса, ключ і Wi-Fi лише в NVS плати: портал «LIFE-Desk» (затисни BOOT на 3 с) або Serial (115200), у коді їх немає.
// Поки джерело не налаштоване, екран крутить демо з вигаданими даними. Опис: desk/README.md
#include <Arduino.h>
#define LGFX_USE_V1
#include <LovyanGFX.hpp>
#include <WiFi.h>
#include <esp_wifi.h>
#include <WiFiManager.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <Preferences.h>
#include <ArduinoJson.h>
#include <time.h>
#include <sys/time.h>
#include "fonts.h"
#include "cozy_art.h"
#include "ca.h"

#define FW_VERSION "1.0"

// ---------- кольори темної теми дашборда ----------
constexpr uint32_t BG = 0x14130Fu, SURF = 0x2E2B26u, SURF2 = 0x3D3A33u, GRID = 0x4A463Eu;
constexpr uint32_t INK = 0xEEEAE1u, INK2 = 0xC4BEB1u, MUTED = 0x9C9689u, ACCENT = 0x84B0D2u;
constexpr uint32_t GOOD = 0x2FC22Fu, CRIT = 0xEF6A5Fu, YEL = 0xE7AB5Cu;
constexpr uint32_t C_SLEEP = 0xA3A6ECu, C_FOOD = 0xC2CF6Cu, C_FUN = 0x5EC4DCu;
constexpr uint32_t C_DEEP = 0x9085E9u, C_CORE = 0x199E70u, C_REM = 0x3987E5u, C_AWAKE = 0xD95926u;
constexpr uint32_t C_PROT = 0x9085E9u, C_FAT = 0xEDA100u, C_CARB = 0x1BAF7Au, C_FIB = 0xD55181u, C_WATER = 0x3987E5u, C_SUN = 0xEDA100u;
constexpr uint32_t C_OFF = 0x7A3530u;

// ---------- дисплей ----------
// За замовчуванням ST7789 (плата з USB-C). Класична плата з micro-USB і ILI9341: середовище cyd-ili9341 у platformio.ini.
class LGFX : public lgfx::LGFX_Device {
#ifdef DESK_PANEL_ILI9341
  lgfx::Panel_ILI9341 panel;
#else
  lgfx::Panel_ST7789 panel;
#endif
  lgfx::Bus_SPI bus;
  lgfx::Light_PWM light;
  lgfx::Touch_XPT2046 touch;
public:
  void setup(bool invert, bool bgr) {
    { auto c = bus.config();
      c.spi_host = HSPI_HOST; c.spi_mode = 0; c.freq_write = 40000000; c.freq_read = 16000000;
      c.spi_3wire = false; c.use_lock = true; c.dma_channel = SPI_DMA_CH_AUTO;
      c.pin_sclk = 14; c.pin_mosi = 13; c.pin_miso = 12; c.pin_dc = 2;
      bus.config(c); panel.setBus(&bus); }
    { auto c = panel.config();
      c.pin_cs = 15; c.pin_rst = -1; c.pin_busy = -1;
      c.panel_width = 240; c.panel_height = 320; c.offset_x = 0; c.offset_y = 0; c.offset_rotation = 0;
      c.readable = true; c.invert = invert; c.rgb_order = bgr; c.dlen_16bit = false; c.bus_shared = false;
      panel.config(c); }
    { auto c = light.config(); c.pin_bl = 21; c.invert = false; c.freq = 12000; c.pwm_channel = 7;
      light.config(c); panel.setLight(&light); }
    { auto c = touch.config();
      c.x_min = 200; c.x_max = 3900; c.y_min = 200; c.y_max = 3900; c.pin_int = 36; c.bus_shared = false;
      c.offset_rotation = 0; c.spi_host = VSPI_HOST; c.freq = 1000000;
      c.pin_sclk = 25; c.pin_mosi = 32; c.pin_miso = 39; c.pin_cs = 33;
      touch.config(c); panel.setTouch(&touch); }
    setPanel(&panel);
  }
};

LGFX lcd;
LGFX_Sprite spr(&lcd);
const int W = 320, H = 240, BH = 80;  // малюємо смугами 320×80: без блимання, вистачає пам'яті
int OY = 0;
const uint8_t* curFont = nullptr;

// ---------- стан ----------
Preferences prefs;
JsonDocument doc;
String srcUrl, srcKey;  // лише NVS; ключ не друкується ніде
String cfgTz = "EET-2EEST,M3.5.0/3,M10.5.0/4";  // Київ; інший пояс: Serial TZ <рядок POSIX>
bool haveData = false, everOnline = false;
uint32_t lastOk = 0, lastTry = 0, lastTouch = 0, lastSec = 0, lastWifiTry = 0, lastFrame = 0, bootDown = 0;
String lastErr;
int screenIdx = 0;
bool autoMode = false; int autoSec = 20; uint32_t lastAuto = 0;
bool cfgInvert = false, cfgBgr = false; int cfgRot = 1, cfgBright = 200, cfgNight = 40;
bool nudges = true;  // нагадування про сон і воду з даних джерела
bool needDraw = true; int lastMin = -1, curBright = -1;

enum { S_HOME, S_WEATHER, S_SLEEP, S_FOOD, S_POWER, S_MEET, S_POMO, S_COZY, S_CLOCK, NSCR };
const char* SCR_KEY[] = {"home", "weather", "sleep", "food", "power", "meet", "pomo", "cozy", "clock"};
const char* SCR_TITLE[] = {"Зараз", "Погода", "Сон", "Їжа", "Світло", "Зустрічі", "Помодоро", "Cozy", "Годинник"};
const uint32_t SCR_COL[NSCR] = {ACCENT, C_WATER, C_SLEEP, C_FOOD, C_SUN, C_FUN, CRIT, YEL, INK2};

bool configured() { return srcUrl.length() && srcKey.length(); }

// помодоро
enum { P_IDLE, P_FOCUS, P_BREAK, P_PAUSED };
int pState = P_IDLE, pPrev = P_FOCUS, pFocusMin = 25, pBreakMin = 5, pRound = 0;
uint32_t pEnd = 0, pLeftPaused = 0, pTotal = 0;

// нагадування
bool remDrawn = false;  // текст (нижня смуга) уже на екрані: далі оновлюємо лише смуги з іконкою
struct Remind { String kind, title, body; uint32_t col = ACCENT; uint32_t since = 0; bool on = false; } rem;
uint32_t lastWater = 0; int sleepFiredDay = -1;
String firedMeet[24]; int firedIdx = 0;  // ключ = час + назва + проміжок (30/5/1)
uint32_t ledUntil = 0; uint8_t ledRGB = 0;  // біти: 1 R, 2 G, 4 B

// демо
extern bool demoOn;
bool demoHint = false;  // крок демо з підказкою, як підключити свої дані

// ---------- примітиви з урахуванням смуги ----------
bool inBand(int y0, int y1) { return y1 >= OY && y0 < OY + BH; }
void font(const uint8_t* f) { if (curFont != f) { spr.unloadFont(); spr.loadFont(f); curFont = f; } }
void rr(int x, int y, int w, int h, int r, uint32_t c) { if (inBand(y, y + h)) spr.fillRoundRect(x, y - OY, w, h, r, c); }
void box(int x, int y, int w, int h, uint32_t c) { if (inBand(y, y + h)) spr.fillRect(x, y - OY, w, h, c); }
void dot(int x, int y, int r, uint32_t c) { if (inBand(y - r, y + r)) spr.fillCircle(x, y - OY, r, c); }
int tw(const char* s, const uint8_t* f) { font(f); return spr.textWidth(s); }
int tw(const String& s, const uint8_t* f) { return tw(s.c_str(), f); }
void txt(int x, int y, const char* s, const uint8_t* f, uint32_t c, textdatum_t d = textdatum_t::top_left) {
  if (!inBand(y - 64, y + 64)) return;
  font(f); spr.setTextColor(c); spr.setTextDatum(d); spr.drawString(s, x, y - OY);
}
void txt(int x, int y, const String& s, const uint8_t* f, uint32_t c, textdatum_t d = textdatum_t::top_left) { txt(x, y, s.c_str(), f, c, d); }
String fit(String s, const uint8_t* f, int maxw) {
  if (tw(s, f) <= maxw) return s;
  while (s.length()) {
    int i = s.length() - 1;
    while (i > 0 && (s[i] & 0xC0) == 0x80) i--;
    s.remove(i);
    if (tw(s + "…", f) <= maxw) break;
  }
  return s + "…";
}
void bar(int x, int y, int w, int h, float frac, uint32_t c) {
  rr(x, y, w, h, h / 2, GRID);
  if (frac > 0.005f) rr(x, y, max((int)(w * min(frac, 1.0f)), h), h, h / 2, c);
}
void card(int x, int y, int w, int h) { rr(x, y, w, h, 10, SURF); }
void label(int x, int y, const String& s, uint32_t c) { dot(x + 3, y + 10, 3, c); txt(x + 11, y, s, F_S, MUTED); }
// кільце: тло й дуга від 12 години за годинниковою стрілкою, круглі кінці
void ring(int cx, int cy, int r, int th, float frac, uint32_t c, uint32_t bg = GRID) {
  if (!inBand(cy - r, cy + r)) return;
  int y = cy - OY;
  spr.fillArc(cx, y, r - th, r, 0, 360, bg);
  if (frac <= 0.005f) return;
  float f = min(frac, 1.0f), a0 = 270, a1 = 270 + 360 * f;
  if (a1 <= 360) spr.fillArc(cx, y, r - th, r, a0, a1, c);
  else { spr.fillArc(cx, y, r - th, r, a0, 360, c); spr.fillArc(cx, y, r - th, r, 0, a1 - 360, c); }
  float rm = r - th / 2.0f, rad = a1 * DEG_TO_RAD;
  spr.fillCircle(cx, y - (int)rm, th / 2, c);
  spr.fillCircle(cx + (int)(rm * cosf(rad)), y + (int)(rm * sinf(rad)), th / 2, c);
}
// позначка «демо», щоб вигадані цифри ніхто не прийняв за свої
void demoTag(int x, int y) {
  if (!demoOn) return;
  int w = tw("демо", F_S) + 14;
  rr(x, y, w, 19, 9, YEL);
  txt(x + w / 2, y + 1, "демо", F_S, BG, textdatum_t::top_center);
}

// ---------- формат ----------
String deg(int v) { return String(v < 0 ? "−" : "") + String(abs(v)) + "°"; }  // справжній мінус
String hmm(int m) { char b[12]; snprintf(b, sizeof b, "%d:%02d", m / 60, m % 60); return b; }
String hhmm(int m) { char b[12]; m = (m % 1440 + 1440) % 1440; snprintf(b, sizeof b, "%02d:%02d", m / 60, m % 60); return b; }
String mmss(uint32_t s) { char b[12]; snprintf(b, sizeof b, "%02u:%02u", (unsigned)(s / 60), (unsigned)(s % 60)); return b; }
String litres(int ml) { String s(ml / 1000.0f, 1); s.replace(".", ","); return s; }
String durUa(int m) { if (m < 60) return String(m) + " хв"; if (m % 60 == 0) return String(m / 60) + " год"; char b[24]; snprintf(b, sizeof b, "%d год %02d хв", m / 60, m % 60); return b; }
int toMin(const char* s) { if (!s || strlen(s) < 4) return -1; return atoi(s) * 60 + atoi(s + 3); }
// «через …» у задану ширину: хвилини, години з хвилинами, або округлені години, якщо довго
String inShort(int m, int maxw) {
  if (m < 60) return "через " + String(m) + " хв";
  String s = "через " + String(m / 60) + " год";
  if (m % 60 && m < 180) { String l = s + " " + String(m % 60) + " хв"; if (tw(l, F_S) <= maxw) return l; }
  return "через " + String((m + 30) / 60) + " год";
}

const char* DOW[] = {"неділя", "понеділок", "вівторок", "середа", "четвер", "п’ятниця", "субота"};
const char* MON[] = {"січня", "лютого", "березня", "квітня", "травня", "червня", "липня", "серпня", "вересня", "жовтня", "листопада", "грудня"};
bool nowTm(struct tm& t) { return getLocalTime(&t, 5) && t.tm_year > 120; }
int nowMin() { struct tm t; return nowTm(t) ? t.tm_hour * 60 + t.tm_min : -1; }

// відбій з джерела (поле bed «ГГ:ХХ»), запасний 23:30, як у віджета
int bedMin() { int b = toMin(doc["bed"] | ""); return b >= 0 ? b : 23 * 60 + 30; }
// >0 хвилин до відбою, <0 запізнення; день рахується від 05:00, тож відбій після півночі теж працює
int bedLeft(int m) {
  if (m < 0) return 0;
  int mm = (m - 300 + 1440) % 1440, bb = (bedMin() - 300 + 1440) % 1440;
  return mm < bb ? bb - mm : -(mm - bb);
}

const char* wmo(int c) {
  if (c == 0) return "ясно"; if (c == 1) return "майже ясно"; if (c == 2) return "часом хмарно"; if (c == 3) return "хмарно";
  if (c == 45 || c == 48) return "туман"; if (c >= 51 && c <= 57) return "мряка"; if (c == 61) return "невеликий дощ";
  if (c == 63) return "дощ"; if (c == 65) return "сильний дощ"; if (c == 66 || c == 67) return "крижаний дощ";
  if (c == 71) return "невеликий сніг"; if (c == 73) return "сніг"; if (c == 75) return "сильний сніг"; if (c == 77) return "крупа";
  if (c >= 80 && c <= 82) return "зливи"; if (c == 85 || c == 86) return "снігопад"; if (c == 95) return "гроза"; if (c >= 96) return "гроза з градом";
  return "";
}
void wIcon(int x, int y, int c) {  // центр іконки, ~24 px
  bool sun = c <= 2, cloud = c >= 2, rain = (c >= 51 && c <= 67) || (c >= 80 && c <= 82), snow = (c >= 71 && c <= 77) || c == 85 || c == 86;
  if (sun) dot(cloud ? x - 5 : x, cloud ? y - 4 : y, cloud ? 7 : 9, C_SUN);
  if (cloud || c == 45 || c == 48) { dot(x - 3, y + 1, 6, INK2); dot(x + 4, y - 2, 8, INK2); rr(x - 10, y + 1, 22, 8, 4, INK2); }
  if (rain) for (int i = 0; i < 3; i++) box(x - 7 + i * 6, y + 12, 2, 5, C_REM);
  if (snow) for (int i = 0; i < 3; i++) dot(x - 6 + i * 6, y + 14, 2, INK);
  if (c >= 95) box(x, y + 10, 3, 7, C_SUN);
}

// ---------- помодоро ----------
// Стан у NVS (кінець фази в епох-секундах), щоб перезапуск плати не губив раунди й відлік;
// раунди рахуються в межах дня 05:00..05:00.
uint32_t pLeft() {
  if (pState == P_PAUSED) return pLeftPaused;
  if (pState == P_IDLE) return pFocusMin * 60;
  long d = (long)(pEnd - millis());
  return d > 0 ? (d + 999) / 1000 : 0;
}
bool pRunning() { return pState == P_FOCUS || pState == P_BREAK; }
int pLogicalDay() { time_t n = time(nullptr) - 5 * 3600; struct tm t; localtime_r(&n, &t); return t.tm_year > 120 ? t.tm_yday : -1; }
bool pRestored = false;
void pSave() {
  if (demoOn) return;  // у демо NVS не пишемо
  time_t n = time(nullptr);
  prefs.putInt("pSt", pState); prefs.putInt("pPv", pPrev); prefs.putInt("pRd", pRound); prefs.putUInt("pTot", pTotal);
  prefs.putUInt("pLP", pLeftPaused); prefs.putLong("pEndE", pRunning() && n > 1600000000 ? (long)(n + pLeft()) : 0);
  prefs.putInt("pDay", pLogicalDay());
}
void pRestore() {  // з loop, коли вже є час
  if (pRestored || time(nullptr) < 1600000000) return;
  pRestored = true;
  if (pState != P_IDLE || pRound) return;  // уже запустили після старту: не перетирати
  int day = prefs.getInt("pDay", -1), st = prefs.getInt("pSt", P_IDLE);
  if (day != pLogicalDay()) return;  // учорашнє не відновлюємо
  pRound = prefs.getInt("pRd", 0);
  if (st == P_IDLE) { needDraw = true; return; }
  pPrev = prefs.getInt("pPv", P_FOCUS); pTotal = prefs.getUInt("pTot", pFocusMin * 60);
  if (st == P_PAUSED) { pState = P_PAUSED; pLeftPaused = prefs.getUInt("pLP", 0); }
  else {
    long left = prefs.getLong("pEndE", 0) - (long)time(nullptr);
    if (left > 0) { pState = st; pEnd = millis() + left * 1000UL; }
    else { if (st == P_FOCUS) pRound++; pState = P_IDLE; pSave(); }  // фаза скінчилась, поки плата була вимкнена
  }
  needDraw = true;
}
void pStart() {
  if (prefs.getInt("pDay", -1) != pLogicalDay()) pRound = 0;  // новий день: раунди з нуля
  pState = P_FOCUS; pTotal = pFocusMin * 60; pEnd = millis() + pTotal * 1000;
  screenIdx = S_POMO; needDraw = true; pSave();
}
void pPause() { if (pRunning()) { pLeftPaused = pLeft(); pPrev = pState; pState = P_PAUSED; needDraw = true; pSave(); } }
void pResume() { if (pState == P_PAUSED) { pState = pPrev; pEnd = millis() + pLeftPaused * 1000; needDraw = true; pSave(); } }
void pStop() { pState = P_IDLE; needDraw = true; pSave(); }  // раунди лишаються
void dismiss();
// Пропустити перерву: одразу наступний фокус
void pSkip() {
  pState = P_FOCUS; pTotal = pFocusMin * 60; pEnd = millis() + pTotal * 1000;
  if (rem.on && rem.kind == "pomo") dismiss();
  screenIdx = S_POMO; needDraw = true; pSave();
}

// ---------- нагадування ----------
void fire(const String& kind, const String& title, const String& body, uint32_t col, uint8_t led, uint32_t ledMs = 4000) {
  rem.kind = kind; rem.title = title; rem.body = body; rem.col = col; rem.since = millis(); rem.on = true; remDrawn = false;
  ledUntil = millis() + ledMs; ledRGB = led; needDraw = true;
}
void dismiss() { if (rem.on) { rem.on = false; needDraw = true; } }
void ledTick() {  // RGB-світлодіод на звороті плати, 0 = світить
  bool on = millis() < ledUntil && ((millis() / 300) % 2 == 0);
  digitalWrite(4, on && (ledRGB & 1) ? LOW : HIGH);
  digitalWrite(16, on && (ledRGB & 2) ? LOW : HIGH);
  digitalWrite(17, on && (ledRGB & 4) ? LOW : HIGH);
}
void checkReminders() {
  struct tm t; if (!nowTm(t)) return;
  int m = t.tm_hour * 60 + t.tm_min; uint32_t now = millis();
  // зустріч за 30, 5 і 1 хв, якщо джерело віддає meet
  for (JsonObject e : doc["meet"]["list"].as<JsonArray>()) {
    String st = e["t"] | ""; int a = toMin(st.c_str());
    int d = a - m;
    if (a < 0 || (d != 30 && d != 5 && d != 1)) continue;
    String key = st + (const char*)(e["n"] | "") + "|" + d;
    bool done = false; for (auto& k : firedMeet) if (k == key) done = true;
    if (done) continue;
    firedMeet[firedIdx++ % 24] = key;
    fire("meet", "Зустріч через " + String(d) + " хв", st + " · " + (const char*)(e["n"] | ""), C_FUN, 4, d == 1 ? 15000 : 4000);
    return;
  }
  if (!nudges || !haveData) return;
  // за 30 хв до відбою
  int b = bedMin();
  if (m == (b - 30 + 1440) % 1440 && sleepFiredDay != t.tm_yday) {
    sleepFiredDay = t.tm_yday; fire("sleep", "Пора закривати ноутбук", "о " + hhmm(b) + " уже в ліжку", C_SLEEP, 1 | 4); return;
  }
  // вода: 10:00-21:00, якщо відстаєш від рівного графіка 08:00-22:00 понад 0,5 л, не частіше ніж раз на 90 хв
  JsonObject f = doc["food"];
  if (!f.isNull() && !f["water_t"].isNull() && m >= 10 * 60 && m < 21 * 60 && (!lastWater || now - lastWater > 90UL * 60 * 1000) && millis() - lastOk < 30UL * 60 * 1000) {
    int wa = f["water"] | 0, wt = f["water_t"] | 2000;
    int expect = wt * (m - 8 * 60) / (22 * 60 - 8 * 60);
    if (wa < expect - 500) {
      lastWater = now;
      fire("water", "Ковток води", "випито " + litres(wa) + " л з " + litres(expect) + " л на цю пору", C_WATER, 4 | 2);
    }
  }
}

// ---------- Cozy: піксельні сцени 160×120, на екрані ×2 ----------
// Тло, спрайти й опис руху згенеровано tools/make_cozy.py (include/cozy_art.h). Частинки без стану: позиція = f(час, номер).
uint8_t lfb[120 * 160];   // логічний кадр: індекси палітри
uint16_t czPal[16];       // палітра кадру в порядку байтів спрайта
int czIdx = 0;
uint32_t czT0 = 0;

static inline uint32_t hs(uint32_t a) { a ^= a >> 16; a *= 0x7feb352dU; a ^= a >> 15; a *= 0x846ca68bU; a ^= a >> 16; return a; }
static inline float hf(uint32_t a) { return (hs(a) & 0xFFFF) / 65536.0f; }
static inline uint16_t sw565(uint32_t c) {
  uint16_t v = ((c >> 8) & 0xF800) | ((c >> 5) & 0x07E0) | ((c >> 3) & 0x001F);
  return (uint16_t)((v >> 8) | (v << 8));
}
uint32_t mix888(uint32_t a, uint32_t b, float t) {
  t = constrain(t, 0.0f, 1.0f); uint32_t o = 0;
  for (int s = 0; s <= 16; s += 8) { int ca = (a >> s) & 255, cb = (b >> s) & 255; o |= (uint32_t)(ca + (cb - ca) * t) << s; }
  return o;
}
static inline void lpx(int x, int y, uint8_t c) { if ((unsigned)x < 160 && (unsigned)y < 120) lfb[y * 160 + x] = c; }
static inline void mpx(int x, int y, uint8_t c, const CzPart& p) {  // лише поверх дозволених індексів тла
  if ((unsigned)x >= 160 || (unsigned)y >= 120) return;
  uint8_t& d = lfb[y * 160 + x];
  if (d >= p.m0 && d <= p.m1) d = c;
}
void czSpr(const CzSpr& s, int f, int x, int y, bool flip) {
  int rb = (s.w + 1) / 2; const uint8_t* d = s.d + (size_t)f * rb * s.h;
  for (int yy = 0; yy < s.h; yy++)
    for (int xx = 0; xx < s.w; xx++) {
      uint8_t b = d[yy * rb + xx / 2], v = (xx & 1) ? (b & 15) : (b >> 4);
      if (v) lpx(flip ? x + s.w - 1 - xx : x + xx, y + yy, v);
    }
}
void czRender(uint32_t t) {
  const CzScene& sc = CZ_SCENES[czIdx];
  for (int i = 0; i < 9600; i++) { uint8_t b = sc.bg[i]; lfb[2 * i] = b >> 4; lfb[2 * i + 1] = b & 15; }
  for (int i = 0; i < sc.nl; i++) {
    const CzLayer& l = sc.lay[i]; const CzSpr& s = sc.spr[l.spr];
    int f = 0, x = l.x, y = l.y; bool flip = false;
    uint32_t k = t / max<int>(l.fms, 1);
    if (l.kind == CZ_LOOP) f = k % s.n;
    else if (l.kind == CZ_PING) { int m = max(2 * s.n - 2, 1); int q = k % m; f = q < s.n ? q : m - q; }
    else if (l.kind == CZ_BLINK) {
      uint32_t per = max<int>(l.per, 1), q = (t + hs(i + czIdx * 7) % per) % per;
      f = q < (uint32_t)(s.n - 1) * l.fms ? 1 + q / max<int>(l.fms, 1) : 0;
    } else if (l.kind == CZ_SWIM) {  // туди й назад, біля стінок пригальмовує
      uint32_t per = max<int>(l.per, 1), u = (t + hs(i * 13 + 5) % (2 * per)) % (2 * per);
      float fr = (float)(u % per) / per; fr = fr * fr * (3 - 2 * fr);
      x = u < per ? l.x + (l.x1 - l.x) * fr : l.x1 - (l.x1 - l.x) * fr;
      flip = u >= per; f = k % s.n;
    }
    if (l.bob) {
      float per = l.kind == CZ_SWIM ? 2300.0f : (float)max<int>(l.per, 1);
      y += (int)lroundf(l.bob * sinf(6.2832f * t / per + i));
    }
    czSpr(s, f, x, y, flip);
  }
  float ts = t / 1000.0f;
  for (int j = 0; j < sc.np; j++) {
    const CzPart& p = sc.part[j];
    for (int i = 0; i < p.n; i++) {
      uint32_t id = (uint32_t)czIdx * 50000 + j * 1000 + i; float ph = hf(id * 3 + 1);
      switch (p.kind) {
        case CZ_RAIN: case CZ_SNOW: {
          int L = p.kind == CZ_RAIN ? max<int>(p.life, 1) : 1;
          float span = p.h + L, per = span / max<int>(p.vy, 1), u = ts / per + ph;
          uint32_t cyc = (uint32_t)u; u -= cyc;
          float y = p.y + u * span - L, x = p.x + hf(id * 131 + cyc * 977) * p.w;
          if (p.kind == CZ_RAIN) for (int q = 0; q < L; q++) mpx((int)(x + (y + q - p.y) * p.vx / 10.0f), (int)y + q, p.c0, p);
          else mpx((int)(x + sinf(ts * 1.3f + ph * 6.28f) * p.vx), (int)y, p.c0, p);
        } break;
        case CZ_RISE: {
          float life = max<int>(p.life, 1), tt = t + ph * life, a = fmodf(tt, life), fr = a / life;
          uint32_t cyc = (uint32_t)(tt / life);
          float x = p.x + hf(id * 7 + cyc * 101) * p.w + sinf(a / 1000.0f * 2.1f + ph * 6.28f) * p.vx * fr;
          float y = p.y + hf(id * 11 + cyc * 37) * p.h - a / 1000.0f * p.vy;
          mpx((int)x, (int)y, p.c0 + (int)lroundf((p.c1 - p.c0) * fr), p);
        } break;
        case CZ_TWINKLE: case CZ_SHIMMER: {
          uint32_t k = (uint32_t)((t + ph * p.life * 8) / max<int>(p.life, 1));
          bool on = hf(id * 17 + k * 31) < (p.kind == CZ_TWINKLE ? 0.3f : 0.5f);
          uint8_t c = on ? p.c1 : p.c0;
          if (!c) break;
          if (p.kind == CZ_TWINKLE) mpx(p.x + (int)(hf(id * 3 + 2) * p.w), p.y + (int)(hf(id * 5 + 3) * p.h), c, p);
          else {
            int x = p.x + (int)(hf(id * 7 + k * 13) * p.w), y = p.y + (int)(hf(id * 9 + k * 19) * p.h), n = 1 + (int)(hf(id + k * 3) * p.vx);
            for (int q = 0; q < n; q++) mpx(x + q, y, c, p);
          }
        } break;
        case CZ_WISP: {  // струмені пари: хвиля й розриви пливуть угору, вгорі рідшають
          float cx = p.x + (p.n > 1 ? p.w * i / (float)(p.n - 1) : p.w / 2.0f);
          for (int q = 0; q < p.h; q++) {
            float fr = q / (float)p.h, s = q - ts * p.vy;
            if (sinf(s * 0.3f + i * 2.1f) < -0.2f) continue;
            if (((q * 7 + i * 3) & 7) < (int)(fr * fr * 8)) continue;
            float x = cx + sinf(s * 0.17f + i * 1.7f) * p.vx * (0.35f + fr);
            mpx((int)lroundf(x), p.y - q, p.c0 + (int)lroundf((p.c1 - p.c0) * fr), p);
          }
        } break;
      }
    }
  }
  for (int i = 0; i < 16; i++) czPal[i] = sw565(sc.pal[i]);
  for (int i = 0; i < sc.na; i++) {
    const CzAnim& a = sc.anim[i]; float v;
    if (a.kind == CZ_FLICKER) {
      float k = t / (float)max<int>(a.ms, 1); uint32_t k0 = (uint32_t)k; float f = k - k0;
      float n0 = hf(a.idx * 101 + k0), n1 = hf(a.idx * 101 + k0 + 1); v = n0 + (n1 - n0) * f;
    } else v = 0.5f - 0.5f * cosf(6.2832f * t / max<int>(a.ms, 1));
    czPal[a.idx] = sw565(mix888(a.a, a.b, v));
  }
}
void czBand() {  // смуга 320×80 = 40 логічних рядків ×2
  uint16_t* buf = (uint16_t*)spr.getBuffer();
  for (int ly = 0; ly < BH / 2; ly++) {
    const uint8_t* s = lfb + (OY / 2 + ly) * 160; uint16_t* d = buf + (2 * ly) * W;
    for (int x = 0; x < 160; x++) { uint16_t c = czPal[s[x]]; d[2 * x] = c; d[2 * x + 1] = c; }
    memcpy(d + W, d, W * 2);
  }
}
void czSet(int i) { czIdx = (i % CZ_N + CZ_N) % CZ_N; czT0 = millis(); if (!demoOn) prefs.putInt("cz", czIdx); needDraw = true; }

// ---------- спільна шапка ----------
// Шрифти 15/19/25/34/60. Сітка 320×240: шапка 0..32, вміст 36..236, поля 14-16.
bool stale() { return !demoOn && (!haveData || millis() - lastOk > 15UL * 60 * 1000); }
void header() {
  dot(18, 18, 3, SCR_COL[screenIdx]);
  txt(27, 6, SCR_TITLE[screenIdx], F_M, INK2);
  demoTag(27 + tw(SCR_TITLE[screenIdx], F_M) + 10, 7);
  struct tm t; String clock = nowTm(t) ? hhmm(t.tm_hour * 60 + t.tm_min) : String("--:--");
  bool st = stale();
  int x = 304;
  if (st) dot(x - tw(clock, F_M) - 9, 18, 3, CRIT);  // червона крапка: даних немає або вони старші 15 хв
  txt(x, 6, clock, F_M, INK, textdatum_t::top_right);
  if (pRunning() && screenIdx != S_POMO) {
    String p = mmss(pLeft()); int px = x - tw(clock, F_M) - (st ? 22 : 12);
    txt(px, 9, p, F_S, pState == P_FOCUS ? CRIT : GOOD, textdatum_t::top_right);
  }
}
void emptyNote(const char* a, const char* b) {
  card(14, 40, 292, 194);
  txt(30, 106, fit(a, F_M, 260), F_M, INK);
  txt(30, 136, fit(b, F_S, 260), F_S, MUTED);
}

// ---------- екрани ----------
// «Зараз»: годинник, погода (якщо є), три плитки (до сну, ніч, їжа) і внизу «далі» та білок
void scrHome() {
  struct tm t; bool ok = nowTm(t); int m = ok ? t.tm_hour * 60 + t.tm_min : -1;
  txt(10, 60, ok ? hhmm(m) : String("--:--"), F_XXL, INK, textdatum_t::baseline_left);
  String date = ok ? String(DOW[t.tm_wday]) + ", " + t.tm_mday + " " + MON[t.tm_mon] : String("");
  if (ok) txt(14, 64, date, F_S, MUTED);
  demoTag(ok ? 14 + tw(date, F_S) + 8 : 14, 64);
  if (stale()) dot(14 + tw(ok ? hhmm(m) : String("--:--"), F_XXL) + 4, 18, 3, CRIT);
  JsonObject w = doc["weather"];
  if (!w.isNull()) {
    int c = w["code"] | 0; String tt = deg(w["t"] | 0);
    txt(304, 42, tt, F_XL, INK, textdatum_t::baseline_right);
    wIcon(304 - tw(tt, F_XL) - 18, 28, c);
    txt(304, 47, fit(wmo(c), F_S, 104), F_S, INK2, textdatum_t::top_right);
    String mm = deg(w["max"] | 0) + "/" + deg(w["min"] | 0);
    if (!w["pop"].isNull()) mm += " · " + String((int)(w["pop"] | 0)) + "%";
    txt(304, 65, mm, F_S, MUTED, textdatum_t::top_right);
  }
  // три плитки 84 + 114 + 82, спільні базові лінії 46 і 62
  const int y = 90, h = 68, g = 6;
  int x = 14, cw = 84; card(x, y, cw, h); label(x + 8, y + 7, "До сну", C_SLEEP);
  int bl = bedLeft(m);
  if (bl > 0) { txt(x + 8, y + 46, hmm(bl), F_L, INK, textdatum_t::baseline_left); txt(x + 8, y + 47, "до " + hhmm(bedMin()), F_S, MUTED); }
  else { txt(x + 8, y + 46, "+" + hmm(-bl), F_L, CRIT, textdatum_t::baseline_left); txt(x + 8, y + 47, "спати", F_S, MUTED); }
  x += cw + g; cw = 114; card(x, y, cw, h); label(x + 8, y + 7, "Ніч", C_SLEEP);
  JsonObject s = doc["sleep"];
  if (!s.isNull() && !s["hours"].isNull()) {
    int tot = (int)round((float)s["hours"] * 60), late = s["late"] | 0;
    txt(x + 8, y + 46, hmm(tot), F_L, INK, textdatum_t::baseline_left);
    txt(x + 8, y + 47, fit(late > 15 ? "+" + hmm(late) + " пізніше" : String("вчасно"), F_S, cw - 16), F_S, late > 15 ? CRIT : MUTED);
  } else if (!s.isNull()) {
    txt(x + 8, y + 30, String((const char*)(s["status"] | "")) == "pending" ? "ще не прийшла" : "немає даних", F_S, MUTED);
  }
  x += cw + g; cw = 82; card(x, y, cw, h); label(x + 8, y + 7, "Їжа", C_FOOD);
  JsonObject f = doc["food"];
  if (!f.isNull()) {
    txt(x + 8, y + 46, String((int)(f["kcal"] | 0)), F_L, INK, textdatum_t::baseline_left);
    txt(x + 8, y + 47, "з " + String((int)(f["kcal_t"] | 1900)), F_S, MUTED);
  }
  // низ: далі (помодоро, зустріч або вода) | білок; роздільник на x=148
  card(14, 164, 292, 72);
  JsonArray l = doc["meet"]["list"].as<JsonArray>();
  JsonObject nx;
  for (JsonObject e : l) { String st = e["t"] | ""; int b = toMin(e["e"] | ""); if (st.length() && (b < 0 || m < 0 || b > m)) { nx = e; break; } }
  if (pState != P_IDLE) {
    label(24, 170, pState == P_BREAK ? "Перерва" : pState == P_PAUSED ? "Пауза" : "Фокус", pState == P_BREAK ? GOOD : CRIT);
    txt(24, 226, mmss(pLeft()), F_XL, INK, textdatum_t::baseline_left);
  } else if (!nx.isNull()) {
    String st = nx["t"] | ""; int a = toMin(st.c_str());
    label(24, 170, a <= m ? "Зараз · до " + String((const char*)(nx["e"] | "")) : "Далі · " + st, C_FUN);
    txt(24, 190, fit(String((const char*)(nx["n"] | "")), F_M, 116), F_M, INK);
    if (a > m) txt(24, 213, inShort(a - m, 116), F_S, a - m <= 15 ? CRIT : MUTED);
  } else {
    label(24, 170, "Вода", C_WATER);
    if (!f.isNull()) {
      int wa = f["water"] | 0, wt = f["water_t"] | 2000;
      txt(24, 216, litres(wa), F_L, INK, textdatum_t::baseline_left);
      txt(138, 216, "з " + litres(wt) + " л", F_S, MUTED, textdatum_t::baseline_right);
      bar(24, 225, 114, 4, wt > 0 ? (float)wa / wt : 0, C_WATER);
    }
  }
  box(148, 174, 1, 52, GRID);
  label(158, 170, "Білок", C_PROT);
  if (!f.isNull()) {
    int p = f["p"] | 0, pt = f["p_t"] | 150;
    txt(158, 216, String(p), F_L, INK, textdatum_t::baseline_left);
    txt(296, 216, "з " + String(pt) + " г", F_S, MUTED, textdatum_t::baseline_right);
    bar(158, 225, 138, 4, pt > 0 ? (float)p / pt : 0, C_PROT);
  }
}

void scrSleep() {
  int bl = bedLeft(nowMin()), b = bedMin();
  txt(16, 38, bl > 0 ? "до ліжка о " + hhmm(b) : "після " + hhmm(b) + " минуло", F_S, MUTED);
  txt(10, 112, bl > 0 ? hmm(bl) : String("+" + hmm(-bl)), F_XXL, bl > 0 ? C_SLEEP : CRIT, textdatum_t::baseline_left);
  const char* hint = bl <= 0 ? "закрий ноутбук" : bl <= 60 ? "закривай ноутбук" : bl <= 120 ? "без нових задач" : "";
  txt(304, 110, hint, F_S, bl <= 60 ? CRIT : INK2, textdatum_t::baseline_right);  // на базовій лінії великої цифри

  card(14, 122, 292, 114);
  JsonObject s = doc["sleep"];
  label(24, 129, "Минула ніч", C_SLEEP);
  if (s.isNull() || s["hours"].isNull()) {
    bool pend = String((const char*)(s["status"] | "")) == "pending";
    txt(24, 166, pend ? "ніч ще не прийшла" : "немає даних сну", F_M, INK);
    txt(24, 194, pend ? "розблокуй телефон, ніч підтягнеться" : "годинник ще не надіслав ніч", F_S, MUTED);
    return;
  }
  int tot = (int)round((float)s["hours"] * 60), deep = s["deep"] | 0, rem2 = s["rem"] | 0, awake = s["awake"] | 0;
  txt(296, 129, String((const char*)(s["start"] | "--")) + " – " + (const char*)(s["end"] | "--"), F_S, INK2, textdatum_t::top_right);
  txt(24, 178, durUa(tot), F_L, INK, textdatum_t::baseline_left);
  int late = s["late"] | 0;
  if (late > 15) txt(296, 178, "+" + hmm(late) + " пізніше", F_M, CRIT, textdatum_t::baseline_right);
  else txt(296, 178, "вчасно", F_M, GOOD, textdatum_t::baseline_right);
  int core = max(tot - deep - rem2, 0), all = core + deep + rem2 + awake;
  if (all > 0) {
    int x = 24, w = 272, yb = 189;
    int ww[4] = {w * deep / all, w * core / all, w * rem2 / all, 0}; ww[3] = w - ww[0] - ww[1] - ww[2];
    uint32_t cc[4] = {C_DEEP, C_CORE, C_REM, C_AWAKE};
    for (int i = 0; i < 4; i++) { if (ww[i] > 0) box(x, yb, ww[i], 10, cc[i]); x += ww[i]; }
    const char* nm[4] = {"глиб", "легк", "REM", "прок"}; int v[4] = {deep, core, rem2, awake};
    for (int i = 0; i < 4; i++) {
      int lx = 24 + i * 68;
      dot(lx + 3, 220, 3, cc[i]);
      txt(lx + 10, 210, String(nm[i]) + " " + v[i], F_S, INK2);
    }
  }
}

void macroRow(int y, const char* name, int v, int t, const char* unit, uint32_t c) {
  ring(150, y + 19, 17, 5, t > 0 ? (float)v / t : 0, v > t && t > 0 ? CRIT : c);
  txt(176, y, name, F_S, MUTED);
  txt(176, y + 38, t > 0 ? String(v) + " / " + t + " " + unit : String(v) + " " + unit, F_M, INK, textdatum_t::baseline_left);
}
void scrFood() {
  JsonObject f = doc["food"];
  if (f.isNull()) { emptyNote("Немає даних їжі", "джерело ще не відповіло"); return; }
  int kcal = f["kcal"] | 0, kt = f["kcal_t"] | 1900, meals = f["meals"] | 0;
  int m = nowMin(); bool nothing = meals == 0 && m >= 12 * 60;
  ring(70, 102, 56, 10, kt > 0 ? (float)kcal / kt : 0, kcal > kt ? CRIT : C_FOOD);
  txt(70, 108, String(kcal), F_XL, INK, textdatum_t::baseline_center);
  txt(70, 112, "з " + String(kt), F_S, MUTED, textdatum_t::top_center);
  int left = kt - kcal;
  txt(70, 164, nothing ? "нічого не записано" : left >= 0 ? "лишилось " + String(left) : "понад " + String(-left), F_S, nothing || left < 0 ? CRIT : INK2, textdatum_t::top_center);
  macroRow(38, "Білки", f["p"] | 0, f["p_t"] | 150, "г", C_PROT);
  macroRow(86, "Жири", f["f"] | 0, f["f_t"] | 0, "г", C_FAT);
  macroRow(134, "Вуглеводи", f["c"] | 0, f["c_t"] | 0, "г", C_CARB);
  card(14, 188, 292, 48);
  int wa = f["water"] | 0, wt = f["water_t"] | 2000, fb = f["fib"] | 0, ft = f["fib_t"] | 30;
  // підпис зверху, під ним смужка і значення праворуч від неї: довгі слова не налазять на цифри
  auto mini = [](int x, int w, const char* lab, const String& val, float fr, uint32_t c) {
    txt(x, 194, lab, F_S, MUTED);
    txt(x + w, 212, val, F_S, INK, textdatum_t::top_right);
    bar(x, 222, w - tw(val, F_S) - 10, 5, fr, c);
  };
  mini(24, 128, "Вода", litres(wa) + "/" + litres(wt) + " л", wt > 0 ? (float)wa / wt : 0, C_WATER);
  mini(168, 128, "Клітковина", String(fb) + "/" + ft + " г", ft > 0 ? (float)fb / ft : 0, C_FIB);
}

// «Світло»: графік відключень і заряд зарядної станції; лише якщо джерело віддає power (у стартері його немає)
void scrPower() {
  JsonObject p = doc["power"];
  if (p.isNull()) { emptyNote("Немає даних світла", "джерело не віддає power"); return; }
  bool on = p["light"] | false;
  txt(16, 64, on ? "Світло є" : "Світла немає", F_L, on ? GOOD : CRIT, textdatum_t::baseline_left);
  txt(304, 64, String("з ") + (const char*)(p["since"] | "--"), F_M, INK2, textdatum_t::baseline_right);
  const int bx = 16, bw = 288, by = 72;
  rr(bx, by, bw, 10, 5, GRID);
  for (JsonArray seg : p["sched"].as<JsonArray>()) {
    int a = toMin(seg[0].as<const char*>()), b = toMin(seg[1].as<const char*>());
    if (a < 0 || b < 0) continue;
    if (b == 0) b = 1440;
    int x1 = bx + bw * a / 1440, x2 = bx + bw * b / 1440;
    rr(x1, by, max(x2 - x1, 3), 10, 4, C_OFF);
  }
  int m = nowMin();
  if (m >= 0) box(bx + bw * m / 1440 - 1, by - 3, 3, 16, INK);
  for (int hh = 0; hh <= 24; hh += 6)
    txt(bx + bw * hh / 24, by + 15, String(hh), F_S, MUTED, hh == 0 ? textdatum_t::top_left : hh == 24 ? textdatum_t::top_right : textdatum_t::top_center);
  txt(16, 104, "триває", F_S, MUTED);
  txt(304, 104, durUa(p["min"] | 0), F_S, INK2, textdatum_t::top_right);
  txt(16, 121, "сьогодні без світла", F_S, MUTED);
  txt(304, 121, durUa(p["off_today"] | 0), F_S, INK2, textdatum_t::top_right);
  String nf = p["next_from"] | "", nt = p["next_to"] | "";
  txt(16, 138, "далі без світла", F_S, MUTED);
  txt(304, 138, nf.length() ? String((p["next_tom"] | false) ? "завтра " : "") + nf + "–" + (nt == "00:00" ? "24:00" : nt) : String("за графіком немає"), F_S, INK2, textdatum_t::top_right);
  card(14, 160, 292, 76);
  label(26, 165, "Станція", C_SUN);
  if (p["soc"].isNull()) { txt(26, 190, "немає даних заряду", F_M, MUTED); return; }
  int soc = p["soc"]; String at = p["soc_at"] | "--";
  int am = toMin(at.c_str());
  int age = am >= 0 && m >= 0 ? (m - am + 1440) % 1440 : 0;
  bool old = age > 30;
  uint32_t sc = old ? MUTED : soc >= 50 ? GOOD : soc >= 20 ? YEL : CRIT;
  // заряд: велике число і батарейка з 5 сегментів
  txt(26, 212, String(soc) + "%", F_XL, old ? MUTED : INK, textdatum_t::baseline_left);
  for (int i = 0; i < 5; i++) {
    float a = soc / 20.0f - i;
    int x = 26 + i * 16;
    rr(x, 220, 13, 8, 2, GRID);
    if (a > 0) rr(x, 220, max(3, (int)(13 * min(a, 1.0f))), 8, 2, sc);
  }
  int out = p["out_w"] | 0, grid = p["grid_w"] | 0, lm = p["left_min"] | 0, fm = p["full_min"] | 0;
  txt(296, 165, old ? "о " + at + ", дані застарі" : "о " + at, F_S, old ? CRIT : MUTED, textdatum_t::top_right);
  String st = (grid > 0 && fm > 0) ? "повна за " + durUa(fm) : lm > 0 ? "ще " + durUa(lm) : grid > 0 ? String("заряджається") : String("без мережі");
  txt(120, 190, fit(st, F_M, 176), F_M, INK);
  txt(120, 213, fit("вихід " + String(out) + " Вт" + (grid > 0 ? " · мережа " + String(grid) + " Вт" : ""), F_S, 176), F_S, INK2);
}

// «Зустрічі»: лише якщо джерело віддає meet (у стартері його немає)
void scrMeet() {
  JsonObject mt = doc["meet"];
  if (mt.isNull() || !(mt["ok"] | false)) { emptyNote("Календар не підключено", "джерело не віддає meet"); return; }
  JsonArray l = mt["list"].as<JsonArray>();
  int n = l.size();
  if (n == 0) { emptyNote("Сьогодні зустрічей немає", "вільний день"); return; }
  const int rowH = 24, maxRows = 8;
  int m = nowMin(), firstLive = n;
  for (int i = 0; i < n; i++) {
    String en = l[i]["e"] | ""; int b = toMin(en.c_str());
    if (en.length() == 0 || b < 0 || m < 0 || b > m) { firstLive = i; break; }
  }
  int start = n > maxRows ? min(firstLive, n - maxRows) : 0;   // минулі ховаються першими
  int shown = n - start > maxRows ? maxRows - 1 : n - start;    // останній рядок під «ще N далі»
  int past = start;
  // мало подій: великі рядки з кінцем і «через»
  if (n <= 4) {
    const int rh = 48;
    card(14, 36, 292, n * rh + 8);
    int y = 40; bool nextMarked = false;
    for (int i = 0; i < n; i++) {
      JsonObject e = l[i];
      String t = e["t"] | "", en = e["e"] | "";
      int a = toMin(t.c_str()), b = toMin(en.c_str());
      bool allDay = t.length() == 0, ps = !allDay && b >= 0 && m >= 0 && b <= m, nowOn = !allDay && a >= 0 && m >= a && !ps;
      if (i) box(26, y, 268, 1, GRID);
      if (nowOn) rr(17, y + 2, 286, rh - 4, 8, SURF2);
      uint32_t dc = nowOn ? GOOD : (!ps && !nextMarked && !allDay) ? ACCENT : 0;
      if (dc == ACCENT) nextMarked = true;
      if (dc) dot(25, y + 16, 3, dc);
      txt(34, y + 6, allDay ? String("день") : t, F_M, ps ? MUTED : INK2);
      if (!allDay && en.length()) txt(34, y + 27, en, F_S, MUTED);
      txt(96, y + 6, fit(String((const char*)(e["n"] | "")), F_M, 198), F_M, ps ? MUTED : INK);
      String st = allDay ? String("увесь день") : ps ? String("минула") : nowOn ? (b >= 0 ? "зараз · ще " + durUa(b - m) : String("зараз"))
                : (a >= 0 && m >= 0 ? inShort(a - m, 198) : String(""));
      txt(96, y + 27, st, F_S, nowOn ? GOOD : (!ps && a - m <= 15 && a >= 0) ? CRIT : MUTED);
      y += rh;
    }
    return;
  }
  card(14, 36, 292, 200);
  int y = 40; bool nextMarked = false;
  for (int i = start; i < start + shown; i++) {
    JsonObject e = l[i];
    String t = e["t"] | "", en = e["e"] | "";
    int a = toMin(t.c_str()), b = toMin(en.c_str());
    bool allDay = t.length() == 0, ps = !allDay && b >= 0 && m >= 0 && b <= m, nowOn = !allDay && a >= 0 && m >= a && !ps;
    if (nowOn) rr(17, y, 286, rowH, 6, SURF2);
    if (nowOn) dot(25, y + 12, 3, GOOD);
    else if (!ps && !nextMarked && !allDay) { dot(25, y + 12, 3, ACCENT); nextMarked = true; }
    txt(34, y + 3, allDay ? String("день") : t, F_S, ps ? MUTED : INK2);
    txt(82, y + 1, fit(String((const char*)(e["n"] | "")), F_M, 216), F_M, ps ? MUTED : INK);
    y += rowH;
  }
  int rest = n - start - shown;
  if (rest > 0) txt(34, y + 3, "ще " + String(rest) + " далі" + (past ? " · минуло " + String(past) : ""), F_S, MUTED);
}

// Помодоро: стан, раунди, великий час по центру і 10 сегментів прогресу. Дотик по центру: старт, пауза, далі.
void scrPomo() {
  uint32_t left = pLeft();
  bool idle = pState == P_IDLE, paused = pState == P_PAUSED;
  bool brk = pState == P_BREAK || (paused && pPrev == P_BREAK);
  uint32_t col = idle ? MUTED : paused ? YEL : brk ? GOOD : CRIT;
  uint32_t total = idle ? (uint32_t)pFocusMin * 60 : max<uint32_t>(pTotal, 1);
  float done = idle ? 0 : 1.0f - (float)left / total;
  const char* st = idle ? "готово" : paused ? "пауза" : brk ? "перерва" : "фокус";
  int pw = tw(st, F_S) + 22;
  rr(16, 40, pw, 24, 12, idle ? SURF2 : col);
  txt(16 + pw / 2, 42, st, F_S, idle ? INK2 : BG, textdatum_t::top_center);
  int rd = pRound % 4;
  txt(304 - 4 * 14 - 4, 42, "раунд " + String(pRound + (idle || pState == P_FOCUS || (paused && pPrev == P_FOCUS) ? 1 : 0)), F_S, INK2, textdatum_t::top_right);
  for (int i = 0; i < 4; i++) rr(304 - (4 - i) * 14 + 2, 48, 10, 10, 3, i < rd ? GOOD : GRID);
  txt(160, 146, mmss(left), F_XXL, idle || paused ? INK2 : INK, textdatum_t::baseline_center);  // на паузі приглушено
  int ns = 10, gap = 4, sw = (288 - gap * (ns - 1)) / ns;
  for (int i = 0; i < ns; i++) {
    float a = done * ns - i;
    int x = 16 + i * (sw + gap);
    rr(x, 162, sw, 18, 5, GRID);
    if (a > 0) rr(x, 162, max(4, (int)(sw * min(a, 1.0f))), 18, 5, col);
  }
  String nx = idle ? "фокус " + String(pFocusMin) + " хв, перерва " + String(pBreakMin) + " хв"
            : brk ? "далі фокус " + String(pFocusMin) + " хв"
                  : "далі перерва " + String(pBreakMin) + " хв";
  txt(16, 204, nx, F_M, INK2);
}

// текст поверх піксельної сцени: з тінню, щоб читався на будь-якому тлі
void stxt(int x, int y, const String& s, const uint8_t* f, uint32_t c, textdatum_t d = textdatum_t::top_left) {
  txt(x + 1, y + 1, s, f, 0x0A0908u, d); txt(x, y, s, f, c, d);
}
// середня яскравість тла сцени в логічному прямокутнику (денні сцени світлі: напис тоді темний, без тіні)
float czLum(int x0, int y0, int x1, int y1) {
  const uint32_t* pal = CZ_SCENES[czIdx].pal; float s = 0; int n = 0;
  for (int y = y0; y <= y1; y += 2)
    for (int x = x0; x <= x1; x += 2) {
      uint32_t c = pal[lfb[y * 160 + x]];
      s += (0.2126f * ((c >> 16) & 255) + 0.7152f * ((c >> 8) & 255) + 0.0722f * (c & 255)) / 255.0f; n++;
    }
  return n ? s / n : 0;
}
void ctxt(bool dark, int x, int y, const String& s, const uint8_t* f, uint32_t c) {
  if (dark) txt(x, y, s, f, c == INK ? 0x1F1D19u : mix888(c, 0, 0.35f)); else stxt(x, y, s, f, c);
}
void scrCozy() {
  czBand();
  struct tm t; String clock = nowTm(t) ? hhmm(t.tm_hour * 60 + t.tm_min) : String("--:--");
  bool dTop = czLum(6, 3, 50, 15) > 0.6;
  ctxt(dTop, 14, 9, clock, F_M, INK);
  int x = 14 + tw(clock, F_M) + 8;
  if (pRunning()) { ctxt(dTop, x, 11, mmss(pLeft()), F_S, pState == P_FOCUS ? CRIT : GOOD); x += tw(mmss(pLeft()), F_S) + 8; }
  demoTag(x, 9);
}

// ---------- Погода: процедурне небо за кодом WMO і порою доби, дані поверх ----------
// Небо 0..160 анімується ~15 к/с; картка з прогнозом 160..240 статична (нижня смуга не перемальовується між кадрами).
bool wxAnimOnly = false;
struct Wx { int code, wind; bool night; };
Wx wxNow() {
  JsonObject w = doc["weather"];
  Wx x{w["code"] | 0, w["wind"] | 0, false};
  if (!w["day"].isNull()) x.night = !(w["day"] | 1);
  else { int m = nowMin(); x.night = m >= 0 && (m < 7 * 60 || m >= 17 * 60); }
  return x;
}
// категорії коду: 0 ясно, 1 мінлива, 2 хмарно, 3 туман, 4 мряка, 5 дощ, 6 злива, 7 сніг, 8 гроза
int wxKind(int c) {
  if (c <= 1) return 0; if (c == 2) return 1; if (c == 3) return 2; if (c == 45 || c == 48) return 3;
  if (c >= 51 && c <= 57) return 4; if (c == 61 || c == 63 || c == 66) return 5; if (c == 65 || c == 67 || (c >= 80 && c <= 82)) return 6;
  if ((c >= 71 && c <= 77) || c == 85 || c == 86) return 7; if (c >= 95) return 8; return 2;
}
uint32_t wxDotCol(int c, bool night = false) {  // колір крапки погодинного прогнозу; вночі ясно = місяць
  int k = wxKind(c);
  if (night && k <= 1) return k == 0 ? 0xA3A6ECu : mix888(0xA3A6ECu, MUTED, 0.5f);
  return k == 0 ? C_SUN : k == 1 ? YEL : k <= 3 ? MUTED : k <= 6 ? C_REM : k == 7 ? INK : 0xC6A6ECu;
}
void wline(float x0, float y0, float x1, float y1, float r, uint32_t c) {
  if (inBand((int)min(y0, y1) - (int)r - 1, (int)max(y0, y1) + (int)r + 1)) spr.drawWideLine(x0, y0 - OY, x1, y1 - OY, r, c);
}
void wxCloud(int x, int y, int s, uint32_t c) {  // пухка хмара з кіл і основи, s = масштаб у px
  dot(x, y, s, c); dot(x + s, y - s / 2, s + s / 3, c); dot(x + 2 * s + s / 3, y, s, c);
  rr(x - s, y, 3 * s + s * 2 / 3 + s, s, s / 2, c);
}
void wxSky(uint32_t t) {
  Wx w = wxNow(); int k = wxKind(w.code); bool n = w.night, windy = w.wind >= 8;
  // спалах блискавки: раз на ~7 с, 160 мс, лише трохи світлішає небо (без блимання екрана)
  uint32_t cyc = t / 7000; bool flash = k == 8 && (t % 7000) < 160 && (hs(cyc) % 3 != 0);
  uint32_t top = n ? 0x0C1222u : 0x1D2A38u, bot = BG;
  if (k == 1) top = n ? 0x10151Fu : 0x1F2833u;
  if (k == 2 || k == 3) top = n ? 0x16171Au : 0x25272Au;
  if (k >= 4 && k <= 6) top = n ? 0x0F141Au : 0x18202Au;
  if (k == 7) top = n ? 0x141820u : 0x252B33u;
  if (k == 8) top = 0x15131Eu;
  if (flash) top = mix888(top, 0x5A5470u, 0.45f);
  for (int y = max(0, OY); y < min(160, OY + BH); y += 4) box(0, y, W, 4, mix888(top, bot, y / 160.0f));
  float ft = t / 1000.0f;
  // зорі вночі, коли небо видно
  if (n && k <= 1) for (int i = 0; i < 28; i++) {
    int x = hs(i * 31 + 7) % W, y = 34 + hs(i * 17 + 3) % 110;
    float tw2 = 0.5f + 0.5f * sinf(ft * (0.8f + (hs(i) % 10) / 10.0f) + i);
    box(x, y, 1 + (i % 5 == 0), 1 + (i % 5 == 0), mix888(0x2A2E3A, 0xD8D4C6, tw2 * (i % 3 == 0 ? 1.0f : 0.55f)));
  }
  // сонце з променями або місяць
  const int SX = 258, SY = 70;
  if (k <= 1) {
    if (!n) {
      if (inBand(SY - 40, SY + 40)) {
        float a0 = ft * 0.25f;
        for (int i = 0; i < 10; i++) {
          float a = a0 + i * 0.6283f, l = 24 + 5 * sinf(ft * 1.7f + i);
          wline(SX + cosf(a) * 20, SY + sinf(a) * 20, SX + cosf(a) * l, SY + sinf(a) * l, 1.3f, 0x8A6A2Au);
        }
      }
      dot(SX, SY, 17, 0x5A4A24u); dot(SX, SY, 14, 0xD99A2Bu); dot(SX - 4, SY - 4, 6, 0xEDB54Au);
    } else {
      dot(SX, SY, 20, 0x1B2130u); dot(SX, SY, 14, 0xE6E0C8u); dot(SX + 7, SY - 5, 12, mix888(top, bot, SY / 160.0f));  // серп
    }
  }
  // хмари пливуть; кількість і тон за станом
  int nc = k == 0 ? (w.code == 1 ? 1 : 0) : k == 1 ? 2 : k == 3 ? 0 : 4;
  uint32_t cc = n ? 0x262A31u : 0x3A3F47u;
  if (k == 2 || k >= 4) cc = n ? 0x22252Au : 0x33363Cu;
  if (k == 8) cc = 0x24222Eu;
  float sp = windy ? 3.0f : 1.0f;
  for (int i = 0; i < nc; i++) {
    int s = 10 + hs(i * 13 + 1) % 8, span = W + 120;
    int x = (int)(hs(i * 7 + 5) % span + ft * (6 + i * 2) * sp) % span - 70;
    int y = 46 + (i * 23 + hs(i) % 12) % 70;
    wxCloud(x, y, s, i % 2 ? cc : mix888(cc, 0x000000u, 0.12f));
  }
  // туман: смуги повільно пливуть
  if (k == 3) for (int i = 0; i < 6; i++) {
    int y = 52 + i * 18, x = (int)(sinf(ft * 0.15f + i * 1.3f) * 40) - 20 + (i % 2) * 30;
    rr(x, y, 240 + (i % 3) * 30, 6, 3, mix888(0x34332Fu, top, 0.35f + 0.15f * (i % 2)));  // приглушено: текст поверх читається
  }
  // дощ: густота за інтенсивністю, нахил від вітру
  if ((k >= 4 && k <= 6) || k == 8) {
    int nd = k == 4 ? 26 : k == 5 ? 48 : 80; int len = k == 4 ? 3 : k == 5 ? 7 : 9;
    float vy = k == 4 ? 90 : 230, vx = windy ? -60 : -12;
    uint32_t rc = k == 4 ? 0x4A6075u : 0x587A9Cu;
    for (int i = 0; i < nd; i++) {
      float y = fmodf(hs(i * 7 + 1) % 200 + ft * vy * (0.8f + (i % 5) * 0.1f), 200) - 30;
      float x = fmodf(hs(i * 13 + 3) % (W + 60) + ft * vx + 600, W + 60) - 30;
      if (y < 30 || y > 156) continue;
      if (inBand((int)y - len, (int)y + 1)) spr.drawLine((int)x, (int)y - OY, (int)(x - vx * len / vy), (int)(y - len) - OY, rc);
    }
  }
  // сніг: сніжинки з дрейфом
  if (k == 7) {
    int nf = w.code == 71 || w.code == 85 ? 30 : w.code == 77 ? 40 : 55;
    for (int i = 0; i < nf; i++) {
      float v = 18 + (i % 4) * 7, y = fmodf(hs(i * 5 + 2) % 160 + ft * v, 140) + 26;
      float x = fmodf(hs(i * 11 + 9) % W + sinf(ft * 0.9f + i) * 6 + (windy ? -ft * 40 : 0) + 3200, W);
      int sz = w.code == 77 ? 1 : 1 + (i % 3 == 0);
      box((int)x, (int)y, sz, sz, i % 3 ? 0xB8BEC8u : 0xE2E4E8u);
    }
  }
  // блискавка: ламана з детермінованих відрізків, лише під час спалаху
  if (flash) {
    float x = 150 + hs(cyc * 3) % 120, y = 40;
    while (y < 140) { float nx = x + (int)(hs((uint32_t)(cyc * 97 + y)) % 22) - 11, ny = y + 12; wline(x, y, nx, ny, 1.6f, 0xF2E9C8u); x = nx; y = ny; }
  }
  // вітер: світлі смуги летять справа наліво
  if (windy) for (int i = 0; i < 7; i++) {
    int y = 44 + hs(i * 19) % 110, l = 30 + hs(i * 3) % 40;
    int x = W + 40 - (int)fmodf(hs(i * 23) % 400 + ft * (220 + i * 25), W + 120);
    box(x, y, l, 1, 0x4A4A44u);
  }
}
void scrWeather() {
  JsonObject w = doc["weather"];
  wxSky(millis());
  header();
  if (w.isNull()) { txt(16, 100, "Немає погоди", F_M, INK); txt(16, 126, "джерело не віддає weather", F_S, MUTED); return; }
  Wx x = wxNow();
  // ліва колонка: температура (60 px), опис, відчувається, сьогодні
  txt(12, 96, deg(w["t"] | 0), F_XXL, INK, textdatum_t::baseline_left);
  txt(16, 100, fit(wmo(x.code), F_M, 176), F_M, INK);
  if (!w["feels"].isNull()) txt(16, 124, "відчувається " + deg(w["feels"] | 0), F_S, INK2);
  txt(16, 140, "сьогодні " + deg(w["max"] | 0) + " / " + deg(w["min"] | 0), F_S, INK2);
  // права колонка під сонцем: вітер, опади, вологість
  auto kv = [](int y, const char* k, const String& v) { txt(200, y, k, F_S, MUTED); txt(304, y, v, F_S, INK, textdatum_t::top_right); };
  if (!w["wind"].isNull()) kv(104, "вітер", String(x.wind) + " м/с");
  if (!w["pop"].isNull()) kv(122, "опади", String((int)(w["pop"] | 0)) + "%");
  if (!w["hum"].isNull()) kv(140, "вологість", String((int)w["hum"]) + "%");
  // картка: завтра і схід/захід, погодинно на 8 год
  card(14, 160, 292, 76);
  if (!w["tmax"].isNull()) {
    int tc = w["tcode"] | 0;
    dot(29, 174, 3, wxDotCol(tc));
    txt(37, 165, fit("завтра " + deg(w["tmax"] | 0) + " / " + deg(w["tmin"] | 0) + " · " + wmo(tc), F_S, 176), F_S, INK2);
  }
  String rise = w["rise"] | "", set = w["set"] | "";
  if (rise.length() && set.length()) {
    int m = nowMin(), rm = toMin(rise.c_str()), sm = toMin(set.c_str());
    String sun = (m >= rm && m < sm) ? "захід " + set : "схід " + rise;
    txt(296, 165, sun, F_S, MUTED, textdatum_t::top_right);
  }
  JsonArray hs8 = w["hours"].as<JsonArray>();
  if (hs8.isNull() || hs8.size() == 0) { txt(24, 196, "погодинного прогнозу немає", F_S, MUTED); return; }
  int n = min((int)hs8.size(), 8), cw = 268 / 8;
  int rm0 = toMin(w["rise"] | "07:00"), sm0 = toMin(w["set"] | "17:00");
  for (int i = 0; i < n; i++) {
    JsonArray h = hs8[i]; int cx = 26 + i * cw;
    char hh[4]; snprintf(hh, sizeof hh, "%02d", (int)h[0] % 100);
    int hm = (int)h[0] * 60 + 30;
    dot(cx + 3, 199, 3, wxDotCol(h[2] | 0, hm < rm0 || hm >= sm0));
    txt(cx + 10, 190, hh, F_S, MUTED);
    int pop = h[3] | 0;
    txt(cx + 3, 210, deg(h[1] | 0), F_S, pop >= 50 ? C_REM : INK, textdatum_t::top_left);
  }
}

// ---------- Сповіщення «Нічник»: темне тло, три кола кольору виду, що ледь дихають, піксельна іконка 12×12 ×6 ----------
struct RIcon { const char* g[12]; char k[7]; uint32_t c[6]; };
const RIcon RI_MEET = {{"..K......K..", ".KRK....KRK.", "KRRRRRRRRRRK", "KRRRRRRRRRRK", "KWWWWWWWWWWK", "KWWWWWWWWWWK",
  "KWWGGWWGGWWK", "KWWGGWWGGWWK", "KWWWWWWWWWWK", "KWWGGWWAAWWK", "KWWGGWWAAWWK", ".KKKKKKKKKK."},
  "KRWGA", {0x2B2A33, 0x5EC4DC, 0xFFF8EE, 0xD8D2C6, 0xEF6A5F}};
const RIcon RI_WATER = {{".KKKKKKKKKK.", ".KWWWWWWWWK.", ".KWWWWWWWWK.", ".KBBBBBBBBK.", ".KBWBBBBBBK.", "..KBWBBBBK..",
  "..KBWBBBBK..", "..KBBBBBBK..", "..KBBBBBBK..", "...KBBBBK...", "...KBBBBK...", "...KKKKKK..."},
  "KBW", {0x2B2A33, 0x4A90E2, 0xDDEBFF}};
const RIcon RI_SLEEP = {{"....KKKK....", "..KKMMMK..S.", ".KMMMMK..SSS", ".KMMMK....S.", "KMMMK.......", "KMMMK.......",
  "KMMMMK......", "KMMMMMK....K", ".KMMMMMKKKMK", ".KMMMMMMMMK.", "..KKMMMMKK..", "....KKKK...."},
  "KMS", {0x2B2A33, 0xFFE08A, 0xA3A6EC}};
const RIcon RI_POMO = {{".....KK.....", "...KKLLKK...", "..KLLKKLLK..", ".KRRKLLKRRK.", "KRRRRRRRRRRK", "KRWRRRRRRRRK",
  "KRWRRRRRRRRK", "KRRRRRRRRRRK", "KRRRRRRRRRRK", ".KRRRRRRRRK.", "..KKRRRRKK..", "....KKKK...."},
  "KRLW", {0x2B2A33, 0xEF6A5F, 0x2FC22F, 0xFFC9C2}};
const RIcon& remIcon() {
  const String& k = rem.kind;
  return k == "water" ? RI_WATER : k == "sleep" ? RI_SLEEP : k == "pomo" ? RI_POMO : RI_MEET;
}
uint32_t remAccent() {
  const String& k = rem.kind;
  return k == "meet" ? 0x5EC4DCu : k == "water" ? 0x4A90E2u : k == "sleep" ? 0xA3A6ECu : k == "pomo" ? 0xEF6A5Fu : ACCENT;
}
void remGlyphs(const RIcon& ic, int f, int x, int y) {
  const int px = 6;
  for (int r = 0; r < 12; r++) for (int c = 0; c < 12; c++) {
    char ch = ic.g[r][c];
    if (&ic == &RI_MEET && f % 6 >= 3 && (r == 9 || r == 10) && (c == 8 || c == 9)) ch = 'W';  // мітка блимає
    if (&ic == &RI_WATER && r == 3 && c >= 2 && c <= 9) ch = (c + f % 4) % 4 == 0 ? 'W' : 'B';  // хвилька біжить
    if (&ic == &RI_SLEEP && f % 4 >= 2 && ((r == 1 && c == 10) || (r == 2 && c >= 9 && c <= 11) || (r == 3 && c == 10))) ch = '.';
    if (ch == '.') continue;
    const char* p = strchr(ic.k, ch); if (!p) continue;
    box(x + c * px, y + r * px, px, px, ic.c[p - ic.k]);
  }
}
void overlay() {
  const int CX = 160, CY = 88;
  int f = ((millis() - rem.since) / 120) % 12;
  float t = f / 12.0f, pulse = 0.5f + 0.5f * sinf(6.2832f * t);
  uint32_t a = remAccent();
  const int R[3] = {66, 56, 46}; const float K[3] = {0.08f, 0.14f, 0.20f};
  for (int i = 0; i < 3; i++) dot(CX, CY, R[i], mix888(BG, a, K[i] + 0.05f * pulse));
  const RIcon& ic = remIcon();
  int dx = 0, dy = 0;
  if (&ic == &RI_MEET) { static const int8_t DX[12] = {-1, 1, -1, 1, 0, 0, 0, 0, 0, 0, 0, 0}; dx = DX[f] * 2; }
  else if (&ic == &RI_WATER) dy = (int)(2 * sinf(6.2832f * t));
  else if (&ic == &RI_SLEEP) dy = (int)(3 * sinf(6.2832f * t));
  else if (&ic == &RI_POMO) dy = -(int)(6 * max(0.0f, sinf(6.2832f * t)));
  remGlyphs(ic, f, CX - 36 + dx, CY - 36 + dy);
  const int SP[3][2] = {{100, 48}, {220, 40}, {230, 120}};
  for (int i = 0; i < 3; i++) if ((f / 3 + i) % 3 != 0) {
    int x = SP[i][0], y = SP[i][1];
    box(x, y - 3, 3, 9, a); box(x - 3, y, 9, 3, a);
  }
  const uint8_t* tf = tw(rem.title, F_L) <= 290 ? F_L : F_M;
  txt(CX, 194, fit(rem.title, tf, 290), tf, INK, textdatum_t::baseline_center);
  txt(CX, 218, fit(rem.body, F_S, 290), F_S, INK2, textdatum_t::baseline_center);
}

// Годинник: лише великий час по центру і дрібно день тижня й дата
void scrClock() {
  struct tm t;
  if (!nowTm(t)) { txt(160, 132, "--:--", F_XXL, MUTED, textdatum_t::baseline_center); return; }
  txt(160, 136, hhmm(t.tm_hour * 60 + t.tm_min), F_XXL, INK, textdatum_t::baseline_center);
  txt(160, 176, String(DOW[t.tm_wday]) + ", " + t.tm_mday + " " + MON[t.tm_mon], F_M, MUTED, textdatum_t::baseline_center);
  if (demoOn) demoTag(160 - (tw("демо", F_S) + 14) / 2, 190);
}

// Підказка в демо: як підключити свої дані
void scrHint() {
  txt(16, 18, "LIFE Desk", F_L, INK);
  demoTag(16 + tw("LIFE Desk", F_L) + 10, 22);
  card(14, 58, 292, 178);
  txt(28, 68, "Це демо з вигаданими даними", F_M, INK);
  bool wifi = WiFi.status() == WL_CONNECTED;
  txt(28, 100, wifi ? "Wi-Fi є. Щоб показати свої дані," : "Щоб підключити Wi-Fi і свої дані,", F_S, INK2);
  txt(28, 118, "затисни кнопку BOOT на 3 секунди:", F_S, INK2);
  txt(28, 136, "з'явиться мережа «LIFE-Desk»", F_S, INK2);
  txt(28, 154, "з паролем на цьому екрані.", F_S, INK2);
  txt(28, 184, "Або Serial 115200: URL, KEY, PORTAL.", F_S, MUTED);
  txt(28, 210, "v" FW_VERSION, F_S, MUTED);
}

void message(const char* a, const char* b, const char* c = "") {
  for (OY = 0; OY < H; OY += BH) {
    spr.fillScreen(BG);
    txt(20, 30, "LIFE Desk", F_L, INK);
    txt(20, 90, a, F_M, INK); txt(20, 118, b, F_S, INK2); txt(20, 140, c, F_S, MUTED);
    txt(20, 214, "v" FW_VERSION, F_S, MUTED);
    spr.pushSprite(0, OY);
  }
  OY = 0;
}

void drawAll() {
  if (screenIdx == S_COZY && !rem.on && !demoHint) czRender(millis() - czT0);
  for (OY = 0; OY < H; OY += BH) {
    if ((screenIdx != S_COZY && screenIdx != S_WEATHER) || rem.on || demoHint || OY >= 160) spr.fillScreen(BG);
    if (rem.on) { if (remDrawn && OY >= 160) continue; overlay(); spr.pushSprite(0, OY); continue; }
    if (demoHint) { scrHint(); spr.pushSprite(0, OY); continue; }
    if (screenIdx == S_WEATHER && wxAnimOnly && OY >= 160) continue;  // картка прогнозу статична між кадрами
    if (screenIdx != S_HOME && screenIdx != S_COZY && screenIdx != S_WEATHER && screenIdx != S_CLOCK) header();
    switch (screenIdx) {
      case S_HOME: scrHome(); break; case S_WEATHER: scrWeather(); break; case S_SLEEP: scrSleep(); break;
      case S_FOOD: scrFood(); break; case S_POWER: scrPower(); break; case S_MEET: scrMeet(); break;
      case S_POMO: scrPomo(); break; case S_COZY: scrCozy(); break; case S_CLOCK: scrClock(); break;
    }
    spr.pushSprite(0, OY);
  }
  OY = 0;
  remDrawn = rem.on; wxAnimOnly = false;
}

// ---------- екрани: які показувати ----------
// Погода, світло й зустрічі лише коли джерело їх віддає (у стартері їх немає): інакше гортання їх пропускає.
bool screenHasData(int i) {
  if (i == S_WEATHER) return !doc["weather"].isNull();
  if (i == S_POWER) return !doc["power"].isNull();
  if (i == S_MEET) return !doc["meet"].isNull();
  return true;
}
void setScreen(int i, int dir = 1) {
  i = (i % NSCR + NSCR) % NSCR;
  for (int n = 0; n < NSCR && !screenHasData(i); n++) i = ((i + dir) % NSCR + NSCR) % NSCR;
  screenIdx = i; needDraw = true; lastAuto = millis();
  if (!demoOn && screenIdx != S_POMO) prefs.putInt("scr", screenIdx);
}

// ---------- Демо ----------
// Вмикається саме, поки джерело не налаштоване (крутиться по колу), і на замовлення Serial DEMO 1 (одне коло).
// Дані нижче вигадані; час зустрічей і погодинний прогноз підставляються від поточного часу.
static const char DEMO_JSON[] PROGMEM = R"J({"ok":true,"at":"","bed":"23:30",
"food":{"kcal":1240,"kcal_t":1900,"p":96,"p_t":150,"f":41,"f_t":65,"c":128,"c_t":180,"fib":18,"fib_t":30,"water":1300,"water_t":2000,"meals":3},
"sleep":{"status":"arrived","hours":7.4,"start":"23:24","end":"06:52","deep":78,"rem":96,"awake":22,"late":-6},
"weather":{"t":6,"feels":3,"code":2,"wind":3,"hum":62,"day":1,"max":8,"min":1,"pop":10,"tmax":9,"tmin":2,"tcode":1,"rise":"06:58","set":"16:24","hours":[]},
"power":{"light":true,"since":"06:10","min":412,"off_today":180,"sched":[["00:00","04:00"],["12:00","16:00"],["20:00","24:00"]],
"next_from":"20:00","next_to":"24:00","next_tom":false,"soc":86,"soc_at":"","out_w":64,"grid_w":0,"left_min":540,"full_min":0},
"meet":{"ok":true,"list":[]}})J";
struct DemoStep { int8_t scr, cz; uint16_t ms; uint8_t rem; };  // scr -2: підказка; rem: 1 вода, 2 зустріч
const DemoStep DEMO[] = {
  {-2, -1, 7000, 0}, {S_HOME, -1, 5000, 0}, {S_WEATHER, -1, 5000, 0}, {S_SLEEP, -1, 4500, 0}, {S_FOOD, -1, 4500, 0},
  {S_POWER, -1, 4500, 0}, {S_MEET, -1, 4500, 0}, {S_POMO, -1, 5000, 0}, {S_COZY, 4, 5000, 0}, {S_COZY, 2, 4000, 0},
  {S_CLOCK, -1, 3500, 0}, {-1, -1, 3500, 1}, {-1, -1, 3500, 2},
};
const int DEMO_N = sizeof(DEMO) / sizeof(DEMO[0]);
bool demoOn = false, demoLoop = false; uint32_t demoT0 = 0, demoTotal = 0, demoPausedAt = 0; int demoStep = -1;
JsonDocument demoReal;
int demoSavedScr = 0, demoSavedCz = 0;
void demoFill() {
  doc.clear();
  deserializeJson(doc, FPSTR(DEMO_JSON));
  int m = nowMin(); if (m < 0) m = 12 * 60;
  doc["at"] = hhmm(m); doc["power"]["soc_at"] = hhmm(m - 1);
  JsonArray L = doc["meet"]["list"].to<JsonArray>();
  const char* NM[] = {"Стендап команди", "Рев'ю дизайну", "Дзвінок з клієнтом"};
  const int ST[] = {25, 95, 190}, LN[] = {15, 45, 30};
  for (int i = 0; i < 3; i++) {
    JsonObject e = L.add<JsonObject>(); int a = (m + ST[i]) % 1440;
    e["t"] = hhmm(a); e["e"] = hhmm(a + LN[i]); e["n"] = NM[i];
  }
  JsonArray hs8 = doc["weather"]["hours"].to<JsonArray>();
  for (int i = 0; i < 8; i++) {
    JsonArray h = hs8.add<JsonArray>();
    h.add(((m / 60) + 1 + i) % 24); h.add(6 - abs(i - 3)); h.add(i < 3 ? 2 : 3); h.add(i > 4 ? 30 : 5);
  }
}
void demoStart(bool loop) {
  if (demoOn) return;
  demoSavedScr = screenIdx; demoSavedCz = czIdx;
  demoReal = std::move(doc);
  demoFill();
  demoTotal = 0; for (int i = 0; i < DEMO_N; i++) demoTotal += DEMO[i].ms;
  demoOn = true; demoLoop = loop; demoT0 = millis(); demoStep = -1; demoPausedAt = 0;
}
void demoStop() {
  if (!demoOn) return;
  demoOn = false; demoHint = false; rem.on = false; remDrawn = false;
  doc = std::move(demoReal); demoReal.clear();
  pState = P_IDLE; pRound = 0; pRestored = false;  // демо-помодоро не пишемо в NVS: справжнє відновиться з NVS
  czIdx = demoSavedCz; czT0 = millis();
  setScreen(demoSavedScr);
}
void demoTick() {
  if (demoPausedAt) {  // дотик у демо: гортаєш сам; через 2 хв без дотиків коло йде далі
    if (millis() - demoPausedAt < 120000UL) return;
    demoPausedAt = 0; demoT0 = millis(); demoStep = -1;
  }
  uint32_t e = millis() - demoT0;
  if (e >= demoTotal) {
    if (!demoLoop) { demoStop(); return; }
    demoT0 = millis(); e = 0; demoStep = -1; demoFill();  // нове коло з новим часом
  }
  int i = 0; uint32_t acc = 0;
  while (i < DEMO_N - 1 && e >= acc + DEMO[i].ms) acc += DEMO[i++].ms;
  if (i == demoStep) return;
  demoStep = i;
  const DemoStep& d = DEMO[i];
  rem.on = false; demoHint = false;
  if (d.rem) {
    if (d.rem == 1) { rem.kind = "water"; rem.title = "Ковток води"; rem.body = "випито 1,3 л з 1,6 л на цю пору"; rem.col = C_WATER; }
    else { rem.kind = "meet"; rem.title = "Зустріч через 5 хв"; rem.body = String((const char*)(doc["meet"]["list"][0]["t"] | "")) + " · Стендап команди"; rem.col = C_FUN; }
    rem.since = millis(); rem.on = true; remDrawn = false; needDraw = true;
    return;
  }
  if (d.scr == -2) { demoHint = true; needDraw = true; return; }
  if (d.cz >= 0 && d.cz < CZ_N) { czIdx = d.cz; czT0 = millis(); }
  if (d.scr == S_POMO) { pState = P_FOCUS; pRound = 2; pTotal = 25 * 60; pEnd = millis() + (25 * 60 - 443) * 1000UL; }
  else if (pState != P_IDLE) { pState = P_IDLE; pRound = 0; }
  screenIdx = d.scr; needDraw = true;
}

// ---------- мережа ----------
bool fetchData() {
  lastTry = millis();
  if (!configured()) { lastErr = "no source"; return false; }
  if (WiFi.status() != WL_CONNECTED) { lastErr = "no wifi"; return false; }
  // TLS-клієнт живе лише в цьому блоці: JSON розбираємо вже після того, як його буфери звільнились
  String body;
  {
    WiFiClientSecure cli; cli.setCACert(CA_PEM);
    HTTPClient http; http.setTimeout(15000);
    http.setFollowRedirects(HTTPC_DISABLE_FOLLOW_REDIRECTS);  // ключ не йде на іншу адресу
    if (!http.begin(cli, srcUrl)) { lastErr = "begin"; return false; }
    http.addHeader("x-widget-key", srcKey);
    int code = http.GET();
    if (code != 200) { lastErr = "http " + String(code); http.end(); return false; }
    if (http.getSize() > 16384) { lastErr = "too big"; http.end(); return false; }
    body = http.getString(); http.end();
  }
  if (body.length() > 16384) { lastErr = "too big"; return false; }
  JsonDocument nd;
  if (deserializeJson(nd, body) || !(nd["ok"] | false)) { lastErr = "json"; return false; }
  body = String();
  if (demoOn) demoReal = std::move(nd); else doc = std::move(nd);
  haveData = true; lastOk = millis(); lastErr = ""; needDraw = true;
  if (!screenHasData(screenIdx)) setScreen(screenIdx);
  return true;
}

// ---------- налаштування на самій платі ----------
bool validUrl(const String& u) {
  if (!u.startsWith("https://") || u.length() < 12 || u.length() > 200) return false;
  for (size_t i = 0; i < u.length(); i++) if ((uint8_t)u[i] <= ' ' || (uint8_t)u[i] >= 127) return false;
  return true;
}
bool validKey(const String& k) {
  if (k.length() != 64) return false;
  for (size_t i = 0; i < k.length(); i++) if (!isxdigit((uint8_t)k[i])) return false;
  return true;
}
bool validTz(const String& z) {
  if (z.length() < 3 || z.length() > 60) return false;
  for (size_t i = 0; i < z.length(); i++) if ((uint8_t)z[i] <= ' ' || (uint8_t)z[i] >= 127) return false;
  return true;
}
void applySource() {
  bool was = demoOn && demoLoop;
  if (configured() && was) demoStop();
  if (!configured() && !demoOn) demoStart(true);
  haveData = false; lastTry = 0; lastErr = ""; needDraw = true;
}

// Збережена мережа з NVS. WiFi.SSID() тут не годиться: у ядрі 2.0.x він порожній, поки плата не підключена.
String savedSsid() {
  wifi_config_t conf; memset(&conf, 0, sizeof(conf));
  if (esp_wifi_get_config(WIFI_IF_STA, &conf) != ESP_OK || conf.sta.ssid[0] == 0) return String();
  return String(reinterpret_cast<char*>(conf.sta.ssid));
}

// Портал «LIFE-Desk»: лише на прохання (BOOT 3 с або Serial PORTAL), 5 хв, завжди з випадковим паролем на екрані.
// Поле ключа порожнє й типу password: збережений ключ портал назад не показує; порожнє поле = лишити як є.
void wifiPortal() {
  static const char AL[] = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";  // без 0/O/1/I
  static char pw[11];
  for (int i = 0; i < 10; i++) pw[i] = AL[esp_random() % (sizeof(AL) - 1)];
  pw[10] = 0;
  WiFiManager wm;
  wm.setDebugOutput(false);  // у Serial не йдуть ні мережі, ні введені поля
  WiFiManagerParameter pUrl("src", "Адреса джерела (https://...)", srcUrl.c_str(), 200);
  WiFiManagerParameter pKey("key", "Ключ (64 символи; порожньо = не міняти)", "", 64, "type='password' autocomplete='off'");
  WiFiManagerParameter pTz("tz", "Часовий пояс (POSIX)", cfgTz.c_str(), 60);
  wm.addParameter(&pUrl); wm.addParameter(&pKey); wm.addParameter(&pTz);
  std::vector<const char*> menu = {"wifi", "exit"};
  wm.setMenu(menu);
  wm.setTitle("LIFE Desk");
  wm.setBreakAfterConfig(true);
  wm.setConfigPortalTimeout(300);
  // Оновлення прошивки через портал вимкнено: WiFiManager завжди реєструє /update (сторінка) і /u (прийом файлу),
  // але сервер віддає запит першому обробнику, а цей колбек ставить свої раніше за бібліотечні. Прошивка лише по USB.
  wm.setWebServerCallback([&wm]() {
    auto no = [&wm]() { wm.server->send(404, "text/plain", "Not found"); };
    wm.server->on("/update", HTTP_ANY, no);
    wm.server->on("/u", HTTP_ANY, no, []() {});  // файл, що прийшов, нікуди не пишеться
  });
  wm.setAPCallback([](WiFiManager*) {
    message("Налаштування з телефона", "Мережа «LIFE-Desk», пароль:", pw);
  });
  wm.startConfigPortal("LIFE-Desk", pw);
  memset(pw, 0, sizeof(pw));
  String u = pUrl.getValue(), k = pKey.getValue(), z = pTz.getValue();
  u.trim(); k.trim(); z.trim();
  if (u.length() == 0) { srcUrl = ""; prefs.remove("url"); }
  else if (validUrl(u)) { srcUrl = u; prefs.putString("url", u); }
  if (validKey(k)) { srcKey = k; prefs.putString("key", k); }
  if (validTz(z)) { cfgTz = z; prefs.putString("tz", z); }
}

// ---------- Serial (115200): URL, KEY, TZ, PORTAL, WIFIRESET, FORGET, DEMO, BRIGHT, ROT, PANEL, NUDGES, AUTO, INFO ----------
String line;
void info() {
  JsonDocument s;
  s["v"] = FW_VERSION; s["screen"] = SCR_KEY[screenIdx]; s["demo"] = demoOn;
  s["wifi"] = WiFi.status() == WL_CONNECTED; s["wifi_saved"] = savedSsid().length() > 0;
  s["source"] = configured() ? "set" : "empty";  // ні адреси, ні ключа тут немає
  s["tz"] = cfgTz; s["err"] = lastErr; s["data_age_s"] = haveData ? (long)((millis() - lastOk) / 1000) : -1;
  s["heap"] = ESP.getFreeHeap(); s["heap_max"] = ESP.getMaxAllocHeap();
  s["bright"] = cfgBright; s["night"] = cfgNight; s["rot"] = cfgRot; s["invert"] = cfgInvert; s["bgr"] = cfgBgr; s["nudges"] = nudges;
  serializeJson(s, Serial); Serial.println();
}
void serialPoll() {
  while (Serial.available()) {
    char ch = Serial.read();
    if (ch == '\r') continue;
    if (ch != '\n') { if (line.length() < 300) line += ch; continue; }
    line.trim();
    String cmd = line, arg; int sp = line.indexOf(' ');
    if (sp > 0) { cmd = line.substring(0, sp); arg = line.substring(sp + 1); arg.trim(); }
    cmd.toUpperCase();
    line = "";
    if (cmd == "URL") {
      if (validUrl(arg)) { srcUrl = arg; prefs.putString("url", arg); Serial.println("URL OK"); applySource(); }
      else Serial.println("URL BAD: лише https://, до 200 символів");
    } else if (cmd == "KEY") {
      if (validKey(arg)) { srcKey = arg; prefs.putString("key", arg); Serial.println("KEY OK"); applySource(); }
      else Serial.println("KEY BAD: 64 символи 0-9a-f");
    } else if (cmd == "TZ") {
      if (validTz(arg)) { cfgTz = arg; prefs.putString("tz", arg); configTzTime(cfgTz.c_str(), "pool.ntp.org", "time.google.com"); Serial.println("TZ OK"); needDraw = true; }
      else Serial.println("TZ BAD");
    } else if (cmd == "FORGET") {
      srcUrl = ""; srcKey = ""; prefs.remove("url"); prefs.remove("key"); Serial.println("SOURCE CLEARED"); applySource();
    } else if (cmd == "PORTAL") { prefs.putBool("wmp", true); Serial.println("PORTAL: перезапуск, пароль мережі буде на екрані"); delay(300); ESP.restart(); }
    else if (cmd == "WIFIRESET") { WiFiManager wm; wm.setDebugOutput(false); wm.resetSettings(); Serial.println("WIFI RESET"); delay(300); ESP.restart(); }
    else if (cmd == "DEMO") { if (arg == "0") { if (!configured()) Serial.println("DEMO: джерело не налаштоване, демо лишається"); else demoStop(); } else demoStart(!configured()); needDraw = true; }
    else if (cmd == "BRIGHT") {
      int d = arg.toInt(), sp2 = arg.indexOf(' '); int n = sp2 > 0 ? arg.substring(sp2 + 1).toInt() : cfgNight;
      cfgBright = constrain(d, 10, 255); cfgNight = constrain(n, 0, 255);
      prefs.putInt("br", cfgBright); prefs.putInt("night", cfgNight); curBright = -1; Serial.println("BRIGHT OK");
    } else if (cmd == "ROT") { cfgRot = arg.toInt() == 3 ? 3 : 1; prefs.putInt("rot", cfgRot); lcd.setRotation(cfgRot); needDraw = true; Serial.println("ROT OK"); }
    else if (cmd == "PANEL") {  // PANEL <invert 0|1> <bgr 0|1>: якщо кольори навиворіт чи сині з червоними місцями
      cfgInvert = arg.charAt(0) == '1'; cfgBgr = arg.length() > 2 && arg.charAt(2) == '1';
      prefs.putBool("inv", cfgInvert); prefs.putBool("bgr", cfgBgr); Serial.println("PANEL OK: перезапуск"); delay(300); ESP.restart();
    } else if (cmd == "NUDGES") { nudges = arg != "0"; prefs.putBool("nudge", nudges); Serial.println("NUDGES OK"); }
    else if (cmd == "AUTO") { int s = arg.toInt(); autoMode = s > 0; autoSec = constrain(s, 5, 600); prefs.putBool("auto", autoMode); prefs.putInt("asec", autoSec); Serial.println("AUTO OK"); }
    else if (cmd == "INFO") info();
    else if (cmd.length()) Serial.println("? URL, KEY, TZ, FORGET, PORTAL, WIFIRESET, DEMO 1|0, BRIGHT d n, ROT 1|3, PANEL i b, NUDGES 1|0, AUTO сек, INFO");
  }
}

void applyBrightness() {
  int m = nowMin();
  int want = (m >= 0 && m < 7 * 60) ? cfgNight : cfgBright;
  if (pRunning()) want = max(want, 120);
  if (rem.on) want = 255;  // нагадування яскраве незалежно від нічної яскравості
  if (want != curBright) { lcd.setBrightness(want); curBright = want; }
}

void pomoTick() {
  if (!pRunning() || pLeft() > 0) return;
  if (pState == P_FOCUS) {
    pRound++; pState = P_BREAK; pTotal = pBreakMin * 60; pEnd = millis() + pTotal * 1000; pSave();
    screenIdx = S_POMO;  // після сповіщення одразу видно відлік перерви
    fire("pomo", "Перерва " + String(pBreakMin) + " хвилин", "встань, потягнись, подивись у вікно", GOOD, 2);
  } else {
    pState = P_IDLE; pSave();
    fire("pomo", "Перерва скінчилась", "новий раунд: дотик по центру екрана", CRIT, 1);
  }
  needDraw = true;
}

// Без мережі годинник іде від часу збірки: щоб демо одразу мало правдоподібний час
void clockFromBuild() {
  if (time(nullptr) > 1600000000) return;
  static const char* MN = "JanFebMarAprMayJunJulAugSepOctNovDec";
  char mon[4] = {0}; int d = 1, y = 2026, hh = 12, mi = 0, ss = 0;
  sscanf(__DATE__, "%3s %d %d", mon, &d, &y); sscanf(__TIME__, "%d:%d:%d", &hh, &mi, &ss);
  const char* p = strstr(MN, mon);
  struct tm t = {}; t.tm_year = y - 1900; t.tm_mon = p ? (p - MN) / 3 : 0; t.tm_mday = d; t.tm_hour = hh; t.tm_min = mi; t.tm_sec = ss; t.tm_isdst = -1;
  time_t e = mktime(&t);  // час збірки вважаємо місцевим
  struct timeval tv = {e, 0}; settimeofday(&tv, nullptr);
}

void setup() {
  Serial.begin(115200);
  pinMode(4, OUTPUT); pinMode(16, OUTPUT); pinMode(17, OUTPUT);
  digitalWrite(4, HIGH); digitalWrite(16, HIGH); digitalWrite(17, HIGH);
  pinMode(0, INPUT_PULLUP);  // кнопка BOOT
  prefs.begin("desk", false);
  autoMode = prefs.getBool("auto", false); autoSec = prefs.getInt("asec", 20);
  cfgInvert = prefs.getBool("inv", false); cfgBgr = prefs.getBool("bgr", false); cfgRot = prefs.getInt("rot", 1);
  cfgBright = prefs.getInt("br", 200); cfgNight = prefs.getInt("night", 40); nudges = prefs.getBool("nudge", true);
  czIdx = prefs.getInt("cz", 0) % CZ_N; czT0 = millis();
  srcUrl = prefs.getString("url", ""); srcKey = prefs.getString("key", ""); cfgTz = prefs.getString("tz", cfgTz);
  if (!validUrl(srcUrl)) srcUrl = "";
  if (!validKey(srcKey)) srcKey = "";
  setenv("TZ", cfgTz.c_str(), 1); tzset();

  lcd.setup(cfgInvert, cfgBgr);
  lcd.init(); lcd.setRotation(cfgRot); lcd.setBrightness(cfgBright);
  spr.setColorDepth(16); spr.createSprite(W, BH);

  WiFi.setHostname("life-desk");
  WiFi.mode(WIFI_STA);
  bool portal = prefs.getBool("wmp", false);  // BOOT під час увімкнення = режим прошивки, тому лише прапор з loop() чи Serial
  if (portal) { prefs.remove("wmp"); wifiPortal(); }
  if (savedSsid().length()) { WiFi.begin(); lastWifiTry = millis(); }
  WiFi.setAutoReconnect(true);
  WiFi.setSleep(false);
  configTzTime(cfgTz.c_str(), "pool.ntp.org", "time.google.com");
  clockFromBuild();

  screenIdx = prefs.getInt("scr", 0) % NSCR;
  if (screenIdx == S_POMO) screenIdx = S_HOME;
  if (!configured()) demoStart(true);
  else if (savedSsid().length() == 0) message("Немає Wi-Fi", "Затисни BOOT на 3 с,", "щоб відкрити налаштування");
  else message("Підключаюсь до Wi-Fi…", savedSsid().c_str(), "");
  needDraw = true;
}

void loop() {
  serialPoll();
  ledTick();
  uint32_t now = millis();
  // BOOT 3 с: перезапуск у портал налаштування
  if (digitalRead(0) == LOW) {
    if (!bootDown) bootDown = now;
    else if (now - bootDown > 3000) { prefs.putBool("wmp", true); message("Відкриваю налаштування…", "", ""); delay(300); ESP.restart(); }
  } else bootDown = 0;
  // Wi-Fi: збережена мережа, повтор кожні 20 с (роутер після відключення світла вантажиться хвилини)
  bool online = WiFi.status() == WL_CONNECTED;
  if (!online && savedSsid().length() && now - lastWifiTry > 20000) { lastWifiTry = now; WiFi.disconnect(false); WiFi.begin(); }
  if (online && !everOnline) { everOnline = true; needDraw = true; lastTry = 0; }
  if (configured() && online) {
    uint32_t every = haveData && lastErr.isEmpty() ? 180000UL : 30000UL;
    if (lastTry == 0 || now - lastTry > every) fetchData();
  }
  if (demoOn) demoTick();
  if (!demoOn && autoMode && !rem.on && now - lastAuto > (uint32_t)autoSec * 1000) setScreen(screenIdx + 1 >= S_POMO ? S_HOME : screenIdx + 1);
  if (rem.on && millis() - rem.since > (rem.kind == "pomo" ? 8000UL : 60000UL)) dismiss();  // помодоро: 8 с, далі екран з відліком
  int32_t tx, ty;
  if (lcd.getTouch(&tx, &ty) && now - lastTouch > 500) {
    lastTouch = now;
    if (demoOn && !demoLoop) demoStop();
    else {
      if (demoOn) { demoPausedAt = now; demoHint = false; }
      if (rem.on) dismiss();
      else if (screenIdx == S_COZY && tx > W / 3 && tx < 2 * W / 3) czSet(czIdx + 1);
      else if (screenIdx == S_POMO && tx > W / 3 && tx < 2 * W / 3 && !demoOn) { if (pState == P_BREAK) pSkip(); else if (pState == P_PAUSED) pResume(); else if (pRunning()) pPause(); else pStart(); }
      else { autoMode = false; int dir = tx < W / 3 ? -1 : 1; setScreen(screenIdx + dir, dir); }
    }
  }
  if (now - lastSec >= 1000) {
    lastSec = now;
    if (!demoOn) { pRestore(); pomoTick(); }
    if (pRunning()) needDraw = true;
  }
  // кадри: сповіщення й Cozy ~8-11 к/с, небо погоди ~15 к/с
  if (rem.on) { if (now - lastFrame >= 120) { lastFrame = now; needDraw = true; } }
  else if (screenIdx == S_COZY && !demoHint && now - lastFrame >= 90) { lastFrame = now; needDraw = true; }
  else if (screenIdx == S_WEATHER && !demoHint && !needDraw && now - lastFrame >= 66) { lastFrame = now; needDraw = true; wxAnimOnly = true; }
  struct tm t;
  if (nowTm(t) && t.tm_min != lastMin) {
    lastMin = t.tm_min; needDraw = true; applyBrightness();
    if (!demoOn) checkReminders();
  }
  if (needDraw) {
    needDraw = false;
    if (!demoOn && configured() && !everOnline) {
      if (savedSsid().length()) message("Чекаю на Wi-Fi…", savedSsid().c_str(), "затисни BOOT на 3 с, щоб змінити мережу");
      else message("Немає Wi-Fi", "Затисни BOOT на 3 с,", "щоб відкрити налаштування");
    } else drawAll();
    applyBrightness();
  }
  delay(10);
}
