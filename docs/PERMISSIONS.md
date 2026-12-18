# Permissões

Existem três perfis: administrador, gestor e profissional. Somente o administrador aprova ou rejeita horas. Gestores administram o trabalho da equipe terceirizada; suas ações financeiras dependem das concessões e das restrições de papel e escopo do servidor. Concessões antigas de aprovação não permitem a um gestor decidir horas.

| Ação | Regra |
| --- | --- |
| Criar/editar tarefa | create_tasks, administrador ou gestor |
| Excluir/arquivar card | administrador e gestor nos quadros acessíveis; profissional somente nos cards atribuídos à própria conta. Preserva histórico e horas e impede arquivar pais com filhos ativos |
| Configurar card individual | create_tasks ou configure_cards |
| Gerenciar sprint | manage_sprints, administrador ou gestor |
| Reabrir sprint | manage_sprints e reopen_sprints, com justificativa |
| Cadastrar/editar profissional | admin/manager e manage_suppliers |
| Criar versão de tarifa | admin/manager e change_rates |
| Ver tarifa/custo | admin/manager e view_financial |
| Aprovar/rejeitar horas | somente admin; a API também exige approve_hours |
| Exportar operacional | administrador ou gestor com export_data; profissional não consulta nem exporta relatórios |
| Exportar financeiro | admin/manager, export_data, view_financial e export_financial |
| Gerenciar concessões/criar usuários | somente administrador; listagens exigem manage_users |
| Criar releases, componentes, dependências e capacidade | manage_planning e manage_capacity; concessões explícitas para gestores |
| Configurar transições e automações | manage_workflows e manage_automation; validações nativas não são removíveis |
| Atribuir responsável em regra automática | manage_workflows ou manage_automation; somente contas ativas de administrador ou gestor, sem mudar a atribuição do profissional |
| Criar widgets pessoais | usuário autenticado; profissional recebe apenas dados do próprio escopo |
| Compartilhar visualização/widget | manage_planning; compartilhamento não concede acesso a custos |
| Grupos internos | descontinuados; cadastros e alterações pela API retornam 410 e os registros históricos permanecem no banco |
| Acesso profissional a quadros | deriva das O.S. do cadastro profissional ativo; criação e vínculo de conta não usam seleção manual de quadro |
| Acesso do gestor por O.S. | administrador seleciona várias O.S. na criação/edição; libera os quadros ativos correspondentes e novos quadros dessas O.S. Retirar uma O.S. remove suas participações; vínculos manuais fora das O.S. retiradas são preservados |
| Acompanhar atividade/receber notificações | somente atividades visíveis no escopo atual; notificações revalidam acesso em cada consulta |
| Gerenciar assinatura de filtro | usuário autenticado administra somente as próprias assinaturas; resultados e notificações usam o escopo atual, inclusive profissional |
| Informar horas | somente conta supplier vinculada ao profissional atualmente atribuído |
| Mover cards | gestor/administrador ou profissional atribuído; regras nativas permanecem obrigatórias |
| Concluir/reabrir tarefa concluída | somente gestor/administrador; conclusão exige aprovação atual; reabertura exige justificativa |

A migração 0060 converte contas internal em manager e remove approve_hours das contas não administradoras, preservando identidade e histórico. Editar campos personalizados também exige o perfil em editable_by e visible_to; as regras nativas nunca são configuráveis. Profissional não recebe schemas/valores ocultos para seu perfil. Campos de referência são validados no servidor, incluindo anexos pertencentes ao mesmo card.

A migração 0061 registra as O.S. dos gestores a partir dos quadros ativos aos quais já pertencem, sem remover participações. Somente administradores editam a seleção e as concessões em `/users/{id}/manager-access`; a alteração é atômica e auditada. A seleção não concede aprovação de horas. O gerenciamento manual de membros de quadros continua disponível.

Revogar concessão afeta a próxima requisição, inclusive de sessão já autenticada. A interface pode exigir recarregamento para atualizar a navegação; o servidor já recusa a operação. Arquivos baixados anteriormente não podem ser revogados retroativamente.
Profissional não acessa /reports/* ou /exports/*, em nenhum formato, nem por URL direta. A navegação oculta Relatórios; o backend retorna 403 inclusive para cards próprios. A visão geral e as tarefas próprias continuam disponíveis.
