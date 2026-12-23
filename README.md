# DRINKZ GAME — Jogo Online Multiplayer

Jogo web multiplayer em tempo real onde participantes criam salas privadas (código de 4 números), elaboram perguntas secretas, enviam imagens sem que o adversário veja antes da hora, revelam tudo simultaneamente e atribuem notas de `0,0` a `10,0`.

---

## 1. Configuração do Supabase (PostgreSQL)

1. Crie um projeto no [Supabase](https://supabase.com).
2. Abra o **SQL Editor** no painel do Supabase e execute o arquivo de migration:
   - [0001_initial_schema.sql](supabase/migrations/0001_initial_schema.sql)
   Isso criará todas as tabelas, chaves estrangeiras, índices, restrições `UNIQUE` e habilitará **Row Level Security (RLS)** em todas as tabelas.
3. No painel do Supabase, acesse **Project Settings → API** e copie:
   - `Project URL` → `SUPABASE_URL`
   - `service_role` (Secret key) → `SUPABASE_SERVICE_ROLE_KEY`

> **Segurança:** Nunca exponha `SUPABASE_SERVICE_ROLE_KEY` no frontend. Ela é usada exclusivamente no servidor Node.js.

---

## 2. Variáveis de Ambiente

Copie `.env.example` para `.env` na raiz do projeto:

```env
PORT=3001
NODE_ENV=development
CLIENT_ORIGIN=http://localhost:5173
SUPABASE_URL=https://SEU-PROJETO.supabase.co
SUPABASE_SERVICE_ROLE_KEY=sua-service-role-key-secreta
SUPABASE_STORAGE_BUCKET=drinkz-uploads
MAX_UPLOAD_MB=8
```

---

## 3. Migrar Dados Existentes do SQLite para o Supabase

Se você já jogou localmente e possui dados em `server/data/drinkz.db`:

1. Configure `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` no `.env`.
2. Execute o script de migração (somente leitura — não altera nem apaga `drinkz.db`, `drinkz.db-shm` ou `drinkz.db-wal`):
   ```bash
   node server/scripts/migrate-sqlite-to-supabase.js
   ```

---

## 4. Executar Localmente

```bash
# Instalar dependências
npm install
npm --prefix server install
npm --prefix client install

# Modo desenvolvimento (Backend + Frontend)
npm run dev

# Modo produção
npm run build
npm start

# Testes automatizados
npm test
```

---

## 5. Publicar no Render

1. **Build Command**:
   ```bash
   npm install && npm --prefix server install && npm --prefix client install && npm run build
   ```
2. **Start Command**:
   ```bash
   npm start
   ```
3. **Environment Variables no Render**:
   - `NODE_ENV` = `production`
   - `SUPABASE_URL` = URL do seu projeto Supabase
   - `SUPABASE_SERVICE_ROLE_KEY` = Chave `service_role` do Supabase
   - `CLIENT_ORIGIN` = URL pública do seu app no Render (ex: `https://drinkz-game.onrender.com`) ou `*`
