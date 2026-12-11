import { Navigate, Route, useParams, useSearchParams } from "@solidjs/router";
import { lazy, Suspense, ParentProps } from "solid-js";
import SubjectsPage from "../features/shared/pages/SubjectsPage";
import AuthCallback from "../features/shared/components/auth/AuthCallback";
import NotFound from "../features/shared/pages/NotFound";
import AdminGate from "../features/dashboard/components/AdminGate";
import PermGate from "../features/dashboard/components/PermGate";
import AuthGate from "@/features/shared/components/AuthGate";

// Lazy Components
const Dashboard = lazy(() => import("../features/dashboard/pages/Dashboard"));
const QuizEditor = lazy(() => import("../features/quizzes/pages/QuizEditor"));
const LectureEditor = lazy(() => import("../features/dashboard/pages/LectureEditor"));
const ManageSubjects = lazy(() => import("../features/dashboard/pages/ManageSubjects"));
const ManageSections = lazy(() => import("../features/dashboard/pages/ManageSections"));
const SectionPicker = lazy(() => import("../features/dashboard/pages/SubjectHub"));
const EditorPage = lazy(() => import("../features/editor/pages/EditorPage"));
const ManageAdmins = lazy(() => import("../features/dashboard/pages/ManageAdmins"));
const ClassifierPage = lazy(() => import("../features/classifier/ClassifierPage"));

const SearchPage = lazy(() => import("../features/shared/pages/Search"));
const StatsPage = lazy(() => import("../features/shared/pages/Stats"));
const StatusPage = lazy(() => import("../features/shared/pages/Status"));
const Profile = lazy(() => import("../features/shared/pages/Profile"));
const Settings = lazy(() => import("../features/shared/pages/Settings"));
const SelectMenu = lazy(() => import("../features/shared/pages/SelectMenu"));
const Quiz = lazy(() => import("../features/quizzes/pages/Quiz"));
const FavoritesPage = lazy(() => import("../features/quizzes/pages/Favorites"));
const WeakQuestionsPage = lazy(() => import("../features/quizzes/pages/WeakQuestions"));
const Privacy = lazy(() => import("../features/shared/pages/Privacy"));
const LecturesListPage = lazy(() => import("../features/lectures/pages/LecturesListPage"));
const LectureViewPage = lazy(() => import("../features/lectures/pages/LectureViewPage"));

// The print center (lecture + questions printing) pulls in tiptap + every editor
// extension + diagram renderer, so it stays lazy: it is only downloaded when a
// supervisor opens /dashboard/:subject/print.
const PrintCenter = lazy(() => import("../features/print/pages/PrintCenter"));

// Old public URLs (/print?subject=..&season=.. and /print/:subject/print-questions)
// now forward to the supervisors-only print center. Students who follow an old
// link are bounced by AdminGate.
function LegacyLecturePrintRedirect() {
  const [q] = useSearchParams();
  const href = () =>
    q.subject
      ? `/dashboard/${q.subject}/print?tab=lecture${q.season ? `&season=${q.season}` : ""}`
      : "/dashboard";
  return <Navigate href={href()} />;
}
function LegacyQuestionsPrintRedirect() {
  const params = useParams();
  return <Navigate href={`/dashboard/${params.subject}/print?tab=questions`} />;
}

// Landing is only for signed-out visitors; returning users never need it.
// It's a public route (outside ProtectedLayout's Suspense), so it brings its own.
const LandingLazy = lazy(() => import("@/features/shared/pages/Landing"));
function LandingRoute() {
  return (
    <Suspense fallback={null}>
      <LandingLazy />
    </Suspense>
  );
}

/**
 * غلاف يحمي المسارات. The shared layout owns the content Suspense boundary so
 * the application chrome remains mounted while a lazy page loads.
 */
function ProtectedLayout(props: ParentProps) {
  return (
    <AuthGate>
      {props.children}
    </AuthGate>
  );
}

