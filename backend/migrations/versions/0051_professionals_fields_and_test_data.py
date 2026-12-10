"""Add max_hours and order_codes to suppliers, and seed test professionals and Kanban activities from monthly report."""

import json
from datetime import datetime, timezone
import sqlalchemy as sa
from alembic import op

revision = "0051"
down_revision = "0050"
branch_labels = None
depends_on = None

PROFESSIONALS = [
    ("Esdras Fernandes Fermon", "esdras.fermon@qualificarti.exemplo.br", "Engenharia de Dados", "Especialista", 160, 18097, ["OS 04"]),
    ("Francisco Aislan da Silva Freitas", "francisco.freitas@qualificarti.exemplo.br", "Ciência de Dados", "Especialista", 160, 17149, ["OS 01", "OS 02", "OS 05"]),
    ("Isabella Calazans Cunha", "isabella.cunha@qualificarti.exemplo.br", "Business Intelligence", "Pleno", 160, 9297, ["OS 04"]),
    ("João Victor Dantas Jardim", "joao.jardim@qualificarti.exemplo.br", "Soluções de Dados", "Pleno", 160, 9873, ["OS 05"]),
    ("Luigi Taisuke Fleming Amadeu Terada", "luigi.terada@qualificarti.exemplo.br", "Engenharia de Dados", "Sênior", 160, 16531, ["OS 05"]),
    ("Marcel Pereira da Costa", "marcel.costa@qualificarti.exemplo.br", "Soluções de Dados", "Pleno", 160, 9873, ["OS 06"]),
    ("Marcos André Gomes de Melo Junior", "marcos.melo@qualificarti.exemplo.br", "Soluções de Dados", "Especialista", 160, 14205, ["OS 04"]),
    ("Marlon Vinícius Marmentini", "marlon.marmentini@qualificarti.exemplo.br", "Engenharia de Dados", "Especialista", 160, 18097, ["OS 05"]),
    ("Moisés Alcântara Madeira", "moises.madeira@qualificarti.exemplo.br", "Soluções de Dados", "Sênior", 160, 12178, ["OS 03"]),
    ("Roberto dos Santos Cardoso", "roberto.cardoso@qualificarti.exemplo.br", "Business Intelligence", "Pleno", 160, 9297, ["OS 05"]),
    ("Vadjo Victor Ribeiro Araújo", "vadjo.araujo@qualificarti.exemplo.br", "Business Intelligence", "Pleno", 160, 9297, ["OS 05"]),
]

