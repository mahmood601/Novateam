// Supabase Edge Function: tg-auth
// المسار: supabase/functions/tg-auth/index.ts
//
// المتغيرات المطلوبة في Supabase Secrets:
//   TELEGRAM_APP_BOT_TOKEN        (توكن البوت من @BotFather - إجباري)
//   TELEGRAM_MINI_APP_URL     (اختياري، مثال: https://t.me/YourBot/nova)
//   SUPABASE_URL              (يُحقن تلقائياً غالباً)
//   SUPABASE_SERVICE_ROLE_KEY (يُحقن تلقائياً غالباً)
//
// أمر النشر:
//   supabase functions deploy tg-auth --no-verify-jwt

import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

interface TelegramUserPayload {
  id: number;
  first_name?: string;
  last_name?: string;
  username?: string;
  photo_url?: string;
}

const MAX_AUTH_AGE_SECONDS = 60 * 60 * 24; // 24 ساعة
const LINK_CODE_TTL_MS = 10 * 60 * 1000; // 10 دقائق
const SYNTHETIC_TG_EMAIL_RE = /^tg_\d+@telegram\.nova\.local$/i;
const syntheticEmail = (telegramId: number) => `tg_${telegramId}@telegram.nova.local`;

const ACTIONS = [
  "login",
  "link",
  "unlink",
  "create_link_code",
  "preview_link_code",
  "redeem_link_code",
  "sync_oauth",
] as const;

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function toHex(buffer: ArrayBuffer | Uint8Array): string {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function hmacSha256(keyBytes: BufferSource, data: string): Promise<ArrayBuffer> {
  const key = await crypto.subtle.importKey(
    "raw",
    keyBytes,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return crypto.subtle.sign("HMAC", key, new TextEncoder().encode(data));
}

async function verifyTelegramInitData(
  initData: string,
  botToken: string,
): Promise<TelegramUserPayload | null> {
  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  if (!hash) return null;

  params.delete("hash");
  const dataCheckString = Array.from(params.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");

  const secretKey = await hmacSha256(new TextEncoder().encode("WebAppData"), botToken);
  const computedHash = toHex(await hmacSha256(secretKey, dataCheckString));
  if (!timingSafeEqualHex(computedHash, hash.toLowerCase())) return null;

  const authDate = Number(params.get("auth_date") ?? "0");
  const nowSec = Math.floor(Date.now() / 1000);
  if (!authDate || nowSec - authDate > MAX_AUTH_AGE_SECONDS) return null;

  const userRaw = params.get("user");
  if (!userRaw) return null;

  const user = JSON.parse(userRaw) as TelegramUserPayload;
  if (!user?.id || typeof user.id !== "number") return null;
  return user;
}

function generateLinkCode(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return toHex(bytes);
}

function getTelegramFullName(tgUser: TelegramUserPayload): string {
  return (
    [tgUser.first_name, tgUser.last_name].filter(Boolean).join(" ").trim() ||
    tgUser.username ||
    `طالب ${tgUser.id}`
  );
}

function maskEmail(email: string): string {
  const [local, domain] = email.split("@");
  return domain ? `${local.slice(0, 2)}***@${domain}` : "";
}

// ينقل telegram_id إلى الحساب الهدف. الحسابات المؤقتة تُفصل فقط ولا تُحذف،
// فلا تضيع أي بيانات مرتبطة بها. أي حساب حقيقي آخر يحمل نفس المعرّف => 409.
async function moveTelegramId(
  admin: SupabaseClient,
  telegramId: number,
  targetUserId: string,
): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const fail = { ok: false as const, status: 500, error: "فشل ربط حساب تلجرام" };

  const { data: rows, error } = await admin
    .from("users")
    .select("id")
    .eq("telegram_id", telegramId);
  if (error) return fail;

  const otherIds: string[] = (rows ?? [])
    .map((r: { id: string }) => r.id)
    .filter((id: string) => id !== targetUserId);

  for (const id of otherIds) {
    const { data, error: authErr } = await admin.auth.admin.getUserById(id);
    // خطأ عابر لا يعني أن الحساب يتيم؛ لا نفصل شيئاً في هذه الحالة
    if (authErr && authErr.status !== 404) return fail;
    if (data?.user && !SYNTHETIC_TG_EMAIL_RE.test(data.user.email ?? "")) {
      return {
        ok: false,
        status: 409,
        error: "حساب تلجرام هذا مرتبط مسبقاً بحساب طالب آخر. فكّ الربط أولاً ثم أعد المحاولة.",
      };
    }
  }

  if (otherIds.length) {
    const { error: detachErr } = await admin
      .from("users")
      .update({ telegram_id: null })
      .in("id", otherIds);
    if (detachErr) return fail;
  }

  const { data: updated, error: updateErr } = await admin
    .from("users")
    .update({ telegram_id: telegramId })
    .eq("id", targetUserId)
    .select("id");

  if (updateErr || !updated?.length) {
    // أعد الربط القديم كما كان
    if (otherIds.length) {
      await admin.from("users").update({ telegram_id: telegramId }).eq("id", otherIds[0]);
    }
    return fail;
  }

  return { ok: true };
}

async function issueToken(admin: SupabaseClient, email: string) {
  const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  if (error || !data?.properties?.hashed_token) return null;
  return { tokenHash: data.properties.hashed_token, userId: data.user?.id };
}

// حساب OAuth من تلجرام بلا بريد: نعطيه بريداً مؤقتاً حتى يستطيع الدخول من البوت
async function ensureEmail(
  admin: SupabaseClient,
  userId: string,
  telegramId: number,
): Promise<string | null> {
  const { data, error } = await admin.auth.admin.getUserById(userId);
  if (error || !data?.user) return null;
  if (data.user.email) return data.user.email;

  const email = syntheticEmail(telegramId);
  const { error: updateErr } = await admin.auth.admin.updateUserById(userId, {
    email,
    email_confirm: true,
  });
  return updateErr ? null : email;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return jsonResponse({ error: "Method not allowed" }, 405);

  const botToken = Deno.env.get("TELEGRAM_APP_BOT_TOKEN");
  const miniAppUrl = (Deno.env.get("TELEGRAM_MINI_APP_URL") ?? "").trim().replace(/\/+$/, "");
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

  if (!botToken || !supabaseUrl || !serviceRoleKey) {
    return jsonResponse({ error: "Server configuration is incomplete" }, 500);
  }

  let body: { initData?: string; code?: string; action?: string };
  try {
    body = await req.json();
  } catch {
    return jsonResponse({ error: "Invalid JSON body" }, 400);
  }

  const action = ACTIONS.find((a) => a === body.action) ?? "login";

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const getSessionUser = async () => {
    const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
    if (!jwt) return null;
    const { data, error } = await admin.auth.getUser(jwt);
    return error ? null : (data?.user ?? null);
  };

  // ── مزامنة دخول المتصفح (custom:telegram) مع users.telegram_id ──
  if (action === "sync_oauth") {
    const sessionUser = await getSessionUser();
    if (!sessionUser) return jsonResponse({ error: "Invalid user session" }, 401);

    // identity_data يأتي من تلجرام ولا يستطيع المستخدم تعديله (بعكس user_metadata)
    const identity = sessionUser.identities?.find((i) => i.provider === "custom:telegram");
    // حقل id هو معرّف تلجرام الرقمي. لا تستخدم sub فهو قيمة مختلفة
    const telegramId = Number(
      identity?.identity_data?.id ?? identity?.identity_data?.custom_claims?.id,
    );
    if (!Number.isSafeInteger(telegramId) || telegramId <= 0) {
      return jsonResponse({ error: "Telegram id not found in identity" }, 422);
    }

    const { data: rows, error } = await admin
      .from("users")
      .select("id")
      .eq("telegram_id", telegramId)
      .limit(1);
    if (error) return jsonResponse({ error: "Database lookup failed" }, 500);

    let ownerId: string = rows?.[0]?.id ?? sessionUser.id;

    // لا نبدّل الحساب إلا إذا كان الحالي حساب تلجرام فقط
    if (ownerId !== sessionUser.id && sessionUser.identities?.some(
      (i) => i.provider !== "custom:telegram" && i.provider !== "email",
    )) {
      return jsonResponse({ synced: false });
    }

    let email = await ensureEmail(admin, ownerId, telegramId);
    let token: Awaited<ReturnType<typeof issueToken>> = null;

    // البريد المؤقت محجوز لحساب سابق من البوت (بعد فك ربط): نعود إلى ذلك الحساب
    if (!email && ownerId === sessionUser.id) {
      email = syntheticEmail(telegramId);
      token = await issueToken(admin, email);
      if (!token?.userId) return jsonResponse({ error: "Failed to resolve account" }, 500);
      ownerId = token.userId;
    }
    if (!email) return jsonResponse({ error: "Linked auth account not found" }, 500);

    if (!rows?.length) {
      const { error: upsertErr } = await admin
        .from("users")
        .upsert({ id: ownerId }, { onConflict: "id", ignoreDuplicates: true });
      const { error: linkErr } = await admin
        .from("users")
        .update({ telegram_id: telegramId })
        .eq("id", ownerId);
      if (upsertErr || linkErr) return jsonResponse({ error: "فشل ربط حساب تلجرام" }, 500);
    }

    if (ownerId === sessionUser.id) {
      return jsonResponse({ synced: true, telegram_id: telegramId });
    }

    token ??= await issueToken(admin, email);
    if (!token) return jsonResponse({ error: "Failed to issue session token" }, 500);
    return jsonResponse({ synced: true, telegram_id: telegramId, token_hash: token.tokenHash });
  }

  // ── 1) إنشاء رمز ربط مؤقت (من المتصفح العادي لصاحب حساب Google) ──
  if (action === "create_link_code") {
    const sessionUser = await getSessionUser();
    if (!sessionUser) return jsonResponse({ error: "Invalid user session" }, 401);

    const email = sessionUser.email ?? "";
    if (!email || SYNTHETIC_TG_EMAIL_RE.test(email)) {
      return jsonResponse({ error: "هذا الحساب أُنشئ عبر تلجرام ولا يحتاج رمز ربط" }, 400);
    }

    await admin
      .from("telegram_link_codes")
      .delete()
      .eq("user_id", sessionUser.id)
      .is("used_at", null);

    const code = generateLinkCode();
    const expiresAt = new Date(Date.now() + LINK_CODE_TTL_MS).toISOString();
    const { error: insertErr } = await admin
      .from("telegram_link_codes")
      .insert({ code, user_id: sessionUser.id, expires_at: expiresAt });
    if (insertErr) return jsonResponse({ error: "فشل إنشاء رمز الربط" }, 500);

    const startParam = `link_${code}`;
    return jsonResponse({
      code,
      start_param: startParam,
      deep_link: miniAppUrl ? `${miniAppUrl}?startapp=${encodeURIComponent(startParam)}` : null,
      expires_at: expiresAt,
    });
  }

  // ── 2) فك الارتباط ──
  if (action === "unlink") {
    const sessionUser = await getSessionUser();
    if (!sessionUser) return jsonResponse({ error: "Invalid user session" }, 401);

    const email = sessionUser.email ?? "";
    if (!email || SYNTHETIC_TG_EMAIL_RE.test(email)) {
      return jsonResponse(
        { error: "لا يمكن فك ربط تلجرام لأن هذا الحساب أُنشئ عبر تلجرام فقط ولا يملك بريداً بديلاً للدخول." },
        400,
      );
    }

    const { error: updateErr } = await admin
      .from("users")
      .update({ telegram_id: null })
      .eq("id", sessionUser.id);
    if (updateErr) return jsonResponse({ error: "Failed to unlink Telegram account" }, 500);
    return jsonResponse({ unlinked: true });
  }

  // ── التحقق من توقيع initData ──
  const initData = body.initData?.trim();
  if (!initData) return jsonResponse({ error: "initData is required" }, 400);

  const tgUser = await verifyTelegramInitData(initData, botToken);
  if (!tgUser) return jsonResponse({ error: "Invalid or expired Telegram initData" }, 401);

  // ── 3) معاينة رمز الربط ثم استهلاكه بعد موافقة الطالب ──
  if (action === "preview_link_code" || action === "redeem_link_code") {
    const rawCode = (body.code ?? "").trim().replace(/^link_/i, "");
    if (!rawCode) return jsonResponse({ error: "رمز الربط مفقود" }, 400);
    const now = new Date().toISOString();
    const invalid = { error: "رمز الربط غير صالح أو مستخدم أو منتهي، أنشئ رمزاً جديداً" };

    if (action === "preview_link_code") {
      const { data: row } = await admin
        .from("telegram_link_codes")
        .select("user_id")
        .eq("code", rawCode)
        .is("used_at", null)
        .gt("expires_at", now)
        .maybeSingle();
      if (!row) return jsonResponse(invalid, 409);

      const { data: auth } = await admin.auth.admin.getUserById(row.user_id);
      const { data: profile } = await admin
        .from("users")
        .select("name")
        .eq("id", row.user_id)
        .maybeSingle();
      return jsonResponse({
        name: profile?.name ?? "",
        email: maskEmail(auth?.user?.email ?? ""),
      });
    }

    // حجز الرمز بخطوة واحدة قبل أي تغيير
    const { data: claimed } = await admin
      .from("telegram_link_codes")
      .update({ used_at: now })
      .eq("code", rawCode)
      .is("used_at", null)
      .gt("expires_at", now)
      .select("user_id")
      .maybeSingle();
    if (!claimed) return jsonResponse(invalid, 409);

    const release = () =>
      admin.from("telegram_link_codes").update({ used_at: null }).eq("code", rawCode);

    const { data: target } = await admin.auth.admin.getUserById(claimed.user_id);
    const email = target?.user?.email;
    if (!email) {
      await release();
      return jsonResponse({ error: "Linked auth account not found" }, 500);
    }

    const moved = await moveTelegramId(admin, tgUser.id, claimed.user_id);
    if (!moved.ok) {
      await release();
      return jsonResponse({ error: moved.error }, moved.status);
    }

    const token = await issueToken(admin, email);
    if (!token) return jsonResponse({ error: "Failed to issue session token" }, 500);
    return jsonResponse({
      linked: true,
      token_hash: token.tokenHash,
      email,
      telegram_id: tgUser.id,
    });
  }

  // ── 4) الربط المباشر لمن هو مسجل داخل تلجرام ──
  if (action === "link") {
    const sessionUser = await getSessionUser();
    if (!sessionUser) return jsonResponse({ error: "Invalid user session" }, 401);

    const moved = await moveTelegramId(admin, tgUser.id, sessionUser.id);
    if (!moved.ok) return jsonResponse({ error: moved.error }, moved.status);
    return jsonResponse({ linked: true, telegram_id: tgUser.id });
  }

  // ── 5) تسجيل الدخول التلقائي عبر initData ──
  const { data: linkedRows, error: lookupErr } = await admin
    .from("users")
    .select("id, name")
    .eq("telegram_id", tgUser.id)
    .limit(1);
  if (lookupErr) return jsonResponse({ error: "Database lookup failed" }, 500);

  const linkedRow = linkedRows?.[0] ?? null;
  let email: string | null;
  let isNew = false;

  if (linkedRow?.id) {
    email = await ensureEmail(admin, linkedRow.id, tgUser.id);
    if (!email) return jsonResponse({ error: "Linked auth account not found" }, 500);
  } else {
    email = syntheticEmail(tgUser.id);
    const fullName = getTelegramFullName(tgUser);
    const { data: created, error: createErr } = await admin.auth.admin.createUser({
      email,
      email_confirm: true,
      user_metadata: { full_name: fullName, telegram_id: tgUser.id },
    });

    if (createErr && !createErr.message.toLowerCase().includes("already")) {
      return jsonResponse({ error: createErr.message }, 500);
    }

    if (created?.user?.id) {
      isNew = true;
      await admin
        .from("users")
        .upsert({ id: created.user.id, name: fullName, telegram_id: tgUser.id }, { onConflict: "id" });
    }
  }

  const token = await issueToken(admin, email);
  if (!token) return jsonResponse({ error: "Failed to issue session token" }, 500);

  // إصلاح ذاتي: حساب تلجرام المؤقت موجود لكن صف public.users بلا telegram_id
  if (!linkedRow?.id && !isNew && token.userId && SYNTHETIC_TG_EMAIL_RE.test(email)) {
    // لا نستبدل الاسم الذي عدّله الطالب في حسابه القديم
    await admin
      .from("users")
      .upsert(
        { id: token.userId, name: getTelegramFullName(tgUser) },
        { onConflict: "id", ignoreDuplicates: true },
      );
    await admin.from("users").update({ telegram_id: tgUser.id }).eq("id", token.userId);
  }

  return jsonResponse({
    token_hash: token.tokenHash,
    email,
    telegram_id: tgUser.id,
    is_new: isNew,
  });
});
