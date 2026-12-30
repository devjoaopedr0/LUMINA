import { useState, type FormEvent, type ReactNode } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { StudyTrackPicker } from '@/components/StudyTrackPicker';
import { FormError } from '@/components/signup/FormError';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { useAuth } from '@/contexts/AuthContext';
import { ApiError, apiSignupAdvance, apiSignupInstitution, apiSignupProfile, apiSignupSubjects, type ApiUser, type UpdateProfilePayload } from '@/lib/api';
import { getAccessToken } from '@/lib/auth';
import { COMMON_COURSES, suggestedUniversities, type StudentStep } from '@/lib/signup-flow';
import type { StudyTrack } from '@/lib/study-tracks';
import { MAX_TEACHER_SUBJECTS, TEACHER_SUBJECTS } from '@/lib/teacher-subjects';
import { EMAIL_PATTERN } from '@/lib/utils';

const token = () => getAccessToken() ?? '';

/** Salvar com aviso de erro e trava contra clique duplo. */
function useSave() {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function save(action: () => Promise<void>) {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Não foi possível salvar agora. Tente de novo.');
    } finally {
      setSaving(false);
    }
  }
  return { saving, error, setError, save };
}

export interface ChoiceProps {
  /** Vai para a próxima tela; a última leva ao app. */
  onNext: () => void;
  onBack?: () => void;
}

/** Guarda a escolha no perfil, conclui a etapa no servidor e segue. */
function useChoice(step: StudentStep, onNext: () => void) {
  const { updateProfile, replaceUser } = useAuth();
  const state = useSave();
  const submit = (payload: UpdateProfilePayload | null) => state.save(async () => {
    if (payload) await updateProfile(payload);
    replaceUser(await apiSignupAdvance(token(), step));
    onNext();
  });
  return { ...state, submit };
}

function Actions({ saving, onBack, label = 'Continuar', children }: { saving: boolean; onBack?: () => void; label?: string; children?: ReactNode }) {
  return (
    <div className="space-y-3 pt-2">
      <div className="flex gap-3">
        {onBack ? <Button type="button" variant="outline" size="lg" disabled={saving} onClick={onBack}><ArrowLeft className="h-4 w-4" />Voltar</Button> : null}
        <Button type="submit" size="lg" className="flex-1" disabled={saving}>{saving ? 'Salvando...' : label}<ArrowRight className="h-4 w-4" /></Button>
      </div>
      {children}
    </div>
  );
}

function Suggestions({ options, value, onPick }: { options: string[]; value: string; onPick: (option: string) => void }) {
  if (!options.length) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((option) => (
        <button
          key={option}
          type="button"
          aria-pressed={value === option}
          onClick={() => onPick(option)}
          className={`min-h-10 rounded-full border px-4 text-sm transition-colors ${value === option ? 'border-primary bg-primary-50 font-semibold text-graphite' : 'border-surface-line bg-white text-graphite-600 hover:border-graphite-400'}`}
        >
          {option}
        </button>
      ))}
    </div>
  );
}

/** Uma resposta curta, com sugestões e a opção de deixar para depois. */
function TextChoice({ id, label, placeholder, initial, options, skipLabel, state, payload, onBack, submitLabel }: {
  id: string;
  label: string;
  placeholder: string;
  initial: string;
  options: string[];
  skipLabel: string;
  state: ReturnType<typeof useChoice>;
  payload: (value: string | null) => UpdateProfilePayload;
  onBack?: () => void;
  submitLabel?: string;
}) {
  const [value, setValue] = useState(initial);
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!value.trim()) return state.setError(`Preencha ou toque em "${skipLabel}".`);
    void state.submit(payload(value.trim()));
  }
  return (
    <form onSubmit={submit} className="space-y-5">
      <Suggestions options={options} value={value} onPick={setValue} />
      <div>
        <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-graphite">{label}</label>
        <Input id={id} value={value} maxLength={120} placeholder={placeholder} onChange={(e) => setValue(e.target.value)} />
      </div>
      <FormError>{state.error}</FormError>
      <Actions saving={state.saving} onBack={onBack} label={submitLabel}>
        {/* Sem resposta anterior não há o que apagar no perfil. */}
        <Button type="button" variant="ghost" className="w-full" disabled={state.saving} onClick={() => void state.submit(initial ? payload(null) : null)}>{skipLabel}</Button>
      </Actions>
    </form>
  );
}

export function CourseStep({ onNext, onBack }: ChoiceProps) {
  const { user } = useAuth();
  const state = useChoice('COURSE', onNext);
  return (
    <TextChoice id="course" label="Curso" placeholder="Ex.: Medicina" initial={user?.desiredCourse ?? ''} options={COMMON_COURSES} skipLabel="Ainda não decidi" state={state} payload={(desiredCourse) => ({ desiredCourse })} onBack={onBack} />
  );
}

export function UniversityStep({ onNext, onBack }: ChoiceProps) {
  const { user } = useAuth();
  const state = useChoice('UNIVERSITY', onNext);
  return (
    <TextChoice id="university" label="Universidade" placeholder="Ex.: USP ou UFC" initial={user?.targetUniversity ?? ''} options={suggestedUniversities(user?.studyTracks)} skipLabel="Decidir depois" state={state} payload={(targetUniversity) => ({ targetUniversity })} onBack={onBack} submitLabel="Concluir" />
  );
}