// ── Permission-aware route wrappers ──────────────────────────────────────────
// AdminGate only checks "is this person staff at all?". These check the actual
// grant. They are a UI convenience: Postgres (RLS) enforces the same rules.
function ManageGate(props: ParentProps) {
  return (
    <PermGate scope="subjects" min="manage" any>
      {props.children}
    </PermGate>
  );
}
const ManageSectionsRoute = () => (
  <PermGate scope="subjects" min="manage" subjectParam>
    <ManageSections />
  </PermGate>
);
const QuizEditorRoute = () => (
  <PermGate scope="quiz" subjectParam>
    <QuizEditor />
  </PermGate>
);
const LectureEditorRoute = () => (
  <PermGate scope="lecture" subjectParam>
    <LectureEditor />
  </PermGate>
);
const LectureWriterRoute = () => (
  <PermGate scope="lecture" subjectParam>
    <EditorPage />
  </PermGate>
);
const ManageAdminsRoute = () => (
  <PermGate scope="admins" min="manage" any>
    <ManageAdmins />
  </PermGate>
);
// The question classifier edits questions, so it follows the "quiz" grant
// (publisher level or higher) instead of being open to every admin.
const ClassifierRoute = () => (
  <PermGate scope="quiz" min="publish" any>
    <ClassifierPage />
  </PermGate>
);

export default function AppRoutes() {
  return (
    <>
      {/* ========== صفحات عامة (بدون تسجيل) ========== */}
      <Route path="/landing" component={LandingRoute} />
      <Route path="/auth/callback" component={AuthCallback} />
      <Route path="/privacy" component={Privacy} />

      {/* ========== المسارات المحمية تحت غلاف موحد ========== */}
      <Route path="/" component={ProtectedLayout}>
        <Route path="/" component={SubjectsPage} />
        <Route path="/profile" component={Profile} />
        <Route path="/search" component={SearchPage} />
        <Route path="/stats" component={StatsPage} />
        <Route path="/settings" component={Settings} />
        <Route path="/status" component={StatusPage} />

        <Route path="/:subject" component={SelectMenu} />
        <Route path="/:subject/weak" component={WeakQuestionsPage} />
        <Route path="/:subject/favorite" component={FavoritesPage} />
        <Route path="/:subject/lectures" component={LecturesListPage} />
        <Route path="/:subject/lectures/:seasonId" component={LectureViewPage} />
        <Route path="/:subject/quiz" component={Quiz} />
        <Route path="/:subject/:section" component={Quiz} />

        {/* مسارات الـ Dashboard */}
        <Route path="/dashboard" component={AdminGate}>
          <Route path="/" component={Dashboard} />
          {/* أداة تصنيف الأسئلة متاحة من داخل لوحة الأدمن */}
          <Route path="/classifier" component={ClassifierRoute} />
          {/* Needs a "subjects" grant (super-admins always pass) */}
          <Route path="/manage" component={ManageGate}>
            <Route path="/" component={ManageSubjects} />
            <Route path="/:subject" component={ManageSectionsRoute} />
          </Route>
          {/* Needs the "admins" grant: promote / grant / demote */}
          <Route path="/admins" component={ManageAdminsRoute} />
          <Route path="/:subject" component={SectionPicker} />
          <Route path="/:subject/edit-quiz" component={QuizEditorRoute} />
          <Route path="/:subject/edit-lecture" component={LectureEditorRoute} />
          <Route path="/:subject/edit-lecture/:season/editor" component={LectureWriterRoute} />
          {/* مركز الطباعة: طباعة المحاضرة + الأسئلة (للمشرفين فقط عبر AdminGate أعلاه) */}
          <Route path="/:subject/print" component={PrintCenter} />
        </Route>

        {/* روابط الطباعة القديمة → تُحوَّل لمركز الطباعة */}
        <Route path="/print" component={LegacyLecturePrintRedirect} />
        <Route path="/print/:subject/print-questions" component={LegacyQuestionsPrintRedirect} />
      </Route>

      {/* Catch-all للمسارات غير الموجودة */}
      <Route path="*" component={NotFound} />
    </>
  );
}