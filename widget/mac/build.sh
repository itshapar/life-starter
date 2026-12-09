#!/bin/bash
# Збирає LIFE Desk.app (застосунок у рядку меню) з віджетом бічної панелі (PlugIns/LifeDeskWidget.appex).
# swiftc без проєкту Xcode, вистачає Command Line Tools (xcode-select --install). Metadata.appintents для кнопок
# віджета пише tools/intents_meta.py (appintentsmetadataprocessor є лише в Xcode).
#
#   ./build.sh                 зібрати в ./build (нічого не встановлює)
#   ./build.sh --install       ще й покласти в ~/Applications і перереєструвати віджет
#
# Налаштування змінними середовища (усе необов'язкове):
#   BUNDLE_ID      ідентифікатор застосунку, за замовчуванням com.example.lifedesk (заміни на свій, наприклад com.<ім'я>.lifedesk)
#   TEAM_ID        10 символів Team ID; за замовчуванням береться з сертифіката «Apple Development» у Keychain
#   SIGN_IDENTITY  чим підписувати; за замовчуванням той самий сертифікат. "-" = підпис без сертифіката:
#                  зібрати можна, але віджет без спільного контейнера покаже лише демо
#   OUT            куди збирати, за замовчуванням ./build
set -euo pipefail
cd "$(dirname "$0")"

INSTALL=0
[[ "${1:-}" == "--install" ]] && INSTALL=1

NAME="LIFE Desk"
EXE="LifeDesk"
WEXE="LifeDeskWidget"
VER="1.0.0"
BUILD_NO="$(date +%Y%m%d%H%M)"
BUNDLE_ID="${BUNDLE_ID:-com.example.lifedesk}"
OUT="${OUT:-$PWD/build}"
APP="$OUT/$NAME.app"
APPEX="$APP/Contents/PlugIns/$WEXE.appex"
TARGET="$(uname -m)-apple-macos14.0"
SDK="$(xcrun --sdk macosx --show-sdk-path)"

