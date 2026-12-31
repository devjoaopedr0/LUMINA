import { lazy, Suspense } from "react";
import { Routes, Route, Navigate, useLocation } from "react-router-dom";
import { AuthProvider } from "@/contexts/AuthProvider";
import { PreferencesProvider } from "@/contexts/PreferencesProvider";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { Login } from "@/pages/Login";

import { ClassPresenceBar, RoomPresenceBar } from "@/components/groups/RoomPresenceBar";
import { GlobalNotificationBell } from "@/components/NotificationBell";

// Cada página vira um pedaço próprio do pacote: só baixa quando é aberta.
// O chat da LuminIA também (traz o KaTeX, que desenha as fórmulas).
const AiChatWidget = lazy(() => import("@/components/AiChatWidget").then((m) => ({ default: m.AiChatWidget })));
const LevelingPage = lazy(() => import("@/pages/LevelingPage").then((m) => ({ default: m.LevelingPage })));
const WhiteboardNotesPage = lazy(() => import("@/pages/WhiteboardNotesPage").then((m) => ({ default: m.WhiteboardNotesPage })));
const MaterialsPage = lazy(() => import("@/pages/MaterialsPage").then((m) => ({ default: m.MaterialsPage })));
const ReportsPage = lazy(() => import("@/pages/ReportsPage").then((m) => ({ default: m.ReportsPage })));
const Signup = lazy(() => import("@/pages/Signup").then((m) => ({ default: m.Signup })));
const SignupFlow = lazy(() => import("@/pages/SignupFlow").then((m) => ({ default: m.SignupFlow })));
const LegalPage = lazy(() => import("@/pages/LegalPage").then((m) => ({ default: m.LegalPage })));
const Dashboard = lazy(() => import("@/pages/Dashboard").then((m) => ({ default: m.Dashboard })));
const OAuthCallback = lazy(() => import("@/pages/OAuthCallback").then((m) => ({ default: m.OAuthCallback })));
const SetPassword = lazy(() => import("@/pages/SetPassword").then((m) => ({ default: m.SetPassword })));
const ForgotPassword = lazy(() => import("@/pages/ForgotPassword").then((m) => ({ default: m.ForgotPassword })));
const Unsubscribe = lazy(() => import("@/pages/Unsubscribe").then((m) => ({ default: m.Unsubscribe })));
const Interest = lazy(() => import("@/pages/Interest").then((m) => ({ default: m.Interest })));
const LinkPaymentsAdmin = lazy(() => import("@/pages/LinkPaymentsAdmin").then((m) => ({ default: m.LinkPaymentsAdmin })));
const AiCostsAdmin = lazy(() => import("@/pages/AiCostsAdmin").then((m) => ({ default: m.AiCostsAdmin })));
const BetaAdmin = lazy(() => import("@/pages/BetaAdmin").then((m) => ({ default: m.BetaAdmin })));
const FeedbackButton = lazy(() => import("@/components/FeedbackButton").then((m) => ({ default: m.FeedbackButton })));
const ExamBankAdmin = lazy(() => import("@/pages/ExamBankAdmin").then((m) => ({ default: m.ExamBankAdmin })));
const ExamImport = lazy(() => import("@/pages/ExamImport").then((m) => ({ default: m.ExamImport })));
const ResetPassword = lazy(() => import("@/pages/ResetPassword").then((m) => ({ default: m.ResetPassword })));
const ConfirmEmail = lazy(() => import("@/pages/ConfirmEmail").then((m) => ({ default: m.ConfirmEmail })));
const QuestionBank = lazy(() => import("@/pages/QuestionBank").then((m) => ({ default: m.QuestionBank })));
const ErrorNotebookPage = lazy(() => import("@/pages/ErrorNotebook").then((m) => ({ default: m.ErrorNotebookPage })));
const ReviewCenterPage = lazy(() => import("@/pages/ReviewCenterPage").then((m) => ({ default: m.ReviewCenterPage })));
const FlashcardsPage = lazy(() => import("@/pages/FlashcardsPage").then((m) => ({ default: m.FlashcardsPage })));
const StudySchedulePage = lazy(() => import("@/pages/StudySchedulePage").then((m) => ({ default: m.StudySchedulePage })));
const CheckoutPage = lazy(() => import("@/pages/CheckoutPage").then((m) => ({ default: m.CheckoutPage })));
const Profile = lazy(() => import("@/pages/Profile").then((m) => ({ default: m.Profile })));
const EveReviewPage = lazy(() => import("@/pages/EveReviewPage").then((m) => ({ default: m.EveReviewPage })));
const AchievementsPage = lazy(() => import("@/pages/AchievementsPage").then((m) => ({ default: m.AchievementsPage })));
const MyLuminaPage = lazy(() => import("@/pages/MyLuminaPage").then((m) => ({ default: m.MyLuminaPage })));
const GoalsPage = lazy(() => import("@/pages/GoalsPage").then((m) => ({ default: m.GoalsPage })));
const MentalMath = lazy(() => import("@/pages/MentalMath").then((m) => ({ default: m.MentalMath })));
const Essays = lazy(() => import("@/pages/Essays").then((m) => ({ default: m.Essays })));
const Simulations = lazy(() => import("@/pages/Simulations").then((m) => ({ default: m.Simulations })));
const AdaptiveSimulation = lazy(() => import("@/pages/AdaptiveSimulation").then((m) => ({ default: m.AdaptiveSimulation })));
const QuestionCapture = lazy(() => import("@/pages/QuestionCapture").then((m) => ({ default: m.QuestionCapture })));
const MyQuestions = lazy(() => import("@/pages/MyQuestions").then((m) => ({ default: m.MyQuestions })));
const PastExams = lazy(() => import("@/pages/PastExams").then((m) => ({ default: m.PastExams })));
const FormulaNotebook = lazy(() => import("@/pages/FormulaNotebook").then((m) => ({ default: m.FormulaNotebook })));
const RepertoireNotebook = lazy(() => import("@/pages/RepertoireNotebook").then((m) => ({ default: m.RepertoireNotebook })));
const EssayModels = lazy(() => import("@/pages/EssayModels").then((m) => ({ default: m.EssayModels })));
const EssayScanner = lazy(() => import("@/pages/EssayScanner").then((m) => ({ default: m.EssayScanner })));
const AnswerSheetPrint = lazy(() => import("@/pages/AnswerSheetPrint").then((m) => ({ default: m.AnswerSheetPrint })));
const AnswerSheetScanner = lazy(() => import("@/pages/AnswerSheetScanner").then((m) => ({ default: m.AnswerSheetScanner })));
const Classes = lazy(() => import("@/pages/Classes").then((m) => ({ default: m.Classes })));
const TeacherAnalyticsPage = lazy(() => import("@/pages/TeacherAnalyticsPage").then((m) => ({ default: m.TeacherAnalyticsPage })));
const ClassInvite = lazy(() => import("@/pages/ClassInvite").then((m) => ({ default: m.ClassInvite })));
const SmartAnswerKey = lazy(() => import("@/pages/SmartAnswerKey").then((m) => ({ default: m.SmartAnswerKey })));
const SmartAnswerKeySheet = lazy(() => import("@/pages/SmartAnswerKeySheet").then((m) => ({ default: m.SmartAnswerKeySheet })));
const EssayReviewQueuePage = lazy(() => import("@/pages/EssayReviewQueuePage").then((m) => ({ default: m.EssayReviewQueuePage })));
const EssayReviewWorkspacePage = lazy(() => import("@/pages/EssayReviewWorkspacePage").then((m) => ({ default: m.EssayReviewWorkspacePage })));
const EssayReviewDivergencesPage = lazy(() => import("@/pages/EssayReviewDivergencesPage").then((m) => ({ default: m.EssayReviewDivergencesPage })));
const MasteryMap = lazy(() => import("@/pages/MasteryMap").then((m) => ({ default: m.MasteryMap })));
const Groups = lazy(() => import("@/pages/Groups").then((m) => ({ default: m.Groups })));
const GroupReportsAdmin = lazy(() => import("@/pages/GroupReportsAdmin").then((m) => ({ default: m.GroupReportsAdmin })));
const ExamGeneratorPage = lazy(() => import("@/pages/ExamGeneratorPage").then((m) => ({ default: m.ExamGeneratorPage })));
const ListGeneratorPage = lazy(() => import("@/pages/ListGeneratorPage").then((m) => ({ default: m.ListGeneratorPage })));
const ComparePage = lazy(() => import("@/pages/ComparePage").then((m) => ({ default: m.ComparePage })));
const ClassRoomPage = lazy(() => import("@/pages/ClassRoomPage").then((m) => ({ default: m.ClassRoomPage })));


