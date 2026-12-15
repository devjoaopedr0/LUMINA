import { test, expect } from './mock-api';
import { newStudent } from './fixtures';

/** Botão "Feedback": vai por e-mail para a equipe (a API responde { sent: true }). */
test.describe('feedback', () => {
  test('envia com o tipo, a mensagem e a tela, e confirma', async ({ page, api }) => {
    await api.signIn();
    newStudent(api);
    api.on('POST', '/feedback', { sent: true });
    await page.goto('/app');

    await page.getByRole('button', { name: 'Enviar feedback' }).click();
    await expect(page.getByText('Vai direto para o e-mail da equipe da Lumina')).toBeVisible();
    await page.getByRole('radio', { name: 'Ideia ou sugestão' }).click();
    await page.getByRole('textbox').fill('Queria um modo escuro no banco de questões.');
    await page.getByRole('button', { name: 'Enviar', exact: true }).click();

    await expect(page.getByText('Recebido, obrigado!')).toBeVisible();
    const sent = api.calls.find((c) => c.method === 'POST' && c.path === '/feedback');
    expect(sent?.body).toEqual({ kind: 'IDEA', message: 'Queria um modo escuro no banco de questões.', page: '/app' });
  });

  test('se o e-mail não sai, avisa e mantém o texto para tentar de novo', async ({ page, api }) => {
    await api.signIn();
    newStudent(api);
    api.on('POST', '/feedback', { status: 503, body: { message: 'Não conseguimos enviar seu feedback agora. Tente de novo em alguns minutos.' } });
    await page.goto('/app');

    await page.getByRole('button', { name: 'Enviar feedback' }).click();
    await page.getByRole('textbox').fill('O simulado travou na questão 12.');
    await page.getByRole('button', { name: 'Enviar', exact: true }).click();

    await expect(page.getByRole('alert')).toHaveText('Não conseguimos enviar seu feedback agora. Tente de novo em alguns minutos.');
    await expect(page.getByRole('textbox')).toHaveValue('O simulado travou na questão 12.');
  });
});
