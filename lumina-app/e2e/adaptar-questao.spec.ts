import { SUBJECT, question, questionBank, shell } from './fixtures';
import { expect, test, type MockApi } from './mock-api';

const original = question({ difficulty: 'MEDIA' });
const alternatives = ['R$ 170,00', 'R$ 180,00', 'R$ 190,00', 'R$ 198,00', 'R$ 220,00'].map((text, i) => ({ text, isCorrect: i === 1, explanation: '' }));
const NEW_ID = '20000000-0000-4000-8000-0000000000aa';
const adaptedStem = 'Um produto custa R$ 200,00.\n\nEle teve 10% de desconto.\n\nQual é o novo preço?';

function adaptation(api: MockApi, check = { status: 'OK', note: null as string | null }) {
  api
    .on('POST', '/ai/questions/adapt', ({ body }) => ({
      goal: body.goal,
      original: { id: original.id, stem: original.stem, explanation: original.explanation, difficulty: 'MEDIA', exam: 'ENEM', year: 2024, alternatives },
      adapted: { stem: adaptedStem, explanation: '10% de 200 é 20. Então 200 − 20 = 180.', changes: 'Separei as informações em frases curtas.', difficulty: 'MEDIA', alternatives },
      hasImage: false,
      check,
    }))
    .on('POST', '/ai/questions/adapt/save', ({ body }) => question({ id: NEW_ID, stem: body.stem, difficulty: body.difficulty, exam: 'Adaptada (ENEM 2024)', year: null, sourceType: 'GENERATED' }));
}

