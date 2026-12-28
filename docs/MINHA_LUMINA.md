# Minha LUMINA (personalização)

Tela `/app/minha-lumina`. Todos os perfis mudam a aparência e o menu; painel e personagem são só do aluno.

- **Aparência:** tema claro, escuro ou automático (segue o aparelho), seis cores de destaque e três tamanhos de letra.
- **Menu:** até 8 telas favoritas no topo; com alguma favorita, as outras ficam recolhidas em "Outras ferramentas". A estrela também aparece no próprio menu.
- **Painel:** o aluno escolhe quais blocos vê e em que ordem. O próximo passo fica sempre no topo.
- **Personagem:** vaga-lume, cometa, lua ou farol, com nome. São desenhos próprios em SVG (`components/companion/Companion.tsx`).

## Luz do personagem

Vem do mapa de domínio (`lib/companion.ts`), não de tempo de uso nem de XP. Assunto **dominado** vale 2 pontos; **praticando**, 1. Assunto que passa a pedir reforço deixa de contar.

| Fase | Pontos somados |
|---|---|
| Faísca | 0 |
| Centelha | 2 |
| Chama | 10 |
| Clarão | 30 |
| Constelação | 70 |

Cada área do ENEM tem uma luz de 0 a 4 (1, 4, 10 e 20 pontos). Redação não entra: não tem mapa de domínio.

## Onde fica guardado

Tabela `user_preferences` (uma linha por pessoa, JSON), rotas `GET` e `PATCH /users/me/preferences`. As opções válidas estão em `lumina-backend/src/users/preferences.ts` e em `lumina-app/src/lib/preferences.ts`; `test/minha-lumina.check.ts` falha se as listas ficarem diferentes. Opção nova não precisa de migration.

O app guarda uma cópia no aparelho. Se a API não responder, a mudança vale só ali e é enviada na próxima vez que a pessoa abrir o app.

**Migration:** `20261228180000_minha_lumina`, só acrescenta a tabela. Aplique **antes** do deploy da API, porque a exclusão da conta e a cópia dos dados (LGPD) leem essa tabela.

## Tema escuro

As telas não têm classes `dark:`. O bloco `html.dark` de `src/index.css` troca as variáveis de cor:

- `bg-white` e `bg-graphite` usam `--background-color-*`, separadas das cores de texto;
- texto grafite sobre a cor de destaque continua escuro;
- cor do Tailwind usada em tela nova precisa da versão escura nesse bloco (o mesmo teste avisa).

Login, cadastro, folhas de impressão e o papel impresso ficam sempre claros. O quadro branco também tem fundo claro.