export function TracksStep({ onNext, onBack }: ChoiceProps) {
  const { user } = useAuth();
  const state = useChoice('TRACKS', onNext);
  const [tracks, setTracks] = useState<StudyTrack[]>(user?.studyTracks ?? []);
  const [other, setOther] = useState(user?.studyTrackOther ?? '');
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!tracks.length) return state.setError('Escolha pelo menos um vestibular. Dá para trocar depois.');
    void state.submit({ studyTracks: tracks, studyTrackOther: tracks.includes('OUTRO') ? other.trim() || null : null });
  }
  return (
    <form onSubmit={submit} className="space-y-5">
      <StudyTrackPicker idPrefix="cadastro" value={tracks} other={other} onChange={(next) => { setTracks(next); state.setError(null); }} onOtherChange={setOther} />
      <FormError>{state.error}</FormError>
      <Actions saving={state.saving} onBack={onBack} />
    </form>
  );
}

/** Professor e instituição que na verdade são alunos: volta para o plano. */
function SwitchToStudent({ save, saving, replaceUser }: { save: (action: () => Promise<void>) => Promise<void>; saving: boolean; replaceUser: (user: ApiUser) => void }) {
  return (
    <p className="border-t border-surface-line pt-5 text-sm text-graphite-500">
      É aluno?{' '}
      <button type="button" disabled={saving} onClick={() => void save(async () => replaceUser(await apiSignupProfile(token(), 'STUDENT')))} className="font-semibold text-graphite underline">Trocar para conta de aluno</button>
    </p>
  );
}

export function SubjectsStep() {
  const { replaceUser } = useAuth();
  const { saving, error, setError, save } = useSave();
  const [subjects, setSubjects] = useState<string[]>([]);
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!subjects.length) return setError('Escolha pelo menos uma matéria.');
    void save(async () => replaceUser(await apiSignupSubjects(token(), subjects)));
  }
  return (
    <form onSubmit={submit} className="space-y-5">
      <fieldset>
        <legend className="mb-3 text-sm text-graphite-500">Marque até {MAX_TEACHER_SUBJECTS}. A primeira marcada é a principal.</legend>
        <div className="flex flex-wrap gap-2">
          {TEACHER_SUBJECTS.map((subject) => {
            const checked = subjects.includes(subject);
            const full = !checked && subjects.length >= MAX_TEACHER_SUBJECTS;
            return (
              <label key={subject} className={`flex min-h-10 items-center gap-2 rounded-full border px-4 text-sm transition ${checked ? 'border-primary bg-primary-50 font-semibold text-graphite' : 'border-surface-line bg-white text-graphite-600'} ${full ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'}`}>
                <input type="checkbox" checked={checked} disabled={full} onChange={() => { setSubjects((list) => (checked ? list.filter((s) => s !== subject) : [...list, subject])); setError(null); }} className="h-4 w-4 accent-graphite" />
                {subject}
              </label>
            );
          })}
        </div>
        <p className="mt-3 text-xs text-graphite-500">Suas questões ficarão no seu espaço pessoal até serem revisadas para publicação.</p>
      </fieldset>
      <FormError>{error}</FormError>
      <Actions saving={saving} label="Concluir" />
      <SwitchToStudent save={save} saving={saving} replaceUser={replaceUser} />
    </form>
  );
}

export function InstitutionStep() {
  const { replaceUser } = useAuth();
  const { saving, error, setError, save } = useSave();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  function submit(event: FormEvent) {
    event.preventDefault();
    if (name.trim().length < 2) return setError('Informe o nome da instituição.');
    if (!EMAIL_PATTERN.test(email.trim())) return setError('Digite um e-mail institucional válido.');
    void save(async () => replaceUser(await apiSignupInstitution(token(), { name: name.trim(), email: email.trim(), phone: phone.trim() || undefined })));
  }
  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <div>
        <label htmlFor="institution-name" className="mb-1.5 block text-sm font-medium text-graphite">Nome da instituição</label>
        <Input id="institution-name" maxLength={160} placeholder="Ex.: Colégio Monte Alto" value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <div>
        <label htmlFor="institution-email" className="mb-1.5 block text-sm font-medium text-graphite">E-mail institucional</label>
        <Input id="institution-email" type="email" maxLength={254} placeholder="contato@instituicao.com.br" value={email} onChange={(e) => setEmail(e.target.value)} />
        <p className="mt-1.5 text-xs text-graphite-500">Identifica sua instituição na plataforma. Pode ser diferente do seu e-mail.</p>
      </div>
      <div>
        <label htmlFor="institution-phone" className="mb-1.5 block text-sm font-medium text-graphite">Telefone <span className="font-normal text-graphite-400">(opcional)</span></label>
        <Input id="institution-phone" type="tel" maxLength={20} placeholder="(11) 99999-0000" value={phone} onChange={(e) => setPhone(e.target.value)} />
      </div>
      <FormError>{error}</FormError>
      <Actions saving={saving} label="Concluir" />
      <SwitchToStudent save={save} saving={saving} replaceUser={replaceUser} />
    </form>
  );
}