test('professor adapta no banco: compara, edita, salva e acha depois', async ({ page, api }) => {
  await api.signIn({ accountType: 'TEACHER' });
  shell(api);
  questionBank(api, [original as never]);
  adaptation(api);
  await page.goto('/app/questoes');
  await page.getByRole('button', { name: 'Adaptar para meus alunos' }).click();
  const dialog = page.getByRole('dialog', { name: 'Adaptar para meus alunos' });
  await dialog.getByRole('button', { name: 'Adaptar questão' }).click();
  await expect(dialog.getByRole('alert')).toContainText('Escolha o que');
  await dialog.getByLabel('Leitura mais leve').check();
  await dialog.getByRole('button', { name: 'Adaptar questão' }).click();
  await expect(dialog.getByRole('region', { name: 'Original' })).toContainText('Um produto de R$ 200,00');
  await expect(dialog.getByRole('region', { name: 'Versão adaptada' })).toContainText('Ele teve 10% de desconto.');
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/comparar.png` });

  await dialog.getByRole('button', { name: 'Editar' }).click();
  await dialog.getByLabel('Alternativa A', { exact: true }).fill('R$ 180,00');
  await expect(dialog.getByRole('alert')).toContainText('repetidas');
  await expect(dialog.getByRole('button', { name: 'Salvar questão adaptada' })).toBeDisabled();
  await dialog.getByLabel('Alternativa A', { exact: true }).fill('R$ 160,00');
  await expect(dialog.getByText('chegou ao mesmo gabarito')).toHaveCount(0);
  await expect(dialog.getByText('Você editou esta versão')).toBeVisible();
  await dialog.getByRole('button', { name: 'Salvar questão adaptada' }).click();
  await expect(dialog).toBeHidden();

  const saved = api.calls.find((c) => c.path === '/ai/questions/adapt/save');
  expect(saved?.body).toMatchObject({ questionId: original.id, goal: 'READING_SUPPORT', stem: adaptedStem });
  expect(saved?.body.alternatives[0].text).toBe('R$ 160,00');
  await page.getByRole('button', { name: 'Ver minhas adaptações' }).click();
  await expect.poll(() => api.calls.some((c) => c.path === '/questions' && c.url.includes('adapted=true'))).toBe(true);
});

test('professor muda a questão sozinho, sem usar a IA', async ({ page, api }) => {
  await api.signIn({ accountType: 'TEACHER' });
  shell(api);
  questionBank(api, [original as never]);
  adaptation(api);
  const same = { stem: original.stem, explanation: original.explanation, difficulty: 'MEDIA', alternatives };
  api.on('GET', `/ai/questions/adapt/${original.id}`, { goal: 'MANUAL', original: { id: original.id, exam: 'ENEM', year: 2024, ...same }, adapted: { ...same, changes: '' }, hasImage: false, check: { status: 'SKIPPED', note: null } });
  await page.goto('/app/questoes');
  await page.getByRole('button', { name: 'Adaptar para meus alunos' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Editar eu mesmo' }).click();
  const save = dialog.getByRole('button', { name: 'Salvar questão adaptada' });
  await expect(save).toBeDisabled();
  await dialog.getByLabel('Enunciado').fill('Uma camisa de R$ 100,00 teve 10% de desconto. Quanto ela custa agora?');
  await dialog.getByLabel('Alternativa A', { exact: true }).fill('R$ 90,00');
  await dialog.getByLabel('A é a correta').check();
  await dialog.getByRole('button', { name: 'Tirar a alternativa E' }).click();
  await dialog.getByRole('button', { name: 'Adicionar alternativa' }).click();
  await expect(save).toBeDisabled();
  await dialog.getByLabel('Alternativa E', { exact: true }).fill('R$ 80,00');
  if (process.env.SHOTS) await dialog.screenshot({ path: `${process.env.SHOTS}/manual.png` });
  await save.click();
  await expect(dialog).toBeHidden();
  const body = api.calls.find((c) => c.path === '/ai/questions/adapt/save')?.body;
  expect(body.goal).toBe('MANUAL');
  expect(body.stem).toContain('camisa');
  expect(body.alternatives.map((a: { text: string }) => a.text)).toEqual(['R$ 90,00', 'R$ 180,00', 'R$ 190,00', 'R$ 198,00', 'R$ 80,00']);
  expect(body.alternatives.map((a: { isCorrect: boolean }) => a.isCorrect)).toEqual([true, false, false, false, false]);
  expect(api.calls.some((c) => c.method === 'POST' && c.path === '/ai/questions/adapt')).toBe(false);
});

test('na prévia da prova, a versão adaptada entra no lugar da original', async ({ page, api }) => {
  await api.signIn({ accountType: 'TEACHER' });
  shell(api);
  adaptation(api, { status: 'WARNING', note: 'Confira o gabarito.' });
  api
    .on('GET', '/subjects', [SUBJECT])
    .on('GET', `/subjects/${SUBJECT.id}/topics`, { topics: [] })
    .on('GET', '/simulations/classes', [])
    .on('POST', '/simulations/exams/generate', {
      title: 'Prova de Matemática', forClass: null, sections: [{ subject: 'Matemática', requested: 1, found: 1 }], requested: 1, found: 1,
      difficultyActual: { FACIL: 0, MEDIA: 1, DIFICIL: 0 }, warnings: [],
      questions: [{ id: original.id, stem: original.stem, subject: 'Matemática', topic: 'Porcentagem', difficulty: 'MEDIA', exam: 'ENEM', year: 2024, enemSkill: null, section: 0 }],
    })
    .on('POST', '/simulations/exams/create', { versions: [{ id: 'v1', label: 'A', title: 'Prova', answerKey: [{ position: 1, answer: 'B' }] }] });
  await page.goto('/app/provas/gerar');
  await page.getByLabel('Disciplina 1').selectOption(SUBJECT.id);
  await page.getByRole('button', { name: 'Gerar prévia' }).click();
  await page.getByRole('button', { name: 'Adaptar a questão 1' }).click();
  const dialog = page.getByRole('dialog');
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/objetivo.png` });
  await dialog.getByLabel('Linguagem mais simples').check();
  await dialog.getByRole('button', { name: 'Adaptar questão' }).click();
  await expect(dialog.getByText('Confira o gabarito.')).toBeVisible();
  await dialog.getByRole('button', { name: 'Salvar e usar na prova' }).click();
  await expect(page.getByText('Adaptada (ENEM 2024)')).toBeVisible();
  await page.getByRole('button', { name: 'Criar prova' }).click();
  await expect(page.getByRole('heading', { name: 'Prova criada' })).toBeVisible();
  expect(api.calls.find((c) => c.path === '/simulations/exams/create')?.body.questionIds).toEqual([NEW_ID]);
});

test('se a IA falha, o aviso aparece e dá para tentar de novo no celular', async ({ page, api }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await api.signIn({ accountType: 'TEACHER' });
  shell(api);
  questionBank(api, [original as never]);
  api.on('POST', '/ai/questions/adapt', { status: 502, body: { message: 'A LuminIA não conseguiu adaptar a questão agora.' } });
  await page.goto('/app/questoes');
  await page.getByRole('button', { name: 'Adaptar para meus alunos' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Mais fácil').check();
  await dialog.getByRole('button', { name: 'Adaptar questão' }).click();
  await expect(dialog.getByRole('alert')).toContainText('não conseguiu');
  adaptation(api);
  await dialog.getByRole('button', { name: 'Adaptar questão' }).click();
  await expect(dialog.getByRole('region', { name: 'Versão adaptada' })).toBeVisible();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/celular.png` });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('o aluno não vê a adaptação', async ({ page, api }) => {
  await api.signIn();
  shell(api);
  questionBank(api, [original as never]);
  await page.goto('/app/questoes');
  await expect(page.getByText('Um produto de R$ 200,00')).toBeVisible();
  await expect(page.getByRole('button', { name: /Adaptar|Minhas adaptações/ })).toHaveCount(0);
});