# Підпис і Team ID. App Group «<TEAM_ID>.<BUNDLE_ID>» на macOS працює без профілю, але лише зі справжнім сертифікатом
if [[ -z "${SIGN_IDENTITY:-}" ]]; then
  SIGN_IDENTITY="$(security find-identity -v -p codesigning | sed -n 's/.*"\(Apple Development: [^"]*\)".*/\1/p' | head -1)"
fi
if [[ -z "${TEAM_ID:-}" && -n "$SIGN_IDENTITY" && "$SIGN_IDENTITY" != "-" ]]; then
  TEAM_ID="$(security find-certificate -c "$SIGN_IDENTITY" -p | openssl x509 -noout -subject -nameopt multiline | sed -n 's/^ *organizationalUnitName *= *//p' | head -1)"
fi
if [[ -z "$SIGN_IDENTITY" ]]; then
  echo "Немає сертифіката «Apple Development». Безкоштовний: Xcode → Settings → Accounts → свій Apple ID → Manage Certificates → +."
  echo "Або зібрати без нього: SIGN_IDENTITY=- ./build.sh (віджет тоді лише в демо)."
  exit 1
fi
TEAM_ID="${TEAM_ID:-LOCAL}"
GROUP="$TEAM_ID.$BUNDLE_ID"
echo "Збираю $NAME $VER: $BUNDLE_ID, App Group $GROUP"

rm -rf "$OUT"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources/Fonts" "$APPEX/Contents/MacOS" "$APPEX/Contents/Resources/Fonts"

# Config.swift: єдине місце, де в коді з'являється ідентифікатор групи (генерується, у git не кладеться)
cat > Shared/Config.swift <<SWIFT
// Генерує build.sh, не правити руками.
enum Build { static let group = "$GROUP" }
SWIFT

ENT="$OUT/entitlements"; mkdir -p "$ENT"
cat > "$ENT/app.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>com.apple.security.application-groups</key><array><string>$GROUP</string></array>
</dict></plist>
PLIST
cat > "$ENT/widget.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>com.apple.security.app-sandbox</key><true/>
  <key>com.apple.security.application-groups</key><array><string>$GROUP</string></array>
</dict></plist>
PLIST

APP_SRC=(Sources/*.swift Shared/*.swift)
WID_SRC=(Widget/*.swift Shared/*.swift Sources/StyleKit.swift)

# $1 модуль, $2 вихідний файл, далі прапорці й файли.
# Розширення: точка входу _NSExtensionMain (як у Xcode), інакше ExtensionFoundation падає SIGTRAP на старті
compile() {
  local mod="$1" out="$2"; shift 2
  swiftc -O -swift-version 5 -parse-as-library -wmo -module-name "$mod" -target "$TARGET" -sdk "$SDK" "$@" -o "$out"
}

compile LifeDesk "$APP/Contents/MacOS/$EXE" \
  -framework SwiftUI -framework AppKit -framework Security -framework WidgetKit -framework AppIntents "${APP_SRC[@]}"

compile LifeDeskWidget "$APPEX/Contents/MacOS/$WEXE" \
  -application-extension -Xlinker -e -Xlinker _NSExtensionMain -framework Foundation \
  -framework SwiftUI -framework AppKit -framework WidgetKit -framework AppIntents "${WID_SRC[@]}"

cat > "$APP/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleIdentifier</key><string>$BUNDLE_ID</string>
  <key>CFBundleName</key><string>$NAME</string>
  <key>CFBundleDisplayName</key><string>$NAME</string>
  <key>CFBundleExecutable</key><string>$EXE</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>$VER</string>
  <key>CFBundleVersion</key><string>$BUILD_NO</string>
  <key>CFBundleDevelopmentRegion</key><string>uk</string>
  <key>LSMinimumSystemVersion</key><string>14.0</string>
  <key>LSApplicationCategoryType</key><string>public.app-category.utilities</string>
  <key>LSUIElement</key><true/>
  <key>CFBundleURLTypes</key><array><dict>
    <key>CFBundleURLName</key><string>$BUNDLE_ID.widget-link</string>
    <key>CFBundleURLSchemes</key><array><string>lifedesk</string></array>
  </dict></array>
  <key>NSHighResolutionCapable</key><true/>
</dict>
</plist>
PLIST

cat > "$APPEX/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleIdentifier</key><string>$BUNDLE_ID.widget</string>
  <key>CFBundleName</key><string>$WEXE</string>
  <key>CFBundleDisplayName</key><string>$NAME</string>
  <key>CFBundleExecutable</key><string>$WEXE</string>
  <key>CFBundlePackageType</key><string>XPC!</string>
  <key>CFBundleShortVersionString</key><string>$VER</string>
  <key>CFBundleVersion</key><string>$BUILD_NO</string>
  <key>CFBundleDevelopmentRegion</key><string>uk</string>
  <key>CFBundleInfoDictionaryVersion</key><string>6.0</string>
  <key>LSMinimumSystemVersion</key><string>14.0</string>
  <key>NSExtension</key>
  <dict><key>NSExtensionPointIdentifier</key><string>com.apple.widgetkit-extension</string></dict>
</dict>
</plist>
PLIST

cp -X Fonts/* "$APP/Contents/Resources/Fonts/"
cp -X Fonts/* "$APPEX/Contents/Resources/Fonts/"

# метадані кнопок-інтентів (без них кнопки віджета мертві), у розширенні й застосунку
python3 -I tools/intents_meta.py LifeDeskWidget "$APPEX/Contents/MacOS/$WEXE" "$APPEX/Contents/Resources"
python3 -I tools/intents_meta.py LifeDesk "$APP/Contents/MacOS/$EXE" "$APP/Contents/Resources"

xattr -cr "$APP"
# спершу розширення (пісочниця + App Group), потім сам застосунок; --deep не можна: затре права розширення
codesign --force --timestamp=none -s "$SIGN_IDENTITY" --entitlements "$ENT/widget.plist" "$APPEX"
codesign --force --timestamp=none -s "$SIGN_IDENTITY" --entitlements "$ENT/app.plist" "$APP"
codesign --verify --strict "$APP"
echo "Зібрано: $APP"

if [[ $INSTALL == 1 ]]; then
  DEST="$HOME/Applications/$NAME.app"
  mkdir -p "$HOME/Applications"
  rm -rf "$DEST" && ditto "$APP" "$DEST" && touch "$DEST"
  # нова версія розширення: без перереєстрації система не малює віджет («Bundle version did not match»)
  /System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -f -R -trusted "$DEST"
  pkill -x chronod 2>/dev/null || true
  echo "Встановлено: $DEST. Запусти його, потім додай віджет: клік правою по робочому столі → Редагувати віджети → LIFE Desk."
fi
