/**
 * Grade semanal do cronograma para baixar em PNG ou PDF (horário × dia, uma
 * cor por matéria), no formato das grades que os alunos montam em planilha.
 *
 * As tarefas do cronograma não têm horário (só minutos por dia), então a grade
 * é uma semana-modelo: as matérias do cronograma são divididas pelos dias de
 * estudo na proporção das horas-alvo e encaixadas nos horários livres, depois
 * dos compromissos fixos que o aluno informa (escola, almoço, trabalho...).
 * Sem dependências de runtime: testado direto no Node (test/grade-cronograma.check.ts).
 */

export const GRID_DAYS = [1, 2, 3, 4, 5, 6, 0] as const; // segunda a domingo
export const GRID_DAY_NAMES = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

export interface Commitment {
  label: string;
  weekdays: number[];
  /** "HH:MM" */
  start: string;
  end: string;
}

export interface GridConfig {
  /** Horário em que o estudo começa em cada dia da semana (0 = domingo). */
  studyStart: Record<number, string>;
  commitments: Commitment[];
}

export interface PlanSubject {
  name: string;
  targetHours: number;
}

export interface GridCell {
  label: string;
  kind: 'study' | 'commitment' | 'free';
}

export interface ScheduleGrid {
  /** Dias mostrados, na ordem das colunas. */
  days: number[];
  /** Horas cheias de cada linha (7 = 07:00). */
  hours: number[];
  /** cells[linha][coluna] */
  cells: GridCell[][];
}

export const DEFAULT_START = '14:00';

