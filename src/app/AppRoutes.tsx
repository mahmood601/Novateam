import {
  createRouter,
  defineRoutes,
  useNavigate,
  useParams,
  useSearchParams,
} from "@solidjs/router";
import { lazy, Loading, onSettled, type ParentProps } from "solid-js";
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
const PrintCenter = lazy(() => import("../features/print/pages/PrintCenter"));

function LegacyLecturePrintRedirect() {
  const [q] = useSearchParams();
  const navigate = useNavigate();
  onSettled(() => {
    const href = q.subject
      ? `/dashboard/${q.subject}/print?tab=lecture${q.season ? `&season=${q.season}` : ""}`
      : "/dashboard";
    navigate(href, { replace: true });
  });
  return null;
}

function LegacyQuestionsPrintRedirect() {
  const params = useParams();
  const navigate = useNavigate();
  onSettled(() => {
    navigate(`/dashboard/${params.subject}/print?tab=questions`, { replace: true });
  });
  return null;
}

const LoginLazy = lazy(() => import("@/features/shared/pages/Login"));
function LoginRoute() {
  return (
    <Loading fallback={null}>
      <LoginLazy />
    </Loading>
  );
}

const LandingLazy = lazy(() => import("@/features/shared/pages/Landing"));
function LandingRoute() {
  return (
    <Loading fallback={null}>
      <LandingLazy />
    </Loading>
  );
}

function ProtectedLayout(props: ParentProps) {
  return <AuthGate>{props.children}</AuthGate>;
}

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
const ClassifierRoute = () => (
  <PermGate scope="quiz" min="publish" any>
    <ClassifierPage />
  </PermGate>
);

export const routes = defineRoutes([
  // ========== صفحات عامة (بدون تسجيل) ==========
  { path: "/landing", component: LandingRoute },
  { path: "/login", component: LoginRoute },
  { path: "/auth/callback", component: AuthCallback },
  { path: "/privacy", component: Privacy },

  // ========== المسارات المحمية تحت غلاف موحد ==========
  {
    path: "/",
    component: ProtectedLayout,
    children: [
      { path: "/", component: SubjectsPage },
      { path: "/profile", component: Profile },
      { path: "/search", component: SearchPage },
      { path: "/stats", component: StatsPage },
      { path: "/settings", component: Settings },
      { path: "/status", component: StatusPage },

      { path: "/:subject", component: SelectMenu },
      { path: "/:subject/weak", component: WeakQuestionsPage },
      { path: "/:subject/favorite", component: FavoritesPage },
      { path: "/:subject/lectures", component: LecturesListPage },
      { path: "/:subject/lectures/:seasonId", component: LectureViewPage },
      { path: "/:subject/quiz", component: Quiz },
      { path: "/:subject/:section", component: Quiz },

      // مسارات الـ Dashboard
      {
        path: "/dashboard",
        component: AdminGate,
        children: [
          { path: "/", component: Dashboard },
          { path: "/classifier", component: ClassifierRoute },
          {
            path: "/manage",
            component: ManageGate,
            children: [
              { path: "/", component: ManageSubjects },
              { path: "/:subject", component: ManageSectionsRoute },
            ],
          },
          { path: "/admins", component: ManageAdminsRoute },
          { path: "/:subject", component: SectionPicker },
          { path: "/:subject/edit-quiz", component: QuizEditorRoute },
          { path: "/:subject/edit-lecture", component: LectureEditorRoute },
          { path: "/:subject/edit-lecture/:season/editor", component: LectureWriterRoute },
          { path: "/:subject/print", component: PrintCenter },
        ],
      },

      // روابط الطباعة القديمة → تُحوَّل لمركز الطباعة
      { path: "/print", component: LegacyLecturePrintRedirect },
      { path: "/print/:subject/print-questions", component: LegacyQuestionsPrintRedirect },
    ],
  },

  // Catch-all للمسارات غير الموجودة
  { path: "*", component: NotFound },
]);

export const Router = createRouter({ routes });
