import assert from 'node:assert/strict';
import { addMoment, backupKey, formatMoment, noteFilters, noteSubtitle, sceneForSave, sceneSignature, type WhiteboardSummary } from '../src/lib/whiteboards.ts';

// Momentos da videoaula.
assert.equal(formatMoment(7), '0:07');
assert.equal(formatMoment(723), '12:03');
assert.equal(formatMoment(3909), '1:05:09');
assert.equal(formatMoment(-3), '0:00');

let moments = addMoment([], 90.7, '  Fórmula de Bhaskara  ');
moments = addMoment(moments, 30, 'Introdução');
assert.deepEqual(moments, [{ seconds: 30, label: 'Introdução' }, { seconds: 90, label: 'Fórmula de Bhaskara' }]);
// O mesmo segundo renomeia em vez de repetir.
moments = addMoment(moments, 30.2, 'Começo');
assert.deepEqual(moments.map((m) => m.label), ['Começo', 'Fórmula de Bhaskara']);
assert.equal(addMoment([], 1, 'x'.repeat(300))[0].label.length, 160);

// Rascunho local separado por questão e por vídeo.
assert.equal(backupKey({ kind: 'QUESTION', questionId: 'q1' }), 'lumina:quadro:q:q1');
assert.equal(backupKey({ kind: 'VIDEO', videoId: 'abc' }), 'lumina:quadro:v:abc');

// O servidor só recebe o que é visível, sem imagens, e o estado mínimo da tela.
const scene = sceneForSave(
  [
    { id: 'a', type: 'freedraw', version: 3 },
    { id: 'b', type: 'text', version: 1, isDeleted: true },
    { id: 'c', type: 'image', version: 1 },
  ],
  { viewBackgroundColor: '#fff', zoom: { value: 1 }, selectedElementIds: { a: true }, collaborators: new Map() },
);
assert.deepEqual(scene.elements.map((e) => e.id), ['a']);
assert.deepEqual(Object.keys(scene.appState).sort(), ['viewBackgroundColor', 'zoom']);
assert.equal(sceneSignature(scene), 'a:3');
assert.notEqual(sceneSignature(scene), sceneSignature({ ...scene, elements: [{ id: 'a', version: 4 }] }));

// Lista de anotações.
const base: WhiteboardSummary = { id: '1', kind: 'QUESTION', questionId: 'q', videoId: null, title: 'Matemática · Frações', topicId: null, subject: null, topic: null, attempt: null, momentCount: 0, updatedAt: '2026-11-12T15:00:00Z' };
const video: WhiteboardSummary = { ...base, id: '2', kind: 'VIDEO', questionId: null, videoId: 'v', momentCount: 3 };
const answered: WhiteboardSummary = { ...base, id: '3', attempt: { id: 't', isCorrect: false, createdAt: base.updatedAt } };
assert.deepEqual(noteFilters([base, video, answered], 'ALL').map((n) => n.id), ['1', '2', '3']);
assert.deepEqual(noteFilters([base, video, answered], 'QUESTION').map((n) => n.id), ['1', '3']);
assert.deepEqual(noteFilters([base, video, answered], 'VIDEO').map((n) => n.id), ['2']);
assert.equal(noteSubtitle(base), 'Questão · 12/11/2026');
assert.equal(noteSubtitle(answered), 'Questão respondida (errada) · 12/11/2026');
assert.equal(noteSubtitle(video), 'Videoaula · 3 momentos · 12/11/2026');
assert.equal(noteSubtitle({ ...video, momentCount: 1 }), 'Videoaula · 1 momento · 12/11/2026');

console.log('quadro-branco: ok');
