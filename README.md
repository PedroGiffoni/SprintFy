<div align="center">

# Sprintfy

<img src="frontend/public/marca/sprintfy-blue.png" alt="Logo oficial da Sprintfy" width="280" />

### Do backlog à entrega. Cada etapa visível, cada decisão registrada.

**Demandas · O.S. · Sprints · Kanban · Profissionais · Horas · Relatórios**

## 🌐 [ABRIR APLICAÇÃO ATUAL (`main`) → os-manager-phi.vercel.app](https://os-manager-phi.vercel.app)

[![Aplicação em produção (main)](https://img.shields.io/badge/ABRIR_SPRINTFY_MAIN-005EB8?style=for-the-badge&logo=vercel&logoColor=white)](https://os-manager-phi.vercel.app)
[![Documentação da API](https://img.shields.io/badge/EXPLORAR_API-102A43?style=for-the-badge&logo=fastapi&logoColor=white)](https://os-manager-api.onrender.com/api/docs)
[![Guia local](https://img.shields.io/badge/EXECUTAR_LOCALMENTE-00856A?style=for-the-badge&logo=windowsterminal&logoColor=white)](#-comece-em-poucos-passos)

<br>

![Tour animado da Sprintfy: visão geral, Kanban por O.S., modal de card estilo Jira, calendário de sprints, relatórios e tema escuro](docs/media/product-tour.gif)

<sub>Tour animado gerado a partir de capturas reais da versão atual da branch `main` com dados fictícios de demonstração. [Explorar capturas estáticas](#-por-dentro-da-aplicação).</sub>

<br><br>

![React 19](https://img.shields.io/badge/React-19-149ECA?style=flat-square&logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=flat-square&logo=typescript&logoColor=white)
![FastAPI](https://img.shields.io/badge/API-FastAPI-009688?style=flat-square&logo=fastapi&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/Banco-PostgreSQL-4169E1?style=flat-square&logo=postgresql&logoColor=white)
![Interface em português](https://img.shields.io/badge/Interface-pt--BR-005EB8?style=flat-square)

**[Visão geral](#-uma-visão-compartilhada-do-trabalho) · [Funcionalidades](#-o-que-a-versão-atual-entrega) · [Telas](#-por-dentro-da-aplicação) · [Instalação](#-comece-em-poucos-passos) · [Arquitetura](#%EF%B8%8F-arquitetura-e-documentação)**

</div>

---

> [!IMPORTANT]
> **Ambiente público para avaliação (`main`):** [os-manager-phi.vercel.app](https://os-manager-phi.vercel.app) ([saúde da API](https://os-manager-phi.vercel.app/api/v1/health)). Utilize apenas dados fictícios de teste; disponibilidade e retenção seguem os limites do provedor de hospedagem.

## ✦ Uma visão compartilhada do trabalho

A **Sprintfy** organiza o fluxo completo de demandas, Ordens de Serviço (O.S.), sprints, apontamento de horas e entregas técnicas em uma interface web totalmente em português (`pt-BR`), com identidade visual institucional, temas **claro e escuro** e adaptação responsiva para celular.

O sistema separa responsabilidades no servidor em três perfis distintos:

| Perfil | Responsabilidade principal | Escopo e restrições |
| :--- | :--- | :--- |
| **Administrador** | Administra O.S., projetos, profissionais, catálogo de serviços, contas, permissões e quadros; **único perfil que aprova ou rejeita horas** | Vê todos os quadros, custos consolidados, auditoria e exportações financeiras |
| **Gestor** | Organiza quadros das suas O.S., cadastra sprints, cria/edita atividades, configura colunas e acompanha relatórios e automações | Gerencia apenas O.S. e quadros autorizados; não aprova nem rejeita horas |
| **Profissional** | Acessa automaticamente os quadros das O.S. vinculadas ao seu cadastro, executa cards atribuídos, registra data de início, checklist, subtarefas, mensagens e horas | Consulta apenas suas atividades nos quadros permitidos; sem acesso a tarifas, custos ou relatórios |

```mermaid
flowchart LR
    B[Backlog] <--> BS[Backlog Sprint]
    BS <--> T[A fazer]
    T <--> P[Fazendo]
    P <--> R[Homologação]
    R --> D[Concluído]
    D -. Reabertura autorizada .-> R
```

## 🧭 O que a versão atual entrega

| Pilar | Recursos disponíveis na branch `main` |
| :--- | :--- |
| **Quadros Kanban por O.S.** | Criação automática de um quadro ao cadastrar uma O.S., colunas **Backlog → Backlog Sprint → A fazer → Fazendo → Homologação → Concluído** (e colunas personalizadas como **Bloqueio**), arraste fluido e bidirecional com soltura em qualquer ponto da coluna, atribuição rápida pelo avatar do card e filtro rápido por profissional |
| **Quatro visualizações do quadro** | Alterne entre **Grade**, **Quadro**, **Calendário** (com faixas contínuas coloridas para cada Sprint e exportação `.ics`) e **Gráficos** |
| **Cards estilo Jira em 2 colunas** | Criação e edição centralizadas com descrição rica (formatação, cores, ícones Lucide gratuitos, ditado por voz `Ctrl+M` e pré-visualização), **Lista de verificação** (checklist), **Subtarefas** como cards filhos com barra de progresso, **Anexos**, chat **Mensagens** com foto/iniciais e recolhimento automático acima de 3 mensagens |
| **Controle explícito de edição** | Alterações nos campos do card (incluindo **Data de início**, **Prazo**, **Prioridade nominal** `Urgente` / `Importante` / `Média` / `Baixa`, múltiplas **Sprints**, **Projeto** e **Serviço do catálogo**) ficam destacadas com **Alterações não salvas** e só são persistidas ao clicar em **Salvar** no topo, com aviso antes de fechar ou descartar |
| **Sprints configuráveis** | Cadastro com nome, cor e período (`início` e `término`); vínculo opcional no **Backlog** e obrigatório a partir de **Backlog Sprint** ou **A fazer**, aceitando múltiplas sprints por card |
| **Visão geral e Relatórios** | Filtro principal por O.S. (`Todas as O.S.s` ou O.S. específica) e período; gráficos ágeis por etapa, profissional e sprint; histórico completo por card (lead time, permanência por etapa e ciclos); e botão único **Exportar relatório técnico e de atividades mensal** em HTML interativo com abas recolhíveis por O.S. e profissional e impressão limpa em PDF |
| **Cadastros e Governança** | Modais centralizados para **O.S.**, **Projetos**, **Profissionais** (cargo, senioridade, máximo de horas, valor/hora e múltiplas O.S.), **Catálogo de serviços** (70+ itens), **Quadros e acessos** com reconciliação automática por O.S. e **Automações** visuais por gatilhos e ações |

### Regras essenciais da operação

- **Atribuição e vínculo automático:** ao vincular uma ou mais O.S. no cadastro do profissional (ou do gestor), o acesso aos respectivos quadros Kanban é concedido automaticamente e pode ser ajustado posteriormente em **Quadros e acessos**.
- **Tarifa histórica protegida:** cada alocação preserva o valor/hora vigente no momento do apontamento; reajustes posteriores não alteram custos consolidados já aprovados (cálculo em centavos e minutos com `Decimal`).
- **Atualização contínua entre sessões:** a aplicação verifica revisões dos quadros acessíveis periodicamente em segundo plano e notifica **Administradores** e **Gestores** quando outro usuário movimenta um card, preservando formulários abertos.

## 📸 Por dentro da aplicação

<details open>
<summary><strong>01 · Entrada na plataforma — identidade Sprintfy e acesso individual</strong></summary>

<br>

![Tela inicial de login da Sprintfy em tema claro](docs/media/login.png)

Tela de autenticação com marca **Sebrae | Sprintfy**, resumo institucional, alternância de tema e proteção por sessão individual e CSRF.

</details>

<details open>
<summary><strong>02 · Visão geral — acompanhamento por O.S., evolução de sprints e horas por profissional</strong></summary>

<br>

![Visão geral clara com filtro de O.S.s, KPIs, gráficos e descritivo de horas](docs/media/dashboard-light.png)

Filtro direto por **O.S.s** (`Todas as O.S.s` ou O.S. específica), indicadores de entregas, distribuição por etapa, comparativo entre sprints e descritivo exato de horas e custos aprovados por profissional.

</details>

<details open>
<summary><strong>03 · Meus quadros e Quadro Kanban por O.S. — backlog, sprints e fluxo bidirecional</strong></summary>

<br>

![Listagem de Meus quadros vinculados às O.S.s](docs/media/plans.png)

![Quadro Kanban com colunas Backlog, Backlog Sprint, A fazer, Fazendo, tags de sprint e data de início](docs/media/kanban.png)

Cada O.S. possui seu próprio quadro Kanban com filtros rápidos por atraso, profissional, ausência de sprint e troca instantânea entre **Grade**, **Quadro**, **Calendário** e **Gráficos**.

</details>

<details open>
<summary><strong>04 · Card estilo Jira — 2 colunas, subtarefas, checklist, chat e botão Salvar</strong></summary>

<br>

![Modal do card em duas colunas com descrição rica, lista de verificação, subtarefas, data de início e botão Salvar](docs/media/card-detail.png)

Edições no modal ficam sinalizadas como **Alterações não salvas** até a confirmação explícita no botão **Salvar** no topo, protegendo contra perda acidental ao fechar.

</details>

<details>
<summary><strong>05 · Calendário — faixas contínuas das Sprints e sincronização .ics</strong></summary>

<br>

![Visão de calendário exibindo faixas coloridas contínuas das Sprints e cards com prazo](docs/media/calendar.png)

Os períodos cadastrados em **Configuração de Sprints** aparecem em faixas contínuas com a cor de cada sprint junto aos prazos dos cards e exportação `.ics`.

</details>

<details>
<summary><strong>06 · Relatórios — exportação mensal unificada e análises por sprint</strong></summary>

<br>

![Página de Relatórios com exportação HTML unificada, filtro por O.S. e gráficos da sprint](docs/media/reports.png)

Exportação única em HTML para o **Relatório técnico e de atividades mensal** (com opção de faturamento quando autorizada), filtro por O.S. e período, gráficos por etapa e profissional e detalhamento operacional completo.

</details>

<details>
<summary><strong>07 · Automações — regras visuais configuráveis por quadro</strong></summary>

<br>

![Tela de Automações listando regras ativas por quadro](docs/media/automations-overview.png)

Automações baseadas em eventos de card, prazo, comentário, anexo, sprint ou agendamento, com histórico consultável de execuções.

</details>

<details>
<summary><strong>08 · Tema escuro e navegação no celular</strong></summary>

<br>

![Visão geral em tema escuro](docs/media/dashboard-dark.png)

<p align="center">
  <img src="docs/media/mobile-light.png" width="280" alt="Visão geral no celular em tema claro">
  &nbsp;&nbsp;
  <img src="docs/media/mobile-dark.png" width="280" alt="Visão geral no celular em tema escuro">
</p>

Alternância de tema persistida no navegador e layout adaptado para telas móveis com menu lateral acessível por teclado e alvos táteis ampliados.

</details>

## 🚀 Comece em poucos passos

**Requisitos locais:** Docker Desktop com Compose, Python **3.12+**, Node.js **22.12+**, npm e Git. Todos os ambientes operam sobre PostgreSQL (container local no Docker Compose).

### 1. Clone a branch `main`

```powershell
git clone https://github.com/PedroGiffoni/SprintFy.git
cd SprintFy
```

### 2. Prepare o banco e os dados fictícios de demonstração

```powershell
.\scripts\Setup-Local.ps1 -Demo
```

### 3. Inicie backend e frontend em dois terminais PowerShell

```powershell
# Terminal 1 — API FastAPI (127.0.0.1:8000)
.\scripts\Start-Backend.ps1
```

```powershell
# Terminal 2 — Interface React + Vite (127.0.0.1:5173)
.\scripts\Start-Frontend.ps1
```

| Serviço | Endereço local |
| :--- | :--- |
| **Aplicação Web** | [127.0.0.1:5173](http://127.0.0.1:5173) |
| **API interativa (Swagger)** | [127.0.0.1:8000/api/docs](http://127.0.0.1:8000/api/docs) |
| **OpenAPI JSON** | [127.0.0.1:8000/api/openapi.json](http://127.0.0.1:8000/api/openapi.json) |
| **Health check** | [127.0.0.1:8000/api/v1/health](http://127.0.0.1:8000/api/v1/health) |

<details>
<summary><strong>Alternativa: Docker Compose completo ou execução manual</strong></summary>

Subindo toda a stack com Docker Compose:

```powershell
docker compose up --build
docker compose exec -e OS_MANAGER_ALLOW_DEMO_SEED=true backend python -m app.seed
```

A aplicação ficará acessível em **[localhost:8080](http://localhost:8080)**.

Execução manual passo a passo (sem scripts `.ps1`):

```powershell
python -m venv .venv
.venv/Scripts/python.exe -m pip install -r backend/requirements.lock.txt
docker compose up -d postgres
cd backend
../.venv/Scripts/python.exe -m alembic upgrade head
$env:OS_MANAGER_ALLOW_DEMO_SEED='true'
../.venv/Scripts/python.exe -m app.seed
Remove-Item Env:OS_MANAGER_ALLOW_DEMO_SEED
../.venv/Scripts/python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --no-access-log
```

Em outro terminal:

```powershell
cd frontend
npm.cmd ci
npm.cmd run dev
```

</details>

## 🔑 Contas locais de demonstração

No ambiente local populado com `-Demo`, a senha padrão do seed é `DemoLocal!2026`:

| Usuário | Perfil e experiência |
| :--- | :--- |
| `admin` | Administrador Sebrae — visão global, cadastros e aprovação/rejeição de horas |
| `gestor` | Gestor — quadros das suas O.S., sprints, equipe e visualização financeira |
| `gestor_sem_aprovacao` | Gestor operacional sem finanças e sem aprovação de horas |
| `fornecedor` | Profissional (Ana Exemplo) — atividades próprias nos quadros autorizados e apontamento de horas |
| `fornecedor2` | Profissional (Bruno Exemplo) — mesmo isolamento por conta e O.S. |

> [!NOTE]
> No ambiente publicado em produção/demonstração, a senha de acesso é definida de forma privada na variável `OS_MANAGER_DEMO_PASSWORD` do serviço no Render e não fica registrada no repositório.

## 🏗️ Arquitetura e documentação

```mermaid
flowchart TB
    U[Equipe e profissionais] --> UI[React 19 + TypeScript · Vite]
    UI -->|REST /api/v1 · Cookie HttpOnly + CSRF| API[FastAPI · Pydantic]
    API --> ACL[Permissões e escopo por O.S. / quadro no servidor]
    ACL --> SVC[Regras de negócio · Sprints · Horas · Automações]
    SVC --> DB[SQLAlchemy + PostgreSQL]
    MIG[Alembic · migrações] --> DB
    SVC --> R[Análises · XLSX · PDF · HTML]
```

| Camada | Tecnologias |
| :--- | :--- |
| **Interface** | React 19, TypeScript 5, Vite 8, React Router, TanStack Query |
| **Componentes e gráficos** | `@dnd-kit`, `recharts`, `lucide-react`, React Hook Form, Zod, CSS com tokens semânticos |
| **Backend** | Python 3.12+, FastAPI, Pydantic v2, SQLAlchemy 2, Alembic |
| **Banco de dados** | PostgreSQL |
| **Qualidade** | `pytest`, `vitest`, `@testing-library/react`, Playwright, Ruff, ESLint |

```text
SprintFy/
├── backend/
│   ├── app/              # API REST, segurança, regras de negócio, relatórios e assets HTML
│   ├── migrations/       # Migrações Alembic (até 0061_manager_order_access)
│   └── tests/            # Testes unitários e de integração
├── frontend/
│   ├── src/              # Aplicação React, temas, componentes Jira/Planner e testes Vitest
│   ├── public/marca/     # Logos oficiais Sebrae e Sprintfy
│   └── e2e/              # Suíte Playwright E2E
├── docs/                 # Arquitetura, permissões, contratos API, métricas e capturas do README
├── scripts/              # Setup local, servidores de desenvolvimento, E2E e geração de mídia
├── docker-compose.yml
└── render.yaml
```

### Variáveis de ambiente principais

| Variável | Finalidade |
| :--- | :--- |
| `DATABASE_URL` | String de conexão PostgreSQL (`postgresql+psycopg://...`) |
| `CLOUD_DEPLOYMENT` | Ativa validações obrigatórias para ambiente publicado |
| `COOKIE_SECURE` | `false` em HTTP local; `true` em HTTPS |
| `TRUSTED_ORIGINS` | Origens autorizadas do frontend (CORS e proteção CSRF) |
| `APP_TIMEZONE` | Fuso de exibição e cálculos diários (`America/Sao_Paulo`) |
| `OS_MANAGER_ALLOW_DEMO_SEED` | Habilita o seed de demonstração em banco vazio |
| `OS_MANAGER_DEMO_PASSWORD` | Senha das contas de demonstração no seed |
| `SMTP_*` / `PUSH_VAPID_*` | Configurações opcionais de notificações por e-mail e Web Push |

### Mapa da documentação técnica

| Assunto | Documento |
| :--- | :--- |
| Arquitetura geral | [ARCHITECTURE.md](docs/ARCHITECTURE.md) |
| Papéis, permissões e escopo | [PERMISSIONS.md](docs/PERMISSIONS.md) |
| Regras e decisões de negócio | [DECISIONS.md](docs/DECISIONS.md) |
| Contratos da API REST | [API.md](docs/API.md) · [OpenAPI online](https://os-manager-api.onrender.com/api/docs) |
| Métricas, filtros e análises | [METRICS.md](docs/METRICS.md) · [REPORT_FILTERS.md](docs/REPORT_FILTERS.md) · [OPERATIONAL_ANALYTICS.md](docs/OPERATIONAL_ANALYTICS.md) |
| Trilha de auditoria e sincronização | [AUDIT_TRAIL.md](docs/AUDIT_TRAIL.md) · [BOARD-CONTEXT-SYNC.md](docs/BOARD-CONTEXT-SYNC.md) |
| Revisão de interface e acessibilidade | [DESIGN_UPDATE.md](docs/DESIGN_UPDATE.md) · [REVISAO-IMPECCABLE.md](docs/REVISAO-IMPECCABLE.md) |
| Deploy, banco e limitações conhecidas | [DEPLOYMENT.md](docs/DEPLOYMENT.md) · [DATABASE_MIGRATION.md](docs/DATABASE_MIGRATION.md) · [KNOWN_LIMITATIONS.md](docs/KNOWN_LIMITATIONS.md) |

---

<div align="center">

### Planeje com clareza. Acompanhe com contexto. Entregue com histórico.

**[🌐 Abrir Sprintfy (`main`)](https://os-manager-phi.vercel.app)** &nbsp;·&nbsp; **[Código no GitHub (`main`)](https://github.com/PedroGiffoni/SprintFy/tree/main)** &nbsp;·&nbsp; **[Voltar ao topo ↑](#sprintfy)**

<sub>Identificadores históricos de infraestrutura (`os-manager` / `Gestao_de_Demandas`) mantidos para compatibilidade dos ambientes publicados.</sub>

</div>
