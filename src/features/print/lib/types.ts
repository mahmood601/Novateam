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
  color: string;
  fs: number;
  lh: number;
  np: boolean;               // كل مجموعة تبدأ بصفحة جديدة
  eco: boolean;              // وضع أبيض وأسود موفّر للحبر
  hl: boolean;               // إظهار الحل داخل البطاقات
  tag: boolean;              // إظهار وسم التصنيف الآخر
  key: "bottom" | "flip" | "end" | "none";
}

export interface PageStatus { page: number; fill: number; over: boolean }
