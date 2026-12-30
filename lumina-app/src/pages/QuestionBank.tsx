import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  AlertCircle,
  ArrowLeft,
  Camera,
  Bookmark,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Database,
  Loader2,
  LogOut,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { Logo } from "@/components/Logo";
import { QuestionResolution } from "@/components/QuestionResolution";
import { AdaptQuestionDialog } from "@/components/question/AdaptQuestionDialog";
import { QuestionStem } from "@/components/question/QuestionStem";
import { QuestionProvenance } from "@/components/question/QuestionProvenance";
import { QuestionSolutions } from "@/components/question/QuestionSolutions";
import { canAdaptQuestions } from "@/lib/adapt-question";
import { canAccessPath } from "@/lib/navigation";
import { TYPE_LABEL, type QuestionType } from "@/lib/question-formats";
import type { BankBoard } from "@/lib/exam-bank";
import { EnemSkillBadge, EnemSkillField, useEnemMatrix } from "@/components/EnemSkill";
import { skillFromMatrix } from "@/lib/enem-skills";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useAuth } from "@/contexts/AuthContext";
import { trackBankExams } from "@/lib/study-tracks";
import { useExamCoverage } from "@/hooks/useExamCoverage";
import { teacherSubjectsOf } from "@/lib/teacher-subjects";
import { MultiSelect } from "@/components/ui/MultiSelect";
import {
  apiCreateQuestion,
  apiDeleteQuestion,
  apiGetQuestion,
  apiGetSimilarQuestions,
  apiImportQuestionFile,
  apiGetSubjectTopics,
  apiListExams,
  apiListQuestions,
  apiExamBankCatalog,
  apiListSubjects,
  apiSetQuestionReview,
  apiUpdateQuestion,
  ApiError,
  type Exam,
  type PaginatedQuestions,
  type Question,
  type QuestionAlternativePayload,
  type QuestionDifficulty,
  type QuestionFilters,
  type QuestionPayload,
  type QuestionImportReport,
  type QuestionSort,
  type Subject,
  type Topic,
} from "@/lib/api";
import { getAccessToken } from "@/lib/auth";
import { CLASSE_DIFICULDADE, origemDaQuestao, positionLetter, ROTULO_DIFICULDADE } from "@/lib/question-labels";

function filterSelectClass() {
  return "h-12 w-full rounded-xl border border-surface-line bg-white px-4 text-sm text-graphite outline-none transition-colors placeholder:text-graphite-400 focus:border-primary-600 focus:ring-2 focus:ring-primary/30";
}

const SORT_LABEL: Record<QuestionSort, string> = { newest: "Mais recentes", oldest: "Mais antigas", year_desc: "Ano (mais novo)", year_asc: "Ano (mais antigo)" };
const PAGE_SIZE_OPTIONS = [10, 20, 50];

/** Rascunho dos filtros do banco (só vira filtro em "Aplicar"). */
interface BankDraft {
  search: string;
  examNumber: string;
  subjectIds: string[];
  topicId: string;
  difficulties: string[];
  examNames: string[];
  years: string[];
  types: string[];
  boardIds: string[];
}

const EMPTY_DRAFT: BankDraft = { search: "", examNumber: "", subjectIds: [], topicId: "", difficulties: [], examNames: [], years: [], types: [], boardIds: [] };

function uniqueNames(items: { name: string }[]): string[] {
  return [...new Set(items.map((item) => item.name))].sort((a, b) => a.localeCompare(b, "pt-BR"));
}

/** Catálogo de classificação: matérias, tópicos e exames do banco. As opções
 * são carregadas uma vez e os tópicos são buscados sob demanda por matéria. */
