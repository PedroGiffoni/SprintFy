# Contexto de tarefas e sincronização do Kanban

## Comportamento

A O.S. é preenchida pelo quadro e permanece somente leitura na criação. O backend rejeita criação sem O.S. no quadro e com contrato divergente. Projetos permanecem limitados à O.S. selecionada. O profissional elegível precisa estar ativo, com conta ativa membro do quadro e vínculo com a mesma O.S. O parâmetro `assignable=true` na consulta de profissionais fornece esse conjunto, sem alterar o filtro de consulta de cards já existentes. O responsável anterior pode ser mantido em uma tarefa antiga.

O editor mantém apenas a criação de etiquetas livres. As tags de sprint e projeto são derivadas dos vínculos do card. Etiquetas antigas não são apagadas.

A rolagem automática do arraste usa aceleração 2, intervalo 20 ms, borda de 8% e compensação de deslocamento de layout desativada. Apenas o contêiner Kanban pode ser rolado automaticamente.

## Atualizações e notificações

`GET /api/v1/workspace/updates` estabelece uma revisão inicial sem reproduzir eventos antigos. Consultas com `after` retornam até 100 revisões por página, com continuidade, limitadas aos quadros acessíveis ao usuário. Profissionais recebem somente o sinal para atualizar dados; detalhes de mudança de status são restritos a admin e gestor. As notificações de status no sino são destinadas a esses perfis, respeitando acesso ao quadro e excluindo o autor da alteração. Não são adicionados novos destinatários de e-mail ou Web Push.

O frontend consulta a cada 30 segundos, apenas com a página visível, e consulta ao retornar. Não recarrega a página, não limpa filtros nem reinicia o cursor ao concluir uma operação local. Dados pendentes são aplicados após encerrar o arraste ou a edição visível. Avisos listam todas as mudanças novas recebidas e podem ser dispensados. A retomada da página usa uma nova referência, evitando avisos de eventos ocorridos enquanto ela estava oculta.

## Validação e limites

| Verificação local | Resultado |
| --- | --- |
| Frontend · `npm test` | 54 testes aprovados |
| Backend · contexto de tarefas, profissionais e notificações | 15 testes aprovados |
| Chrome · contexto, duas sessões, rolagem, Kanban, cadastros e sprint | 15 testes aprovados |
| Compilação de produção | Aprovada, com aviso de tamanho descrito abaixo |
| ESLint · sincronização, seus testes e AppShell | Aprovado |


- Testes de backend com clientes separados verificam O.S. obrigatória, contrato divergente, profissional fora do contrato ou do quadro, acesso aos eventos, destinatários por papel e ausência de duplicação/reprodução inicial.
- Testes do frontend verificam intervalo, retomada da página, papéis, arraste e preservação de formulário.
- Testes Chrome usam respostas simuladas e duas páginas com sessões independentes: arraste em uma página, atualização da outra após 30 segundos e aviso apenas ao perfil permitido. Há verificação da velocidade de rolagem e do formulário com O.S. fixa.
- Compilação mantém o aviso já existente de JavaScript acima de 500 kB. Backend de testes usa SQLite; não substitui E2E com PostgreSQL.
- A checagem ampliada de catálogo, aceitação e histórico encontrou falhas antigas. Uma cópia isolada do commit anterior `88982d6` reproduziu 14 falhas e 9 aprovações nesses arquivos, incluindo criação de quadros/catálogo e transições do fluxo legado. Não se declara a suíte completa aprovada.
- Alterações implementadas localmente; publicação requer atualização conjunta de frontend e backend, sem migração.
