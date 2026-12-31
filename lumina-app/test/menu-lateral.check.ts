import assert from 'node:assert/strict';
import { discordInvite } from '../src/lib/discord.ts';
import { canAccessPath, INDEPENDENT_SEES_CLASSES, isNavItemVisible, navSectionTitle, profileNavLabel } from '../src/lib/navigation.ts';

const turma = { to: '/app/turmas', onlyWithClasses: true };
const revisoes = { to: '/app/revisoes' };
const inicio = { to: '/app' };
const cronograma = { to: '/app/cronograma' };

// Sem saber quem é (carregando): só o que é de todos.
assert.equal(isNavItemVisible(inicio, { accountType: null, hasClasses: null }), true);
assert.equal(isNavItemVisible(turma, { accountType: null, hasClasses: null }), false);
assert.equal(isNavItemVisible(revisoes, { accountType: null, hasClasses: null }), false);
assert.equal(isNavItemVisible(cronograma, { accountType: null, hasClasses: null }), false);

// Aluno independente: item de turma só depois de confirmar que tem turma.
assert.equal(isNavItemVisible(turma, { accountType: 'STUDENT_INDEPENDENT', hasClasses: null }), false);
assert.equal(isNavItemVisible(turma, { accountType: 'STUDENT_INDEPENDENT', hasClasses: false }), false);
// Por enquanto o aluno independente não vê turma no menu, nem com turma.
assert.equal(isNavItemVisible(turma, { accountType: 'STUDENT_INDEPENDENT', hasClasses: true }), INDEPENDENT_SEES_CLASSES);
assert.equal(INDEPENDENT_SEES_CLASSES, false);
assert.equal(isNavItemVisible(revisoes, { accountType: 'STUDENT_INDEPENDENT', hasClasses: true }), false);

// Aluno de escola e professor.
assert.equal(isNavItemVisible(turma, { accountType: 'STUDENT_INSTITUTION', hasClasses: null }), true);
assert.equal(isNavItemVisible(revisoes, { accountType: 'STUDENT_INSTITUTION', hasClasses: null }), false);
assert.equal(isNavItemVisible(revisoes, { accountType: 'TEACHER', hasClasses: null }), true);
assert.equal(isNavItemVisible(turma, { accountType: 'TEACHER', hasClasses: null }), true);

// Cada perfil vê o que é dele.
const can = (path: string, type: Parameters<typeof canAccessPath>[1]) => canAccessPath(path, type);
for (const path of ['/app/cronograma', '/app/revisao-espacada', '/app/flashcards', '/app/dominio', '/app/caderno-de-erros', '/app/calculo-mental', '/app/metas', '/app/vespera', '/app/conquistas', '/app/nivelamento', '/app/recuperacao', '/app/anotacoes', '/app/redacoes', '/app/grupos']) {
  assert.equal(can(path, 'STUDENT_INDEPENDENT'), true, `aluno em ${path}`);
  assert.equal(can(path, 'TEACHER'), false, `professor em ${path}`);
  assert.equal(can(path, 'COORDINATOR'), false, `coordenação em ${path}`);
  assert.equal(can(path, 'DIRECTOR'), false, `direção em ${path}`);
}
for (const path of ['/app/turmas', '/app/acompanhamento', '/app/relatorios', '/app/comparar']) {
  assert.equal(can(path, 'TEACHER'), true, `professor em ${path}`);
  assert.equal(can(path, 'COORDINATOR'), true, `coordenação em ${path}`);
}
// Professor ensina; a gestão não monta simulado nem usa o banco de questões.
for (const path of ['/app/simulados', '/app/questoes', '/app/gabarito-scanner', '/app/listas/gerar']) {
  assert.equal(can(path, 'TEACHER'), true, `professor em ${path}`);
  assert.equal(can(path, 'DIRECTOR'), false, `direção em ${path}`);
}
assert.equal(can('/app/acompanhamento', 'STUDENT_INSTITUTION'), false);
// O relatório individual saiu: o aluno acompanha a própria evolução, sem relatórios.
assert.equal(can('/app/relatorios', 'STUDENT_INDEPENDENT'), false);
assert.equal(can('/app/relatorios', 'STUDENT_INSTITUTION'), false);
assert.equal(can('/app/comparar', 'STUDENT_INSTITUTION'), true);