function useQuestionCatalog() {
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [exams, setExams] = useState<Exam[]>([]);
  const [topics, setTopics] = useState<Record<string, Topic[]>>({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = getAccessToken();
    if (!token) return;
    let active = true;
    Promise.all([apiListSubjects(token), apiListExams(token)])
      .then(([subjectList, examList]) => {
        if (!active) return;
        setSubjects(subjectList);
        setExams(examList.items);
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  function loadTopics(subjectId: string) {
    if (!subjectId || topics[subjectId]) return;
    const token = getAccessToken();
    if (!token) return;
    apiGetSubjectTopics(token, subjectId)
      .then((data) => setTopics((current) => ({ ...current, [subjectId]: data.topics })))
      .catch(() => undefined);
  }

  const examNames = useMemo(() => uniqueNames(exams), [exams]);

  const yearsForExam = useCallback(
    (name: string): number[] => {
      if (!name) return [];
      return [
        ...new Set(
          exams
            .filter((exam) => exam.name === name)
            .map((exam) => exam.year)
            .filter((year): year is number => year !== null)
        ),
      ].sort((a, b) => b - a);
    },
    [exams]
  );

  const examIdFor = useCallback(
    (name: string, year: number | null): string | undefined => {
      if (!name || year === null) return undefined;
      return exams.find((exam) => exam.name === name && exam.year === year)?.id;
    },
    [exams]
  );

  return { subjects, exams, topics, loading, loadTopics, examNames, yearsForExam, examIdFor };
}

interface QuestionFormProps {
  /** Matérias do professor (vazio para quem não é professor). */
  teacherSubjects?: string[];
  initial: Question | null;
  onSaved: (question: Question) => void;
  onCancel: () => void;
}

function QuestionForm({ initial, onSaved, onCancel, teacherSubjects = [] }: QuestionFormProps) {
  const catalog = useQuestionCatalog();
  // Professor escolhe entre as próprias matérias (a da questão, ao editar).
  const [teacherChoice, setTeacherChoice] = useState(() => (initial?.subject && teacherSubjects.includes(initial.subject) ? initial.subject : teacherSubjects[0] ?? ""));
  const teacherSubject = teacherSubjects.length ? teacherChoice : null;
  const emptyAlternatives = (): QuestionAlternativePayload[] => [
    { text: "", isCorrect: false },
    { text: "", isCorrect: false },
    { text: "", isCorrect: false },
    { text: "", isCorrect: false },
  ];

  const [subjectId, setSubjectId] = useState(initial?.subjectId ?? "");
  const [teacherTopic, setTeacherTopic] = useState(initial?.topic ?? "");
  const [topicId, setTopicId] = useState(initial?.topicId ?? "");
  const [difficulty, setDifficulty] = useState<QuestionDifficulty>(
    initial?.difficulty ?? "MEDIA"
  );
  const [examName, setExamName] = useState(initial?.exam ?? "");
  const [year, setYear] = useState(initial?.year?.toString() ?? "");
  const [examNumber, setExamNumber] = useState(initial?.examNumber?.toString() ?? "");
  const [stem, setStem] = useState(initial?.stem ?? "");
  const [explanation, setExplanation] = useState(initial?.explanation ?? "");
  const [alternatives, setAlternatives] = useState<QuestionAlternativePayload[]>(
    initial?.alternatives
      ? initial.alternatives.map((a) => ({
          text: a.text,
          isCorrect: a.isCorrect ?? false,
          explanation: a.explanation ?? "",
        }))
      : emptyAlternatives()
  );
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const matrix = useEnemMatrix();
  const [enemSkill, setEnemSkill] = useState(initial?.enemSkill?.code ?? "");
  const [skillConfirmed, setSkillConfirmed] = useState(false);

  useEffect(() => {
    if (initial?.subjectId) catalog.loadTopics(initial.subjectId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const subjectName = catalog.subjects.find((s) => s.id === subjectId)?.name ?? "";
  const topicName = (catalog.topics[subjectId] ?? []).find((t) => t.id === topicId)?.name ?? "";
  const availableTopics = catalog.topics[subjectId] ?? [];
  const availableYears = catalog.yearsForExam(examName);

  function handleSubjectChange(id: string) {
    setSubjectId(id);
    setTopicId("");
    if (id) catalog.loadTopics(id);
  }

  function setCorrect(index: number) {
    setAlternatives((current) =>
      current.map((alternative, i) => ({ ...alternative, isCorrect: i === index }))
    );
  }

  function updateAlternative(index: number, text: string) {
    setAlternatives((current) =>
      current.map((alternative, i) => (i === index ? { ...alternative, text } : alternative))
    );
  }

  /** "Por que esta alternativa está errada" (opcional). É o texto que o aluno
   * só lê depois de responder — antes, entregaria o gabarito. */
  function updateAlternativeExplanation(index: number, explanation: string) {
    setAlternatives((current) =>
      current.map((alternative, i) =>
        i === index ? { ...alternative, explanation } : alternative
      )
    );
  }

  function removeAlternative(index: number) {
    setAlternatives((current) => current.filter((_, i) => i !== index));
  }

  function addAlternative() {
    setAlternatives((current) => [
      ...current,
      { text: "", isCorrect: current.length === 0 },
    ]);
  }

  function validate(): string | null {
    if (!teacherSubject && !subjectId) return "Selecione a matéria.";
    if (teacherSubject ? teacherTopic.trim().length < 2 : !topicId) return "Informe o conteúdo/tópico.";
    if (!teacherSubject && !examName) return "Selecione o exame/vestibular de origem.";
    if (!teacherSubject && !year) return "Selecione o ano do exame.";
    if (stem.trim().length < 5) return "O enunciado precisa de pelo menos 5 caracteres.";
    if (alternatives.length < 2) return "Uma questão precisa de pelo menos 2 alternativas.";
    if (alternatives.some((a) => !a.text.trim()))
      return "Todas as alternativas precisam de texto.";
    if (alternatives.filter((a) => a.isCorrect).length !== 1)
      return "Marque exatamente uma alternativa como correta.";
    if (year && (Number.isNaN(Number(year)) || Number(year) < 1970 || Number(year) > 2100))
      return "O ano deve ser válido (ex: 2023).";
    if (examNumber && (Number.isNaN(Number(examNumber)) || Number(examNumber) < 1))
      return "O número da questão deve ser maior ou igual a 1.";
    return null;
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const validationError = validate();
    if (validationError) {
      setError(validationError);
      return;
    }
    setError(null);
    setSaving(true);

    const payload: QuestionPayload = {
      subject: teacherSubject || subjectName,
      subjectId: teacherSubject ? undefined : subjectId,
      topic: teacherSubject ? teacherTopic.trim() : topicName,
      topicId: teacherSubject ? undefined : topicId,
      difficulty,
      exam: examName || undefined,
      examId: year ? catalog.examIdFor(examName, Number(year)) : undefined,
      year: year ? Number(year) : null,
      examNumber: examNumber ? Number(examNumber) : null,
      stem: stem.trim(),
      explanation: explanation.trim() || undefined,
      alternatives,
    };
    // Habilidade: só vai no PATCH quando mudou ou quando a sugestão da IA foi confirmada.
    const initialSkill = initial?.enemSkill?.code ?? "";
    if (initial && (enemSkill !== initialSkill || (skillConfirmed && initial.enemSkill && !initial.enemSkill.validated))) {
      payload.enemSkill = enemSkill || null;
    }

    const token = getAccessToken() ?? "";
    try {
      const saved = initial
        ? await apiUpdateQuestion(token, initial.id, payload)
        : await apiCreateQuestion(token, payload);
      onSaved(saved);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Não foi possível salvar a questão. Tente novamente."
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-5">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div>
          <label htmlFor="subject" className="mb-1.5 block text-sm font-medium text-graphite">
            Matéria
          </label>
          {teacherSubject ? (teacherSubjects.length > 1
            ? <select id="subject" value={teacherChoice} onChange={(e) => setTeacherChoice(e.target.value)} className={filterSelectClass()}>{teacherSubjects.map((s) => <option key={s} value={s}>{s}</option>)}</select>
            : <input id="subject" value={teacherSubject} disabled className={filterSelectClass()} />) : <select
            id="subject"
            value={subjectId}
            onChange={(e) => handleSubjectChange(e.target.value)}
            className={filterSelectClass()}
            required
          >
            <option value="">Selecione a matéria</option>
            {catalog.subjects.map((subject) => (
              <option key={subject.id} value={subject.id}>
                {subject.name}
              </option>
            ))}
          </select>}
        </div>
        <div>
          <label htmlFor="topic" className="mb-1.5 block text-sm font-medium text-graphite">
            Conteúdo / tópico
          </label>
          {teacherSubject ? <Input id="topic" value={teacherTopic} onChange={event => setTeacherTopic(event.target.value)} placeholder="Ex.: Interpretação de texto" required /> : <select
            id="topic"
            value={topicId}
            onChange={(e) => setTopicId(e.target.value)}
            className={filterSelectClass()}
            disabled={!subjectId}
            required
          >
            <option value="">
              {subjectId ? "Selecione o tópico" : "Escolha a matéria primeiro"}
            </option>
            {availableTopics.map((topic) => (
              <option key={topic.id} value={topic.id}>
                {topic.name}
              </option>
            ))}
          </select>}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div>
          <label htmlFor="difficulty" className="mb-1.5 block text-sm font-medium text-graphite">
            Dificuldade
          </label>
          <select
            id="difficulty"
            value={difficulty}
            onChange={(e) => setDifficulty(e.target.value as QuestionDifficulty)}
            className={filterSelectClass()}
          >
            <option value="FACIL">Fácil</option>
            <option value="MEDIA">Média</option>
            <option value="DIFICIL">Difícil</option>
          </select>
        </div>
        <div>
          <label htmlFor="exam" className="mb-1.5 block text-sm font-medium text-graphite">
            Exame / vestibular
          </label>
          <select
            id="exam"
            value={examName}
            onChange={(e) => {
              setExamName(e.target.value);
              setYear("");
            }}
            className={filterSelectClass()}
            required={!teacherSubject}
          >
            <option value="">Selecione o exame</option>
            {catalog.examNames.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label htmlFor="year" className="mb-1.5 block text-sm font-medium text-graphite">
              Ano
            </label>
            <select
              id="year"
              value={year}
              onChange={(e) => setYear(e.target.value)}
              className={filterSelectClass()}
              disabled={!examName}
              required
            >
              <option value="">
                {examName ? "Selecione o ano" : "Escolha o exame primeiro"}
              </option>
              {availableYears.map((yearOption) => (
                <option key={yearOption} value={yearOption}>
                  {yearOption}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="examNumber" className="mb-1.5 block text-sm font-medium text-graphite">
              Nº da questão
            </label>
            <Input
              id="examNumber"
              type="number"
              value={examNumber}
              onChange={(e) => setExamNumber(e.target.value)}
              placeholder="47"
            />
          </div>
        </div>
      </div>

      {initial ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <EnemSkillField
            matrix={matrix}
            subject={teacherSubject || subjectName || initial.subject}
            initial={initial.enemSkill}
            value={enemSkill}
            onChange={(code) => { setEnemSkill(code); setSkillConfirmed(false); }}
            confirmed={skillConfirmed}
            onConfirm={setSkillConfirmed}
          />
        </div>
      ) : null}

      <div>
        <label htmlFor="stem" className="mb-1.5 block text-sm font-medium text-graphite">
          Enunciado
        </label>
        <textarea
          id="stem"
          value={stem}
          onChange={(e) => setStem(e.target.value)}
          placeholder="Digite o enunciado da questão..."
          maxLength={4000}
          required
          rows={4}
          className="min-h-[120px] w-full rounded-xl border border-surface-line bg-white px-4 py-3 text-sm text-graphite outline-none transition-colors placeholder:text-graphite-400 focus:border-primary-600 focus:ring-2 focus:ring-primary/30"
        />
      </div>

      <div>
        <label htmlFor="explanation" className="mb-1.5 block text-sm font-medium text-graphite">
          Gabarito comentado <span className="font-normal text-graphite-400">(opcional)</span>
        </label>
        <textarea
          id="explanation"
          value={explanation}
          onChange={(e) => setExplanation(e.target.value)}
          placeholder="Explique a resposta correta para quem estuda..."
          maxLength={4000}
          rows={3}
          className="min-h-[96px] w-full rounded-xl border border-surface-line bg-white px-4 py-3 text-sm text-graphite outline-none transition-colors placeholder:text-graphite-400 focus:border-primary-600 focus:ring-2 focus:ring-primary/30"
        />
      </div>

      <div>
        <div className="mb-2 flex items-center justify-between">
          <span className="text-sm font-medium text-graphite">Alternativas</span>
          {alternatives.length < 6 && (
            <button
              type="button"
              onClick={addAlternative}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-primary-700 transition-colors hover:text-graphite"
            >
              <Plus className="h-4 w-4" />
              Adicionar alternativa
            </button>
          )}
        </div>
        <div className="flex flex-col gap-2.5">
          {alternatives.map((alternative, index) => (
            <div key={index} className="flex items-start gap-3 rounded-xl border border-surface-line bg-white p-3">
              <button
                type="button"
                onClick={() => setCorrect(index)}
                title="Marcar como correta"
                className={`mt-3 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 transition-colors ${
                  alternative.isCorrect
                    ? "border-success bg-success text-white"
                    : "border-surface-line text-transparent hover:border-graphite/40"
                }`}
              >
                <CheckCircle2 className="h-4 w-4" />
              </button>
              <span className="mt-3.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-graphite/5 text-xs font-semibold text-graphite-500">
                {positionLetter(index + 1)}
              </span>
              <div className="flex flex-1 flex-col gap-2">
                <Input
                  value={alternative.text}
                  onChange={(e) => updateAlternative(index, e.target.value)}
                  placeholder={`Texto da alternativa ${positionLetter(index + 1)}`}
                  maxLength={1000}
                />
                <Input
                  value={alternative.explanation ?? ""}
                  onChange={(e) => updateAlternativeExplanation(index, e.target.value)}
                  placeholder={
                    alternative.isCorrect
                      ? "Por que esta é a correta (opcional)"
                      : "Por que esta está errada (opcional)"
                  }
                  maxLength={2000}
                  className="text-xs"
                />
              </div>
              {alternatives.length > 2 && (
                <button
                  type="button"
                  onClick={() => removeAlternative(index)}
                  className="mt-3 text-graphite-400 transition-colors hover:text-alert"
                  title="Remover alternativa"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-alert/20 bg-alert/5 p-3 text-sm text-alert">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <Button type="button" variant="outline" onClick={onCancel} disabled={saving}>
          Cancelar
        </Button>
        <Button type="submit" disabled={saving}>
          {saving ? "Salvando..." : initial ? "Salvar alterações" : "Criar questão"}
        </Button>
      </div>
    </form>
  );
}

interface QuestionCardProps {
  question: Question;
  onEdit: (question: Question) => void;
  onDelete: (question: Question) => void;
  showSimilar?: boolean;
  /** Só para professores: abre a adaptação desta questão. */
  onAdapt?: (question: Question) => void;
}

function QuestionCard({ question, onEdit, onDelete, showSimilar = true, onAdapt }: QuestionCardProps) {
  const [similarItems, setSimilarItems] = useState<Question[] | null>(null);
  const [similarLoading, setSimilarLoading] = useState(false);
  const [similarError, setSimilarError] = useState<string | null>(null);
  const [markedForReview, setMarkedForReview] = useState(question.progress?.markedForReview ?? false);
  const [togglingReview, setTogglingReview] = useState(false);

  const origin = origemDaQuestao(question);

  async function loadSimilar() {
    if (similarItems !== null || similarLoading) return;
    setSimilarLoading(true);
    setSimilarError(null);
    const token = getAccessToken() ?? "";
    try {
      const data = await apiGetSimilarQuestions(token, question.id, 5);
      setSimilarItems(data.items);
    } catch (err) {
      setSimilarError(
        err instanceof ApiError
          ? err.message
          : "Não foi possível carregar questões semelhantes."
      );
    } finally {
      setSimilarLoading(false);
    }
  }

  /** Marca/desmarca a questão para revisar. O estado otimista é revertido se a
   * chamada falhar, para o botão nunca mentir sobre o que está salvo. */
  async function toggleReview() {
    const next = !markedForReview;
    setMarkedForReview(next);
    setTogglingReview(true);
    const token = getAccessToken() ?? "";
    try {
      const data = await apiSetQuestionReview(token, question.id, next);
      setMarkedForReview(data.markedForReview);
    } catch {
      setMarkedForReview(!next);
    } finally {
      setTogglingReview(false);
    }
  }

  return (
    <Card className="bg-white" data-question-id={question.id}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-graphite/5 px-3 py-1 text-xs font-semibold text-graphite">
            {question.subject}
          </span>
          <span className="rounded-full bg-graphite/5 px-3 py-1 text-xs font-medium text-graphite-500">
            {question.topic}
          </span>
          <span
            className={`rounded-full border px-3 py-1 text-xs font-semibold ${CLASSE_DIFICULDADE[question.difficulty]}`}
          >
            {ROTULO_DIFICULDADE[question.difficulty]}
          </span>
          {origin && !question.provenance && (
            <span className="rounded-full bg-graphite/5 px-3 py-1 text-xs font-medium text-graphite-500">
              {origin}
            </span>
          )}
          {question.enemSkill ? <EnemSkillBadge skill={question.enemSkill} /> : null}
          {question.stats && question.stats.attempts > 0 && (
            <span
              className={`rounded-full border px-3 py-1 text-xs font-semibold ${
                question.stats.accuracyPercent >= 60
                  ? "border-success/25 bg-success/10 text-success"
                  : question.stats.accuracyPercent >= 40
                    ? "border-primary/30 bg-primary/10 text-primary-700"
                    : "border-alert/25 bg-alert/10 text-alert"
              }`}
              title="Estatísticas de acerto no banco"
            >
              {question.stats.attempts} {question.stats.attempts === 1 ? "resposta" : "respostas"} ·{" "}
              {question.stats.accuracyPercent}% de acerto
            </span>
          )}
          <button
            type="button"
            onClick={toggleReview}
            disabled={togglingReview}
            aria-pressed={markedForReview}
            title={
              markedForReview ? "Remover da lista de revisão" : "Marcar para revisar depois"
            }
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-colors disabled:opacity-50 ${
              markedForReview
                ? "border-primary/30 bg-primary/10 text-primary-700"
                : "border-surface-line bg-white text-graphite-500 hover:text-graphite"
            }`}
          >
            <Bookmark className={`h-3.5 w-3.5 ${markedForReview ? "fill-current" : ""}`} />
            {markedForReview ? "Para revisar" : "Revisar depois"}
          </button>
        </div>
        {question.canManage && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onEdit(question)}
              title="Editar questão"
              className="flex h-9 w-9 items-center justify-center rounded-full text-graphite-400 transition-colors hover:bg-graphite/5 hover:text-graphite"
            >
              <Pencil className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => onDelete(question)}
              title="Excluir questão"
              className="flex h-9 w-9 items-center justify-center rounded-full text-graphite-400 transition-colors hover:bg-alert/10 hover:text-alert"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>

      <QuestionProvenance question={question} />
      <QuestionStem className="mt-4" questionId={question.id} stem={question.stem} assets={question.assets} alternatives={question.alternatives} />

      {question.type === "COMPOSITE" ? (
        <ol className="mt-5 flex flex-col gap-5">
          {(question.parts ?? []).map((part) => (
            <li key={part.id} className="rounded-2xl border border-surface-line p-4">
              <p className="text-xs font-bold uppercase tracking-wide text-graphite-500">Item {part.partLabel}</p>
              <QuestionStem className="mt-2" questionId={part.id} stem={part.stem} assets={part.assets} />
              <QuestionResolution
                questionId={part.id}
                alternatives={part.alternatives}
                explanation={part.explanation}
                type={part.type}
                format={part.format}
                allowSimilarQuestion={false}
              />
            </li>
          ))}
        </ol>
      ) : question.type === "ESSAY" ? (
        <div className="mt-5 rounded-xl border border-primary/20 bg-primary/5 p-3 text-sm">
          <p className="font-semibold">Proposta de redação{question.format?.theme ? `: ${question.format.theme}` : ""}</p>
          {question.format?.instructions ? <p className="mt-1 whitespace-pre-line text-graphite-600">{question.format.instructions}</p> : null}
          <a href="/app/redacoes" className="mt-2 inline-block font-semibold text-primary-700 underline">Escrever na correção de redação</a>
        </div>
      ) : (
        <QuestionResolution
          questionId={question.id}
          alternatives={question.alternatives}
          explanation={question.explanation}
          type={question.type}
          format={question.format}
          allowSimilarQuestion={question.sourceType !== "GENERATED" && (!question.type || question.type === "MULTIPLE_CHOICE")}
        />
      )}

      {onAdapt && (!question.type || question.type === "MULTIPLE_CHOICE") && (
        <Button variant="outline" size="sm" className="mt-4" onClick={() => onAdapt(question)}>
          <Sparkles className="h-4 w-4" />
          Adaptar para meus alunos
        </Button>
      )}

      <div className="mt-4">
        <QuestionSolutions questionId={question.id} />
      </div>

      {showSimilar && (
        <div className="mt-5 border-t border-surface-line pt-4">
          {similarItems === null && !similarLoading && !similarError && (
            <button
              type="button"
              onClick={loadSimilar}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-primary-700 transition-colors hover:text-graphite"
            >
              <Sparkles className="h-4 w-4" />
              Ver questões semelhantes
            </button>
          )}
          {similarLoading && (
            <span className="inline-flex items-center gap-2 text-sm text-graphite-500">
              <Loader2 className="h-4 w-4 animate-spin" />
              Buscando questões semelhantes...
            </span>
          )}
          {similarError && !similarItems && (
            <p className="flex items-start gap-2 text-sm text-alert">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{similarError}</span>
            </p>
          )}
          {similarItems !== null && (
            <div className="flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold text-graphite">
                  Questões semelhantes ({similarItems.length})
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSimilarItems(null);
                    setSimilarError(null);
                  }}
                  className="text-xs font-medium text-graphite-400 transition-colors hover:text-graphite"
                >
                  Fechar
                </button>
              </div>
              {similarItems.length === 0 && (
                <p className="text-sm text-graphite-400">
                  Nenhuma questão muito parecida por aqui — ajuste os filtros para explorar o banco.
                </p>
              )}
              {similarItems.map((item) => (
                <QuestionCard
                  key={item.id}
                  question={item}
                  onEdit={onEdit}
                  onDelete={onDelete}
                  showSimilar={false}
                  onAdapt={onAdapt}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </Card>
  );
}

export function QuestionBank() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const catalog = useQuestionCatalog();

  // O cronograma abre esta tela já num tópico (?subjectId=…&topicId=…):
  // os filtros nascem com ele, em vez de o aluno ter de procurar de novo.
  const [searchParams] = useSearchParams();
  const linkedSubjectId = searchParams.get("subjectId") ?? "";
  const linkedTopicId = searchParams.get("topicId") ?? "";
  // "O que mais cai" abre o assunto só na prova escolhida (&exam=ENEM).
  const linkedExam = searchParams.get("exam")?.trim() ?? "";
  // Vindo de uma prova anterior (?questionId=…): a questão abre no topo.
  const linkedQuestionId = searchParams.get("questionId") ?? "";
  const [linkedQuestion, setLinkedQuestion] = useState<Question | null>(null);
  useEffect(() => {
    if (!linkedQuestionId) return;
    let active = true;
    apiGetQuestion(getAccessToken() ?? "", linkedQuestionId)
      .then((question) => { if (active) setLinkedQuestion(question); })
      .catch(() => undefined);
    return () => { active = false; };
  }, [linkedQuestionId]);
  // O mapa por habilidade abre o banco já numa habilidade (?enemSkill=MT-H17).
  const [skillFilter, setSkillFilter] = useState(() => {
    const code = searchParams.get("enemSkill") ?? "";
    return /^(LC|CH|CN|MT)-H([1-9]|[12][0-9]|30)$/.test(code) ? code : "";
  });
  const bankMatrix = useEnemMatrix();
  const skillInfo = skillFromMatrix(bankMatrix, skillFilter);
  // Provas com questões publicadas: alimentam o filtro de exame e a abertura
  // nas trilhas. Uma prova importada aparece aqui sem mudar código.
  const { coverage, loaded: coverageLoaded } = useExamCoverage();
  const fromLink = Boolean(linkedSubjectId || linkedTopicId || linkedQuestionId || searchParams.get("enemSkill"));
  const [filters, setFilters] = useState<QuestionFilters>({
    page: 1,
    limit: 10,
    sort: "newest",
    subjectId: linkedSubjectId || undefined,
    topicId: linkedTopicId || undefined,
  });
  // Matéria, exame, ano, dificuldade, formato e banca aceitam várias opções;
  // o tópico só aparece com uma matéria escolhida.
  const [draft, setDraft] = useState<BankDraft>({
    ...EMPTY_DRAFT,
    subjectIds: linkedSubjectId ? [linkedSubjectId] : [],
    topicId: linkedTopicId,
  });
  // Sem filtro vindo de link, o banco abre nas provas das trilhas do aluno que já têm questões.
  const [trackApplied, setTrackApplied] = useState(false);
  useEffect(() => {
    if (!coverageLoaded || trackApplied) return;
    setTrackApplied(true);
    const exams = linkedExam ? [linkedExam] : fromLink ? [] : trackBankExams(user?.studyTracks, coverage);
    if (!exams.length) return;
    setFilters((f) => ({ ...f, exams }));
    setDraft((d) => ({ ...d, examNames: exams }));
  }, [coverageLoaded, trackApplied, linkedExam, fromLink, user?.studyTracks, coverage]);
  // Filtro de exame: só provas com questões publicadas (com a quantidade).
  // Sem os dados, cai no catálogo inteiro.
  const examFilterOptions = coverage
    ? coverage.map((c) => ({ value: c.exam, label: `${c.exam} (${c.questions})` }))
    : catalog.examNames.map((name) => ({ value: name, label: name }));
  const yearsFor = (name: string): number[] => coverage?.find((c) => c.exam === name)?.years ?? catalog.yearsForExam(name);
  // Bancas do Banco Multibancas para o filtro (ENEM, FUVEST, UERJ…).
  const [boards, setBoards] = useState<BankBoard[]>([]);
  useEffect(() => {
    apiExamBankCatalog(getAccessToken() ?? "").then(setBoards).catch(() => setBoards([]));
  }, []);
  const [sort, setSort] = useState<QuestionSort>("newest");
  const [limit, setLimit] = useState(10);
  const [data, setData] = useState<PaginatedQuestions | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const canAdapt = canAdaptQuestions(user?.accountType);
  const [adapting, setAdapting] = useState<Question | null>(null);
  const [adaptedSaved, setAdaptedSaved] = useState(false);
  const [view, setView] = useState<"list" | "form">("list");
  const [editing, setEditing] = useState<Question | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importReport, setImportReport] = useState<QuestionImportReport | null>(null);
  const [importError, setImportError] = useState<string | null>(null);

  // Vindo do cronograma já num tópico: a lista de tópicos da matéria precisa
  // estar carregada para o filtro aparecer preenchido, não em branco.
  const { loadTopics } = catalog;
  useEffect(() => {
    if (linkedSubjectId) loadTopics(linkedSubjectId);
    // `loadTopics` muda a cada render; só a matéria do link importa aqui.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linkedSubjectId]);

  useEffect(() => {
    const token = getAccessToken();
    // Espera saber as provas das trilhas, para não buscar duas vezes.
    if (!token || !trackApplied) return;
    setLoading(true);
    setError(null);
    apiListQuestions(token, { ...filters, enemSkill: skillFilter || undefined })
      .then(setData)
      .catch((err) =>
        setError(
          err instanceof ApiError
            ? err.message
            : "Não foi possível carregar as questões. Tente novamente."
        )
      )
      .finally(() => setLoading(false));
  }, [filters, skillFilter, trackApplied]);

  function handleSubjectsChange(ids: string[]) {
    setDraft((d) => ({ ...d, subjectIds: ids, topicId: ids.length === 1 && ids[0] === d.subjectIds[0] && d.subjectIds.length === 1 ? d.topicId : "" }));
    if (ids.length === 1) catalog.loadTopics(ids[0]);
  }

  function handleExamsChange(names: string[]) {
    // Ano que não existe em nenhum dos exames escolhidos sai do filtro.
    const allowed = new Set(names.flatMap((name) => yearsFor(name).map(String)));
    setDraft((d) => ({ ...d, examNames: names, years: d.years.filter((y) => allowed.has(y)) }));
  }

  function applyFilters(e: FormEvent) {
    e.preventDefault();
    setFilters({
      page: 1,
      limit,
      sort,
      subjectIds: draft.subjectIds.length ? draft.subjectIds : undefined,
      topicId: draft.subjectIds.length === 1 && draft.topicId ? draft.topicId : undefined,
      difficulties: draft.difficulties.length ? (draft.difficulties as QuestionDifficulty[]) : undefined,
      search: draft.search.trim() || undefined,
      examNumber: draft.examNumber ? Number(draft.examNumber) : undefined,
      exams: draft.examNames.length ? draft.examNames : undefined,
      years: draft.years.length ? draft.years.map(Number) : undefined,
      types: draft.types.length ? (draft.types as QuestionType[]) : undefined,
      boardIds: draft.boardIds.length ? draft.boardIds : undefined,
      adapted: filters.adapted,
    });
  }

  function clearFilters() {
    setDraft(EMPTY_DRAFT);
    setSort("newest");
    setLimit(10);
    setFilters({ page: 1, limit: 10, sort: "newest" });
  }

  /** Liga ou desliga "minhas adaptações". Os filtros da busca saem, para nenhuma ficar escondida. */
  function showAdapted(on: boolean) {
    setDraft(EMPTY_DRAFT);
    setSkillFilter("");
    setAdaptedSaved(false);
    setFilters({ page: 1, limit, sort, adapted: on || undefined });
  }

  function changeSort(value: QuestionSort) {
    setSort(value);
    setFilters((f) => ({ ...f, sort: value, page: 1 }));
  }

  function changeLimit(value: number) {
    setLimit(value);
    setFilters((f) => ({ ...f, limit: value, page: 1 }));
  }

  function startCreate() {
    setEditing(null);
    setView("form");
  }

  async function startEdit(question: Question) {
    const token = getAccessToken() ?? "";
    try {
      const detail = await apiGetQuestion(token, question.id, true);
      setEditing(detail);
      setView("form");
    } catch {
      setError("Não foi possível carregar a questão para edição.");
    }
  }

  async function handleDelete(question: Question) {
    if (!window.confirm("Excluir esta questão? Essa ação não pode ser desfeita.")) return;
    const token = getAccessToken() ?? "";
    try {
      await apiDeleteQuestion(token, question.id);
      setFilters((current) => ({ ...current }));
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Não foi possível excluir a questão."
      );
    }
  }

  function handleSaved() {
    setView("list");
    setEditing(null);
    setFilters((current) => ({ ...current }));
  }

  async function handleImportFile(file: File) {
    if (!/\.(json|csv)$/i.test(file.name)) {
      setImportError('Selecione um arquivo JSON ou CSV.');
      return;
    }
    setImporting(true);
    setImportError(null);
    setImportReport(null);
    try {
      const token = getAccessToken() ?? '';
      const report = await apiImportQuestionFile(token, file.name, await file.text(), 'BANK');
      setImportReport(report);
      setFilters((current) => ({ ...current, page: 1 }));
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Não foi possível importar o arquivo.');
    } finally {
      setImporting(false);
    }
  }

  return (
    <div className="min-h-screen bg-surface-card">
      <header className="border-b border-surface-line bg-white">
        <div className="container-lumina flex h-[72px] items-center justify-between">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => navigate("/app")}
              className="flex h-9 w-9 items-center justify-center rounded-full text-graphite-500 transition-colors hover:bg-graphite/5 hover:text-graphite"
              title="Voltar ao início"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
            <Logo />
          </div>
          <div className="flex items-center gap-4 pr-11">
            <span className="hidden text-sm text-graphite-500 sm:inline">
              Olá, <span className="font-semibold text-graphite">{user?.firstName || user?.email}</span>
            </span>
            <Button variant="outline" size="sm" onClick={logout}>
              <LogOut className="h-4 w-4" />
              Sair
            </Button>
          </div>
        </div>
      </header>

      <main className="container-lumina py-10">
        {view === "form" ? (
          <>
            <div className="mb-8 flex items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl font-semibold tracking-tight text-graphite">
                  {editing ? "Editar questão" : "Nova questão"}
                </h1>
                <p className="mt-1 text-sm text-graphite-500">
                  Preencha os dados da questão e marque a alternativa correta.
                </p>
              </div>
            </div>
            <Card className="bg-white">
              <QuestionForm
                teacherSubjects={teacherSubjectsOf(user)}
                initial={editing}
                onSaved={handleSaved}
                onCancel={() => {
                  setView("list");
                  setEditing(null);
                }}
              />
            </Card>
          </>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl font-semibold tracking-tight text-graphite">
                  Banco de questões
                </h1>
                <p className="mt-1 text-sm text-graphite-500">
                  {filters.adapted
                    ? "Só as questões que você adaptou."
                    : "Questões de vestibulares como ENEM, UECE e FUVEST, com filtros por matéria, conteúdo, dificuldade e origem."}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {canAdapt ? (
                  <Button variant="outline" aria-pressed={Boolean(filters.adapted)} onClick={() => showAdapted(!filters.adapted)}>
                    <Sparkles className="h-4 w-4" />
                    {filters.adapted ? "Ver o banco todo" : "Minhas adaptações"}
                  </Button>
                ) : null}
                {canAccessPath("/app/capturar-questao", user?.accountType) ? (
                  <Button variant="outline" onClick={() => navigate("/app/capturar-questao")}>
                    <Camera className="h-4 w-4" />
                    Capturar questão
                  </Button>
                ) : null}
              {(data?.canManageBank || teacherSubjectsOf(user).length > 0) && (
                <>
                  {data?.canManageBank ? <Button variant="outline" onClick={() => { setImportOpen(true); setImportError(null); setImportReport(null); }}>
                    <Upload className="h-4 w-4" />
                    Importar arquivo
                  </Button> : null}
                  <Button onClick={startCreate}>
                    <Plus className="h-4 w-4" />
                    Nova questão
                  </Button>
                </>
              )}
              </div>
            </div>

            {importOpen && data?.canManageBank && (
              <Card className="mt-6 bg-white">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h2 className="font-semibold text-graphite">Importar questões em lote</h2>
                    <p className="mt-1 text-sm text-graphite-500">
                      Envie JSON ou CSV. O sistema valida o gabarito e ignora duplicatas automaticamente.
                    </p>
                  </div>
                  <button type="button" onClick={() => setImportOpen(false)} aria-label="Fechar importação">
                    <X className="h-5 w-5 text-graphite-400" />
                  </button>
                </div>
                <label className="mt-5 flex min-h-32 cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-surface-line bg-surface-card px-6 text-center transition hover:border-primary/50">
                  <Upload className="h-7 w-7 text-primary" />
                  <span className="mt-2 text-sm font-medium text-graphite">
                    {importing ? 'Importando e validando...' : 'Clique para selecionar o arquivo'}
                  </span>
                  <span className="mt-1 text-xs text-graphite-400">Formatos aceitos: .json e .csv</span>
                  <input
                    type="file"
                    accept=".json,.csv,application/json,text/csv"
                    className="sr-only"
                    disabled={importing}
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      if (file) void handleImportFile(file);
                      event.currentTarget.value = '';
                    }}
                  />
                </label>
                {importError && <p className="mt-4 text-sm text-alert">{importError}</p>}
                {importReport && (
                  <div className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-5">
                    {[
                      ['Total', importReport.total],
                      ['Importadas', importReport.imported],
                      ['Duplicadas', importReport.duplicates],
                      ['Inválidas', importReport.invalid],
                      ['Erros', importReport.errors],
                    ].map(([label, value]) => (
                      <div key={label} className="rounded-lg bg-surface-card p-3">
                        <p className="text-xs text-graphite-400">{label}</p>
                        <p className="mt-1 text-lg font-semibold text-graphite">{value}</p>
                      </div>
                    ))}
                  </div>
                )}
                {importReport && importReport.details.length > 0 && (
                  <div className="mt-4 max-h-40 overflow-auto rounded-lg border border-surface-line p-3 text-xs text-graphite-500">
                    {importReport.details.map((detail) => (
                      <p key={`${detail.index}-${detail.type}`} className="py-1">
                        Linha {detail.index + 1}: {detail.message}
                      </p>
                    ))}
                  </div>
                )}
              </Card>
            )}

            {adaptedSaved && (
              <div role="status" className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-success/25 bg-success/10 p-4 text-sm">
                <span>Questão adaptada salva. Você pode usá-la nas suas provas e listas.</span>
                <button type="button" onClick={() => showAdapted(true)} className="font-semibold underline">Ver minhas adaptações</button>
              </div>
            )}

            <Card className="mt-8 bg-white">
              <form onSubmit={applyFilters} className="grid grid-cols-1 gap-4 md:grid-cols-5">
                <label className="md:col-span-3 text-sm">Texto da questão<input value={draft.search} maxLength={120} onChange={event => setDraft(d => ({ ...d, search: event.target.value }))} placeholder="Buscar no enunciado" className="mt-1 w-full rounded-xl border border-surface-line p-3" /></label>
                <label className="md:col-span-2 text-sm">Número na prova<input type="number" min={1} max={9999} value={draft.examNumber} onChange={event => setDraft(d => ({ ...d, examNumber: event.target.value }))} placeholder="Ex.: 47" className="mt-1 w-full rounded-xl border border-surface-line p-3" /></label>
                <MultiSelect
                  label="Matéria"
                  value={draft.subjectIds}
                  onChange={handleSubjectsChange}
                  options={catalog.subjects.map((subject) => ({ value: subject.id, label: subject.name }))}
                />
                <select
                  value={draft.topicId}
                  onChange={(e) => setDraft((d) => ({ ...d, topicId: e.target.value }))}
                  className={filterSelectClass()}
                  aria-label="Conteúdo / tópico"
                  disabled={draft.subjectIds.length !== 1}
                >
                  <option value="">
                    {draft.subjectIds.length === 1 ? "Conteúdo / tópico" : draft.subjectIds.length > 1 ? "Tópico: escolha uma matéria só" : "Escolha a matéria"}
                  </option>
                  {(draft.subjectIds.length === 1 ? catalog.topics[draft.subjectIds[0]] ?? [] : []).map((topic) => (
                    <option key={topic.id} value={topic.id}>
                      {topic.name}
                    </option>
                  ))}
                </select>
                <MultiSelect
                  label="Exame / vestibular"
                  value={draft.examNames}
                  onChange={handleExamsChange}
                  options={examFilterOptions}
                />
                <MultiSelect
                  label="Ano"
                  value={draft.years}
                  onChange={(years) => setDraft((d) => ({ ...d, years }))}
                  disabled={!draft.examNames.length}
                  disabledLabel="Ano: escolha o exame"
                  options={[...new Set(draft.examNames.flatMap((name) => yearsFor(name)))].sort((a, b) => b - a).map((y) => ({ value: String(y), label: String(y) }))}
                />
                <MultiSelect
                  label="Dificuldade"
                  value={draft.difficulties}
                  onChange={(difficulties) => setDraft((d) => ({ ...d, difficulties }))}
                  options={[{ value: "FACIL", label: "Fácil" }, { value: "MEDIA", label: "Média" }, { value: "DIFICIL", label: "Difícil" }]}
                />
                <MultiSelect
                  label="Formato"
                  value={draft.types}
                  onChange={(types) => setDraft((d) => ({ ...d, types }))}
                  options={(Object.keys(TYPE_LABEL) as QuestionType[]).filter((t) => t !== "ESSAY").map((t) => ({ value: t, label: TYPE_LABEL[t] }))}
                />
                {boards.length > 0 && (
                  <MultiSelect
                    label="Banca"
                    value={draft.boardIds}
                    onChange={(boardIds) => setDraft((d) => ({ ...d, boardIds }))}
                    options={boards.map((b) => ({ value: b.id, label: b.shortName }))}
                  />
                )}
                <div className="flex items-center gap-2 md:col-span-5">
                  <Button type="submit" size="sm">
                    <Search className="h-4 w-4" />
                    Aplicar filtros
                  </Button>
                  <Button type="button" variant="ghost" size="sm" onClick={clearFilters}>
                    <X className="h-4 w-4" />
                    Limpar
                  </Button>
                </div>
              </form>
            </Card>

            <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-graphite-500">
                {data ? `${data.total} ${data.total === 1 ? "questão encontrada" : "questões encontradas"}` : ""}
              </p>
              <div className="flex items-center gap-3 text-sm text-graphite-500">
                <label className="flex items-center gap-2">
                  Ordenar por
                  <select value={sort} onChange={(e) => changeSort(e.target.value as QuestionSort)} className="rounded-lg border border-surface-line p-2">
                    {(Object.keys(SORT_LABEL) as QuestionSort[]).map((s) => (
                      <option key={s} value={s}>{SORT_LABEL[s]}</option>
                    ))}
                  </select>
                </label>
                <label className="flex items-center gap-2">
                  Por página
                  <select value={limit} onChange={(e) => changeLimit(parseInt(e.target.value, 10))} className="rounded-lg border border-surface-line p-2">
                    {PAGE_SIZE_OPTIONS.map((n) => (
                      <option key={n} value={n}>{n}</option>
                    ))}
                  </select>
                </label>
              </div>
            </div>

            {skillFilter ? (
              <div className="mt-6 flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-primary/30 bg-primary/5 p-4 text-sm">
                <div>
                  <p className="font-semibold text-graphite">Habilidade {skillFilter.replace("-", " ")}{skillInfo ? ` · ${skillInfo.areaName}` : ""}</p>
                  {skillInfo ? <p className="mt-1 text-graphite-500">{skillInfo.text}</p> : null}
                </div>
                <button type="button" onClick={() => setSkillFilter("")} className="rounded-full border border-surface-line bg-white px-3 py-1 text-xs font-semibold text-graphite-500 hover:text-graphite">
                  Tirar filtro de habilidade
                </button>
              </div>
            ) : null}
            {loading ? (
              <div className="mt-10 flex items-center justify-center gap-2 text-sm text-graphite-500">
                <Loader2 className="h-5 w-5 animate-spin" />
                Carregando questões...
              </div>
            ) : error && !data ? (
              <Card className="mt-6 bg-white">
                <div className="flex items-start gap-2 text-sm text-alert">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              </Card>
            ) : data && data.items.length === 0 ? (
              <Card className="mt-6 bg-white text-center">
                <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-graphite/5 text-graphite">
                  <Database className="h-6 w-6" />
                </span>
                <p className="mt-4 text-sm font-semibold text-graphite">Nenhuma questão encontrada</p>
                <p className="mx-auto mt-1 max-w-sm text-xs text-graphite-400">
                  {data?.canManageBank
                    ? "Ajuste os filtros ou crie a primeira questão do banco."
                    : filters.adapted
                      ? "Abra uma questão do banco e toque em Adaptar para meus alunos."
                      : "Ajuste os filtros para encontrar questões."}
                </p>
                {data?.canManageBank && (
                  <Button className="mt-5" size="sm" onClick={startCreate}>
                    <Plus className="h-4 w-4" />
                    Criar questão
                  </Button>
                )}
              </Card>
            ) : (
              <div className="mt-6 flex flex-col gap-5">
                {linkedQuestion ? (
                  <div className="rounded-3xl ring-2 ring-primary">
                    <p className="px-6 pt-4 text-xs font-semibold uppercase tracking-wider text-primary-700">Questão aberta a partir da prova</p>
                    <QuestionCard question={linkedQuestion} onEdit={startEdit} onDelete={handleDelete} showSimilar={false} onAdapt={canAdapt ? setAdapting : undefined} />
                  </div>
                ) : null}
                {data?.items.map((question) => (
                  <QuestionCard
                    key={question.id}
                    question={question}
                    onEdit={startEdit}
                    onDelete={handleDelete}
                    onAdapt={canAdapt ? setAdapting : undefined}
                  />
                ))}

                {data && data.totalPages > 1 && (
                  <div className="flex items-center justify-center gap-4">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={data.page <= 1}
                      onClick={() => setFilters((f) => ({ ...f, page: (f.page ?? 1) - 1 }))}
                    >
                      <ChevronLeft className="h-4 w-4" />
                      Anterior
                    </Button>
                    <span className="text-sm text-graphite-500">
                      Página {data.page} de {data.totalPages}
                    </span>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={data.page >= data.totalPages}
                      onClick={() => setFilters((f) => ({ ...f, page: (f.page ?? 1) + 1 }))}
                    >
                      Próxima
                      <ChevronRight className="h-4 w-4" />
                    </Button>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </main>
      {adapting && (
        <AdaptQuestionDialog
          questionId={adapting.id}
          onClose={() => setAdapting(null)}
          onSaved={() => {
            setAdapting(null);
            if (filters.adapted) setFilters((current) => ({ ...current }));
            else setAdaptedSaved(true);
          }}
        />
      )}
    </div>
  );
}
