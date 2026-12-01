// LIFE: прийом даних Apple Health із застосунку Health Auto Export.
// Порядок: форма ключа → ключ (sha256 звіряється тут, з хешем з бази; хибні ключі в базу не йдуть;
// ліміт невдалих спроб з адреси) → тіло → запис.
// У базі лише sha256 ключа (app_config.ingest_secret_sha256, дає public.ingest_key_new()),
// дані записує public.ingest_health(), яка звіряє ключ ще раз.
import postgres from "npm:postgres@3.4.5";

const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { prepare: false, max: 1, idle_timeout: 20 });

// Пакет за кілька днів похвилинно займає сотні КБ; більше 8 МБ не приймаємо,
// щоб чужі запити не з'їли ліміт бази і функції.
const MAX_BYTES = 8_000_000;
// Ключ: 64 шістнадцяткові символи. Інша форма = точно не наш.
const KEY_RE = /^[0-9a-f]{64}$/;

// Ліміт невдалих спроб: з однієї адреси не більше FAIL_MAX за FAIL_WINDOW_MS, далі 429.
// Лічильник живе в пам'яті функції: після перезапуску починає з нуля, але від потоку запитів захищає.
// Правильний ключ перевіряється до ліміту, тож власник з тієї ж адреси не блокується.
// Спільного ліміту на всі адреси немає: хибні ключі не доходять до бази, а спільний лічильник
// дозволяв би чужим запитам з багатьох адрес закрити прийом самому власнику.
const FAIL_MAX = 10;
const FAIL_WINDOW_MS = 10 * 60_000;
const MAX_TRACKED = 5000;
const fails = new Map<string, { n: number; since: number }>();

// Хеш ключа з бази: раз на екземпляр функції і не частіше ніж раз на HASH_TTL_MS.
// Новий ключ (ingest_key_new) починає діяти не пізніше ніж за 30 с, старий так само перестає.
const HASH_TTL_MS = 30_000;
let keyHash: { v: string | null; at: number } = { v: null, at: 0 };
let hashLoading: Promise<void> | null = null;

async function loadHash(force: boolean) {
  if (!force && keyHash.at && Date.now() - keyHash.at < HASH_TTL_MS) return;
  if (force && Date.now() - keyHash.at < HASH_TTL_MS) return;
  hashLoading ??= (async () => {
    try {
      const [{ h }] = await sql`select public.cfg('ingest_secret_sha256') as h`;
      keyHash = { v: typeof h === "string" && /^[0-9a-f]{64}$/.test(h) ? h : null, at: Date.now() };
    } finally {
      hashLoading = null;
    }
  })();
  await hashLoading;
}

// Порівняння без раннього виходу: час не підказує, скільки символів хешу збіглося
function same(a: string, b: string) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

// Адреса клієнта. У хмарі Supabase запит іде через Cloudflare: cf-connecting-ip ставить він сам
// (те, що надіслав клієнт, затирає), а x-forwarded-for там «клієнт, клієнт, адреса шлюзу AWS»,
// тож останній елемент був би однаковий для всіх. Без Cloudflare (локальний стек) беремо ОСТАННІЙ
// елемент x-forwarded-for: його дописує свій проксі, а перші клієнт може підставити сам.
function clientIp(req: Request) {
  const cf = (req.headers.get("cf-connecting-ip") ?? "").trim();
  if (/^[0-9a-fA-F:.]{2,45}$/.test(cf)) return cf;
  const parts = (req.headers.get("x-forwarded-for") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return parts.at(-1) ?? "unknown";
}

function blocked(ip: string) {
  const f = fails.get(ip);
  if (!f) return false;
  if (Date.now() - f.since > FAIL_WINDOW_MS) {
    fails.delete(ip);
    return false;
  }
  return f.n >= FAIL_MAX;
}

function failed(ip: string) {
  const now = Date.now();
  const f = fails.get(ip);
  if (f && now - f.since <= FAIL_WINDOW_MS) {
    f.n++;
    return;
  }
  fails.delete(ip); // новий запис іде в кінець: порядок у Map = від найстарішого
  if (fails.size >= MAX_TRACKED) {
    for (const [k, v] of fails) if (now - v.since > FAIL_WINDOW_MS) fails.delete(k); // спершу прострочені
    for (const k of fails.keys()) { // далі найстаріші, а не всі разом: блокування решти лишаються
      if (fails.size < MAX_TRACKED) break;
      fails.delete(k);
    }
  }
  fails.set(ip, { n: 1, since: now });
}

async function sha256(s: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function readLimited(req: Request) {
  if (Number(req.headers.get("content-length") ?? "0") > MAX_BYTES) return null;
  const reader = req.body?.getReader();
  if (!reader) return "";
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MAX_BYTES) {
      await reader.cancel();
      return null;
    }
    parts.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const p of parts) { all.set(p, at); at += p.length; }
  return new TextDecoder().decode(all);
}

async function handle(req: Request): Promise<Response> {
  if (req.method === "GET") return Response.json({ ok: true, service: "LIFE health ingest" });
  if (req.method !== "POST") return Response.json({ ok: false, error: "method not allowed" }, { status: 405 });

  const ip = clientIp(req);
  const key = req.headers.get("x-life-key") ?? "";
  const deny = async () => {
    await req.body?.cancel();
    if (blocked(ip)) return Response.json({ ok: false, error: "too many attempts" }, { status: 429 });
    failed(ip);
    return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
  };
  if (!KEY_RE.test(key)) return await deny();
  // Ключ звіряємо до читання тіла і до ліміту: правильний ключ проходить навіть з адреси,
  // яку хтось «назбирав» до блокування. Хибний ключ у базу не йде (лише оновлення хешу раз на 30 с).
  const hash = await sha256(key);
  try {
    await loadHash(false);
    if (!keyHash.v || !same(hash, keyHash.v)) {
      await loadHash(true); // ключ могли щойно змінити
      if (!keyHash.v || !same(hash, keyHash.v)) return await deny();
    }
  } catch (e) {
    console.error("key hash load failed", e);
    await req.body?.cancel();
    return Response.json({ ok: false, error: "internal error" }, { status: 500 });
  }

  const body = await readLimited(req);
  if (body === null) return Response.json({ ok: false, error: "payload too large" }, { status: 413 });
  let payload: unknown;
  try {
    payload = JSON.parse(body);
  } catch {
    return Response.json({ ok: false, error: "invalid json" }, { status: 400 });
  }
  try {
    const bytes = new TextEncoder().encode(body).length;
    // Об'єкт, а не рядок: рядок у параметрі jsonb postgres.js загорнув би в JSON-рядок,
    // і база бачила б не {metrics}, а "{...}" (раніше так і було: «no metrics array»)
    const [{ r }] = await sql`select public.ingest_health(${key}, ${sql.json(payload as never)}, ${bytes}) as r`;
    return Response.json(r, { status: r.ok ? 200 : r.error === "unauthorized" ? 401 : 400 });
  } catch (e) {
    console.error("ingest failed", e);
    return Response.json({ ok: false, error: "internal error" }, { status: 500 });
  }
}

// Відмова йде до того, як тіло прочитано. Непрочитане тіло скасовуємо: інакше запит понад ~64 КБ
// по HTTP/2 висить без відповіді до тайм-ауту, а не отримує свою відмову.
Deno.serve(async (req) => {
  const res = await handle(req);
  if (!req.bodyUsed) await req.body?.cancel().catch(() => {});
  return res;
});