// Gestão (coordenação e direção) só acompanha: não cria atividade, não revisa, não publica material.
for (const path of ['/app/provas/gerar', '/app/revisoes', '/app/redacoes/abc/revisao', '/app/materiais', '/app/simulados', '/app/listas/gerar']) {
  assert.equal(can(path, 'COORDINATOR'), false, `coordenação em ${path}`);
  assert.equal(can(path, 'DIRECTOR'), false, `direção em ${path}`);
}
assert.equal(can('/app/provas/gerar', 'TEACHER'), true);
assert.equal(can('/app/simulados/adaptativo', 'TEACHER'), false);

// Revisão de redação: quem revisa abre a redação pelo link; a lista é do aluno.
assert.equal(can('/app/redacoes/abc/revisao', 'TEACHER'), true);
assert.equal(can('/app/redacoes/abc/revisao', 'STUDENT_INDEPENDENT'), false);
assert.equal(can('/app/redacoes/abc', 'TEACHER'), true);
assert.equal(can('/app/redacoes/scanner', 'TEACHER'), false);

// Telas de todos e convite de turma.
for (const type of ['STUDENT_INDEPENDENT', 'TEACHER', 'COORDINATOR', 'DIRECTOR', 'ADMIN'] as const) {
  assert.equal(can('/app', type), true);
  assert.equal(can('/app/perfil', type), true);
  assert.equal(can('/app/turmas/convite/xyz', type), true);
}

// Admin: operação da plataforma.
assert.equal(can('/app/pagamentos', 'ADMIN'), true);
assert.equal(can('/app/pagamentos', 'DIRECTOR'), false);
assert.equal(can('/app/pagamentos', 'ADMIN'), true);
assert.equal(can('/app/pagamentos', 'STUDENT_INDEPENDENT'), false);
assert.equal(can('/app/custos-ia', 'ADMIN'), true);
for (const type of ['STUDENT_INDEPENDENT', 'TEACHER', 'DIRECTOR'] as const) assert.equal(can('/app/custos-ia', type), false, `custo da IA para ${type}`);
assert.equal(can('/app/grupos/denuncias', 'ADMIN'), true);
assert.equal(can('/app/grupos/denuncias', 'STUDENT_INDEPENDENT'), false);
assert.equal(can('/app/cronograma', 'ADMIN'), false);

// Fora do app, tudo aberto.
assert.equal(can('/login', null), true);

assert.equal(profileNavLabel('STUDENT_INDEPENDENT'), 'Perfil e plano');
assert.equal(profileNavLabel('TEACHER'), 'Perfil e plano');
assert.equal(profileNavLabel('DIRECTOR'), 'Meu perfil');
assert.equal(profileNavLabel('ADMIN'), 'Meu perfil');
assert.equal(navSectionTitle('TEACHER'), 'Ensino');
assert.equal(navSectionTitle('COORDINATOR'), 'Gestão');
assert.equal(navSectionTitle('STUDENT_INSTITUTION'), 'Estudos');

// Comunidade no Discord: só convite https do Discord aparece no menu.
assert.equal(discordInvite('https://discord.gg/lumina'), 'https://discord.gg/lumina');
assert.equal(discordInvite(' https://discord.com/invite/abc '), 'https://discord.com/invite/abc');
assert.equal(discordInvite('http://discord.gg/lumina'), null);
assert.equal(discordInvite('https://discord.gg.golpe.com/x'), null);
assert.equal(discordInvite('javascript:alert(1)'), null);
assert.equal(discordInvite(''), null);
assert.equal(discordInvite(undefined), null);
console.log('menu lateral: ok');
