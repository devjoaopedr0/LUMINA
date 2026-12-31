/**
 * Quem acessa cada tela do app e quais itens do menu lateral cada pessoa vê.
 *
 * Cada perfil vê só o que é dele: o aluno, os estudos; o professor, as turmas
 * e o ensino; a coordenação e a direção, a gestão; o admin, a operação da
 * plataforma. A mesma tabela decide o menu e as rotas: digitar o endereço de
 * uma tela de outro perfil leva de volta à visão geral.
 *
 * Regra "esconde até provar": item condicional só aparece depois que se sabe
 * quem é o usuário (e, para o aluno independente, se ele tem turma). Antes,
 * com dados ainda carregando, o item fica fora — assim nada aparece, recebe
 * clique e some em seguida.
 *
 * Isto organiza a interface. Quem garante os dados é a API: cada rota confere
 * o perfil e o vínculo com a turma ou a instituição.
 */
export type AccountType = 'STUDENT_INDEPENDENT' | 'STUDENT_INSTITUTION' | 'TEACHER' | 'COORDINATOR' | 'DIRECTOR' | 'ADMIN';

export type Audience = 'student' | 'teacher' | 'management' | 'admin';

export function audienceOf(accountType: AccountType): Audience {
  if (accountType === 'STUDENT_INDEPENDENT' || accountType === 'STUDENT_INSTITUTION') return 'student';
  if (accountType === 'TEACHER') return 'teacher';
  if (accountType === 'ADMIN') return 'admin';
  return 'management';
}

const ALL: Audience[] = ['student', 'teacher', 'management', 'admin'];
const S: Audience[] = ['student'];
const ST: Audience[] = ['student', 'teacher'];
const STA: Audience[] = ['student', 'teacher', 'admin'];
const STM: Audience[] = ['student', 'teacher', 'management'];
const TM: Audience[] = ['teacher', 'management'];
const T: Audience[] = ['teacher'];
const TA: Audience[] = ['teacher', 'admin'];
const A: Audience[] = ['admin'];

