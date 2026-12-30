import assert from 'node:assert/strict';
import { accountErrors, currentScreen, nextChoice, previousScreen, progressOf, resolveScreen, signupProgress, signupScreens, suggestedUniversities, suggestUsername, type SignupUser } from '../src/lib/signup-flow.ts';

const user = (over: Partial<SignupUser> = {}): SignupUser => ({ emailVerified: true, hasPassword: true, signupStep: 'PLAN', ...over });

// Ordem: conta, e-mail, pagamento e só então as escolhas.
assert.deepEqual(signupScreens('STUDENT'), ['conta', 'email', 'plano', 'curso', 'vestibulares', 'universidade']);
assert.deepEqual(signupScreens('STUDENT', true), ['conta', 'plano', 'curso', 'vestibulares', 'universidade']);
assert.deepEqual(signupScreens('TEACHER'), ['conta', 'email', 'materias']);
assert.deepEqual(signupScreens('INSTITUTION'), ['conta', 'email', 'instituicao']);

// Retoma de onde parou; o e-mail vem antes de qualquer etapa.
assert.equal(currentScreen(user({ emailVerified: false })), 'email');
assert.equal(currentScreen(user()), 'plano');
assert.equal(currentScreen(user({ signupStep: 'SUBJECTS' })), 'materias');
// Conta antiga (null) e API antiga (sem o campo): nada a refazer.
assert.equal(currentScreen(user({ signupStep: null })), null);
assert.equal(currentScreen({ emailVerified: false, hasPassword: true }), null);

// O endereço não pula o pagamento, mas reabre escolhas já feitas.
assert.equal(resolveScreen(user(), 'universidade'), 'plano');
assert.equal(resolveScreen(user({ signupStep: 'UNIVERSITY' }), 'curso'), 'curso');
assert.equal(resolveScreen(user({ signupStep: 'COURSE' }), 'vestibulares'), 'curso');
assert.equal(resolveScreen(user({ signupStep: 'TRACKS' }), 'plano'), 'vestibulares');
assert.equal(resolveScreen(user({ signupStep: 'TRACKS' }), undefined), 'vestibulares');

assert.equal(previousScreen('curso'), null);
assert.equal(previousScreen('plano'), null);
assert.equal(previousScreen('universidade'), 'vestibulares');
assert.equal(nextChoice('curso'), 'vestibulares');
assert.equal(nextChoice('universidade'), null);

assert.deepEqual(signupProgress('conta', 'STUDENT'), { position: 1, total: 6, label: 'Sua conta' });
assert.deepEqual(progressOf('plano', user()), { position: 3, total: 6, label: 'Plano e pagamento' });
assert.deepEqual(progressOf('plano', user({ hasPassword: false })), { position: 2, total: 5, label: 'Plano e pagamento' });

assert.equal(suggestUsername('Márcia', 'de Souza Lima'), 'marcia.lima');
assert.equal(suggestUsername('Ana', ''), 'ana');
const valid = { firstName: 'Marina', lastName: 'Teste', username: 'marina.teste', email: 'marina@e2e.com', password: 'SenhaForte123', acceptTerms: true };
assert.deepEqual(accountErrors(valid), {});
assert.deepEqual(Object.keys(accountErrors({ firstName: 'M', lastName: '', username: 'márcia lima', email: 'x', password: '123', acceptTerms: false })), ['firstName', 'lastName', 'username', 'email', 'password', 'acceptTerms']);

assert.deepEqual(suggestedUniversities(['ENEM', 'FUVEST', 'UNICAMP']), ['USP', 'Unicamp']);

console.log('cadastro em etapas: ok');
