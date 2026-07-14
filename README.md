# TeamTrack

Sistema web de gestão ágil de projetos e equipes (Scrum & Kanban), com foco em simplicidade e visualização clara do fluxo de trabalho. Projeto acadêmico — em construção rumo ao MVP.

---

## Stack

- **Backend:** Node.js + Express 5, persistência no Supabase (PostgreSQL)
- **Frontend:** HTML + Bootstrap-like CSS próprio (tema dark com glassmorphism) + JavaScript vanilla + jQuery (login) e Chart.js (dashboard)
- **Banco de dados:** Supabase (PostgreSQL gerenciado na nuvem) via SDK oficial `@supabase/supabase-js`

---

## Pré-requisitos

- [Node.js](https://nodejs.org/) 18 ou superior (testado em 20.x)
- Git (opcional, só para clonar)
- Um navegador moderno (Chrome, Firefox, Edge)

---

## Como rodar

### 1. Clonar o repositório
```bash
git clone https://gitlab.com/gestao-projetos-imd/teamtrack.git
cd teamtrack
```

### 2. Instalar dependências do backend
```bash
cd backend
npm install
```

### 3. Configurar variáveis de ambiente

Crie o arquivo `backend/.env` com as credenciais do seu projeto Supabase:

```env
SUPABASE_URL=https://<seu-projeto>.supabase.co
SUPABASE_KEY=<sua-service-role-key>
PORT=3000
OPEN_BROWSER=true
```

> Veja a seção **Configuração do Supabase** abaixo para saber como obter essas credenciais e criar as tabelas necessárias.

### 4. Subir o servidor
```bash
npm start
```
O backend sobe em `http://localhost:3000`, serve o frontend na mesma URL e **abre o navegador automaticamente** na tela de login.

> Para não abrir o navegador automaticamente (ex: ao rodar em CI):
> ```bash
> OPEN_BROWSER=false npm start   # bash
> $env:OPEN_BROWSER="false"; npm start   # PowerShell
> ```
>
> Para mudar a porta:
> ```bash
> PORT=4000 npm start
> ```

---

## Configuração do Supabase

O projeto usa o [Supabase](https://supabase.com) como banco de dados PostgreSQL na nuvem. Siga os passos abaixo para configurar um projeto novo.

### 1. Criar o projeto

Acesse [supabase.com](https://supabase.com), crie uma conta e clique em **New project**. Anote a **Project URL** e a **service_role key** (em *Project Settings → API*).

### 2. Criar as tabelas

No painel do Supabase, vá em **SQL Editor**, cole o conteúdo de **`backend/sql/init-schema.sql`** e rode. Esse script cria todas as tabelas do sistema de uma vez:

| Tabela                    | Para quê                                                                    |
|---------------------------|-----------------------------------------------------------------------------|
| `users`                   | Contas (com `foto` em base64, opcional)                                     |
| `projetos`                | Projetos e dono                                                             |
| `membros`                 | Relação usuário ↔ projeto com papel (`PO` / `SM` / `DEV`)                   |
| `sprints`                 | Sprints do projeto                                                          |
| `tasks`                   | Tasks com sprint, prioridade, tipo, story points, critério de aceitação     |
| `eventos`                 | Cerimônias (`daily` / `planning` / `review` / `retro` / `outro`)            |
| `evento_participantes`    | Quem participa de cada evento                                               |
| `notificacoes`            | Notificações in-app (sino + toasts)                                         |
| `planning_poker_sessoes`  | Sessões de estimativa colaborativa                                          |
| `planning_poker_votos`    | Votos de cada participante numa sessão                                      |

O script é idempotente (`create table if not exists`), então não quebra se rodado mais de uma vez.

**Scripts incrementais** (para quem já tem o schema antigo instalado e só quer adicionar uma feature):

| Arquivo | Para quê |
|---|---|
| `backend/sql/agenda.sql`                 | Só as tabelas de agenda (`eventos` + `evento_participantes`) |
| `backend/sql/notificacoes.sql`           | Só a tabela de notificações + índices |
| `backend/sql/tasks-criterio-aceitacao.sql` | Adiciona coluna `criterioAceitacao` em `tasks` |
| `backend/sql/tasks-prazo-comentarios.sql` | Adiciona coluna `prazo` em `tasks` e cria `task_comentarios` |
| `backend/sql/users-foto.sql`             | Adiciona coluna `foto` em `users` |
| `backend/sql/planning-poker.sql`         | Só as tabelas do Planning Poker |

### 3. Preencher o `.env`

Cole a **Project URL** e a **service_role key** no arquivo `backend/.env` conforme o passo 3 de **Como rodar**.

> **Atenção:** use a `service_role` key (não a `anon` key) para que o backend tenha permissão de leitura e escrita sem restrições de Row Level Security.

---

## Acesso de demonstração

| Usuário | Senha |
|---------|-------|
| `admin` (ou `admin@email.com`) | `123` |

> O login aceita **nome de usuário ou email** no mesmo campo. Crie a sua conta pela tela "Criar conta".

---

## Estrutura do projeto

```
teamtrack/
├── backend/
│   ├── server.js          # API Express (auth, perfil, projetos, membros, sprints,
│   │                      #  tasks, agenda, notificações, Planning Poker)
│   ├── package.json
│   ├── .env               # variáveis de ambiente — NÃO commitar
│   └── sql/
│       ├── init-schema.sql              # schema completo (rode uma vez)
│       ├── agenda.sql                   # incremental: eventos + evento_participantes
│       ├── notificacoes.sql             # incremental: tabela notificacoes
│       ├── tasks-criterio-aceitacao.sql # incremental: ADD COLUMN criterioAceitacao
│       ├── tasks-prazo-comentarios.sql  # incremental: prazo em tasks + task_comentarios
│       ├── users-foto.sql               # incremental: ADD COLUMN foto
│       └── planning-poker.sql           # incremental: tabelas do Planning Poker
└── frontend/
    ├── index.html         # tela de login
    ├── register.html      # tela de cadastro
    ├── projetos.html      # listagem e gestão de projetos
    ├── dashboard.html     # visão geral do projeto + gráfico
    ├── backlog.html       # backlog + criação de tasks + envio para sprint
    ├── sprints.html       # gestão de sprints
    ├── sprint-board.html  # board da sprint ativa
    ├── kanban.html        # quadro Kanban (drag & drop)
    ├── agenda.html        # calendário mensal + eventos do projeto
    ├── poker.html         # Planning Poker (lobby + sala de votação)
    ├── membros.html       # gerenciamento de membros do projeto
    ├── notificacoes.html  # histórico completo de notificações
    ├── perfil.html        # edição de perfil (foto, nome, usuário, senha)
    ├── css/
    │   └── app.css        # design system (tokens, componentes, poker, perfil)
    └── js/
        ├── app.js         # helpers globais (Auth, api, toast, ProjetoCtx, Notificacoes)
        ├── auth.js        # login
        ├── register.js    # cadastro
        ├── projetos.js    # listagem e criação de projetos
        ├── dashboard.js   # stats + Chart.js
        ├── backlog.js     # backlog + criação de tasks
        ├── sprints.js     # CRUD de sprints
        ├── sprint-board.js# board da sprint ativa
        ├── kanban.js      # drag & drop, modal, CRUD de tasks
        ├── agenda.js      # render do calendário, modal e CRUD de eventos
        ├── poker.js       # lobby, sala, polling e ações de Planning Poker
        ├── membros.js     # convite e gestão de membros
        ├── notificacoes.js# página completa de notificações
        └── perfil.js      # edição de perfil + redimensionamento de foto
```

---

## API

Todas as rotas usam JSON. Base: `http://localhost:3000`. Salvo login/register, todas exigem o header **`X-User-Id`** com o ID do usuário logado (o `js/app.js` já cuida disso).

### Autenticação e usuário

| Método | Rota | Body | Resposta |
|--------|------|------|----------|
| `POST` | `/login` | `{ login, senha }` — `login` aceita usuário **ou** email | `200` usuário sem senha · `401` inválido |
| `POST` | `/register` | `{ nome, usuario, email, senha }` | `201` usuário criado · `400` validação · `409` email/usuário duplicado |
| `PUT`  | `/perfil` | `{ nome?, usuario?, foto?, senhaAtual?, senhaNova? }` — atualiza o usuário logado | `200` usuário atualizado · `400`/`401`/`409` validação |
| `GET`  | `/usuarios?busca=…` | Busca de até 20 usuários por nome/usuario/email (para convite de membros) | `200 [users]` |

**Notas do `PUT /perfil`:** todos os campos são opcionais. Trocar senha exige `senhaAtual`. `foto` deve ser data URL (`data:image/png;base64,…`) com no máximo ~500 KB — passar `null`/`""` remove. **Email nunca é alterado.**

### Projetos

| Método | Rota | Descrição |
|--------|------|-----------|
| `GET`    | `/projetos` | Lista projetos onde o usuário é membro (com contadores). |
| `POST`   | `/projetos` | Cria projeto (dono vira `PO`). Body: `{ nome, descricao? }`. |
| `GET`    | `/projetos/:id` | Detalhe do projeto + papel do usuário logado. |
| `PUT`    | `/projetos/:id` | Edita nome/descrição. **Só PO.** |
| `DELETE` | `/projetos/:id` | Exclui projeto, tasks e vínculos. **Só PO.** |

### Membros

| Método | Rota | Descrição |
|--------|------|-----------|
| `GET`    | `/projetos/:id/membros` | Lista membros com papel. |
| `POST`   | `/projetos/:id/membros` | Adiciona membro `{ usuarioId, papel? }` (default `DEV`). **PO/SM.** |
| `PUT`    | `/projetos/:id/membros/:usuarioId` | Altera papel. **PO/SM.** Máx 1 PO/1 SM; mínimo 1 PO. |
| `DELETE` | `/projetos/:id/membros/:usuarioId` | Remove membro. **PO/SM.** Não permite remover o único PO. |

### Sprints

| Método | Rota | Descrição |
|--------|------|-----------|
| `GET`    | `/projetos/:id/sprints` | Lista sprints do projeto (mais recentes primeiro). |
| `POST`   | `/projetos/:id/sprints` | Cria sprint. Body: `{ nome, objetivo?, dataInicio?, dataFim? }`. **PO/SM.** |
| `PUT`    | `/sprints/:id` | Edita. Ativar uma sprint conclui as demais ativas do mesmo projeto. **PO/SM.** |
| `DELETE` | `/sprints/:id` | Remove sprint. **Só PO.** |

**Status válidos:** `planejamento`, `ativa`, `concluida`.

### Tasks

Todos os endpoints exigem que o usuário seja membro do projeto da task.

| Método | Rota | Descrição |
|--------|------|-----------|
| `GET`    | `/projetos/:projetoId/tasks?sprintId=…&backlog=true` | Lista tasks (hidratadas com responsável e sprint). |
| `POST`   | `/projetos/:projetoId/tasks` | Cria task. |
| `PUT`    | `/tasks/:id` | Edita qualquer campo. Trocar responsável/status/sprint dispara notificações. |
| `DELETE` | `/tasks/:id` | Remove a task. |

**Campos do body:** `titulo` (obrig.), `descricao`, `status` (`backlog`/`todo`/`doing`/`done`), `responsavelId`, `sprintId`, `storyPoints` (int), `prioridade` (`critica`/`alta`/`media`/`baixa`), `tipo` (`historia`/`bug`/`tarefa`), `criterioAceitacao`, `prazo` (data `YYYY-MM-DD`).

### Comentários de Tasks

| Método | Rota | Descrição |
|--------|------|-----------|
| `GET`    | `/tasks/:taskId/comentarios` | Lista comentários da task com autor (nome + foto). Membros do projeto. |
| `POST`   | `/tasks/:taskId/comentarios` | Cria comentário. Body: `{ texto }` (máx 2000 chars). Notifica o responsável (se for outro). |
| `DELETE` | `/comentarios/:id` | Remove comentário. **Apenas o autor** pode excluir. |

### Agenda (eventos)

Todos os endpoints exigem autenticação e que o usuário seja membro do projeto.

| Método | Rota | Descrição |
|--------|------|-----------|
| `GET`    | `/projetos/:id/eventos?mes=YYYY-MM` | Lista eventos do mês (default: todos do projeto). |
| `GET`    | `/projetos/:id/eventos/proximos?limit=5` | Lista próximos N eventos futuros. |
| `POST`   | `/projetos/:id/eventos` | Cria evento. Qualquer membro pode criar. |
| `GET`    | `/eventos/:id` | Detalhe do evento com sprint, task e participantes. |
| `PUT`    | `/eventos/:id` | Edita (apenas criador, PO ou SM). |
| `DELETE` | `/eventos/:id` | Exclui (apenas criador, PO ou SM). |

**Campos do body (POST/PUT):** `titulo` (obrig.), `tipo` (`daily`/`planning`/`review`/`retro`/`outro`), `dataInicio` (ISO obrig.), `dataFim` (ISO opc.), `local`, `descricao`, `sprintId`, `taskId`, `participantesIds[]` (todos opcionais).

### Notificações

| Método | Rota | Descrição |
|--------|------|-----------|
| `GET`  | `/notificacoes?offset=&limit=` | Paginada (default `limit=20`, máx `100`). |
| `GET`  | `/notificacoes/nao-lidas` | Últimas 50 não lidas do usuário logado. |
| `POST` | `/notificacoes/marcar-lidas` | Body: `{ ids: [] }` **ou** `{ todas: true }`. |

### Planning Poker

Sessão colaborativa de estimativa de story points. Cada participante escolhe uma carta (Fibonacci `0, 1, 2, 3, 5, 8, 13, 21, ?`) escondida; ao **Revelar**, o time discute e converge; ao **Fechar** com um valor final, ele é gravado em `tasks.storyPoints`. Sala com polling a cada ~1,5s para revelação sincronizada. Só PO/SM criam sessão, revelam, resetam ou fecham; qualquer membro vota.

| Método | Rota | Descrição |
|--------|------|-----------|
| `GET`    | `/projetos/:id/planning-poker` | Lista sessões do projeto (mais recentes primeiro). |
| `POST`   | `/projetos/:id/planning-poker` | Cria sessão. Body: `{ taskId }`. Só PO/SM. Se já houver uma aberta/revelada para a task, devolve ela. |
| `GET`    | `/planning-poker/:id` | Detalhe completo: sessão + task + votantes (valores escondidos se `status='aberta'`). |
| `GET`    | `/planning-poker/:id/estado` | Polling enxuto: `{ status, atualizadoEm, valorFinal, votantes[] }`. |
| `POST`   | `/planning-poker/:id/votos` | Registra/atualiza voto. Body: `{ valor }`. Bloqueado se sessão não está aberta. |
| `POST`   | `/planning-poker/:id/revelar` | Muda `status` para `revelada`. Só PO/SM. Exige ≥ 1 voto. |
| `POST`   | `/planning-poker/:id/reset` | Apaga votos, volta para `aberta`. Só PO/SM. |
| `POST`   | `/planning-poker/:id/fechar` | Grava `valorFinal` em `tasks.storyPoints` e marca sessão como `fechada`. Só PO/SM. |
| `DELETE` | `/planning-poker/:id` | Marca sessão como `cancelada` (soft). Criador, PO ou SM. |

---

## Funcionalidades implementadas

- [x] Cadastro e login (com usuário ou email)
- [x] Edição de perfil: foto (base64, redimensionada no cliente), nome, nome de usuário e senha (com senha atual)
- [x] Projetos e equipes com papéis (PO / Scrum Master / Dev), edição restrita conforme papel
- [x] Backlog + sprints + sprint board (mover tasks para dentro/fora da sprint)
- [x] Quadro Kanban com drag & drop nativo
- [x] Criação/edição/exclusão de tasks com tipo, prioridade, story points, prazo, critério de aceitação, comentários e responsável
- [x] Agenda do projeto: calendário mensal, tipos de cerimônia e vínculo a sprint/task/participantes
- [x] Planning Poker colaborativo com votação simultânea (Fibonacci) e gravação automática em `tasks.storyPoints`
- [x] Notificações in-app com sino, badge, dropdown, toasts empilhados e página completa
- [x] Dashboard com cards de status e gráfico de distribuição
- [x] Persistência no Supabase (PostgreSQL)
- [x] UI responsiva com design system próprio (tokens, glass, toasts, modais)

## Roadmap (próximos passos do MVP)

Baseado no escopo do projeto:

- [x] **Projetos e equipes** — tasks vinculadas a um projeto, com membros e papéis (PO/Scrum Master/Dev)
- [x] **Persistência no Supabase** — PostgreSQL gerenciado na nuvem (substitui arquivos JSON)
- [x] **Backlog e Sprints (Scrum)** — planejar sprints, mover tasks do backlog
- [x] **Story points** — via Planning Poker colaborativo
- [x] **Detalhe da task** — responsável, prioridade, tipo, story points, prazo, critério de aceitação
- [x] **Notificações** — sino + toasts para atribuição de task, mudanças de status, eventos, poker, comentários, etc.
- [x] **Prazo em tasks** — data de entrega com badge colorida (verde / laranja / vermelho conforme urgência)
- [x] **Comentários em tasks** — thread cronológica dentro do modal de edição, com exclusão pelo autor
- [ ] **Colaboração em tempo real** via WebSocket (Planning Poker hoje usa polling)
- [ ] **Métricas ágeis** — burndown, throughput, cycle time, velocidade
- [ ] **Segurança** — hash de senha (bcrypt) e sessão por JWT
- [ ] **Deploy do MVP** em Render/Vercel/Railway

---

## Troubleshooting

**A página de login pisca e não entra**
Verifique se o backend está rodando (`http://localhost:3000`). O frontend chama essa URL diretamente.

**Erro de CORS no console**
O backend já serve o frontend em `http://localhost:3000`. Garanta que está acessando por esse endereço (e não por `file://`).

**Erro de conexão com o banco / "supabase is not defined"**
Verifique se o arquivo `backend/.env` existe e se `SUPABASE_URL` e `SUPABASE_KEY` estão preenchidos corretamente.

**"Já existe uma conta com esse email" e quero recomeçar**
Apague os registros diretamente no painel do Supabase em *Table Editor → users*.

**Porta 3000 em uso**
Encerre o processo que está usando ou troque a porta no fim de `backend/server.js`.

---

## Licença

Projeto acadêmico — uso livre para fins educacionais.