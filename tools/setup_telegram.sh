#!/usr/bin/env bash
# Підключає Telegram-бота: секрети функцій, деплой і вебхук.
# Ключі вводяться тут, у терміналі, і не потрапляють у чат з Claude.
# Запуск з кореня репозиторію: bash tools/setup_telegram.sh <project-ref>
# Впав посередині? Виправ причину і просто запусти ще раз: кожен крок можна повторювати.
set -euo pipefail

REF="${1:?Передай ref проєкту Supabase: bash tools/setup_telegram.sh <ref>}"
# Версія CLI закріплена: оновлюй свідомо, а не з кожним запуском
SB="npx -y supabase@2.122.0"

read -rsp "Токен бота від @BotFather: " TG_TOKEN; echo
[ -n "$TG_TOKEN" ] || { echo "Токен порожній: скопіюй його з @BotFather і запусти ще раз."; exit 1; }
read -rsp "Ключ Claude API (console.anthropic.com, баланс у Billing має бути поповнений): " ANTHROPIC_KEY; echo
[ -n "$ANTHROPIC_KEY" ] || { echo "Ключ Claude API порожній: без нього бот мовчатиме. Запусти ще раз."; exit 1; }
read -rsp "Ключ Groq для голосових (Enter, щоб пропустити): " GROQ_KEY; echo
read -rp  "Модель (Enter = claude-sonnet-5-5, дешевше claude-haiku-5-5): " MODEL
MODEL="${MODEL:-claude-sonnet-5-5}"
# LIFE_LANG: мова розпізнавання голосових (Whisper). Відповідає бот мовою людини незалежно від неї.
read -rp  "Мова голосових (Enter = uk; en, pl тощо): " LIFE_LANG
LIFE_LANG="${LIFE_LANG:-uk}"
[[ "$LIFE_LANG" =~ ^[a-z]{2}$ ]] || { echo "Мова голосових: дві малі латинські літери (uk, en). Запусти ще раз."; exit 1; }
HOOK_SECRET="$(openssl rand -hex 32)"

ENV_FILE="$(mktemp)"
trap 'rm -f "$ENV_FILE"' EXIT
{
  echo "TELEGRAM_BOT_TOKEN=$TG_TOKEN"
  echo "TELEGRAM_WEBHOOK_SECRET=$HOOK_SECRET"
  echo "ANTHROPIC_API_KEY=$ANTHROPIC_KEY"
  echo "LIFE_MODEL=$MODEL"
  echo "LIFE_LANG=$LIFE_LANG"
  if [ -n "$GROQ_KEY" ]; then echo "GROQ_API_KEY=$GROQ_KEY"; fi
} > "$ENV_FILE"

# Вивід CLI ховаємо, доки все добре; при збої показуємо його хвіст і який крок упав
step() {
  local what="$1"; shift
  local out
  if ! out="$("$@" 2>&1)"; then
    echo "  Не вийшло: $what"
    printf '%s\n' "$out" | tail -n 15
    echo "Виправ причину і запусти скрипт ще раз."
    exit 1
  fi
}

echo "→ Записую секрети функцій"
step "запис секретів (чи виконано npx -y supabase@2.122.0 login?)" $SB secrets set --project-ref "$REF" --env-file "$ENV_FILE"

echo "→ Деплою функції"
step "деплой telegram" $SB functions deploy telegram --project-ref "$REF" --no-verify-jwt --use-api
step "деплой health-ingest" $SB functions deploy health-ingest --project-ref "$REF" --no-verify-jwt --use-api

echo "→ Ставлю вебхук Telegram"
URL="https://$REF.supabase.co/functions/v1/telegram"
# Адреса з токеном іде в curl через stdin (-K -), а не аргументом: аргументи видно в списку процесів
printf 'url = "https://api.telegram.org/bot%s/setWebhook"\n' "$TG_TOKEN" | curl -fsS -K - \
  --data-urlencode "url=$URL" \
  --data-urlencode "secret_token=$HOOK_SECRET" \
  --data-urlencode 'allowed_updates=["message","callback_query","my_chat_member"]' | grep -q '"ok":true' \
  && echo "  вебхук: $URL" || { echo "  Telegram не прийняв вебхук, перевір токен"; exit 1; }

echo
echo "Готово. Напиши своєму боту будь-що: він відповість твоїм ім'ям і Telegram id."
echo "Звір ім'я: якщо воно не твоє, id не бери. Бот мовчить: Supabase → Edge Functions → telegram → Logs."
echo "Потім: $SB secrets set --project-ref $REF OWNER_TELEGRAM_ID=<id>"
