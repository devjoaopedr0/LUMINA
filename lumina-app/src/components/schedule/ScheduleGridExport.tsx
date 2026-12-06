import { useEffect, useMemo, useState } from 'react';
import { ArrowLeftRight, ChevronDown, Download, FileText, Plus, RefreshCw, Trash2, X } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import type { StudySchedule } from '@/lib/api';
import { buildJpegPdf } from '@/lib/pdf-writer';
import {
  buildGrid, colorOf, DEFAULT_START, editableFromGrid, FREE_LABEL, GRID_DAY_NAMES, GRID_DAYS, hourLabel, isEditableGrid, labelAt,
  labelsInUse, moveCell, setCell, setColor, setHours, textColor, toggleDay, toScheduleGrid, weeklyPlan,
  type Commitment, type EditableGrid, type GridConfig, type ScheduleGrid,
} from '@/lib/schedule-grid';

const CONFIG_KEY = 'lumina:cronograma:grade';
const GRID_KEY = 'lumina:cronograma:grade-editada';
const WEEKDAY_SHORT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const SCHOOL: Commitment = { label: 'Escola', weekdays: [1, 2, 3, 4, 5], start: '07:00', end: '12:00' };
const LUNCH: Commitment = { label: 'Almoço', weekdays: [1, 2, 3, 4, 5, 6, 0], start: '12:00', end: '13:00' };
const HOURS = Array.from({ length: 24 }, (_, h) => h);

type Cell = { day: number; hour: number };

function loadConfig(studyDays: number[]): GridConfig {
  try {
    const saved = JSON.parse(localStorage.getItem(CONFIG_KEY) ?? 'null') as GridConfig | null;
    if (saved?.studyStart && Array.isArray(saved.commitments)) return saved;
  } catch { /* configuração inválida: começa do padrão */ }
  return { studyStart: Object.fromEntries(studyDays.map((d) => [d, DEFAULT_START])), commitments: [SCHOOL, LUNCH] };
}

function generate(schedule: StudySchedule, config: GridConfig): ScheduleGrid {
  const minutes: Record<number, number> = {};
  for (const d of schedule.studyDays) minutes[d] = schedule.dayMinutes?.find((m) => m.weekday === d)?.minutes ?? schedule.dailyMinutes;
  const plan = weeklyPlan(schedule.scheduleSubjects.map((s) => ({ name: s.subject.name, targetHours: s.targetHours })), minutes);
  return buildGrid(plan, config);
}

function loadGrid(schedule: StudySchedule, config: GridConfig): EditableGrid {
  try {
    const saved = JSON.parse(localStorage.getItem(GRID_KEY) ?? 'null');
    if (isEditableGrid(saved)) return saved;
  } catch { /* grade inválida: gera de novo */ }
  return editableFromGrid(generate(schedule, config));
}

