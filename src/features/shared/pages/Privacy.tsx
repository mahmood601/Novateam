/**
 * Privacy.tsx
 * ───────────
 * صفحة عامة مستقلة (روت منفصل لسهولة المشاركة) — سياسة الخصوصية لتطبيق Nova App
 * موبايل فيرست ومتناسقة مع أسلوب صفحتي الإعدادات وتصنيف الأقسام
 */

import { createSignal, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import Header from "../components/Header/Header";
import {
  BarChart3,
  Check,
  Copy,
  Database,
  FileLock2,
  HardDrive,
  Lock,
  Mail,
  RefreshCw,
  Share2,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserCheck,
  Users,
} from "@lucide/solid";

const CONTACT_EMAIL = "novateam2442@gmail.com";
const LAST_UPDATED = "29 ديسمبر 2026";

function IconBadge(props: { icon: JSX.Element; color: string }) {
  return (
    <span
      class="flex size-9 shrink-0 items-center justify-center rounded-xl"
      style={{
        color: props.color,
        background: `color-mix(in srgb, ${props.color} 13%, transparent)`,
      }}
    >
      {props.icon}
    </span>
  );
}

function PolicyCard(props: {
  icon: JSX.Element;
  color: string;
  title: string;
  children: JSX.Element;
}) {
  return (
    <section class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark rounded-2xl border p-4 shadow-sm sm:rounded-3xl sm:p-5">
      <div class="mb-3 flex items-center gap-3">
        <IconBadge icon={props.icon} color={props.color} />
        <h2 class="text-ink-light dark:text-ink-dark text-sm font-black sm:text-base">
          {props.title}
        </h2>
      </div>
      <div class="text-ink-soft-light dark:text-ink-soft-dark space-y-2.5 text-xs leading-relaxed sm:text-sm">
        {props.children}
      </div>
    </section>
  );
}

function SummaryPill(props: {
  icon: JSX.Element;
  color: string;
  label: string;
}) {
  return (
    <div class="bg-base-light dark:bg-base-dark border-line-light/70 dark:border-line-dark/70 flex items-center gap-2 rounded-xl border px-3 py-2">
      <span
        class="flex size-7 shrink-0 items-center justify-center rounded-lg"
        style={{
          color: props.color,
          background: `color-mix(in srgb, ${props.color} 13%, transparent)`,
        }}
      >
        {props.icon}
      </span>
      <span class="text-ink-light dark:text-ink-dark text-[11px] leading-snug font-bold">
        {props.label}
      </span>
    </div>
  );
}

export default function Privacy() {
  const [sharedOk, setSharedOk] = createSignal(false);
  const [emailCopied, setEmailCopied] = createSignal(false);

  let shareTimer: ReturnType<typeof setTimeout> | undefined;
  let emailTimer: ReturnType<typeof setTimeout> | undefined;

  const handleShare = async () => {
    const url = window.location.href;
    if (navigator.share) {
      try {
        await navigator.share({
          title: "سياسة الخصوصية - Nova App",
          url,
        });
        return;
      } catch {
        // user cancelled or unsupported — fall back to copy
      }
    }
    navigator.clipboard?.writeText(url).catch(() => {});
    setSharedOk(true);
    if (shareTimer) clearTimeout(shareTimer);
    shareTimer = setTimeout(() => setSharedOk(false), 1600);
  };

  const handleCopyEmail = () => {
    navigator.clipboard?.writeText(CONTACT_EMAIL).catch(() => {});
    setEmailCopied(true);
    if (emailTimer) clearTimeout(emailTimer);
    emailTimer = setTimeout(() => setEmailCopied(false), 1600);
  };

  return (
    <div
      class="bg-base-light dark:bg-base-dark text-ink-light dark:text-ink-dark min-h-dvh"
      dir="rtl"
      lang="ar"
    >
      <Header />
      <main class="mx-auto flex w-full max-w-2xl flex-col gap-3 px-3 pt-20 pb-[calc(2rem+env(safe-area-inset-bottom))] sm:gap-4 sm:px-4">
        {/* ─── عنوان الصفحة تحت الهيدر الأساسي ─── */}
        <div class="flex items-center justify-between gap-2 px-1">
          <div class="flex min-w-0 items-center gap-2">
            <FileLock2 class="text-main size-5 shrink-0" />
            <div class="min-w-0">
              <h1 class="text-ink-light dark:text-ink-dark truncate text-lg font-black leading-tight">
                سياسة الخصوصية
              </h1>
              <p class="text-ink-muted-light dark:text-ink-muted-dark truncate text-[11px]">
                Nova App · آخر تحديث: {LAST_UPDATED}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleShare}
            aria-label={sharedOk() ? "تم نسخ الرابط" : "مشاركة الصفحة"}
            title={sharedOk() ? "تم نسخ الرابط" : "مشاركة الصفحة"}
            class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark flex size-9 shrink-0 items-center justify-center rounded-xl border transition active:scale-95"
            style={{
              color: sharedOk() ? "var(--color-true)" : undefined,
            }}
          >
            <Show
              when={sharedOk()}
              fallback={
                <Share2 class="text-ink-soft-light dark:text-ink-soft-dark size-4" />
              }
            >
              <Check class="size-4" />
            </Show>
          </button>
        </div>

        {/* ─── بطاقة المقدمة والملخص السريع ─── */}
        <section class="bg-surface-light dark:bg-surface-dark border-line-light dark:border-line-dark flex flex-col gap-3.5 rounded-2xl border p-4 shadow-sm sm:rounded-3xl sm:p-5">
          <div class="flex items-start gap-3">
            <IconBadge
              icon={<FileLock2 class="size-4" />}
              color="var(--color-true)"
            />
            <p class="text-ink-soft-light dark:text-ink-soft-dark text-xs leading-relaxed sm:text-sm">
              نحن في <strong class="text-ink-light dark:text-ink-dark">Nova App</strong> نحترم
              خصوصيتك ونلتزم بحماية بياناتك الشخصية. توضّح هذه السياسة بوضوح ما
              نجمعه، وما يُخزَّن على جهازك فقط، وكيف نتعامل مع معلوماتك عند استخدام
              التطبيق.
            </p>
          </div>

          <div class="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <SummaryPill
              icon={<ShieldCheck class="size-3.5" />}
              color="var(--color-main)"
              label="صلاحيات Google الأساسية فقط"
            />
            <SummaryPill
              icon={<Lock class="size-3.5" />}
              color="var(--color-true)"
              label="لا نبيع بياناتك لأي جهة"
            />
            <SummaryPill
              icon={<Trash2 class="size-3.5" />}
              color="var(--color-secondary)"
              label="يمكنك طلب حذف حسابك بأي وقت"
            />
          </div>
        </section>

        {/* ─── 1. البيانات التي نجمعها ─── */}
        <PolicyCard
          icon={<UserCheck class="size-4" />}
          color="var(--color-main)"
          title="1. البيانات التي نجمعها"
        >
          <p>
            عند تسجيل الدخول باستخدام حساب Google، نجمع المعلومات الأساسية التالية
            فقط:
          </p>
          <ul class="marker:text-main list-disc space-y-1.5 pr-5">
            <li>
              <strong class="text-ink-light dark:text-ink-dark">
                البريد الإلكتروني:
              </strong>{" "}
              لإنشاء حسابك والتعرّف عليك وإرسال إشعارات متعلقة بحسابك (إن وُجدت).
            </li>
            <li>
              <strong class="text-ink-light dark:text-ink-dark">الاسم:</strong>{" "}
              لعرضه داخل التطبيق وتخصيص تجربتك.
            </li>
          </ul>
          <p>
            لا نجمع أي بيانات أخرى من حساب Google الخاص بك (مثل جهات الاتصال،
            الصور، أو ملفات Drive)، ولا نطلب أي صلاحيات تتجاوز البريد الإلكتروني
            والاسم الأساسي.
          </p>
        </PolicyCard>

        {/* ─── 2. كيفية استخدام البيانات ─── */}
        <PolicyCard
          icon={<ShieldCheck class="size-4" />}
          color="var(--color-true)"
          title="2. كيفية استخدام البيانات"
        >
          <p>نستخدم البيانات المذكورة أعلاه للأغراض التالية فقط:</p>
          <ul class="marker:text-true list-disc space-y-1.5 pr-5">
            <li>إنشاء وإدارة حسابك الشخصي داخل التطبيق.</li>
            <li>عرض اسمك داخل واجهة التطبيق (مثل صفحة الملف الشخصي).</li>
            <li>التواصل معك في حال وجود تحديثات أو إشعارات مهمة متعلقة بالخدمة.</li>
          </ul>
          <p>
            نحن لا نبيع أو نؤجر أو نشارك بياناتك مع أي طرف ثالث لأغراض تسويقية أو
            تجارية.
          </p>
        </PolicyCard>

        {/* ─── 3. التخزين السحابي والمحلي ─── */}
        <PolicyCard
          icon={<Database class="size-4" />}
          color="var(--color-secondary)"
          title="3. التخزين السحابي والتخزين المحلي"
        >
          <div class="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div class="bg-base-light dark:bg-base-dark border-line-light/70 dark:border-line-dark/70 rounded-xl border p-3">
              <div class="text-ink-light dark:text-ink-dark mb-1 flex items-center gap-1.5 text-xs font-black">
                <Database class="text-main size-3.5" />
                التخزين السحابي (Supabase)
              </div>
              <p class="text-[11px] leading-relaxed sm:text-xs">
                تُخزَّن بيانات الحساب والمحتوى المشترك بأمان عبر خدمة Supabase
                المعتمدة، مع تطبيق معايير حماية وتشفير قياسية.
              </p>
            </div>
            <div class="bg-base-light dark:bg-base-dark border-line-light/70 dark:border-line-dark/70 rounded-xl border p-3">
              <div class="text-ink-light dark:text-ink-dark mb-1 flex items-center gap-1.5 text-xs font-black">
                <HardDrive class="text-true size-3.5" />
                التخزين المحلي (على جهازك)
              </div>
              <p class="text-[11px] leading-relaxed sm:text-xs">
                تُحفظ التفضيلات (السنة، الثيم، الخط المخصص، مفتاح الذكاء الاصطناعي)
                ومحتوى العمل دون إنترنت محلياً عبر LocalStorage وIndexedDB، ويمكنك
                مسحها من إعدادات المتصفح بأي وقت.
              </p>
            </div>
          </div>
        </PolicyCard>

        {/* ─── 4. الأطراف الثالثة والتحليلات ─── */}
        <PolicyCard
          icon={<Users class="size-4" />}
          color="#6366f1"
          title="4. مشاركة البيانات والأطراف الثالثة"
        >
          <p>لا نشارك بياناتك الشخصية مع أي جهة خارجية، باستثناء الخدمات الضرورية لتشغيل التطبيق:</p>
          <ul class="marker:text-main list-disc space-y-1.5 pr-5">
            <li>
              <strong class="text-ink-light dark:text-ink-dark">Google OAuth:</strong>{" "}
              فقط لأغراض المصادقة وتسجيل الدخول.
            </li>
            <li>
              <strong class="text-ink-light dark:text-ink-dark">Supabase:</strong>{" "}
              كمزوّد لقاعدة البيانات والبنية التحتية الخلفية.
            </li>
            <li>
              <strong class="text-ink-light dark:text-ink-dark">
                Vercel Analytics &amp; Speed Insights:
              </strong>{" "}
              <span class="inline-flex items-center gap-1">
                <BarChart3 class="text-ink-muted-light dark:text-ink-muted-dark size-3" />
                لقياس الأداء العام وسرعة التحميل وإحصاءات الزيارات المجهّلة دون تتبّع إعلاني.
              </span>
            </li>
          </ul>
        </PolicyCard>

        {/* ─── 5. الذكاء الاصطناعي وبيئة تلجرام ─── */}
        <PolicyCard
          icon={<Sparkles class="size-4" />}
          color="#8b5cf6"
          title="5. الذكاء الاصطناعي وتكامل تلجرام"
        >
          <ul class="marker:text-main list-disc space-y-1.5 pr-5">
            <li>
              <strong class="text-ink-light dark:text-ink-dark">
                ميزات الذكاء الاصطناعي (اختيارية):
              </strong>{" "}
              عند إدخال مفتاح API الخاص بك، يُحفظ محلياً على جهازك فقط. عند استخدامك
              لميزة الشرح أو التوليد تُرسَل النصوص المطلوبة مباشرة إلى المزوّد الذي
              تختاره (<span dir="ltr">Google AI / Gemini</span> أو{" "}
              <span dir="ltr">Groq</span>) وفق سياسة الخصوصية الخاصة به.
            </li>
            <li>
              <strong class="text-ink-light dark:text-ink-dark">
                تشغيل التطبيق داخل تلجرام (Mini App):
              </strong>{" "}
              يستخدم التطبيق واجهة تلجرام لمواءمة العرض والثيم وزر الرجوع داخل
              تلجرام فقط، دون بيع أو مشاركة إضافية لبيانات حسابك لأغراض تسويقية.
            </li>
          </ul>
        </PolicyCard>

        {/* ─── 6. حقوقك وخصوصية المساهمين ─── */}
        <PolicyCard
          icon={<Trash2 class="size-4" />}
          color="var(--color-warn)"
          title="6. حقوقك وخصوصية المساهمين"
        >
          <p>يمكنك في أي وقت:</p>
          <ul class="marker:text-warn list-disc space-y-1.5 pr-5">
            <li>طلب الاطلاع على البيانات المخزّنة عن حسابك.</li>
            <li>طلب حذف حسابك وجميع بياناتك المرتبطة به نهائياً عبر مراسلتنا.</li>
            <li>
              للمساهمين والأدمن: التحكّم في{" "}
              <strong class="text-ink-light dark:text-ink-dark">
                إظهار أو إخفاء الاسم
              </strong>{" "}
              على الأسئلة والمحاضرات المضافة من صفحة الإعدادات مباشرة.
            </li>
          </ul>
        </PolicyCard>

        {/* ─── 7. الأمان والتحديثات ─── */}
        <PolicyCard
          icon={<RefreshCw class="size-4" />}
          color="#0ea5e9"
          title="7. أمان البيانات والتغييرات على السياسة"
        >
          <p>
            نتخذ تدابير تقنية وتنظيمية معقولة لحماية بياناتك من الوصول غير المصرّح
            به أو التعديل أو الإفشاء أو الإتلاف.
          </p>
          <p>
            قد نحدّث سياسة الخصوصية هذه من وقت لآخر لتعكس أي ميزات أو خدمات جديدة.
            ستُنشر التعديلات على هذه الصفحة مع تحديث تاريخ «آخر تحديث» في الأعلى.
          </p>
        </PolicyCard>

        {/* ─── 8. التواصل معنا ─── */}
        <PolicyCard
          icon={<Mail class="size-4" />}
          color="var(--color-main)"
          title="8. التواصل معنا"
        >
          <p>
            لأي استفسار يتعلق بسياسة الخصوصية أو لطلب الاطلاع على بياناتك أو حذف
            حسابك، يمكنك مراسلتنا عبر البريد الإلكتروني:
          </p>
          <div class="bg-base-light dark:bg-base-dark border-line-light dark:border-line-dark flex flex-wrap items-center justify-between gap-2 rounded-2xl border p-2.5">
            <a
              href={`mailto:${CONTACT_EMAIL}`}
              dir="ltr"
              class="text-main px-1.5 font-mono text-xs font-bold hover:underline sm:text-sm"
            >
              {CONTACT_EMAIL}
            </a>
            <div class="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleCopyEmail}
                class="bg-chip-light dark:bg-chip-dark text-ink-soft-light dark:text-ink-soft-dark hover:text-main inline-flex min-h-9 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition active:scale-95"
              >
                <Show
                  when={emailCopied()}
                  fallback={
                    <>
                      <Copy class="size-3.5" />
                      نسخ
                    </>
                  }
                >
                  <Check class="text-true size-3.5" />
                  <span class="text-true">تم النسخ</span>
                </Show>
              </button>
              <a
                href={`mailto:${CONTACT_EMAIL}`}
                class="bg-main inline-flex min-h-9 items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-bold text-white shadow-sm transition active:scale-95"
              >
                <Mail class="size-3.5" />
                إرسال بريد
              </a>
            </div>
          </div>
        </PolicyCard>

        <footer class="pt-1 text-center">
          <p class="text-ink-muted-light dark:text-ink-muted-dark text-[11px]">
            هذه السياسة جزء من شروط استخدام تطبيق Nova App وتنطبق على جميع مستخدميه.
          </p>
        </footer>
      </main>
    </div>
  );
}