/** A primeira regra que casa com o caminho vale. As mais específicas vêm antes. */
const ROUTE_ACCESS: Array<[RegExp, Audience[]]> = [
  [/^\/app\/?$/, ALL],
  [/^\/app\/perfil/, ALL],
  // Aparência e menu são de todos; painel e personagem, só do aluno (a tela confere).
  [/^\/app\/minha-lumina/, ALL],
  // Link de convite de turma: qualquer conta logada pode abrir e aceitar.
  [/^\/app\/turmas\/convite\//, ALL],
  [/^\/app\/turmas/, STM],
  [/^\/app\/materiais/, ST],
  // Nivelamento do próprio aluno. O professor cria e acompanha os da turma no Acompanhamento.
  [/^\/app\/nivelamento/, S],
  [/^\/app\/recuperacao/, S],
  // Quadros do aluno (questões e videoaulas). Cada um só vê os seus.
  [/^\/app\/anotacoes/, S],
  // Relatórios de turma, matéria e instituição; o aluno acompanha a própria evolução em /app/comparar.
  [/^\/app\/relatorios/, TM],
  [/^\/app\/comparar/, STM],
  [/^\/app\/acompanhamento/, TM],
  // Criar atividade é do professor. A gestão só acompanha o desenvolvimento e o desempenho.
  [/^\/app\/provas\/gerar/, T],
  [/^\/app\/revisoes/, TA],
  [/^\/app\/redacoes\/[^/]+\/revisao/, TA],
  [/^\/app\/redacoes\/modelos/, ST],
  [/^\/app\/redacoes\/?$/, S],
  [/^\/app\/redacoes\/scanner/, S],
  // Uma redação aberta pelo link: o aluno dono ou quem revisa (a API confere).
  [/^\/app\/redacoes\//, ALL],
  [/^\/app\/simulados\/adaptativo/, S],
  [/^\/app\/simulados/, ST],
  [/^\/app\/listas\/gerar/, ST],
  [/^\/app\/questoes/, STA],
  [/^\/app\/question-scanner/, ST],
  [/^\/app\/capturar-questao/, ST],
  [/^\/app\/gabarito-inteligente/, STA],
  [/^\/app\/gabarito-scanner/, ST],
  [/^\/app\/provas-antigas/, STA],
  [/^\/app\/plano/, ST],
  [/^\/app\/assinar/, ST],
  [/^\/app\/grupos\/denuncias/, A],
  // Grupos de estudo são dos alunos; o admin entra para moderar denúncias.
  [/^\/app\/grupos/, ['student', 'admin']],
  [/^\/app\/testes/, A],
  [/^\/app\/pagamentos/, A],
  [/^\/app\/custos-ia/, A],
  [/^\/app\/beta/, A],
  [/^\/app\/banco-multibancas/, A],
  [/^\/app\/(cronograma|revisao-espacada|flashcards|dominio|caderno-de-erros|calculo-mental|metas|vespera|conquistas|caderno-formulas|caderno-repertorio)/, S],
];

/** Quem pode abrir o caminho. Fora de /app (login, termos, etc.), todos. */
export function canAccessPath(path: string, accountType: AccountType | null | undefined): boolean {
  if (!path.startsWith('/app')) return true;
  const rule = ROUTE_ACCESS.find(([pattern]) => pattern.test(path));
  // Tela nova sem regra: fica aberta para não quebrar; acrescente-a acima.
  const audiences = rule ? rule[1] : ALL;
  if (!accountType) return audiences.length === ALL.length;
  return audiences.includes(audienceOf(accountType));
}

export interface NavRule {
  to: string;
  /** Item de turma: o aluno independente não vê (veja INDEPENDENT_SEES_CLASSES). */
  onlyWithClasses?: boolean;
}

/**
 * Por enquanto (decisão de 08/12/2026), o aluno independente não vê nada de
 * turma no menu, nem se entrou em uma pelo convite. Para voltar a mostrar
 * quando ele tiver turma, troque para true.
 */
export const INDEPENDENT_SEES_CLASSES = false;

export interface NavContext {
  accountType: AccountType | null | undefined;
  /** null = ainda não se sabe. */
  hasClasses: boolean | null;
}

export function isNavItemVisible(rule: NavRule, ctx: NavContext): boolean {
  if (!canAccessPath(rule.to, ctx.accountType)) return false;
  if (rule.onlyWithClasses && ctx.accountType === 'STUDENT_INDEPENDENT' && (!INDEPENDENT_SEES_CLASSES || ctx.hasClasses !== true)) return false;
  return true;
}

/** Perfil e plano ficam na mesma tela; a gestão e o admin não têm plano. */
export function profileNavLabel(accountType: AccountType | null | undefined): string {
  return canAccessPath('/app/plano', accountType) ? 'Perfil e plano' : 'Meu perfil';
}

/** Título da seção do menu para cada perfil. */
export function navSectionTitle(accountType: AccountType | null | undefined): string {
  if (!accountType) return '';
  return { student: 'Estudos', teacher: 'Ensino', management: 'Gestão', admin: 'Administração' }[audienceOf(accountType)];
}

/** Cache por usuário e sessão de "tem turma?", para o menu não recalcular a cada tela. */
const KEY = (userId: string) => `lumina:hasClasses:${userId}`;

export function cachedHasClasses(userId: string | null | undefined): boolean | null {
  if (!userId) return null;
  try {
    const v = sessionStorage.getItem(KEY(userId));
    return v === null ? null : v === '1';
  } catch {
    return null;
  }
}

export function storeHasClasses(userId: string, value: boolean): void {
  try {
    sessionStorage.setItem(KEY(userId), value ? '1' : '0');
  } catch {
    // Sem armazenamento (aba privada restrita): só não guarda.
  }
}