/** Desenha a grade num canvas, no estilo planilha: cabeçalho com os dias, horas à esquerda. */
export function drawGrid(canvas: HTMLCanvasElement, grid: ScheduleGrid, title: string, color: (label: string) => string) {
  const scale = 2; // nitidez no PNG e no PDF
  const timeW = 78;
  const colW = 150;
  const rowH = 36;
  const titleH = 56;
  const headerH = 38;
  const width = timeW + colW * grid.days.length;
  const height = titleH + headerH + rowH * Math.max(1, grid.hours.length) + 30;
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.scale(scale, scale);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.textBaseline = 'middle';

  ctx.fillStyle = '#1f2937';
  ctx.font = '600 22px Poppins, Inter, sans-serif';
  ctx.fillText(title, 12, titleH / 2);

  const top = titleH;
  ctx.font = '600 15px Inter, sans-serif';
  ctx.fillStyle = '#f3f4f6';
  ctx.fillRect(0, top, width, headerH);
  ctx.fillStyle = '#1f2937';
  grid.days.forEach((d, i) => ctx.fillText(GRID_DAY_NAMES[d], timeW + i * colW + 8, top + headerH / 2));

  ctx.font = '14px Inter, sans-serif';
  grid.hours.forEach((h, r) => {
    const y = top + headerH + r * rowH;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, y, timeW, rowH);
    ctx.fillStyle = '#1f2937';
    ctx.fillText(hourLabel(h), 10, y + rowH / 2);
    grid.cells[r].forEach((cell, c) => {
      const x = timeW + c * colW;
      const bg = color(cell.label);
      ctx.fillStyle = bg;
      ctx.fillRect(x, y, colW, rowH);
      ctx.fillStyle = textColor(bg);
      let label = cell.label;
      while (label.length > 3 && ctx.measureText(label).width > colW - 14) label = label.slice(0, -1);
      ctx.fillText(label === cell.label ? label : `${label.trimEnd()}.`, x + 7, y + rowH / 2);
    });
  });

  ctx.strokeStyle = '#9ca3af';
  ctx.lineWidth = 1;
  const bottom = top + headerH + rowH * grid.hours.length;
  for (let i = 0; i <= grid.days.length; i++) {
    const x = timeW + i * colW;
    ctx.beginPath(); ctx.moveTo(x + 0.5, top); ctx.lineTo(x + 0.5, bottom); ctx.stroke();
  }
  ctx.beginPath(); ctx.moveTo(0.5, top); ctx.lineTo(0.5, bottom); ctx.stroke();
  for (let r = 0; r <= grid.hours.length; r++) {
    const y = top + headerH + r * rowH;
    ctx.beginPath(); ctx.moveTo(0, y + 0.5); ctx.lineTo(width, y + 0.5); ctx.stroke();
  }
  ctx.beginPath(); ctx.moveTo(0, top + 0.5); ctx.lineTo(width, top + 0.5); ctx.stroke();

  ctx.fillStyle = '#9ca3af';
  ctx.font = '12px Inter, sans-serif';
  ctx.fillText('Feito na Lumina · luminaeduapp.com.br', 12, bottom + 16);
}

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function ScheduleGridExport({ schedule, onClose }: { schedule: StudySchedule; onClose: () => void }) {
  const [config, setConfig] = useState<GridConfig>(() => loadConfig(schedule.studyDays));
  const [grid, setGrid] = useState<EditableGrid>(() => loadGrid(schedule, loadConfig(schedule.studyDays)));
  const [title, setTitle] = useState('Meu cronograma de estudos');
  const [selected, setSelected] = useState<Cell | null>(null);
  const [moving, setMoving] = useState<Cell | null>(null);
  const [dragging, setDragging] = useState<Cell | null>(null);
  const [showAuto, setShowAuto] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => { localStorage.setItem(CONFIG_KEY, JSON.stringify(config)); }, [config]);
  useEffect(() => { localStorage.setItem(GRID_KEY, JSON.stringify(grid)); }, [grid]);

  const hours = useMemo(() => Array.from({ length: grid.endHour - grid.startHour + 1 }, (_, i) => grid.startHour + i), [grid.startHour, grid.endHour]);
  const legend = labelsInUse(grid);
  const suggestions = useMemo(() => Array.from(new Set([
    ...schedule.scheduleSubjects.map((s) => s.subject.name), ...config.commitments.map((c) => c.label).filter(Boolean),
    ...legend, 'Simulado', 'Redação', 'Revisão', 'Descanso', FREE_LABEL,
  ])), [schedule, config.commitments, legend]);
  const selectedLabel = selected ? labelAt(grid, selected.day, selected.hour) : '';

  function regenerate() {
    if (!window.confirm('Gerar de novo a partir do cronograma? As mudanças feitas à mão na grade serão perdidas (as cores ficam).')) return;
    setGrid((g) => ({ ...editableFromGrid(generate(schedule, config)), colors: g.colors }));
    setSelected(null);
    setMoving(null);
  }

  function clickCell(cell: Cell) {
    if (moving) {
      if (moving.day !== cell.day || moving.hour !== cell.hour) setGrid((g) => moveCell(g, moving, cell));
      setMoving(null);
      setSelected(cell);
      return;
    }
    setSelected(cell);
  }

  async function save(kind: 'png' | 'pdf') {
    setBusy(true);
    try {
      const canvas = document.createElement('canvas');
      drawGrid(canvas, toScheduleGrid(grid), title.trim() || 'Meu cronograma', (label) => colorOf(grid, label));
      const type = kind === 'png' ? 'image/png' : 'image/jpeg';
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.92));
      if (!blob) return;
      if (kind === 'png') return download(blob, 'cronograma-lumina.png');
      const pdf = buildJpegPdf(new Uint8Array(await blob.arrayBuffer()), canvas.width, canvas.height);
      download(new Blob([pdf as BlobPart], { type: 'application/pdf' }), 'cronograma-lumina.pdf');
    } finally {
      setBusy(false);
    }
  }

  const field = 'rounded-lg border border-surface-line bg-white px-2 py-1 text-sm';
  const setCommitment = (i: number, patch: Partial<Commitment>) =>
    setConfig((c) => ({ ...c, commitments: c.commitments.map((x, j) => (j === i ? { ...x, ...patch } : x)) }));

  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center overflow-y-auto bg-black/40 p-4" role="dialog" aria-modal="true" aria-label="Grade semanal">
      <div className="my-6 w-full max-w-6xl rounded-2xl bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold">Grade semanal</h2>
            <p className="mt-1 text-sm text-graphite-500">
              Clique numa célula para escrever o que quiser, arraste para mover e escolha as cores. Tudo fica salvo neste navegador.
            </p>
          </div>
          <button type="button" onClick={onClose} className="rounded-full p-2 hover:bg-graphite/5" aria-label="Fechar"><X size={20} /></button>
        </div>

        {/* Geração automática: ponto de partida. */}
        <div className="mt-5 rounded-xl border border-surface-line">
          <button type="button" onClick={() => setShowAuto((v) => !v)} aria-expanded={showAuto} className="flex w-full items-center justify-between px-4 py-3 text-left text-sm font-semibold">
            Gerar a partir do cronograma (compromissos e horário de estudo)
            <ChevronDown size={16} className={showAuto ? 'rotate-180' : ''} />
          </button>
          {showAuto ? (
            <div className="grid gap-6 border-t border-surface-line p-4 lg:grid-cols-2">
              <section>
                <h3 className="text-sm font-semibold">Começo do estudo</h3>
                <div className="mt-2 flex flex-wrap gap-3">
                  {GRID_DAYS.filter((d) => schedule.studyDays.includes(d)).map((d) => (
                    <label key={d} className="text-xs font-medium text-graphite-500">{WEEKDAY_SHORT[d]}
                      <input type="time" step={3600} value={config.studyStart[d] ?? DEFAULT_START} onChange={(e) => setConfig((c) => ({ ...c, studyStart: { ...c.studyStart, [d]: e.target.value } }))} className={`${field} mt-1 block`} />
                    </label>
                  ))}
                </div>
                <Button size="sm" className="mt-4" onClick={regenerate}><RefreshCw size={14} />Gerar grade</Button>
              </section>
              <section>
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold">Compromissos fixos</h3>
                  <button type="button" onClick={() => setConfig((c) => ({ ...c, commitments: [...c.commitments, { label: '', weekdays: [1, 2, 3, 4, 5], start: '08:00', end: '09:00' }] }))} className="inline-flex items-center gap-1 text-sm font-semibold text-primary-700"><Plus size={14} />Adicionar</button>
                </div>
                <ul className="mt-2 space-y-3">
                  {config.commitments.map((c, i) => (
                    <li key={i} className="rounded-xl border border-surface-line p-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <input aria-label="Nome do compromisso" placeholder="Ex.: Escola, Trabalho" value={c.label} maxLength={20} onChange={(e) => setCommitment(i, { label: e.target.value })} className={`${field} w-36`} />
                        <input aria-label="Início" type="time" step={3600} value={c.start} onChange={(e) => setCommitment(i, { start: e.target.value })} className={field} />
                        <span className="text-sm text-graphite-500">às</span>
                        <input aria-label="Fim" type="time" step={3600} value={c.end} onChange={(e) => setCommitment(i, { end: e.target.value })} className={field} />
                        <button type="button" onClick={() => setConfig((x) => ({ ...x, commitments: x.commitments.filter((_, j) => j !== i) }))} className="ml-auto rounded-full p-1.5 text-graphite-500 hover:bg-graphite/5" aria-label={`Remover ${c.label || 'compromisso'}`}><Trash2 size={16} /></button>
                      </div>
                      <div className="mt-2 flex flex-wrap gap-1">
                        {GRID_DAYS.map((d) => {
                          const on = c.weekdays.includes(d);
                          return (
                            <button key={d} type="button" aria-pressed={on} onClick={() => setCommitment(i, { weekdays: on ? c.weekdays.filter((x) => x !== d) : [...c.weekdays, d] })}
                              className={`rounded-full px-2.5 py-1 text-xs ${on ? 'bg-graphite text-white' : 'border border-surface-line bg-white'}`}>{WEEKDAY_SHORT[d]}</button>
                          );
                        })}
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            </div>
          ) : null}
        </div>

        {/* Horários, dias e título. */}
        <div className="mt-5 flex flex-wrap items-end gap-4">
          <label className="text-xs font-medium text-graphite-500">Título
            <input value={title} maxLength={60} onChange={(e) => setTitle(e.target.value)} className={`${field} mt-1 block w-64`} />
          </label>
          <label className="text-xs font-medium text-graphite-500">Primeira hora
            <select value={grid.startHour} onChange={(e) => setGrid((g) => setHours(g, Number(e.target.value), Math.max(Number(e.target.value), g.endHour)))} className={`${field} mt-1 block`}>
              {HOURS.map((h) => <option key={h} value={h}>{hourLabel(h)}</option>)}
            </select>
          </label>
          <label className="text-xs font-medium text-graphite-500">Última hora
            <select value={grid.endHour} onChange={(e) => setGrid((g) => setHours(g, g.startHour, Number(e.target.value)))} className={`${field} mt-1 block`}>
              {HOURS.filter((h) => h >= grid.startHour).map((h) => <option key={h} value={h}>{hourLabel(h)}</option>)}
            </select>
          </label>
          <div className="text-xs font-medium text-graphite-500">Dias
            <div className="mt-1 flex gap-1">
              {GRID_DAYS.map((d) => {
                const on = grid.days.includes(d);
                return <button key={d} type="button" aria-pressed={on} onClick={() => setGrid((g) => toggleDay(g, d))} className={`rounded-full px-2.5 py-1 text-xs ${on ? 'bg-graphite text-white' : 'border border-surface-line bg-white text-graphite'}`}>{WEEKDAY_SHORT[d]}</button>;
              })}
            </div>
          </div>
        </div>

        {moving ? <p role="status" className="mt-4 rounded-lg bg-primary/15 px-3 py-2 text-sm">Toque na célula de destino para mover <strong>{labelAt(grid, moving.day, moving.hour)}</strong> ({WEEKDAY_SHORT[moving.day]}, {hourLabel(moving.hour)}). <button type="button" className="ml-2 underline" onClick={() => setMoving(null)}>Cancelar</button></p> : null}

        <div className="mt-4 grid gap-5 lg:grid-cols-[1fr_260px]">
          {/* Tabela editável. */}
          <div className="overflow-x-auto rounded-xl border border-surface-line">
            <table className="w-full min-w-[640px] border-collapse text-sm">
              <thead>
                <tr className="bg-surface-card">
                  <th className="w-16 border border-surface-line p-2" />
                  {grid.days.map((d) => <th key={d} className="border border-surface-line p-2 text-left font-semibold">{GRID_DAY_NAMES[d]}</th>)}
                </tr>
              </thead>
              <tbody>
                {hours.map((h) => (
                  <tr key={h}>
                    <td className="border border-surface-line p-2 text-xs font-semibold">{hourLabel(h)}</td>
                    {grid.days.map((d) => {
                      const label = labelAt(grid, d, h);
                      const bg = colorOf(grid, label);
                      const isSelected = selected?.day === d && selected?.hour === h;
                      const isMoving = moving?.day === d && moving?.hour === h;
                      return (
                        <td key={d} className="border border-surface-line p-0">
                          <button
                            type="button"
                            draggable={label !== FREE_LABEL}
                            onDragStart={() => setDragging({ day: d, hour: h })}
                            onDragOver={(e) => e.preventDefault()}
                            onDrop={(e) => { e.preventDefault(); if (dragging) setGrid((g) => moveCell(g, dragging, { day: d, hour: h })); setDragging(null); setSelected({ day: d, hour: h }); }}
                            onDragEnd={() => setDragging(null)}
                            onClick={() => clickCell({ day: d, hour: h })}
                            aria-label={`${GRID_DAY_NAMES[d]}, ${hourLabel(h)}: ${label}`}
                            aria-pressed={isSelected}
                            className={`block h-9 w-full truncate px-2 text-left ${label === FREE_LABEL ? 'text-graphite-500' : ''} ${isSelected ? 'outline outline-2 -outline-offset-2 outline-graphite' : ''} ${isMoving ? 'opacity-50' : ''}`}
                            style={{ background: bg, color: label === FREE_LABEL ? undefined : textColor(bg) }}
                          >
                            {label}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <aside className="space-y-5">
            {/* Célula selecionada. */}
            <div className="rounded-xl border border-surface-line p-4">
              <h3 className="text-sm font-semibold">Célula</h3>
              {selected ? (
                <>
                  <p className="mt-1 text-xs text-graphite-500">{GRID_DAY_NAMES[selected.day]}, {hourLabel(selected.hour)}</p>
                  <input
                    key={`${selected.day}-${selected.hour}-${selectedLabel}`}
                    aria-label="Atividade da célula"
                    list="grade-atividades"
                    defaultValue={selectedLabel === FREE_LABEL ? '' : selectedLabel}
                    placeholder="Ex.: Matemática, Escola"
                    maxLength={24}
                    onBlur={(e) => setGrid((g) => setCell(g, selected.day, selected.hour, e.target.value))}
                    onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
                    className={`${field} mt-2 w-full`}
                  />
                  <datalist id="grade-atividades">{suggestions.map((s) => <option key={s} value={s} />)}</datalist>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button size="sm" variant="outline" disabled={selectedLabel === FREE_LABEL} onClick={() => setMoving(selected)}><ArrowLeftRight size={14} />Mover</Button>
                    <Button size="sm" variant="outline" disabled={selectedLabel === FREE_LABEL} onClick={() => setGrid((g) => setCell(g, selected.day, selected.hour, ''))}><Trash2 size={14} />Limpar</Button>
                  </div>
                </>
              ) : <p className="mt-1 text-xs text-graphite-500">Clique numa célula da grade para editar.</p>}
            </div>

            {/* Cores por atividade. */}
            <div className="rounded-xl border border-surface-line p-4">
              <h3 className="text-sm font-semibold">Cores</h3>
              <ul className="mt-2 space-y-2">
                {[...legend, FREE_LABEL].map((label) => (
                  <li key={label} className="flex items-center gap-2 text-sm">
                    <input type="color" aria-label={`Cor de ${label}`} value={colorOf(grid, label)} onChange={(e) => setGrid((g) => setColor(g, label, e.target.value))} className="h-7 w-9 cursor-pointer rounded border border-surface-line bg-white p-0.5" />
                    <span className="truncate">{label}</span>
                  </li>
                ))}
              </ul>
            </div>
          </aside>
        </div>

        <div className="mt-5 flex flex-wrap justify-end gap-3">
          <Button variant="outline" onClick={() => void save('png')} disabled={busy}><Download size={16} />Baixar PNG</Button>
          <Button onClick={() => void save('pdf')} disabled={busy}><FileText size={16} />Baixar PDF</Button>
        </div>
      </div>
    </div>
  );
}
