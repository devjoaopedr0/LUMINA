// Só para conferência local: a API aceita o app aberto em um endereço por perfil
// (aluno.localhost, professor.localhost...), cada um com o seu login.
import { spawn } from 'node:child_process';

const perfis = ['aluno', 'professor', 'coordenacao', 'direcao', 'admin'];
const origins = ['http://localhost:5174', ...perfis.map((p) => `http://${p}.localhost:5174`)];

const child = spawn('npm', ['run', 'start:dev'], {
  cwd: new URL('..', import.meta.url),
  stdio: 'inherit',
  shell: true,
  env: { ...process.env, CORS_ORIGIN: origins.join(',') },
});
child.on('exit', (code) => process.exit(code ?? 0));
