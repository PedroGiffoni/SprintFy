<div align="center">

# Sprintfy

<img src="frontend/public/marca/sprintfy-blue.png" alt="Logo oficial da Sprintfy" width="280" />

No aplicativo, o rodapé alinha as marcas Sebrae e Sprintfy lado a lado. A Sprintfy usa as versões PNG transparentes em azul no tema claro e em branco no tema escuro e sobre superfícies coloridas.

### Do backlog à entrega. Cada etapa visível, cada decisão registrada.

**Demandas · Scrum · Kanban · Profissionais · Horas · Análises**

## 🌐 [ABRIR VERSÃO ATUAL (DeveloperV5) → sprintfy-dev.vercel.app](https://sprintfy-dev.vercel.app)

[![Aplicação online (DeveloperV5)](https://img.shields.io/badge/ABRIR_APLICAÇÃO_DEV-005EB8?style=for-the-badge&logo=vercel&logoColor=white)](https://sprintfy-dev.vercel.app)
[![Documentação da API (DeveloperV5)](https://img.shields.io/badge/EXPLORAR_API_DEV-102A43?style=for-the-badge&logo=fastapi&logoColor=white)](https://sprintfy-dev-api.onrender.com/api/docs)
[![Guia local](https://img.shields.io/badge/EXECUTAR_LOCALMENTE-00856A?style=for-the-badge&logo=windowsterminal&logoColor=white)](#-comece-em-poucos-passos)

<br>

![Tour animado da interface: visão geral, Kanban, relatórios, análise de card e tema escuro](docs/media/product-tour.gif)

<sub>Tour animado feito com capturas reais da aplicação em testes locais. Dados inteiramente fictícios. [Ver as imagens estáticas](#-por-dentro-da-aplicação).</sub>

<br><br>

![React 19](https://img.shields.io/badge/React-19-149ECA?style=flat-square&logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=flat-square&logo=typescript&logoColor=white)
![FastAPI](https://img.shields.io/badge/API-FastAPI-009688?style=flat-square&logo=fastapi&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/Banco-PostgreSQL-4169E1?style=flat-square&logo=postgresql&logoColor=white)
![Interface em português](https://img.shields.io/badge/Interface-pt--BR-005EB8?style=flat-square)

**[Conheça](#-o-que-você-pode-fazer) · [Explore as telas](#-por-dentro-da-aplicação) · [Instale](#-comece-em-poucos-passos) · [Validação](#-qualidade-verificada-nesta-versão-de-trabalho) · [Consulte os guias](#-mapa-da-documentação)**

</div>

---

> [!IMPORTANT]
> **O ambiente publicado é uma demonstração para testes.** Utilize apenas dados fictícios e mantenha cópias dos dados necessários. A disponibilidade e a retenção do banco dependem do plano contratado no provedor. A primeira resposta pode demorar quando o serviço estiver suspenso.
>
> A branch `DeveloperV5` publica este ambiente de comparação em [sprintfy-dev.vercel.app](https://sprintfy-dev.vercel.app) com backend próprio no Render ([verificar saúde da API](https://sprintfy-dev.vercel.app/api/v1/health)), separado da versão estável da branch `main` ([os-manager-phi.vercel.app](https://os-manager-phi.vercel.app)).

## ✦ Uma visão compartilhada do trabalho

Sprintfy reúne planejamento, execução e acompanhamento em uma aplicação web em português. A equipe organiza o backlog, personaliza cada card, planeja sprints e acompanha o Kanban. O profissional acessa suas atividades e informa horas; o gestor organiza os quadros e acompanha as entregas; o administrador do Sebrae aprova ou rejeita os apontamentos.

Os relatórios conectam esse fluxo ao histórico: **quanto tempo um card passou em cada fase, quando foi movimentado, quantos ciclos teve e como a sprint evoluiu**. Informações financeiras seguem permissões específicas no servidor.

A experiência visual segue a referência Sebrae Ceará fornecida para o projeto: identidade institucional, fontes locais, temas claro e escuro e navegação adaptada ao celular.

## 🧭 O que você pode fazer

| Planejar | Executar | Entender |
| :--- | :--- | :--- |
| **Quadros independentes** — admin cria quadros e libera acesso por pessoa | **Kanban configurável** — drag and drop, colunas adicionais, etiquetas e cabeçalhos padronizados | **Relatórios de cards** — lead time, tempo por etapa, ciclos e histórico |
| **Backlog e hierarquia** — busca, prioridade, prazo, épicos, histórias, tarefas e subtarefas | **Cards individuais** — campos, opções, visibilidade e obrigatoriedade por etapa | **Relatórios de sprint e backlog** — evolução, previsões, pendências e idade |
| **Sprints Scrum** — planejar, iniciar, encerrar e reabrir com autorização | **Horas e aprovação** — envio pelo profissional, rejeição, correção e decisão registrada | **Análises ágeis** — burndown, burnup, fluxo cumulativo, ciclo e control chart |
| **Profissionais** — cadastro individual, tarifas versionadas e tarifa congelada por alocação | **Colaboração** — comentários, anexos, observadores, notificações e feed de atividade | **Filtros e dashboards** — consultas salvas, widgets e métricas operacionais |
| **Permissões granulares** — papel, concessões e acesso por quadro | **Views** — quadro, tabela, linha do tempo e calendário; filtros persistidos | **Exportações** — Excel, PDF e HTML, seguindo filtros e permissões |
| **Planejamento visual** — sprints, calendário, linha do tempo e dependências | **Automações** — regras visuais, gatilhos, condições, ações e histórico de execuções | **Histórico auditável** — autoria, instante e diferenças por alteração de negócio |

No Kanban, cada coluna reserva uma linha para o título. Quando as colunas ultrapassam a largura da tela, use a barra **Navegar pelas colunas** acima do quadro para chegar às etapas à direita.

### Um fluxo, diferentes responsabilidades

```mermaid
flowchart LR
    A[Backlog] --> B[A fazer]
    B --> C[Em produção]
    C --> D[Homologação]
    D --> E[Concluído]
    E -. Reabertura autorizada .-> D
    D -. Horas rejeitadas: corrigir e reenviar .-> D
```

- **Quem cria o card** escolhe incluir horas previstas e se a resposta será obrigatória.
- **O profissional responsável** informa as horas; horas utilizadas positivas são exigidas para revisão.
- **Somente o administrador** aprova ou rejeita a versão enviada. Administrador e gestor podem concluir o card após a aprovação das horas pelo administrador.
- **O backend** valida escopo, transição, campos e versão antes de persistir qualquer alteração.

## 🗂️ Quadros separados por equipe

A aplicação pode manter vários quadros independentes para, por exemplo, demandas internas e trabalho de profissionais. **Administradores e gestores** criam quadros e gerenciam os acessos conforme seu escopo. O administrador vê todos os quadros; os demais usuários veem os quadros em que foram incluídos.

No cadastro de **gestores**, o administrador pode marcar várias **O.S. para acesso**, com busca por código ou nome. A seleção libera os quadros ativos dessas O.S. e fica disponível em **Configurar acesso** para alterações posteriores. Novos quadros vinculados às O.S. selecionadas também incluem esses gestores. Criar outra O.S. não libera automaticamente seu quadro para todos os gestores. A aprovação e a rejeição de horas continuam exclusivas do administrador.

No celular, **Meus quadros** usa cards com nome, O.S., privacidade, compartilhamento e ações de acordo com o perfil. A busca ocupa a largura disponível e os filtros se distribuem em duas colunas. No computador, a listagem permanece em tabela.

Validação local desse ajuste: **20 testes do backend** (incluindo migração e carga de demonstração), **54 testes unitários do frontend**, **18 cenários no Chrome**, compilação e ESLint dos componentes alterados aprovados. Os cenários de navegador usam API simulada, larguras de 320 a 1280 px e toque emulado; não substituem uma conferência em iPhone físico. Uma execução adicional de `test_catalog.py` e `test_boards.py` encontrou oito falhas também reproduzidas no commit anterior `44cd9da`; essa parte antiga da suíte permanece pendente de atualização.

Em **Quadros e acessos**, os botões **Criar quadro** e **Gerenciar acessos** abrem formulários flutuantes centralizados, no mesmo padrão dos demais cadastros. Eles mantêm os dados e seleções ao ocorrer um erro, mostram a mensagem na própria janela e permitem fechar por **Cancelar**, **X** ou **Esc**. Durante o salvamento, os controles ficam bloqueados para evitar envios duplicados.

Os formulários de **Meus quadros** e **Quadros e acessos** exigem escolher a **O.S. vinculada**, usada automaticamente pelas tarefas. Quadros antigos sem esse vínculo podem ser corrigidos em **Gerenciar acessos**; o aviso na criação da tarefa oferece um atalho para essa configuração. Os cadastros de quadros e serviços compartilham largura e rolagem, com título, fechamento e ações sempre visíveis. Perfis e concessões aparecem em português. Os cards de quadros usam as cores semânticas nos dois temas, e o menu de Automações reconhece entradas diretas e endereços antigos com parâmetros. O controle de zoom decorativo do editor foi retirado.

Validação desta revisão de interface: **54 testes unitários**, **14 cenários no Chrome**, compilação, TypeScript e ESLint aprovados. A conferência visual usou telas de 390 e 1280 px, temas claro e escuro e dados simulados. Também foram exercitados os dois caminhos de criação de quadro com O.S., a correção de um quadro antigo sem vínculo e a rolagem dos formulários até os campos finais.

Na revisão anterior à publicação, passaram **51 casos distintos do backend**, incluindo migração, permissões, fotos, exclusão de cards, instalação em banco vazio e carga de demonstração executada duas vezes. As janelas de quadros também foram conferidas no Chrome em 390 e 1280 px, com dados simulados, salvamento, erro, teclado e controles visíveis durante a rolagem.

Cada quadro isola tarefas, sprints, colunas, views, filtros, releases, componentes, capacidade, workflows, automações, dashboards e eventos de desenvolvimento. A seleção do quadro é enviada à API, que aplica o escopo no servidor em consultas, alterações e arquivos exportados. Ser membro de um quadro não amplia as permissões do papel: **profissionais continuam vendo apenas atividades atribuídas a eles**, sem tarifas, custos, relatórios ou auditoria interna.

O primeiro quadro preserva os dados anteriores à separação. A migração `0041` acrescenta `board_id` às entidades do escopo e mantém as informações existentes nesse quadro.

## 🧰 Funcionalidades da versão atual

### Operação dos cards

- Cadastro, edição, arquivamento auditado, prioridades ordenáveis, busca, filtros, prazo, profissional responsável e responsável interno opcional.
- Tipos de trabalho: épico, história, tarefa, bug e subtarefa. A hierarquia segue **épico → história, tarefa ou bug → subtarefa**.
- No formulário, busque o card pai pelo título ou código OS. A Tabela pode agrupar os cards por pai. Para arquivar um pai, mova ou arquive os filhos ativos primeiro.
- As abas **O.S.** e **Projetos** mantêm o catálogo usado pelos cards. Administradores podem incluir, editar e excluir cadastros. Vínculos existentes impedem a exclusão.
- Os filtros de O.S., projeto e profissional recortam o Backlog, o Kanban e os relatórios. Os dois HTMLs mensais exibem horas aprovadas por O.S., projeto, profissional e serviço do catálogo.
- Use dependências tipadas para indicar que um card bloqueia, se relaciona com ou duplica outro card.
- Etiquetas por card com texto e cor escolhidos por quem cria/edita, até oito por card.
- Cards recebem uma numeração por quadro (Atividade 1, Atividade 2 e assim por diante). A O.S. do contrato fica no campo de vínculo. Excluir um card preserva o histórico e o número já atribuído.
- Campos individuais por card: texto curto/longo, número, data, seleção, checkbox, usuário, profissional, horas previstas/utilizadas e anexos. Rótulo, ordem, opções, visibilidade, permissões e obrigatoriedade são configuráveis; alterações são versionadas e não removem valores silenciosamente.
- Horas previstas não são incluídas por padrão. Ao criar o card, o autor escolhe não incluir, incluir como opcional ou exigir antes da produção. Horas utilizadas positivas continuam necessárias para envio à revisão.
- Comentários, anexos com limite de 5 MiB por arquivo e histórico por atividade. O histórico registra quem alterou o card, horas, campos, relações, status, sprint, aprovações e colaboração, com instante UTC e diferenças disponíveis.

### Kanban, views e consultas

- Ao redimensionar a janela, o quadro ajusta as colunas ao espaço disponível e mantém títulos e controles legíveis. Quando a barra de navegação aparecer, use Tab para focá-la e as setas para rolar o quadro.
- Fluxo nativo sequencial: Backlog → A fazer → Em produção → Homologação → Concluído. Pulos e retornos não autorizados são bloqueados no servidor.
- Arrastar cards com prévia que acompanha o cursor; também é possível mover por menu/teclado. A ordem e a etapa são persistidas com controle de concorrência.
- Admin e Gestor podem excluir quadros adicionais aos quais têm acesso e sprints planejadas sem vínculos. Admin e Gestor podem excluir cards dos quadros a que têm acesso; Profissionais podem excluir apenas os atribuídos à própria conta, pela lixeira do card, pelo Backlog ou pelos detalhes. As exclusões preservam o histórico e os apontamentos.
- Novas contas recebem as permissões padrão do perfil na criação. Gestores recebem os acessos de gestão, sem aprovação de horas, e administradores recebem acesso administrativo e decisão sobre horas.
- Ao criar uma conta de profissional pela administração, selecione o cadastro ativo com O.S. vinculada. O acesso aos quadros dessas O.S. é automático, sem escolher um quadro no formulário. Use **Vincular acesso** para completar contas criadas anteriormente.
- Ao criar contas de profissionais e gestores, use uma senha de pelo menos 8 caracteres com letras e números. Administradores e equipe interna também usam o mínimo de 8 caracteres.
- Em **Perfil e contatos**, cada conta pode editar seu nome, foto e dados de acesso. Administradores podem restaurar o usuário e a senha iniciais de outras contas, encerrando as sessões em aberto. Para contas anteriores à migração, a restauração usa as credenciais vigentes no momento da migração. A foto do responsável aparece no rodapé do card do Kanban.
- No menu **Gestão**, O.S., Catálogo de serviços, Projetos, Profissionais e Aprovações de horas aparecem somente para administradores. Relatórios segue as permissões do perfil.
- O.S., Projetos, Profissionais e Catálogo de serviços abrem diretamente no conteúdo de cada página.
- Backlog e Kanban usam o mesmo formulário de criação. O serviço deve ser escolhido entre os 70 itens do catálogo. O apontamento de horas fica nos detalhes do card e pode ser preenchido pelo profissional atribuído em produção ou revisão.
- No Kanban, profissionais podem criar cards para si e vincular um card pai compatível entre as atividades que já podem consultar. Cada card registra suas próprias horas.
- A aba **Profissionais** simula localmente o catálogo do OS Manager. Administradores cadastram e editam nome, e-mail, cargo, senioridade, status e valor por hora. Alterações de tarifa valem para novas atribuições. Profissionais com conta vinculada precisam estar ativos e autorizados em pelo menos um quadro.
- Selecione o **Quadro ativo** acima dos filtros para atualizar o Kanban, a Visão geral, os dashboards e os relatórios. Você verá apenas os quadros aos quais tem acesso. Os demais filtros ficam recolhidos por padrão.
- **Bloqueio** vem configurada como uma coluna adicional para sinalizar cards impedidos de avançar.
- Administradores e gestores podem adicionar, renomear e reordenar colunas. Colunas adicionais podem ser excluídas quando estiverem vazias. Os nomes das colunas do fluxo padrão podem ser alterados sem afetar as regras de horas e aprovação.
- Views pessoais por quadro: **Quadro, Tabela, Linha do tempo e Calendário**. É possível criar, renomear, ordenar e remover views próprias.
- Filtros rápidos salvos e consulta avançada segura, com operadores lógicos, comparações, `IN`, valores vazios, ordenação e funções allowlistadas, incluindo `currentUser()`, `openSprints()`, `closedSprints()` e `linkedIssues()`.
- Agrupamento, ordenação, recorte e totalização em views compatíveis; tabela de resultados permite escolher colunas. Filtros rápidos são uma sintaxe simples local, não a reprodução completa da linguagem JQL do Jira.
- As colunas usam o mesmo alinhamento de título, contador, categoria e botões, inclusive nas colunas personalizadas como Bloqueio. O controle WIP foi retirado da interface; a contagem mostra apenas a quantidade de cards.
- O filtro de profissionais do Kanban consulta os profissionais ativos vinculados ao quadro por conta membro ou O.S. Um quadro sem profissionais mantém apenas a opção Todos. Ao trocar de quadro, a seleção é reiniciada. A consulta não usa a lista global como alternativa e preserva as permissões de acesso e de dados financeiros. Os limites WIP antigos permanecem armazenados para compatibilidade, sem uso na interface.
- A revisão do Kanban foi validada com 47 testes do frontend, 13 testes específicos do backend e 2 testes no Chrome, com troca de quadros e telas de 390 e 1280 px.

### Sprints e planejamento

- CRUD de sprints com nome, objetivo, responsável e datas; inclusão de cards elegíveis e proteção contra participação simultânea em sprints ativas.
- Encerrar congela os indicadores e devolve ao Backlog as tarefas não concluídas, sem apagar horas, anexos, campos ou histórico; reabertura formal exige permissão e motivo.
- Épicos e hierarquia; links entre cards e dependências.
- As antigas abas de releases, componentes, capacidade e fluxos foram retiradas da página de configuração. Os dados e as APIs correspondentes permanecem preservados para compatibilidade.
- Linha do tempo com início planejado, prazo e relações de dependência. Calendário tem exportação `.ics` e feed pessoal somente leitura com chave revogável.

### Automações

- A página **Automações** reúne o editor visual, as regras do quadro selecionado e o histórico de execuções. As regras nativas de segurança e horas continuam valendo nas transições dos cards.
- Automações por eventos de criação/edição, mudança de etapa, responsável, profissional, prioridade ou prazo, comentário, anexo, relação, horas, aprovação, sprint e eventos de desenvolvimento; também podem rodar diariamente ou em dias selecionados da semana, em UTC.
- Condições usam valores permitidos, atraso, janela de vencimento, release/componente, dependências e tipo de relação. Ações seguras incluem editar campos personalizados escalares, prioridade, etiqueta, comentário, prazo relativo à criação, responsável interno e observador.
- Cada regra aceita até dez ações configuradas; execuções são idempotentes por regra/data e têm log consultável. Não há scripts arbitrários.
- Webhooks assinados opcionais para GitHub, GitLab e Bitbucket registram metadados de branch, commit, PR, estado e ambiente e podem iniciar regras. Não buscam dados diretamente nas APIs externas.

### Dashboards e relatórios

Os gráficos são carregados sob demanda ao abrir o painel ou os relatórios, após o login.

- Dashboards pessoais com widgets de barras, linha, pizza, métrica, matriz 2D ou tabela de resultados; filtros JQL, dimensões e medidas de cards, prioridade, profissional, responsável, sprint, aprovação, release, componente, hierarquia, datas, atraso, horas e custo quando autorizado.
- Relatórios operacionais de **Cards, Sprints e Backlog**, com período, sprint, profissional, status, campos nativos e campos individuais como filtros. Descrição não é filtro. A opção de relatório completo limpa os filtros gerais e de campos para administradores.
- Análise de card: tempo acumulado e atual em cada etapa, datas de entrada/saída, ciclos de produção e reabertura, lead time, idade, mudanças, relações e dados permitidos do card.
- Análise ágil por sprint: burndown de cards e esforço, burnup, fluxo cumulativo, tempo de ciclo, control chart com dispersão e percentis, velocidade em horas planejadas, progresso e snapshot de encerramento.
- Relatórios de release e épico incluem cards, status, prazo, esforço, componentes e hierarquia; filtros aplicados restringem tanto a tabela quanto os indicadores.
- Em **Relatórios**, exporte o **Relatório de Atividades** e o **Relatório Técnico Mensal** em HTML a partir dos cards concluídos com aprovação vigente no mês. Admin e Gestor podem exportar. A aprovação das horas dos cards permanece exclusiva do Admin. Descrição, O.S., projeto, serviço do catálogo e profissional são obrigatórios no cadastro e na edição. O técnico pode incluir faturamento com autorização financeira.
- Exportação real em **XLSX, PDF e HTML** respeita filtros, quadro, escopo do usuário e permissões financeiras. Profissionais não têm menu, rota API ou exportação de relatórios.
- Métricas descrevem contagens, tempos corridos e horas registradas. Percentis de ciclo não são metas/SLA; idade média considera cards abertos. Custos consolidados usam horas aprovadas e snapshot tarifário.

### Usuários, contatos e notificações

- Papéis: administrador, gestor e profissional. O antigo perfil usuário interno foi convertido em gestor pela migração `0060`. Concessões explícitas controlam ações como gestão de usuários, quadros, profissionais, tarifas, sprints, workflows, automações, capacidade, aprovação, finanças e exportações.
- O menu do perfil contém apenas **Editar perfil** e **Sair**. A edição reúne nome, contatos, fotografia e dados de acesso.
- A alternância de tema claro/escuro fica no cabeçalho, ao lado das notificações, com preferência persistida no navegador.
- **Administração e permissões** abre diretamente no cadastro e nos controles de acesso, sem seletor de quadro ou filtros gerais no topo. Gestores usam a seleção de várias **O.S. para acesso**, na criação e na edição. Profissionais herdam os quadros das O.S. do cadastro profissional. Grupos internos foram retirados da administração.
- Observadores por card, notificações internas e assinaturas diárias/semanais de filtros. E-mail e Web Push são opcionais e exigem configuração; mensagens externas são genéricas.
- Profissional consulta somente cards atribuídos a sua conta no quadro autorizado, informa/edita horas e acompanha a decisão de aprovação. Não acessa profissional/tarifa, custos, relatórios, dashboards de gestão ou auditoria interna.

### O que não faz parte desta versão

Marketplace de plugins foi retirado do escopo. Também não há paridade integral com Jira, execução de scripts de usuário, integração bidirecional com APIs GitHub/GitLab/Bitbucket, pagamento/competência contábil, login institucional SSO/MFA, aplicativo móvel nativo ou promessa de hospedagem institucional. Consulte [limitações conhecidas](docs/KNOWN_LIMITATIONS.md) para os limites funcionais e técnicos completos.

## 📸 Por dentro da aplicação

<details open>
<summary><strong>01 · Visão geral — indicadores para acompanhar as entregas</strong></summary>

<br>

![Dashboard claro com tarefas planejadas, concluídas, pendentes, horas e distribuição por etapa](docs/media/dashboard-light.png)

Filtros por sprint, profissional, status e período. Os indicadores vêm do banco; custos aparecem somente para quem tem autorização financeira.

</details>

<details>
<summary><strong>02 · Kanban — trabalho visível em cada fase</strong></summary>

<br>

![Quadro Kanban real com colunas e cards de demonstração](docs/media/kanban.png)

Drag and drop com persistência e alternativa por menu. Uma transição recusada mantém o card na origem; pendências de horas recebem aviso vermelho em modal sobreposto.

![Modal vermelho com orientação de preenchimento de horas](docs/media/hours-alert.png)

</details>

<details>
<summary><strong>03 · Relatórios — do filtro ao histórico do card</strong></summary>

<br>

![Relatórios com filtros combináveis e análise operacional](docs/media/reports.png)

Combine os campos disponíveis no card, exceto descrição. Explore as abas **Cards**, **Sprints** e **Backlog**, abra o detalhe e exporte o mesmo recorte.

![Detalhe de um card com tempos acumulados e histórico das fases](docs/media/card-analysis.png)

> Capturas de testes automatizados podem mostrar tempos de poucos segundos e títulos técnicos. Tempos de permanência são corridos; não equivalem a horas trabalhadas. Históricos incompletos são identificados como indisponíveis.

</details>

<details>
<summary><strong>04 · Tema escuro — preferência visual persistida</strong></summary>

<br>

![Dashboard com o tema escuro da aplicação](docs/media/dashboard-dark.png)

O usuário escolhe o tema; a preferência fica salva no navegador. As fontes são servidas pelo próprio projeto.

</details>

<details>
<summary><strong>05 · No celular — a mesma operação em uma navegação adaptada</strong></summary>

<br>

<p align="center">
  <img src="docs/media/mobile-light.png" width="280" alt="Visão geral no celular em tema claro">
  &nbsp;&nbsp;
  <img src="docs/media/mobile-dark.png" width="280" alt="Visão geral no celular em tema escuro">
</p>

Menu móvel com fechamento por Escape, foco contido e retorno ao controle de origem. Quadros e tabelas mantêm rolagem quando necessária.

</details>

## 🚀 Comece em poucos passos

**Requisitos locais:** Docker Desktop com Compose, Python **3.12+**, Node.js **22.12+**, npm e Git. Desenvolvimento local, Compose e publicação usam PostgreSQL. O banco local roda no container Compose e persiste em volume; não é necessário conectar ao banco do Render.

### 1. Obtenha a versão desta atualização

```powershell
git clone --branch DeveloperV5 https://github.com/PedroGiffoni/SprintFy.git
cd SprintFy
```

### 2. Prepare o ambiente com dados fictícios

```powershell
.\scripts\Setup-Local.ps1 -Demo
```

### 3. Inicie em dois terminais PowerShell

```powershell
# Terminal 1 — API
.\scripts\Start-Backend.ps1
```

```powershell
# Terminal 2 — interface
.\scripts\Start-Frontend.ps1
```

| Serviço | Endereço local |
| :--- | :--- |
| **Aplicação** | [127.0.0.1:5173](http://127.0.0.1:5173) |
| **API interativa / Swagger** | [127.0.0.1:8000/api/docs](http://127.0.0.1:8000/api/docs) |
| **OpenAPI JSON** | [127.0.0.1:8000/api/openapi.json](http://127.0.0.1:8000/api/openapi.json) |
| **Health check** | [127.0.0.1:8000/api/v1/health](http://127.0.0.1:8000/api/v1/health) |

<details>
<summary><strong>Instalação manual / política de scripts restrita</strong></summary>

Não é necessário alterar a política global de execução do Windows. Na raiz do repositório:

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

Em outro terminal, na raiz:

```powershell
cd frontend
npm.cmd ci
npm.cmd run dev
```

Em Linux/macOS, substitua os executáveis do virtualenv por `.venv/bin/python` e `npm.cmd` por `npm`; exporte as variáveis com a sintaxe do seu shell. Os scripts `.ps1` são para PowerShell.

</details>

## 🔑 Explore com contas de demonstração

**Somente no ambiente local**, a senha padrão do seed é `DemoLocal!2026`.

| Usuário | Experiência disponível |
| :--- | :--- |
| `admin` | Administração e todas as permissões |
| `gestor` | Demandas, sprints, profissionais/tarifas e acesso financeiro; sem aprovação de horas |
| `gestor_sem_aprovacao` | Gestão operacional; sem aprovação de horas e sem finanças |
| `fornecedor` | Ana Exemplo: tarefas próprias e horas; sem acesso a relatórios |
| `fornecedor2` | Bruno Exemplo: mesmo isolamento, sem relatórios nem acesso às tarefas de Ana |

> [!NOTE]
> **No site publicado, a senha é privada e diferente da senha local.** O responsável pelo ambiente pode consultá-la na variável `OS_MANAGER_DEMO_PASSWORD` no [painel do Render](https://dashboard.render.com/web/srv-db8irum89jmc73dttfl0/env). Não publique esse valor no repositório.

O seed exige `OS_MANAGER_ALLOW_DEMO_SEED=true` e recusa modificar um banco que já tenha usuários. As contas, tarifas e demandas são fictícias; não são credenciais de produção.

## 🎬 Experimente o fluxo completo

1. **Prepare a equipe.** Entre como `admin` ou `gestor`; consulte o profissional fictício e sua tarifa.
2. **Crie a demanda.** No Backlog, atribua o profissional. Em horas previstas, escolha não incluir, incluir como opcional ou exigir resposta. Salvar o card sem estimativa é permitido.
3. **Personalize.** Abra o construtor individual, adicione campos, configure opções, ordem e obrigatoriedade por etapa; salve a configuração.
4. **Planeje a sprint.** Crie uma sprint, inclua o card e inicie. O vínculo leva a atividade a A fazer.
5. **Execute como profissional.** Entre como `fornecedor`. Se a estimativa foi configurada como obrigatória, informe-a antes da produção. Informe o total utilizado antes de enviar à revisão.
6. **Revise como administrador.** Rejeite com justificativa, veja a sinalização ao profissional e faça uma nova submissão. Aprove como administrador; o administrador ou gestor pode então concluir o card.
7. **Analise.** Em Relatórios, filtre a atividade, consulte fases/ciclos, abra o histórico e exporte Excel, PDF ou HTML. Custos dependem das permissões financeiras.
8. **Feche o ciclo.** Encerre a sprint com outra tarefa pendente: ela volta ao backlog, preservando horas, configuração e histórico da sprint encerrada.

### Uma regra financeira que preserva o passado

```text
Tarifa na alocação       R$ 120,00/h
Reajuste posterior      R$ 150,00/h
Horas utilizadas        8 horas aprovadas
Custo consolidado       8 × R$ 120,00 = R$ 960,00
```

A alocação guarda a tarifa vigente naquele momento. Reajustes não reescrevem custos históricos. Horas previstas são planejamento; horas não aprovadas não entram no total consolidado. Dinheiro é armazenado em centavos e horas em minutos; o cálculo usa `Decimal` e arredondamento `ROUND_HALF_UP`.

## 🏗️ Como o projeto se organiza

```mermaid
flowchart TB
    U[Equipe e profissionais] --> UI[React + TypeScript · Vite]
    UI -->|REST /api/v1 · sessão + CSRF| API[FastAPI · Pydantic]
    API --> ACL[Permissões e escopo no servidor]
    ACL --> SVC[Serviços e regras de negócio]
    SVC --> DB[SQLAlchemy + PostgreSQL]
    MIG[Alembic · migrações] --> DB
    SVC --> R[Análises · XLSX · PDF · HTML]
```

| Camada | Tecnologias e responsabilidade |
| :--- | :--- |
| **Interface** | React 19, TypeScript, Vite, React Router, TanStack Query |
| **Interação** | React Hook Form + Zod, dnd-kit, Recharts, Lucide, CSS com tokens semânticos |
| **Backend** | FastAPI, Pydantic, serviços, repositórios e persistência SQLAlchemy |
| **Dados** | PostgreSQL 16, SQLAlchemy, Alembic, integridade referencial e versões de concorrência |
| **Verificação** | pytest, Vitest/Testing Library, Playwright, Ruff, ESLint, Prettier |
| **Execução** | PostgreSQL no Compose local; API e interface no host ou stack completa via Compose |

```text
Gestao_de_Demandas/
├── backend/
│   ├── app/              # API, segurança, regras, persistência e análises
│   ├── migrations/       # Evolução do esquema via Alembic
│   ├── tests/            # Regras, API, autorização e integridade
│   ├── postgres-init/    # Criação do banco PostgreSQL dedicado de E2E
│   └── requirements.lock.txt
├── frontend/
│   ├── src/              # Páginas, componentes, temas e testes
│   ├── public/marca/     # Identidade visual
│   └── e2e/              # Fluxos de navegador
├── docs/
│   └── media/            # Prints reais e tour animado deste README
├── scripts/              # Setup, inicialização e runner de testes
├── docker-compose.yml
└── render.yaml
```

### Segurança e integridade

Sessões usam cookie **HttpOnly**, com `Secure` em HTTPS; mutações exigem proteção CSRF. Autorização e isolamento de profissionais são aplicados na API, inclusive nos detalhes por ID, anexos e exportações. Tarifas e custos não são enviados ao profissional. Configurações de card, transições, decisões de horas e mudanças relevantes têm trilha de auditoria.

Papel e permissão são distintos: somente administradores aprovam ou rejeitam horas, inclusive quando um gestor tem uma concessão antiga de aprovação. Finanças exigem perfil de gestão e as concessões correspondentes. Conflitos de versão exigem recarregar antes de tentar novamente. Consulte a [matriz de permissões](docs/PERMISSIONS.md) e as [decisões de negócio](docs/DECISIONS.md).

## ⚙️ Configuração e banco local

| Variável | Padrão / finalidade |
| :--- | :--- |
| `DATABASE_URL` | `postgresql+psycopg://os_manager:os_manager@localhost:5432/os_manager` |
| `COOKIE_SECURE` | `false` em HTTP local; `true` em HTTPS |
| `APP_TIMEZONE` | `America/Sao_Paulo` para apresentação |
| `TRUSTED_ORIGINS` | Origens frontend autorizadas; ver `.env.example` |
| `OS_MANAGER_ALLOW_DEMO_SEED` | Opt-in explícito para dados fictícios |
| `OS_MANAGER_DEMO_PASSWORD` | Senha privada obrigatória no seed de nuvem |
| `CLOUD_DEPLOYMENT` | Ativa exigências da configuração de nuvem |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_FROM` | SMTP opcional para notificações genéricas; sem essas configurações, somente avisos internos ficam ativos |
| `SMTP_STARTTLS`, `SMTP_SSL`, `APP_PUBLIC_URL` | Transporte SMTP e endereço usado no link dos e-mails; exemplos em `.env.example` |
| `PUSH_VAPID_PUBLIC_KEY`, `PUSH_VAPID_PRIVATE_KEY`, `PUSH_VAPID_SUBJECT` | Web Push opcional; configure um par VAPID e assunto `mailto:` ou URL HTTPS |
| `PUSH_SUBSCRIPTION_FERNET_KEY` | Chave independente para criptografar assinaturas push; não reutilize chaves de sessão |

O script `Setup-Local.ps1` inicia o PostgreSQL local pelo Docker Compose antes de aplicar as migrações. A persistência fica no volume `postgres-data`; o banco `os_manager_e2e` é separado para fluxos automatizados. A estrutura é aplicada por migrações Alembic.

As variáveis devem ser definidas no ambiente do processo. O Python não carrega `.env` implicitamente; o arquivo de exemplo documenta a configuração. Nunca versione senhas, tokens, banco ou anexos locais.

Push requer navegador compatível e HTTPS (localhost é aceito para desenvolvimento). As preferências são individuais no menu de notificações; sem VAPID configurado, avisos internos continuam funcionando. O conteúdo entregue ao navegador é genérico e não inclui título, chave ou campos do card.

> [!IMPORTANT]
> A aplicação usa PostgreSQL em todos os ambientes. Testes unitários legados ainda usam SQLite em memória como fixture isolada; esse banco não armazena dados da aplicação. A implantação institucional ainda exige avaliação de segurança, operação, backup e homologação pela TI.

<details>
<summary><strong>🐳 Alternativa: Docker Compose</strong></summary>

Com Docker Desktop em modo Linux e daemon ativo:

```powershell
docker compose up --build
```

Para criar os dados fictícios em um banco vazio:

```powershell
docker compose exec -e OS_MANAGER_ALLOW_DEMO_SEED=true backend python -m app.seed
```

Acesse **[localhost:8080](http://localhost:8080)**. O volume `postgres-data` preserva o banco local. `docker compose down -v` apaga esse volume e os dados locais.

**Estado de validação:** arquivos e health checks fornecidos; Docker Compose local não foi homologado neste ambiente porque o daemon estava indisponível. O build Docker do backend foi executado no Render. Veja [limitações conhecidas](docs/KNOWN_LIMITATIONS.md).

</details>

## 🖼️ Fotos dos responsáveis e exclusão de cards

As fotos dos responsáveis são consultadas pelo card e pelos quadros autorizados ao usuário, mesmo quando o navegador não envia o identificador do quadro na requisição da imagem. Trocar ou remover uma foto atualiza os dados das sessões online na consulta periódica. Imagens indisponíveis exibem a inicial do responsável; uma nova versão da foto volta a ser carregada.

Cada card do Kanban tem uma **lixeira** para quem pode excluí-lo: **Admin e Gestor** nos quadros acessíveis, e **Profissional somente nos próprios cards atribuídos**. A mesma regra vale nos detalhes e no servidor. A exclusão pede confirmação, preserva histórico e apontamentos, respeita a versão do card e impede excluir pais com filhos ativos.

Validação local de fotos e exclusão: **21 testes do backend**, **54 testes unitários do frontend**, **17 testes no Chrome** e compilação aprovados. Inclui foto atualizada entre duas sessões, imagem indisponível, cancelamento da exclusão e permissões por perfil. Os testes de navegador usam dados simulados; os testes de backend usam banco SQLite isolado.

## 🔐 Três perfis e aprovação de horas pelo Sebrae

| Perfil | Responsabilidade |
| --- | --- |
| **Administrador** | Representa o Sebrae, administra contas e configurações e é o único que pode aprovar ou rejeitar horas. |
| **Gestor** | Organiza quadros, tarefas e sprints da equipe terceirizada. Não pode aprovar/rejeitar horas, mesmo com uma concessão antiga. |
| **Profissional** | Registra horas nas próprias atividades e acessa os quadros das O.S. vinculadas ao seu cadastro. |

Na criação e no vínculo de acesso profissional, escolha apenas o cadastro ativo que já tenha O.S. O sistema libera todos os quadros ativos correspondentes. Alterações das O.S. do profissional reconciliam os acessos. Grupos internos e suas opções de compartilhamento foram descontinuados; seus registros históricos permanecem no banco.

**Migração necessária:** execute `alembic upgrade head` antes de iniciar esta versão. A migração `0061` registra as O.S. de gestores a partir dos vínculos existentes com quadros ativos e preserva esses acessos. A migração `0060` converte contas `internal` para `manager`, mantendo IDs, nomes de usuário, senhas e quadros. Remove aprovação de horas dos não administradores e adapta as configurações de perfis. Configurações de campos recebem uma nova versão, preservando os retratos anteriores. Não reescreve apontamentos, decisões anteriores nem autoria do histórico. O downgrade não restaura automaticamente permissões ou perfis antigos.

Validação local desta mudança: **27 testes do backend**, **54 testes unitários do frontend** e **12 testes no Chrome** aprovados, incluindo criação/vínculo profissional sem quadro manual, decisões de horas por perfil, sincronização do Kanban e o card flutuante de sucesso. A migração também foi conferida em uma cópia SQLite isolada; isso não substitui E2E com PostgreSQL. A compilação mantém o aviso já existente de JavaScript acima de 500 kB.

## 🔄 Tarefas vinculadas ao quadro e atualização entre pessoas

- **O.S. automática e fixa:** a criação usa a O.S. vinculada ao quadro. Quadros sem vínculo pedem sua configuração antes de criar tarefas. O servidor também rejeita O.S. incompatível.
- **Responsável do contexto:** as opções de atribuição exigem cadastro profissional ativo, conta ativa incluída no quadro e vínculo com a mesma O.S. Registros antigos mantêm o responsável atual; novas atribuições obedecem à regra.
- **Etiquetas livres:** o editor oferece **Nova etiqueta**, com texto em branco e cor editável. Sprint e projeto continuam identificados automaticamente nos cards.
- **Arraste controlado:** a rolagem horizontal automática começa perto da borda e avança com velocidade reduzida. O arraste fica restrito à área de rolagem do Kanban.
- **Consulta a cada 30 segundos:** enquanto a página estiver visível, a aplicação consulta revisões dos quadros acessíveis e atualiza os dados sem recarregar a página inteira. Ao voltar para a página, consulta novamente. Formulários abertos e arrastes adiam a aplicação dos dados para preservar a interação.
- **Avisos por perfil:** somente administradores e gestores recebem os avisos de mudança de status feita por outra pessoa. O aviso identifica a atividade, as etapas e o quadro. Profissionais recebem a atualização dos dados sem o aviso. O sino também recebe as notificações de status para os perfis autorizados.

A sincronização usa consultas periódicas, sem WebSocket: não é instantânea e depende da conexão. Ao reabrir a página, avisos antigos não são reapresentados como novos. Nenhuma migração de banco é necessária. Consulte o [escopo e a validação](docs/BOARD-CONTEXT-SYNC.md).

## 🧭 Navegação e automações simplificadas

As confirmações **Operação realizada** aparecem em um card flutuante centralizado na tela, inclusive com a página rolada. O aviso fecha após **3 segundos**, ao clicar fora ou no X. Cada nova operação reinicia esse prazo. O card acompanha os temas claro/escuro e o tamanho da tela; mensagens de erro continuam disponíveis para leitura, sem fechamento automático.

O cabeçalho oferece o botão de tema ao lado das notificações. No menu do perfil, ficam apenas **Editar perfil** e **Sair**. Em telas de 320 px, os espaçamentos e a marca se ajustam para manter os botões inteiros e com área de toque preservada.

A página **Automações** mantém a seleção de quadro, a criação e edição de regras e o histórico de execuções. As abas **Releases**, **Componentes**, **Capacidade** e **Fluxos** e os filtros gerais de tarefas foram retirados dessa página. **Administração e permissões** também deixa de exibir os filtros gerais e o seletor de quadro no topo, preservando os campos de vínculo e permissão dos formulários.

![Automações com seleção de quadro, regras e criação de automação](docs/media/automations-overview.png)

<details>
<summary><strong>Menu de perfil simplificado no celular</strong></summary>

<br>

<img src="docs/media/profile-menu-mobile.png" width="280" alt="Menu de perfil em tema escuro com Editar perfil e Sair; botão de tema ao lado das notificações no cabeçalho" />

</details>

Capturas reais da demonstração local, com dados fictícios. A conferência visual cobriu computador e celular, temas claro e escuro, menu do perfil, editor de perfil, editor de automações e administração. Validação desta alteração: **47 testes unitários**, **11 testes no Chrome**, compilação de produção e ESLint dos componentes alterados aprovados. Nenhuma migração ou alteração da API foi necessária; a compilação mantém o aviso já existente de arquivos JavaScript acima de 500 kB.

## 🔤 Títulos e organização das páginas

As páginas autenticadas compartilham o mesmo cabeçalho principal, seguindo a referência do Catálogo de serviços. O título aparece em azul, com a mesma fonte e peso, alinhado antes das descrições, ações e filtros. O tamanho é de **40 px no computador** e **30 px no celular**, com quebra de linha para nomes longos. O tema escuro usa a cor de título definida nos tokens do tema.

O cabeçalho é definido em [`PageHeader.tsx`](frontend/src/PageHeader.tsx), com estilos em [`page-header.css`](frontend/src/page-header.css). No Kanban, o título usa o nome do quadro selecionado. Os títulos internos de seções e das janelas de formulário mantêm sua hierarquia própria.

![Página de profissionais com título azul padronizado, descrição e ações abaixo](docs/media/page-headings-desktop.jpg)

<details>
<summary><strong>Ver o padrão no celular</strong></summary>

<br>

<img src="docs/media/page-headings-mobile.jpg" width="280" alt="Relatórios no celular com título principal azul antes dos controles de exportação e filtros" />

</details>

Capturas reais da demonstração local, com dados fictícios. Conferência em **15/12/2026** em 14 telas, no computador e em 390 px, verificando fonte, cor, título único, quebra de linha e posição dos controles.

| Validação desta alteração | Resultado |
| --- | --- |
| Compilação de produção · `npm run build` | Aprovada |
| Testes unitários · `npm test` | 47 aprovados |
| Chrome · cadastros, Kanban e diálogos de sprint | 11 aprovados, incluindo temas claro e escuro |
| ESLint do novo cabeçalho | Aprovado |

A compilação continua sinalizando arquivos JavaScript acima de 500 kB. Esta alteração é visual e não modifica API, banco, permissões ou regras dos filtros.

## 📝 Formulários de cadastro

- **Quadros** — criação e compartilhamento/edição em janela centralizada, com nome e O.S. em linhas completas, descrição ampliada e seleção de pessoas organizada em grade. Erros de gravação aparecem na janela e preservam os dados.
- **Profissionais** — nome e e-mail em linhas completas, cargo e senioridade juntos, capacidade/valor/status em outra linha. No celular os campos são empilhados. Tarifas, permissões e vínculos existentes são preservados.
- **Catálogo de serviços** — administradores podem usar **Novo serviço** em janela centralizada. O cadastro permite nome, perfil, categoria, complexidade, escopo, entregáveis, evidência e critério de aceite. Apenas o nome é obrigatório. Os serviços personalizados são globais, ficam salvos no banco e entram na seleção dos cards; nomes duplicados são rejeitados.

Os 70 serviços originais permanecem disponíveis, com busca, filtros e consulta de detalhes. A versão dinâmica usa os detalhes preservados em `backend/app/service_catalog_details.json`; o HTML original continua no repositório como referência. A migração Alembic `0059` cria a tabela dos serviços personalizados. Em bancos existentes, a inicialização do backend deve executar `alembic upgrade head` antes de atender esta versão.

## 🎨 Cores das sprints

Na configuração de sprints, o campo **Cor da sprint** permite escolher e editar a cor usada nas faixas do calendário do Kanban e nas tags dos cards. Os botões **Nova sprint** e **Editar sprint** abrem o formulário em uma janela modal centralizada, acima da página, com nome, cor e datas. A janela pode ser fechada por Cancelar, pelo X ou pela tecla Esc. Se houver falha ao salvar, os dados ficam preservados e o erro aparece dentro da janela. Ao salvar, os dados da sessão são recarregados e as cores são atualizadas. O texto usa preto ou branco conforme o contraste com o fundo.

A migração Alembic `0058` adiciona a cor ao banco e define azul `#005EB8` para sprints existentes. Aplique `alembic upgrade head` no backend antes de executar esta versão contra um banco já criado. Outras sessões recebem a alteração ao recarregar os dados, sem sincronização em tempo real.

Validação local desta funcionalidade com 36 testes do frontend e 3 testes específicos do backend aprovados, além da compilação e do ESLint. A janela de criação e edição também passou em 5 testes no Chrome, com dados simulados, cobrindo 390 e 1280 px, temas claro e escuro, teclado e recuperação de erro ao salvar. A execução adicional dos testes de fluxos e quadros apresentou 6 falhas que também foram reproduzidas no commit anterior, em uma cópia isolada.

## 🛠️ Revisão de interface e dependências — 14/12/2026

A atualização da `DeveloperV5` padroniza confirmações, protege o fechamento da criação de tarefas, corrige o cancelamento de edições do Kanban e melhora teclado, tema escuro e controles de toque. O planejamento carrega sob demanda e seus estilos foram separados para manutenção.

| Verificação local | Resultado |
| --- | --- |
| Compilação de produção e ESLint | Aprovados |
| Testes unitários | 27 aprovados |
| Testes de confirmação no Chrome | 2 aprovados, em 390 e 1280 px |
| Auditoria npm do frontend | Zero alertas conhecidos em 14/12/2026 |

React Router DOM passou para 7.18.7, Zod para 4.6.7, resolvers para 7.0.16 e TypeScript ESLint para 8.75.0. O lockfile inclui as correções das dependências indiretas. A integração dos formulários diferencia entrada e saída da validação do Zod 4.

A validação visual completa das telas autenticadas continua pendente. A compilação ainda informa um arquivo JavaScript acima de 500 kB. A auditoria npm não cobre o backend e os testes unitários apresentaram aviso de demora no encerramento dos servidores Vite. Veja o [relatório com escopo e limitações](docs/REVISAO-IMPECCABLE.md).

## ✅ Qualidade verificada nesta versão de trabalho

**Verificações executadas em 09/11/2026** sobre a árvore local desta branch:

| Verificação | Resultado |
| :--- | :--- |
| Backend · `test_database_url`, `test_board_scope`, `test_automation` | **46 passaram**; um aviso de depreciação do Starlette/httpx |
| Configuração do Docker Compose | `docker compose config --quiet`: **passou** |
| Sintaxe do runner E2E PostgreSQL | **Válida** |
| `git diff --check` | **Passou**; Git apenas avisou sobre conversão LF/CRLF |
| PostgreSQL local, migração e fluxo E2E PostgreSQL | **Não executados**: daemon do Docker Desktop indisponível nesta máquina |
| Implantação pública destas alterações | **Pendente**; a árvore atual inclui alterações ainda não publicadas |

Os 46 testes focados não substituem a suíte completa nem o E2E no PostgreSQL. Fixtures unitárias legadas ainda usam SQLite em memória. A configuração operacional e o runner E2E usam PostgreSQL. Os resultados de rodadas anteriores estão datados em [VALIDATION.md](docs/VALIDATION.md) e não são apresentados como validação desta versão.

<details>
<summary><strong>Reproduzir testes e verificações</strong></summary>

```powershell
# A partir da raiz
cd backend
../.venv/Scripts/python.exe -m pytest -q
../.venv/Scripts/python.exe -m ruff check app tests
../.venv/Scripts/python.exe -m ruff format --check app tests
cd ../frontend
npm.cmd run test
npm.cmd run lint
npm.cmd run typecheck
npm.cmd run build
npm.cmd run format:check
```

Instale o Chromium uma vez e execute o runner isolado:

```powershell
# Na pasta frontend
npx.cmd playwright install chromium
cd ..
.venv/Scripts/python.exe scripts/run_e2e.py
```

O runner exige o banco dedicado PostgreSQL `os_manager_e2e`, limpa somente o schema desse banco, aplica migrações, executa seed e usa API em **8001** e Vite em **5174**. O Compose cria esse banco junto do PostgreSQL local. Nunca aponte `E2E_DATABASE_URL` para o banco de desenvolvimento, o banco hospedado ou produção.

Para revisar dependências:

```powershell
# Em frontend
npm.cmd audit
# Na raiz, com pip-audit instalado no virtualenv
.venv/Scripts/python.exe -m pip_audit --local
```

Auditorias de dependências não foram executadas nesta rodada; os resultados anteriores podem estar defasados em relação à árvore atual.

</details>

## 📚 Mapa da documentação

| Quero entender… | Documento |
| :--- | :--- |
| Arquitetura e organização | [ARCHITECTURE.md](docs/ARCHITECTURE.md) |
| Papéis, permissões e escopo | [PERMISSIONS.md](docs/PERMISSIONS.md) |
| Decisões e regras adotadas | [DECISIONS.md](docs/DECISIONS.md) |
| Endpoints e contratos | [API.md](docs/API.md) · [OpenAPI online](https://os-manager-api.onrender.com/api/docs) |
| Fórmulas de indicadores | [METRICS.md](docs/METRICS.md) |
| Filtros de campos do card | [REPORT_FILTERS.md](docs/REPORT_FILTERS.md) |
| Tempos, ciclos, sprint e backlog | [OPERATIONAL_ANALYTICS.md](docs/OPERATIONAL_ANALYTICS.md) |
| Histórico de alterações dos cards | [AUDIT_TRAIL.md](docs/AUDIT_TRAIL.md) |
| Limites de paridade com Jira | [KNOWN_LIMITATIONS.md](docs/KNOWN_LIMITATIONS.md) · [plano de paridade](docs/JIRA_FEATURE_PARITY_PLAN.md) |
| Plano e marcos de implementação | [IMPLEMENTATION_PLAN.md](docs/IMPLEMENTATION_PLAN.md) |
| Identidade visual e acessibilidade | [DESIGN_UPDATE.md](docs/DESIGN_UPDATE.md) |
| Deploy e configuração de nuvem | [DEPLOYMENT.md](docs/DEPLOYMENT.md) |
| Registros anteriores de publicação | [DEPLOYMENT_STATUS.md](docs/DEPLOYMENT_STATUS.md) |
| Evolução futura do banco | [DATABASE_MIGRATION.md](docs/DATABASE_MIGRATION.md) |
| Validação e limites do protótipo | [VALIDATION.md](docs/VALIDATION.md) · [KNOWN_LIMITATIONS.md](docs/KNOWN_LIMITATIONS.md) |

## 🛠️ Estado atual e próximos cuidados

- [x] Persistência, autenticação e permissões no backend.
- [x] Backlog, sprints, Kanban, cards individuais e colaboração.
- [x] Horas previstas configuráveis; horas utilizadas, aprovação e custo histórico.
- [x] Relatórios de cards, sprint e backlog, filtros e exportações XLSX/PDF/HTML.
- [x] Views, releases, componentes, relações, capacidade, workflows e automações seguras.
- [x] Quadros múltiplos com isolamento e controle de acesso administrado.
- [x] PostgreSQL como banco operacional local, E2E e hospedado.
- [x] Interface responsiva com temas claro/escuro e publicação de testes.
- [ ] Homologar infraestrutura, banco e políticas para uso institucional.
- [ ] Validar carga, volumes maiores e paginação dos seletores/quadros.
- [ ] Avaliar atualização de dependências e medidas institucionais como SSO/MFA.
- [ ] Evoluir previsões, percentis e burndown avançado após validação de escopo.

Retornos de etapa seguem uma matriz conservadora; troca de profissional em execução é bloqueada para preservar o histórico. Não há avaliação subjetiva de produtividade nem integrações corporativas externas nesta versão. Os limites completos estão documentados, sem promessa de prontidão institucional.

---

<div align="center">

### Planeje com clareza. Acompanhe com contexto. Entregue com histórico.

**[🌐 Acessar demonstração pública](https://os-manager-phi.vercel.app)** &nbsp;·&nbsp; **[Código no GitHub · branch main](https://github.com/PedroGiffoni/Gestao_de_Demandas/tree/main)** &nbsp;·&nbsp; **[Voltar ao início ↑](#sprintfy)**

<sub>Projeto anteriormente denominado Gestão de Demandas. Identificadores técnicos do repositório e da infraestrutura foram preservados.</sub>

</div>
