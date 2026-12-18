export const ROLE_LABELS: Record<string, string> = {
  admin: "Administrador",
  manager: "Gestor",
  supplier: "Profissional",
};

const PERMISSION_LABELS: Record<string, string> = {
  create_tasks: "Criar e editar tarefas",
  configure_cards: "Configurar campos dos cards",
  manage_sprints: "Gerenciar sprints",
  reopen_sprints: "Reabrir sprints",
  manage_suppliers: "Gerenciar profissionais",
  change_rates: "Alterar tarifas",
  approve_hours: "Aprovar e rejeitar horas",
  view_financial: "Consultar dados financeiros",
  export_financial: "Exportar dados financeiros",
  export_data: "Exportar dados",
  manage_users: "Gerenciar usuários",
  manage_planning: "Gerenciar quadros e planejamento",
  manage_capacity: "Gerenciar capacidade da equipe",
  manage_workflows: "Configurar transições de tarefas",
  manage_automation: "Gerenciar automações",
  manage_integrations: "Gerenciar integrações",
};

export const roleLabel = (role: string) => ROLE_LABELS[role] ?? "Perfil indisponível";
export const permissionLabel = (permission: string) => PERMISSION_LABELS[permission] ?? "Permissão adicional";
