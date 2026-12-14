# Testes de ponta a ponta (Playwright)

Fase 4 do beta fechado (B9). São as jornadas do aluno no navegador de verdade, em dois tamanhos de tela: computador (Desktop Chrome) e celular (Pixel 7).

## Como rodar

```powershell
cd lumina-app
npx playwright install chromium   # só na primeira vez (~130 MB)
npm run test:e2e
```

- O Playwright sobe o app sozinho na porta 5190, separada da 5174 do dia a dia.
- Para ver o navegador: `npx playwright test --headed`.
- Para um só arquivo: `npx playwright test acesso`.
- Quando um teste falha, a captura de tela e o trace ficam em `test-results/`. Para abrir o trace: `npx playwright show-trace <arquivo>`.
- Na CI, o job `app-e2e` roda em todo PR e guarda o relatório por 7 dias quando falha.

## A API é simulada

O app aponta para um endereço falso (`http://api.e2e.test`). `e2e/mock-api.ts` atende cada chamada dentro do navegador do teste. Assim:

- **nada chega ao banco**, que hoje é o de produção;
- não precisa de API rodando, chave de IA nem conta de teste;
- os testes são rápidos e não oscilam.

O fixture `api`:

- `api.signIn(user?)` entra direto, como a aluna padrão (`makeUser`);
- `api.on(método, caminho, resposta)` define uma resposta. O caminho pode ser uma regex, e a resposta pode ser uma função `({ body, url }) => …` ou `{ status, body }`;
- `api.calls` guarda o que o app pediu, para conferir o corpo enviado;
- uma chamada sem resposta definida recebe 404. Com `E2E_DEBUG=1`, a lista dessas chamadas aparece no fim do teste;
- todo teste falha se a página tiver um erro de JavaScript.

Os dados reaproveitáveis ficam em `e2e/fixtures.ts`:

- `shell`: avisos, salas e convites vazios;
- `newStudent`: aluna sem cronograma e sem respostas;
- `questionBank`: banco com uma questão de múltipla escolha.

Limite: a simulação só garante que o app conversa com a API do jeito que *ele* espera. Uma mudança de formato na API passa aqui e quebra em produção. Os testes da API (vitest) cobrem o outro lado.

## Jornadas cobertas (14/12/2026)

| Arquivo | Jornada |
|---|---|
| `acesso.spec.ts` | Sem login vai para `/login`; login com e-mail e senha chega ao painel; senha errada mostra o erro |
| `jornadas-aluno.spec.ts` | Aluna nova vê "Seu dia ainda está livre" e chega ao cronograma; responde uma questão do banco e acerta; erra e vê a alternativa correta |

## Próximas jornadas

- Criar o cronograma.
- Fazer e entregar um simulado.
- Enviar uma redação.
- Conversar com a LuminIA.
- Primeiro acesso guiado (Fase 2).
- Feedback (Fase 3).

Cada nova tela que entra no beta deve ganhar a sua jornada.
