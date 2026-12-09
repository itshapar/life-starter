// LIFE: знімок дня для віджета робочого столу Mac (тека widget/) і настільного екрана ESP32 (desk/).
// GET з заголовком x-widget-key → {ok, at, bed, sleep, food}. Лише числа, без назв страв і нотаток.
// Ключі різні: віджету дає public.widget_key_new() (міграція 18), екрану public.desk_key_new() (міграція 20),
// у базі лише їхні sha256. Збіг з хешем віджета кличе widget_feed, з хешем екрана desk_feed. Порядок як у health-ingest:
// форма ключа → sha256 звіряється тут, з хешем з бази (хибні ключі в базу не йдуть) → ліміт невдалих спроб → запит.
import postgres from "npm:postgres@3.4.5";

const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { prepare: false, max: 1, idle_timeout: 20 });
const KEY_RE = /^[0-9a-f]{64}$/;

// Ліміт невдалих спроб з однієї адреси (у пам'яті функції; правильний ключ перевіряється раніше, тож власника не блокує)
const FAIL_MAX = 10;
const FAIL_WINDOW_MS = 10 * 60_000;
const MAX_TRACKED = 5000;
const fails = new Map<string, { n: number; since: number }>();

// Хеші ключів з бази не частіше ніж раз на 30 с: новий ключ починає, а старий перестає діяти за 30 с
const HASH_TTL_MS = 30_000;
let keyHash: { w: string | null; d: string | null; at: number } = { w: null, d: null, at: 0 };
const hashOk = (h: unknown) => (typeof h === "string" && KEY_RE.test(h) ? h : null);

// force: перечитати після незбігу, але теж не частіше ніж раз на 30 с, щоб хибні ключі не смикали базу
async function loadHash(force: boolean) {
  if (!force && keyHash.at && Date.now() - keyHash.at < HASH_TTL_MS) return;
  if (force && Date.now() - keyHash.at < HASH_TTL_MS) return;
  const [{ w, d }] = await sql`select public.cfg('widget_key_sha256') as w, public.cfg('desk_key_sha256') as d`;
  keyHash = { w: hashOk(w), d: hashOk(d), at: Date.now() };
}

// Чий ключ: "widget", "desk" або null. Обидва порівняння завжди, щоб час відповіді не казав, з яким хешем збіг.
function whose(hash: string): "widget" | "desk" | null {
  const w = keyHash.w ? same(hash, keyHash.w) : false;
  const d = keyHash.d ? same(hash, keyHash.d) : false;
  return w ? "widget" : d ? "desk" : null;
}

function same(a: string, b: string) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

// Адреса клієнта: у хмарі cf-connecting-ip (ставить Cloudflare), локально останній елемент x-forwarded-for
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
  fails.delete(ip);
  if (fails.size >= MAX_TRACKED) {
    for (const [k, v] of fails) if (now - v.since > FAIL_WINDOW_MS) fails.delete(k);
    for (const k of fails.keys()) {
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

const json = (b: unknown, status = 200) =>
  Response.json(b, { status, headers: { "cache-control": "no-store" } });

async function handle(req: Request): Promise<Response> {
  if (req.method !== "GET") return json({ ok: false, error: "method not allowed" }, 405);
  const ip = clientIp(req);
  const key = req.headers.get("x-widget-key") ?? "";
  const deny = () => {
    if (blocked(ip)) return json({ ok: false, error: "too many attempts" }, 429);
    failed(ip);
    return json({ ok: false, error: "unauthorized" }, 401);
  };
  if (!KEY_RE.test(key)) return deny();
  let verified = false;
  try {
    const hash = await sha256(key);
    // Заблокована адреса з ключем, що не збігся з відомим хешем, до бази не йде зовсім
    if (blocked(ip) && !whose(hash)) {
      return json({ ok: false, error: "too many attempts" }, 429);
    }
    await loadHash(false);
    let who = whose(hash);
    if (!who) {
      await loadHash(true); // ключ могли щойно змінити
      who = whose(hash);
      if (!who) return deny();
    }
    verified = true;
    const [{ r }] = who === "desk"
      ? await sql`select public.desk_feed(${key}) as r`
      : await sql`select public.widget_feed(${key}) as r`;
    return json(r, r.ok ? 200 : 401);
  } catch (e) {
    console.error("widget feed failed", e);
    // База недоступна до звірки ключа: спроба однаково йде в ліміт, інакше перебір ішов би без обмеження.
    // Правильний ключ ліміт не зупиняє (deny кличуть лише після незбігу), тож власнику це не шкодить.
    if (!verified) {
      if (blocked(ip)) return json({ ok: false, error: "too many attempts" }, 429);
      failed(ip);
      return json({ ok: false, error: "unavailable" }, 503);
    }
    return json({ ok: false, error: "internal error" }, 500);
  }
}

Deno.serve(async (req) => {
  const res = await handle(req);
  if (!req.bodyUsed) await req.body?.cancel().catch(() => {});
  return res;
});