# (os_code, project_name, professional_name, sprint_tag, service_name, title, hours, status, priority, due)
TEST_ACTIVITIES = [
    # OS 03 - Capacita Dados
    ("OS 03", "Capacita Dados (trilha)", "Moisés Alcântara Madeira", "Sprint 10", "Design instrucional e conteúdo educacional",
     "Pesquisa de princípios de microlearning e aplicação à capacitação corporativa em dados", 4.0, "done", 2, "2026-11-05"),
    ("OS 03", "Capacita Dados (trilha)", "Moisés Alcântara Madeira", "Sprint 10", "Design instrucional e conteúdo educacional",
     "Análise de granularidade conceitual e pré-requisitos das microaulas", 4.0, "done", 3, "2026-11-06"),
    ("OS 03", "Capacita Dados (trilha)", "Moisés Alcântara Madeira", "Sprint 10", "Design instrucional e conteúdo educacional",
     "Revisão da matriz pedagógica do módulo introdutório de Literacia em Dados v1.0", 5.0, "review", 1, "2026-11-12"),
    ("OS 03", "Capacita Dados (trilha)", "Moisés Alcântara Madeira", "Sprint 10", "Estudo e pesquisa para qualidade técnica (P&D)",
     "Pesquisa e experimentação de conteúdo 3D com Three.js e WebGL para trilhas", 5.0, "production", 3, "2026-11-18"),
    ("OS 03", "Capacita Dados (trilha)", "Moisés Alcântara Madeira", "Sprint 11", "Documentação técnica e reprodutibilidade",
     "Padronização, reutilização e validação dos roteiros de microlearning", 8.0, "todo", 2, "2026-11-25"),
    ("OS 03", "Capacita Dados (trilha)", "Moisés Alcântara Madeira", "Sprint 11", "Design instrucional e conteúdo educacional",
     "Transposição de roteiros extensos em microaulas com recursos audiovisuais", 6.0, "backlog_sprint", 3, "2026-12-04"),
    ("OS 03", "Capacita Dados (trilha)", "Moisés Alcântara Madeira", "Sprint 12", "Design instrucional e conteúdo educacional",
     "Consolidação de resultados do ciclo e backlog futuro de conteúdos", 4.0, "backlog", 4, "2026-12-15"),

    # OS 04 - MVP Parceiros de Negócio
    ("OS 04", "Mensageria", "Esdras Fernandes Fermon", "Sprint 7", "Sustentação e manutenção de pipelines",
     "Estabilização do processo das actions do CDI", 8.0, "done", 1, "2026-11-04"),
    ("OS 04", "Mensageria", "Esdras Fernandes Fermon", "Sprint 7", "Orquestração, automação e DataOps",
     "Refatoração dos delimitadores para tabelas e colunas nos metadados do CDI", 16.0, "production", 2, "2026-11-14"),
    ("OS 04", "Mensageria", "Esdras Fernandes Fermon", "Sprint 7", "Coleta, integração e ingestão de dados",
     "Stage originária do DM do Totvs", 16.0, "todo", 2, "2026-11-22"),
    ("OS 04", "Gestão de Documentos", "Marcos André Gomes de Melo Junior", "Sprint 8", "Sustentação e correção de produtos",
     "Correções e estabilização no Gerador de Documentos", 24.0, "done", 1, "2026-11-09"),
    ("OS 04", "Gestão de Documentos", "Marcos André Gomes de Melo Junior", "Sprint 8", "Desenvolvimento de aplicações web e mobile",
     "Desenvolvimento do App de Justificativa Orçamentária", 16.0, "production", 1, "2026-11-20"),
    ("OS 04", "Gestão de Documentos", "Isabella Calazans Cunha", "Sprint 8", "Criação e evolução de dashboards e relatórios",
     "Evolução de dashboards, administração de BI e validação com stakeholders", 18.0, "review", 2, "2026-11-16"),
    ("OS 04", "Mensageria", "Isabella Calazans Cunha", "Sprint 8", "Estudo e pesquisa para qualidade técnica (P&D)",
     "Pesquisa técnica e alinhamentos de cerimônias ágeis da O.S. 04", 6.0, "backlog_sprint", 3, "2026-12-05"),

    # OS 05 - Sustentação de BI
    ("OS 05", "Conecta CAF", "Francisco Aislan da Silva Freitas", "Sprint 10", "Modelagem e armazenamento de dados",
     "2.3 Filtro do Ceará, validação e quarentena em contagem do CAF", 10.0, "done", 2, "2026-11-05"),
    ("OS 05", "Conecta CAF", "Francisco Aislan da Silva Freitas", "Sprint 10", "Modelagem e armazenamento de dados",
     "2.4 Minimização, faixa etária e sufixo do número do CAF", 10.0, "done", 2, "2026-11-07"),
    ("OS 05", "Conecta CAF", "Francisco Aislan da Silva Freitas", "Sprint 10", "Modelagem e armazenamento de dados",
     "2.5 Base versionada por esquema: grão de CAF, catálogo, dicionário e agregados por Município", 10.0, "review", 1, "2026-11-12"),
    ("OS 05", "Conecta CAF", "Francisco Aislan da Silva Freitas", "Sprint 10", "Modelagem e armazenamento de dados",
     "2.6 Portão de publicação, manifesto da carga e publicação atômica (art. 18)", 20.0, "production", 1, "2026-11-19"),
    ("OS 05", "Conecta CAF", "Francisco Aislan da Silva Freitas", "Sprint 10", "Modelagem e armazenamento de dados",
     "2.8 Simulador do serviço do órgão gestor", 10.0, "todo", 3, "2026-11-26"),

    ("OS 05", "OS Manager", "João Victor Dantas Jardim", "Sprint 10", "Desenvolvimento de aplicações web e mobile",
     "Análise de melhorias e remoção de campos na tela de Indicadores do OS Manager", 16.0, "done", 2, "2026-11-06"),
    ("OS 05", "OS Manager", "João Victor Dantas Jardim", "Sprint 10", "Sustentação e correção de produtos",
     "Correção do cálculo do IALOC nos Indicadores do OS Manager", 8.0, "done", 1, "2026-11-08"),
    ("OS 05", "OS Manager", "João Victor Dantas Jardim", "Sprint 10", "Desenvolvimento de aplicações web e mobile",
     "Inclusão de profissionais em massa nos Indicadores do OS Manager", 8.0, "review", 2, "2026-11-14"),
    ("OS 05", "OS Manager", "João Victor Dantas Jardim", "Sprint 10", "Desenvolvimento de aplicações web e mobile",
     "Estrutura base e banco de dados da Avaliação da Maturidade de Gestão", 8.0, "production", 2, "2026-11-21"),

    ("OS 05", "Gestão de Iniciativas (UIEO)", "Marlon Vinícius Marmentini", "Sprint 10", "Orquestração, automação e DataOps",
     "UIEO - Consolidação das stages SQL, validações técnicas e contrato da superfato", 10.0, "done", 1, "2026-11-06"),
    ("OS 05", "Gestão de Iniciativas (UIEO)", "Marlon Vinícius Marmentini", "Sprint 10", "Orquestração, automação e DataOps",
     "UIEO - Configuração das seis mensagens, contratos HTML e testes controlados no CDI", 14.0, "production", 1, "2026-11-17"),
    ("OS 05", "FLUIG Jurídico", "Marlon Vinícius Marmentini", "Sprint 10", "Modelagem e armazenamento de dados",
     "FLUIG - Consolidação do modelo corporativo em BIM/SQL e validação com Planeja", 8.0, "review", 2, "2026-11-15"),
    ("OS 05", "Gestão de Iniciativas (UIEO)", "Marlon Vinícius Marmentini", "Sprint 10", "Orquestração, automação e DataOps",
     "UIEO - Correção estrutural OpenXML das seis planilhas de homologação e hashes", 8.0, "todo", 2, "2026-11-24"),

    ("OS 05", "Planeja", "Roberto dos Santos Cardoso", "Sprint 10", "Publicação, versionamento e controle de ambientes",
     "Ajustes solicitados e publicação da versão atualizada do BI Planeja em homologação", 7.0, "done", 2, "2026-11-06"),
    ("OS 05", "Planeja", "Roberto dos Santos Cardoso", "Sprint 10", "Documentação técnica e reprodutibilidade",
     "Documentação do BI Planeja e organização para o repositório Git", 8.0, "review", 3, "2026-11-13"),
    ("OS 05", "Gestão de Iniciativas (UIEO)", "Roberto dos Santos Cardoso", "Sprint 10", "Modelagem de datasets e indicadores",
     "Migração do painel Gestão das Iniciativas para o modelo estrela do CDI", 10.25, "production", 2, "2026-11-20"),
    ("OS 05", "Planeja", "Roberto dos Santos Cardoso", "Sprint 11", "Levantamento e diagnóstico de demandas analíticas",
     "Insumos e desenvolvimento da versão 06 do BI Planeja", 5.25, "backlog_sprint", 3, "2026-12-03"),

    ("OS 05", "Farol Estratégico", "Vadjo Victor Ribeiro Araújo", "Sprint 11", "Documentação técnica e reprodutibilidade",
     "Atualização do Manual técnico, notas de versão do Farol Estratégico e Guia do usuário", 8.75, "done", 3, "2026-11-05"),
    ("OS 05", "FLUIG Jurídico", "Vadjo Victor Ribeiro Araújo", "Sprint 10", "Criação e evolução de dashboards e relatórios",
     "Extração de consultas F200/F500/F700, modelagem estrela e criação de visuais do Fluig", 14.0, "production", 1, "2026-11-18"),
    ("OS 05", "SebraeTec", "Vadjo Victor Ribeiro Araújo", "Sprint 10", "Capacitação e transferência de conhecimento",
     "Passagem de conhecimento e extração dos dados consolidados do SebraeTec no GitLab", 2.75, "todo", 3, "2026-11-22"),
    ("OS 05", "CDI", "Vadjo Victor Ribeiro Araújo", "Sprint 10", "Administração e configuração de plataformas de dados",
     "Reconfiguração do gateway Power BI Service, VPN Forcepoint e guia de falhas comuns", 8.75, "backlog_sprint", 2, "2026-12-02"),
    ("OS 05", "SebraeTec", "Luigi Taisuke Fleming Amadeu Terada", "Sprint 10", "Alinhamentos técnicos e cerimônias ágeis",
     "Repasse de atividades do SebraeTec e alinhamentos técnicos com o time", 10.0, "backlog", 4, "2026-12-10"),

    # OS 06 - Gestão da Estratégia
    ("OS 06", "Farol Estratégico", "Marcel Pereira da Costa", "Sprint 10", "Stakeholders, papéis e governança",
     "[SEBRAE CE] Gestão de time, portfólio de projetos, delivery e relacionamento", 24.0, "production", 2, "2026-11-28"),
    ("OS 06", "Farol Estratégico", "Marcel Pereira da Costa", "Sprint 11", "Planejamento, roadmap e capacidade",
     "[SEBRAE CE] Acompanhamento de entregas das O.S. e indicadores do contrato", 12.0, "backlog_sprint", 3, "2026-12-10"),
]


def upgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    supplier_cols = {col["name"] for col in inspector.get_columns("suppliers")}
    with op.batch_alter_table("suppliers") as batch:
        if "max_hours" not in supplier_cols:
            batch.add_column(sa.Column("max_hours", sa.Integer(), nullable=True))
        if "order_codes" not in supplier_cols:
            batch.add_column(sa.Column("order_codes", sa.JSON(), nullable=False, server_default="[]"))

    now_iso = datetime.now(timezone.utc).isoformat()
    admin_id = bind.execute(sa.text("SELECT id FROM users WHERE role = 'admin' ORDER BY id LIMIT 1")).scalar()
    if admin_id is None:
        return

    # 1. Upsert all 11 professionals with cargo, senioridade, max_hours, order_codes and ARP rate
    supplier_ids = {}
    for name, email, function, seniority, max_hours, rate_cents, order_codes in PROFESSIONALS:
        existing_id = bind.execute(
            sa.text("SELECT id FROM suppliers WHERE LOWER(name) = LOWER(:name) LIMIT 1"),
            {"name": name},
        ).scalar()
        if existing_id is None:
            bind.execute(
                sa.text(
                    "INSERT INTO suppliers (name, function, email, seniority, max_hours, order_codes, active) "
                    "VALUES (:name, :function, :email, :seniority, :max_hours, :order_codes, TRUE)"
                ),
                {
                    "name": name,
                    "function": function,
                    "email": email,
                    "seniority": seniority,
                    "max_hours": max_hours,
                    "order_codes": json.dumps(order_codes),
                },
            )
            existing_id = bind.execute(
                sa.text("SELECT id FROM suppliers WHERE LOWER(name) = LOWER(:name) ORDER BY id DESC LIMIT 1"),
                {"name": name},
            ).scalar()
            bind.execute(
                sa.text(
                    "INSERT INTO supplier_hourly_rates (supplier_id, cents, created_at, author_id, reason) "
                    "VALUES (:supplier_id, :cents, :created_at, :author_id, :reason)"
                ),
                {
                    "supplier_id": existing_id,
                    "cents": rate_cents,
                    "created_at": now_iso,
                    "author_id": admin_id,
                    "reason": "Tabela ARP 027/2025 (carga inicial de teste)",
                },
            )
        else:
            bind.execute(
                sa.text(
                    "UPDATE suppliers SET function = :function, seniority = :seniority, "
                    "max_hours = :max_hours, order_codes = :order_codes WHERE id = :id"
                ),
                {
                    "function": function,
                    "seniority": seniority,
                    "max_hours": max_hours,
                    "order_codes": json.dumps(order_codes),
                    "id": existing_id,
                },
            )
        rate_id = bind.execute(
            sa.text("SELECT id FROM supplier_hourly_rates WHERE supplier_id = :supplier_id ORDER BY id DESC LIMIT 1"),
            {"supplier_id": existing_id},
        ).scalar()
        if rate_id is None:
            bind.execute(
                sa.text(
                    "INSERT INTO supplier_hourly_rates (supplier_id, cents, created_at, author_id, reason) "
                    "VALUES (:supplier_id, :cents, :created_at, :author_id, :reason)"
                ),
                {
                    "supplier_id": existing_id,
                    "cents": rate_cents,
                    "created_at": now_iso,
                    "author_id": admin_id,
                    "reason": "Tabela ARP 027/2025 (carga inicial de teste)",
                },
            )
            rate_id = bind.execute(
                sa.text("SELECT id FROM supplier_hourly_rates WHERE supplier_id = :supplier_id ORDER BY id DESC LIMIT 1"),
                {"supplier_id": existing_id},
            ).scalar()
        supplier_ids[name] = (existing_id, rate_id, rate_cents)

    # 2. Ensure OS 06 has a project ("Gestão da Estratégia" / "Farol Estratégico") if needed
    os_map = {
        row[1]: row[0]
        for row in bind.execute(sa.text("SELECT id, code FROM catalog_orders"))
    }
    board_by_os = {
        row[1]: row[0]
        for row in bind.execute(sa.text("SELECT id, order_code FROM boards WHERE order_code IS NOT NULL AND active = TRUE"))
    }
    projects_by_os_name = {
        (row[1], row[2]): row[0]
        for row in bind.execute(
            sa.text(
                "SELECT p.id, o.code, p.name FROM catalog_projects p "
                "JOIN catalog_orders o ON o.id = p.order_id"
            )
        )
    }
    first_project_by_os = {}
    for (ocode, pname), pid in projects_by_os_name.items():
        first_project_by_os.setdefault(ocode, (pid, pname))

    # Ensure OS 06 has at least one project in catalog_projects
    if "OS 06" in os_map and "OS 06" not in first_project_by_os:
        bind.execute(
            sa.text("INSERT INTO catalog_projects (name, order_id) VALUES (:name, :order_id)"),
            {"name": "Gestão da Estratégia", "order_id": os_map["OS 06"]},
        )
        pid = bind.execute(
            sa.text("SELECT id FROM catalog_projects WHERE order_id = :order_id ORDER BY id DESC LIMIT 1"),
            {"order_id": os_map["OS 06"]},
        ).scalar()
        projects_by_os_name[("OS 06", "Gestão da Estratégia")] = pid
        first_project_by_os["OS 06"] = (pid, "Gestão da Estratégia")

    # 3. Seed test activities into each O.S. Kanban board
    for os_code, proj_name, prof_name, sprint_tag, service_name, title, hours, status, priority, due in TEST_ACTIVITIES:
        board_id = board_by_os.get(os_code)
        if board_id is None:
            continue
        already = bind.execute(
            sa.text("SELECT id FROM tasks WHERE board_id = :board_id AND title = :title LIMIT 1"),
            {"board_id": board_id, "title": title},
        ).scalar()
        if already is not None:
            continue
        supplier_id, rate_id, rate_cents = supplier_ids[prof_name]
        project_id = projects_by_os_name.get((os_code, proj_name))
        resolved_project_name = proj_name
        if project_id is None and os_code in first_project_by_os:
            project_id, resolved_project_name = first_project_by_os[os_code]

        last_num = bind.execute(
            sa.text("SELECT COALESCE(MAX(activity_number), 0) FROM tasks WHERE board_id = :board_id"),
            {"board_id": board_id},
        ).scalar() or 0
        next_num = int(last_num) + 1
        minutes = int(round(hours * 60))
        used_minutes = minutes if status in {"review", "done"} else (int(minutes // 2) if status == "production" else 0)
        approval = "approved" if status == "done" else "pending"
        labels_json = json.dumps([{"text": sprint_tag, "color": "#16A34A"}])

        bind.execute(
            sa.text(
                "INSERT INTO tasks ("
                "board_id, activity_number, title, description, work_type, labels, "
                "report_os, report_project, project_id, report_service, status, priority, "
                "due, creator_id, supplier_id, estimated_minutes, used_minutes, approval, "
                "hours_version, version, archived, created_at"
                ") VALUES ("
                ":board_id, :activity_number, :title, :description, 'task', :labels, "
                ":report_os, :report_project, :project_id, :report_service, :status, :priority, "
                ":due, :creator_id, :supplier_id, :estimated_minutes, :used_minutes, :approval, "
                "1, 1, FALSE, :created_at"
                ")"
            ),
            {
                "board_id": board_id,
                "activity_number": next_num,
                "title": title,
                "description": f"{title} ({os_code} · {resolved_project_name}). Atividade importada do relatório mensal de testes.",
                "labels": labels_json,
                "report_os": os_code,
                "report_project": resolved_project_name,
                "project_id": project_id,
                "report_service": service_name,
                "status": status,
                "priority": priority,
                "due": due,
                "creator_id": admin_id,
                "supplier_id": supplier_id,
                "estimated_minutes": minutes,
                "used_minutes": used_minutes,
                "approval": approval,
                "created_at": now_iso,
            },
        )
        task_id = bind.execute(
            sa.text("SELECT id FROM tasks WHERE board_id = :board_id AND activity_number = :num LIMIT 1"),
            {"board_id": board_id, "num": next_num},
        ).scalar()
        if task_id is not None and rate_id is not None:
            bind.execute(
                sa.text(
                    "INSERT INTO task_assignments (task_id, supplier_id, rate_id, rate_cents, active_key, created_at) "
                    "VALUES (:task_id, :supplier_id, :rate_id, :rate_cents, 'active', :created_at)"
                ),
                {
                    "task_id": task_id,
                    "supplier_id": supplier_id,
                    "rate_id": rate_id,
                    "rate_cents": rate_cents,
                    "created_at": now_iso,
                },
            )
        has_counter = bind.execute(
            sa.text("SELECT board_id FROM activity_counters WHERE board_id = :board_id"),
            {"board_id": board_id},
        ).scalar()
        if has_counter is None:
            bind.execute(
                sa.text("INSERT INTO activity_counters (board_id, last_number) VALUES (:board_id, :last_number)"),
                {"board_id": board_id, "last_number": next_num},
            )
        else:
            bind.execute(
                sa.text("UPDATE activity_counters SET last_number = :last_number WHERE board_id = :board_id"),
                {"board_id": board_id, "last_number": next_num},
            )


def downgrade():
    with op.batch_alter_table("suppliers") as batch:
        batch.drop_column("order_codes")
        batch.drop_column("max_hours")
