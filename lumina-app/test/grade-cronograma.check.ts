import assert from 'node:assert/strict';
import { buildGrid, cellColor, colorOf, editableFromGrid, isEditableGrid, labelAt, labelsInUse, moveCell, setCell, setColor, setHours, textColor, toggleDay, toScheduleGrid, weeklyPlan } from '../src/lib/schedule-grid.ts';
import { buildJpegPdf } from '../src/lib/pdf-writer.ts';

// Divisão das matérias: proporcional às horas-alvo, blocos de até 2 h.
const plan = weeklyPlan(
  [{ name: 'Matemática', targetHours: 40 }, { name: 'Física', targetHours: 20 }, { name: 'Biologia', targetHours: 20 }],
  { 1: 240, 3: 240, 5: 240, 0: 0 },
);
assert.equal(plan[1].length, 4);
assert.equal(plan[0].length, 0);
const all = [...plan[1], ...plan[3], ...plan[5]];
const count = (n: string) => all.filter((x) => x === n).length;
assert.equal(all.length, 12);
assert.equal(count('Matemática'), 6);
assert.equal(count('Física') + count('Biologia'), 6);
assert.ok(Math.abs(count('Física') - count('Biologia')) <= 2);
// 45 min viram 1 h; 20 min não contam.
assert.equal(weeklyPlan([{ name: 'A', targetHours: 1 }], { 2: 45, 4: 20 })[2].length, 1);
assert.equal(weeklyPlan([{ name: 'A', targetHours: 1 }], { 2: 45, 4: 20 })[4].length, 0);

// Grade: compromissos primeiro; estudo pula horas ocupadas; vazio vira "Livre"; domingo só se usado.
const grid = buildGrid(
  { 1: ['Matemática', 'Matemática', 'Física'], 2: ['Biologia'] },
  {
    studyStart: { 1: '12:00', 2: '14:00' },
    commitments: [
      { label: 'Escola', weekdays: [1, 2], start: '07:00', end: '12:00' },
      { label: 'Almoço', weekdays: [1, 2], start: '12:00', end: '13:00' },
    ],
  },
);
assert.deepEqual(grid.days, [1, 2, 3, 4, 5, 6]);
assert.deepEqual(grid.hours, [7, 8, 9, 10, 11, 12, 13, 14, 15]);
const col = (day: number) => grid.cells.map((row) => row[grid.days.indexOf(day)].label);
assert.deepEqual(col(1), ['Escola', 'Escola', 'Escola', 'Escola', 'Escola', 'Almoço', 'Matemática', 'Matemática', 'Física']);
assert.deepEqual(col(2), ['Escola', 'Escola', 'Escola', 'Escola', 'Escola', 'Almoço', 'Livre', 'Biologia', 'Livre']);
assert.ok(col(3).every((l) => l === 'Livre'));
// O que não cabe até a meia-noite fica de fora.
assert.equal(buildGrid({ 1: ['A', 'A', 'A'] }, { studyStart: { 1: '22:00' }, commitments: [] }).hours.length, 2);
assert.deepEqual(buildGrid({}, { studyStart: {}, commitments: [] }).hours, []);

// Cores: matéria conhecida tem cor fixa; texto legível.
assert.equal(cellColor({ label: 'Matemática', kind: 'study' }), '#a9c4eb');
assert.equal(cellColor({ label: 'Livre', kind: 'free' }), '#f3f4f6');
assert.equal(cellColor({ label: 'Xadrez', kind: 'study' }), cellColor({ label: 'Xadrez', kind: 'study' }));
assert.equal(textColor('#3f7fe0'), '#ffffff');
assert.equal(textColor('#f7f05a'), '#1f2937');

// PDF colorido: cabeçalho, imagem JPEG em RGB, página deitada.
const pdf = new TextDecoder('latin1').decode(buildJpegPdf(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), 1600, 900));
assert.ok(pdf.startsWith('%PDF-1.4'));
assert.match(pdf, /\/DeviceRGB \/BitsPerComponent 8 \/Filter \/DCTDecode/);
assert.match(pdf, /\/MediaBox \[0 0 841\.89 595\.28\]/);
assert.ok(pdf.trimEnd().endsWith('%%EOF'));

// Edição: escrever, limpar, mover (troca), horas, dias e cores.
let g = editableFromGrid(grid);
assert.equal(g.startHour, 7);
assert.equal(g.endHour, 15);
assert.equal(labelAt(g, 1, 13), 'Matemática');
assert.equal(labelAt(g, 3, 10), 'Livre');
g = setCell(g, 3, 10, '  Literatura  ');
assert.equal(labelAt(g, 3, 10), 'Literatura');
g = setCell(g, 3, 10, 'livre');
assert.equal(labelAt(g, 3, 10), 'Livre');
g = moveCell(g, { day: 1, hour: 15 }, { day: 3, hour: 15 }); // Física vai para quarta; segunda fica livre
assert.equal(labelAt(g, 3, 15), 'Física');
assert.equal(labelAt(g, 1, 15), 'Livre');
g = moveCell(g, { day: 1, hour: 13 }, { day: 2, hour: 14 }); // troca Matemática e Biologia
assert.equal(labelAt(g, 2, 14), 'Matemática');
assert.equal(labelAt(g, 1, 13), 'Biologia');
const shown = setHours(g, 13, 14);
assert.deepEqual(toScheduleGrid(shown).hours, [13, 14]);
assert.equal(labelAt(setHours(shown, 7, 15), 1, 7), 'Escola'); // fora do intervalo continua guardado
assert.deepEqual(setHours(g, 20, 10), { ...g, startHour: 20, endHour: 20 });
assert.deepEqual(toggleDay(g, 0).days, [1, 2, 3, 4, 5, 6, 0]);
assert.deepEqual(toggleDay(toggleDay(g, 0), 3).days, [1, 2, 4, 5, 6, 0]);
assert.deepEqual(toggleDay({ ...g, days: [1] }, 1).days, [1]); // não deixa sem nenhum dia
assert.deepEqual(labelsInUse(setHours(g, 13, 15)), ['Biologia', 'Física', 'Matemática']);
assert.equal(colorOf(g, 'Matemática'), '#a9c4eb');
g = setColor(g, 'Matemática', '#ff0000');
assert.equal(colorOf(g, 'Matemática'), '#ff0000');
assert.equal(colorOf(g, 'Livre'), '#f3f4f6');
assert.ok(isEditableGrid(g));
assert.ok(!isEditableGrid({ days: [], startHour: 7, endHour: 8, cells: {}, colors: {} }));
assert.ok(!isEditableGrid(null));

console.log('grade do cronograma: ok');
