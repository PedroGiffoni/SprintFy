# Revisão Impeccable — 14 de dezembro de 2026

As 15 propostas foram aprovadas pelo Pedro. Mudanças locais na branch DeveloperV5.

| Item | Implementação |
| --- | --- |
| 01 | Confirmação ao fechar a criação de tarefa pelo botão, Esc ou clique externo. |
| 02 | A criação guarda o identificador retornado e retoma os comentários pendentes sem criar outra tarefa. Não oferece garantia de entrega única se o servidor aceitar a requisição e a resposta se perder. |
| 03 | Esc restaura o nome original da coluna antes de encerrar a edição. |
| 04 | O cancelamento do limite WIP foi corrigido na revisão inicial. Em atualização posterior aprovada, o controle WIP foi retirado da interface. |
| 05 | Indicadores ágeis usam as cores dos temas existentes. |
| 06 | Confirmações compartilham um diálogo com foco inicial em Cancelar. |
| 07 | Nova tarefa usa dialog nativo modal para manter o foco. |
| 08 | Filtros de quadros aceitam setas, Home e End. |
| 09 | Busca de quadros tem destaque no contêiner ao receber foco. |
| 10 | Exclusão de quadros explica a retirada da lista de ativos e preservação dos dados, conforme o backend. |
| 11 | Botões de fixação, filtros e botões de ícone têm área mínima de 44px em dispositivos de toque. |
| 12 | Lista de quadros usa espaçamento menor, quebra de nomes e rolagem contida em telas pequenas. |
| 13 | Confirmações e indicadores adotam as variáveis visuais existentes. Escopo limitado aos componentes alterados. |
| 14 | Planejamento passa a carregar sob demanda. |
| 15 | Estilos de quadros e planejamento separados em plans-and-planner.css, preservando a ordem de aplicação. |

## Verificação

- Compilação de produção concluída.
- ESLint concluído.
- 24 testes unitários passaram.
- Dois testes no Chrome passaram, em 390 e 1280px, cobrindo foco inicial, ciclo de teclado, Esc, retorno do foco e largura da confirmação.
- Validação visual completa das telas autenticadas ainda pendente.
- A compilação mantém aviso de arquivo JavaScript principal acima de 500 kB.
- A auditoria inicial informou 12 pacotes vulneráveis. Após atualização autorizada, npm audit confirmou zero alertas em 14/12/2026.
- Nenhum commit ou deploy realizado.

## Atualização de segurança autorizada

- React Router DOM atualizado para 7.18.7.
- Zod atualizado para 4.6.7 e resolvers para 7.0.16.
- TypeScript ESLint atualizado para 8.75.0.
- Dependências indiretas atualizadas no lockfile, incluindo cross-spawn 7.1.2, ws 8.23.2 e Minimatch 11.0.13 na cadeia do TypeScript ESLint.
- Formulário de tarefas distingue tipos de entrada e saída do Zod 4. Esquema extraído para taskSchema.ts para testar conversão de prioridade, mensagens e limites.
- 27 testes passaram. O Vitest informou demora ao encerrar dois servidores Vite após os testes.
- Zero alertas conhecidos no npm audit para as dependências do frontend. Essa verificação não abrange o backend ou os serviços publicados.