function App() {
  // Na tela de pagamento, nada flutua sobre os campos do cartão.
  const paying = useLocation().pathname === "/app/assinar";
  return (
    <AuthProvider>
      <PreferencesProvider>
      <Suspense fallback={<p role="status" className="p-8 text-sm text-graphite-500">Carregando…</p>}>
      <Routes>
        <Route path="/app/turmas" element={<ProtectedRoute><Classes /></ProtectedRoute>} />
        <Route path="/app/turmas/:id/sala" element={<ProtectedRoute><ClassRoomPage /></ProtectedRoute>} />
        <Route path="/app/comparar" element={<ProtectedRoute><ComparePage /></ProtectedRoute>} />
        <Route path="/app/listas/gerar" element={<ProtectedRoute><ListGeneratorPage /></ProtectedRoute>} />
        <Route path="/app/provas/gerar" element={<ProtectedRoute><ExamGeneratorPage /></ProtectedRoute>} />
        <Route path="/app/grupos" element={<ProtectedRoute><Groups /></ProtectedRoute>} />
        <Route path="/app/grupos/denuncias" element={<ProtectedRoute><GroupReportsAdmin /></ProtectedRoute>} />
        <Route path="/app/assinar" element={<ProtectedRoute><CheckoutPage /></ProtectedRoute>} />
        <Route path="/app/pagamentos" element={<ProtectedRoute><LinkPaymentsAdmin /></ProtectedRoute>} />
        <Route path="/app/custos-ia" element={<ProtectedRoute><AiCostsAdmin /></ProtectedRoute>} />
        <Route path="/app/beta" element={<ProtectedRoute><BetaAdmin /></ProtectedRoute>} />
        <Route path="/app/banco-multibancas" element={<ProtectedRoute><ExamBankAdmin /></ProtectedRoute>} />
        <Route path="/app/banco-multibancas/provas/:paperId" element={<ProtectedRoute><ExamImport /></ProtectedRoute>} />
        <Route path="/app/grupos/:id" element={<ProtectedRoute><Groups /></ProtectedRoute>} />
        <Route path="/app/acompanhamento" element={<ProtectedRoute><TeacherAnalyticsPage /></ProtectedRoute>} />
        <Route path="/app/nivelamento" element={<ProtectedRoute><LevelingPage /></ProtectedRoute>} />
        <Route path="/app/anotacoes" element={<ProtectedRoute><WhiteboardNotesPage /></ProtectedRoute>} />
        {/* Endereço antigo (plano de recuperação): links salvos continuam funcionando. */}
        <Route path="/app/recuperacao" element={<LegacyLevelingRedirect />} />
        <Route path="/app/materiais" element={<ProtectedRoute><MaterialsPage /></ProtectedRoute>} />
        <Route path="/app/relatorios" element={<ProtectedRoute><ReportsPage /></ProtectedRoute>} />
        <Route path="/app/gabarito-inteligente" element={<ProtectedRoute><SmartAnswerKey /></ProtectedRoute>} />
        <Route path="/app/gabarito-inteligente/:id/cartao" element={<ProtectedRoute><SmartAnswerKeySheet /></ProtectedRoute>} />
        <Route path="/app/turmas/convite/:token" element={<ProtectedRoute><ClassInvite /></ProtectedRoute>} />
        <Route path="/app/simulados" element={<ProtectedRoute><Simulations /></ProtectedRoute>} />
        <Route path="/app/simulados/adaptativo" element={<ProtectedRoute><AdaptiveSimulation /></ProtectedRoute>} />
        {/* O scanner antigo virou a Captura Inteligente. */}
        <Route path="/app/question-scanner" element={<Navigate to="/app/capturar-questao" replace />} />
        <Route path="/app/capturar-questao" element={<ProtectedRoute><QuestionCapture /></ProtectedRoute>} />
        <Route path="/app/capturar-questao/acervo" element={<ProtectedRoute><MyQuestions /></ProtectedRoute>} />
        <Route path="/app/capturar-questao/acervo/:questionId" element={<ProtectedRoute><MyQuestions /></ProtectedRoute>} />
        <Route path="/app/capturar-questao/:captureId" element={<ProtectedRoute><QuestionCapture /></ProtectedRoute>} />
        <Route path="/app/redacoes" element={<ProtectedRoute><Essays /></ProtectedRoute>} />
        <Route path="/app/redacoes/:id" element={<ProtectedRoute><Essays /></ProtectedRoute>} />
        <Route path="/app/redacoes/:id/revisao" element={<ProtectedRoute><EssayReviewWorkspacePage /></ProtectedRoute>} />
        <Route path="/app/revisoes" element={<ProtectedRoute><EssayReviewQueuePage /></ProtectedRoute>} />
        <Route path="/app/revisoes/divergencias" element={<ProtectedRoute><EssayReviewDivergencesPage /></ProtectedRoute>} />        <Route path="/app/redacoes/modelos" element={<ProtectedRoute><EssayModels /></ProtectedRoute>} />
        <Route path="/app/redacoes/scanner" element={<ProtectedRoute><EssayScanner /></ProtectedRoute>} />
        <Route path="/app/redacoes/scanner/:scanId" element={<ProtectedRoute><EssayScanner /></ProtectedRoute>} />
        <Route path="/app/vespera" element={<ProtectedRoute><EveReviewPage /></ProtectedRoute>} />
        <Route path="/app/conquistas" element={<ProtectedRoute><AchievementsPage /></ProtectedRoute>} />
        <Route path="/app/minha-lumina" element={<ProtectedRoute><MyLuminaPage /></ProtectedRoute>} />
        <Route path="/app/metas" element={<ProtectedRoute><GoalsPage /></ProtectedRoute>} />
        <Route path="/app/calculo-mental" element={<ProtectedRoute><MentalMath /></ProtectedRoute>} />
        <Route path="/app/provas-antigas" element={<ProtectedRoute><PastExams /></ProtectedRoute>} />
        <Route path="/app/caderno-formulas" element={<ProtectedRoute><FormulaNotebook /></ProtectedRoute>} />
        <Route path="/app/caderno-repertorio" element={<ProtectedRoute><RepertoireNotebook /></ProtectedRoute>} />
        <Route path="/app/gabarito-scanner" element={<ProtectedRoute><AnswerSheetScanner /></ProtectedRoute>} />
        <Route path="/app/gabarito-scanner/imprimir/:simulationId" element={<ProtectedRoute><AnswerSheetPrint /></ProtectedRoute>} />
        <Route path="/" element={<Login />} />
        <Route path="/login" element={<Login />} />
        <Route path="/signup" element={<Signup />} />
        <Route path="/cadastro/:etapa?" element={<ProtectedRoute><SignupFlow /></ProtectedRoute>} />
        <Route path="/termos" element={<LegalPage slug="termos" />} />
        <Route path="/privacidade" element={<LegalPage slug="privacidade" />} />
        <Route path="/esqueci-senha" element={<ForgotPassword />} />
        <Route path="/descadastrar" element={<Unsubscribe />} />
        <Route path="/interesse" element={<Interest />} />
        <Route path="/teste-gratis" element={<Navigate to="/signup" replace />} />
        <Route path="/redefinir-senha" element={<ResetPassword />} />
        <Route path="/oauth/callback" element={<OAuthCallback />} />
        <Route
          path="/confirmar-email"
          element={
            <ProtectedRoute>
              <ConfirmEmail />
            </ProtectedRoute>
          }
        />
        <Route
          path="/definir-senha"
          element={
            <ProtectedRoute>
              <SetPassword />
            </ProtectedRoute>
          }
        />
        <Route
          path="/app"
          element={
            <ProtectedRoute>
              <Dashboard />
            </ProtectedRoute>
          }
        />
        <Route
          path="/app/questoes"
          element={
            <ProtectedRoute>
              <QuestionBank />
            </ProtectedRoute>
          }
        />
        <Route
          path="/app/caderno-de-erros"
          element={
            <ProtectedRoute>
              <ErrorNotebookPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/app/revisao-espacada"
          element={
            <ProtectedRoute>
              <ReviewCenterPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/app/flashcards"
          element={
            <ProtectedRoute>
              <FlashcardsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/app/perfil"
          element={
            <ProtectedRoute>
              <Profile />
            </ProtectedRoute>
          }
        />
        <Route
          path="/app/cronograma"
          element={
            <ProtectedRoute>
              <StudySchedulePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/app/dominio"
          element={
            <ProtectedRoute>
              <MasteryMap />
            </ProtectedRoute>
          }
        />
        <Route
          path="/app/plano"
          element={
            <ProtectedRoute>
              <Navigate to="/app/perfil#plano" replace />
            </ProtectedRoute>
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      </Suspense>
      {paying ? null : (
        <>
          <Suspense fallback={null}>
            <AiChatWidget />
            <FeedbackButton />
          </Suspense>
          <GlobalNotificationBell />
        </>
      )}
      <RoomPresenceBar />
      <ClassPresenceBar />
      </PreferencesProvider>
    </AuthProvider>
  );
}

/** /app/recuperacao → /app/nivelamento, mantendo o plano aberto (?plano=). */
function LegacyLevelingRedirect() {
  const { search } = useLocation();
  return <Navigate to={`/app/nivelamento${search}`} replace />;
}

export default App;
