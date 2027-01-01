// أنواع محرك طباعة الأسئلة (لا تعتمد على Solid ولا على Supabase)
export interface PQ {
  n?: number;               // رقم العرض (يُملأ داخل المحرك)
  g?: string;               // اسم المجموعة (محاضرة أو دورة حسب التصنيف)
  sg?: string;              // مجموعة فرعية (الدورة تحت المحاضرة) تظهر كعنوان h5
  tag?: string;             // التصنيف الآخر، يظهر كوسم صغير في ترويسة السؤال
  q: string;
  o: string[];
  a: number;                // فهرس الإجابة الصحيحة
  type?: "tf" | "mcq";
  img?: string | null;
  pid?: string | null;      // معرّف المقالة (passage) إن وُجدت
  passage?: string | null;
  exp?: string | null;
}

export interface Meta {
  title: string; sub: string; year: string; doc: string; team: string; icon: string;
}

export interface Settings {
  tpl: { cover: string; header: string; toc: string };
  cardStyle: "modern" | "classic"; // عصري موفّر للحبر أو كلاسيكي جدول متصل
  color: string;                   // اللون العام (يُستخدم للغلاف والترويسة أو للكل)
  colorMode: "all" | "perSection"; // تلوين الكل بلون واحد أو كل قسم بلون
  autoCycleColors: boolean;        // توزيع ألوان نوفا تلقائياً على الأقسام
  groupColors: Record<string, string>; // لون مخصص لكل قسم (مفتاحه اسم المجموعة g)
  fs: number;
  lh: number;
  cols: "auto" | 1;          // تلقائي (عمودان للقصيرة) أو عمود واحد
  np: boolean;               // كل مجموعة تبدأ بصفحة جديدة
  eco: boolean;              // وضع أبيض وأسود موفّر للحبر
  hl: boolean;               // إظهار الحل داخل البطاقات
  exp: boolean;              // إظهار الشرح/التعليل إن وُجد
  tag: boolean;              // إظهار وسم التصنيف الآخر
  yearOrder: "desc" | "asc"; // ترتيب الدورات: الأحدث أولاً أو الأقدم أولاً
  qOrder: "grouped" | "original"; // تجميع MCQ ثم صح/خطأ أو الترتيب الأصلي
  key: "bottom" | "flip" | "end" | "none";
}

export interface PageStatus { page: number; fill: number; over: boolean }