export function toMinutes(time: string): number {
  const [h, m] = time.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

/**
 * Horas de estudo de cada dia (em blocos de 1 h), com as matérias divididas na
 * proporção das horas-alvo. Cada escolha leva até 2 h seguidas da mesma
 * matéria, como nas grades feitas à mão.
 */
export function weeklyPlan(subjects: PlanSubject[], minutesByWeekday: Record<number, number>): Record<number, string[]> {
  const plan: Record<number, string[]> = {};
  const valid = subjects.filter((s) => s.targetHours > 0);
  const totalTarget = valid.reduce((sum, s) => sum + s.targetHours, 0);
  const assigned = new Map<string, number>(valid.map((s) => [s.name, 0]));
  let totalAssigned = 0;
  for (const day of GRID_DAYS) {
    const minutes = minutesByWeekday[day] ?? 0;
    let units = minutes >= 30 ? Math.max(1, Math.round(minutes / 60)) : 0;
    const slots: string[] = [];
    let last = '';
    while (units > 0 && valid.length) {
      // Maior atraso em relação à fatia de cada matéria; evita repetir a última se houver outra.
      const ranked = [...valid].sort((a, b) => {
        const lag = (s: PlanSubject) => (s.targetHours / totalTarget) * (totalAssigned + 1) - (assigned.get(s.name) ?? 0);
        return lag(b) - lag(a);
      });
      const pick = ranked.length > 1 && ranked[0].name === last ? ranked[1] : ranked[0];
      const size = Math.min(2, units);
      for (let i = 0; i < size; i++) slots.push(pick.name);
      assigned.set(pick.name, (assigned.get(pick.name) ?? 0) + size);
      totalAssigned += size;
      units -= size;
      last = pick.name;
    }
    plan[day] = slots;
  }
  return plan;
}

/** Monta a grade: compromissos primeiro, depois as horas de estudo a partir do horário de início. */
export function buildGrid(plan: Record<number, string[]>, config: GridConfig): ScheduleGrid {
  const byDay = new Map<number, Map<number, GridCell>>();
  for (const day of GRID_DAYS) {
    const hours = new Map<number, GridCell>();
    for (const c of config.commitments) {
      if (!c.weekdays.includes(day) || !c.label.trim()) continue;
      const start = Math.floor(toMinutes(c.start) / 60);
      const end = Math.ceil(toMinutes(c.end) / 60);
      for (let h = start; h < end && h < 24; h++) hours.set(h, { label: c.label.trim(), kind: 'commitment' });
    }
    let h = Math.floor(toMinutes(config.studyStart[day] ?? DEFAULT_START) / 60);
    for (const subject of plan[day] ?? []) {
      while (h < 24 && hours.has(h)) h++;
      if (h >= 24) break; // não cabe no dia: fica de fora em vez de passar da meia-noite
      hours.set(h, { label: subject, kind: 'study' });
      h++;
    }
    byDay.set(day, hours);
  }

  const days = GRID_DAYS.filter((d) => d !== 0 || (byDay.get(0)?.size ?? 0) > 0);
  const used = days.flatMap((d) => [...(byDay.get(d)?.keys() ?? [])]);
  if (!used.length) return { days, hours: [], cells: [] };
  const first = Math.min(...used);
  const last = Math.max(...used);
  const hours = Array.from({ length: last - first + 1 }, (_, i) => first + i);
  const cells = hours.map((h) => days.map((d) => byDay.get(d)?.get(h) ?? { label: 'Livre', kind: 'free' as const }));
  return { days, hours, cells };
}

export const hourLabel = (h: number) => `${String(h).padStart(2, '0')}:00`;

const SUBJECT_COLORS: [RegExp, string][] = [
  [/matem/i, '#a9c4eb'],
  [/f[íi]sica/i, '#9ff0f2'],
  [/qu[íi]mica/i, '#3f7fe0'],
  [/biolog/i, '#7fd67f'],
  [/hist[óo]ria/i, '#f06ad1'],
  [/geograf/i, '#c8a7f0'],
  [/filos|sociol/i, '#f7f05a'],
  [/literat/i, '#f4b183'],
  [/gram[áa]t|portugu|linguage/i, '#f8cba3'],
  [/reda[çc]/i, '#f4dcc7'],
  [/ingl|espanh/i, '#ffd966'],
  [/simulad/i, '#f6e3c9'],
  [/escola|aula|curso|faculdade/i, '#d781d1'],
  [/trabalho|est[áa]gio/i, '#c9c9c9'],
  [/almo[çc]o|jantar|caf[ée]/i, '#ececec'],
];
const FALLBACK = ['#ffe08a', '#b4e0c7', '#f3b6c4', '#bcd2f7', '#e3c6f2', '#cfe8a9'];

/** Cor de fundo de uma célula: matérias conhecidas têm cor fixa; o resto, uma cor estável pelo nome. */
export function cellColor(cell: GridCell): string {
  if (cell.kind === 'free') return '#f3f4f6';
  const known = SUBJECT_COLORS.find(([re]) => re.test(cell.label));
  if (known) return known[1];
  let hash = 0;
  for (const ch of cell.label) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return FALLBACK[hash % FALLBACK.length];
}

/** Texto escuro ou claro conforme o fundo, para dar leitura. */
export function textColor(background: string): string {
  const n = parseInt(background.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  return 0.299 * r + 0.587 * g + 0.114 * b > 140 ? '#1f2937' : '#ffffff';
}

// ------------------------------------------------------------ grade editável

/** Grade que o aluno edita: uma célula por dia e hora, cores por atividade. */
export interface EditableGrid {
  /** Dias mostrados (0 = domingo), na ordem das colunas. */
  days: number[];
  startHour: number;
  /** Última hora mostrada (inclusive). */
  endHour: number;
  /** Chave `${dia}-${hora}` → atividade. Célula ausente = "Livre". */
  cells: Record<string, string>;
  /** Cor escolhida para cada atividade (sem escolha, usa a cor padrão). */
  colors: Record<string, string>;
}

export const FREE_LABEL = 'Livre';
export const cellKey = (day: number, hour: number) => `${day}-${hour}`;

export function editableFromGrid(grid: ScheduleGrid): EditableGrid {
  const cells: Record<string, string> = {};
  grid.hours.forEach((h, r) => grid.days.forEach((d, c) => {
    const cell = grid.cells[r][c];
    if (cell.kind !== 'free') cells[cellKey(d, h)] = cell.label;
  }));
  return {
    days: [...grid.days],
    startHour: grid.hours[0] ?? 7,
    endHour: grid.hours[grid.hours.length - 1] ?? 22,
    cells,
    colors: {},
  };
}

export function labelAt(grid: EditableGrid, day: number, hour: number): string {
  return grid.cells[cellKey(day, hour)] ?? FREE_LABEL;
}

/** Escreve numa célula. Vazio ou "Livre" libera a célula. */
export function setCell(grid: EditableGrid, day: number, hour: number, label: string): EditableGrid {
  const cells = { ...grid.cells };
  const clean = label.trim().slice(0, 24);
  if (!clean || clean.toLowerCase() === FREE_LABEL.toLowerCase()) delete cells[cellKey(day, hour)];
  else cells[cellKey(day, hour)] = clean;
  return { ...grid, cells };
}

/** Move uma célula para outra; o que estava no destino vai para a origem (troca). */
export function moveCell(grid: EditableGrid, from: { day: number; hour: number }, to: { day: number; hour: number }): EditableGrid {
  const a = grid.cells[cellKey(from.day, from.hour)];
  const b = grid.cells[cellKey(to.day, to.hour)];
  let next = setCell(grid, to.day, to.hour, a ?? '');
  next = setCell(next, from.day, from.hour, b ?? '');
  return next;
}

/** Muda as horas mostradas. Células fora do intervalo ficam guardadas, só não aparecem. */
export function setHours(grid: EditableGrid, startHour: number, endHour: number): EditableGrid {
  const start = Math.max(0, Math.min(23, Math.floor(startHour)));
  const end = Math.max(start, Math.min(23, Math.floor(endHour)));
  return { ...grid, startHour: start, endHour: end };
}

export function toggleDay(grid: EditableGrid, day: number): EditableGrid {
  const has = grid.days.includes(day);
  if (has && grid.days.length === 1) return grid;
  const days = has ? grid.days.filter((d) => d !== day) : GRID_DAYS.filter((d) => d === day || grid.days.includes(d));
  return { ...grid, days };
}

/** Atividades em uso nas horas e dias mostrados, para a legenda de cores. */
export function labelsInUse(grid: EditableGrid): string[] {
  const out = new Set<string>();
  for (const d of grid.days) for (let h = grid.startHour; h <= grid.endHour; h++) {
    const label = grid.cells[cellKey(d, h)];
    if (label) out.add(label);
  }
  return [...out].sort((a, b) => a.localeCompare(b, 'pt-BR'));
}

export function setColor(grid: EditableGrid, label: string, color: string): EditableGrid {
  return { ...grid, colors: { ...grid.colors, [label]: color } };
}

export function colorOf(grid: EditableGrid, label: string): string {
  if (label === FREE_LABEL) return grid.colors[FREE_LABEL] ?? cellColor({ label, kind: 'free' });
  return grid.colors[label] ?? cellColor({ label, kind: 'study' });
}

/** Converte para o formato que o desenho usa. */
export function toScheduleGrid(grid: EditableGrid): ScheduleGrid {
  const hours = Array.from({ length: grid.endHour - grid.startHour + 1 }, (_, i) => grid.startHour + i);
  const cells = hours.map((h) => grid.days.map((d) => {
    const label = grid.cells[cellKey(d, h)];
    return label ? { label, kind: 'study' as const } : { label: FREE_LABEL, kind: 'free' as const };
  }));
  return { days: [...grid.days], hours, cells };
}

/** Confere uma grade salva no navegador antes de usar. */
export function isEditableGrid(value: unknown): value is EditableGrid {
  const g = value as EditableGrid;
  return !!g && Array.isArray(g.days) && g.days.length > 0 && Number.isInteger(g.startHour) && Number.isInteger(g.endHour)
    && typeof g.cells === 'object' && g.cells !== null && typeof g.colors === 'object' && g.colors !== null;
}
