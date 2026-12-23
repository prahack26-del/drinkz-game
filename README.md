# DRINKZ GAME — Jogo Online Multiplayer

Jogo web multiplayer em tempo real onde participantes criam salas privadas, elaboram perguntas secretas, buscam imagens para responder aos desafios sem que o adversário veja antes da hora, revelam tudo simultaneamente e votam no vencedor.

## Funcionalidades Principais

- **Salas Privadas & Convite**: Código exclusivo de 6 caracteres, link direto (`?room=CODIGO`) e compartilhamento com 1 clique no WhatsApp.
- **Perguntas Secretas & Aleatórias**: Cada jogador cria suas perguntas (ou usa o gerador de sugestões por categoria). Todas as perguntas são embaralhadas aleatoriamente no servidor.
- **Privacidade Real no Backend**:
  - Nenhuma imagem de adversário é enviada pela API ou WebSocket durante a fase de resposta.
  - Uploads são armazenados fora de pastas públicas e servidos apenas via `/api/submissions/:id/image` com validação de token (`playerToken`) e verificação de fase (`403 Forbidden` antes da revelação).
- **Envio Flexível de Imagens**: Cole uma URL da internet (Google Imagens, Pinterest, etc.), envie um arquivo (drag & drop ou seletor) ou cole diretamente com `Ctrl+V`.
- **Cronômetro Controlado pelo Servidor**: 1, 2, 3 ou 5 minutos por rodada, com avanço imediato quando todos confirmam ou revelação automática ao zerar o tempo.
- **Votação, Reações & Regras**: Reações (`🔥`, `😂`, `💀`, `🤯`, `👑`), votação com opção de permitir/bloquear autovoto, pontuação automática, regra de W.O. (quem não envia recebe 0 pts e quem enviou ganha bônus) e critério de desempate configurável.
- **Controles do Anfitrião**: Iniciar, pausar/retomar (congela o cronômetro), encerrar antecipadamente e **Jogar Novamente** com os mesmos participantes.
- **Persistência & Extras**: Banco SQLite (`node:sqlite`), histórico de partidas, ranking global, conquistas desbloqueáveis, chat na sala e reconexão automática.

---

## Requisitos

- **Node.js 22.5+** (recomendado **Node.js 24+** ou **26+**, pois utiliza o módulo nativo `node:sqlite`).
- **npm 10+**.

## Como Configurar e Executar Localmente

1. **Instale as dependências**:
   ```bash
   npm install
   npm --prefix server install
   npm --prefix client install
   ```

2. **(Opcional) Configure variáveis de ambiente**:
   Copie `.env.example` para `.env` na raiz do projeto:
   ```env
   PORT=3001
   NODE_ENV=development
   CLIENT_ORIGIN=http://localhost:5173
   DB_PATH=./server/data/drinkz.db
   UPLOAD_DIR=./server/uploads
   MAX_UPLOAD_MB=8
   ```

3. **Modo Desenvolvimento** (Backend + Frontend com Hot Reload):
   ```bash
   npm run dev
   ```
   - Frontend: `http://localhost:5173`
   - Backend/Socket.IO: `http://localhost:3001`

4. **Modo Produção**:
   ```bash
   npm run build
   npm start
   ```
   Acesse `http://localhost:3001` (o servidor Express serve a API, o Socket.IO e o build estático do React no mesmo endereço).

5. **Executar Testes Automatizados**:
   ```bash
   npm test
   ```

---

## Como Publicar na Internet

O projeto já está pronto para rodar em um único serviço Node.js (ideal para **Render**, **Railway**, **Fly.io** ou **VPS**):

1. **Build Command**:
   ```bash
   npm install && npm --prefix server install && npm --prefix client install && npm run build
   ```
2. **Start Command**:
   ```bash
   npm start
   ```
3. **Variáveis de Ambiente em Produção**:
   - `NODE_ENV=production`
   - `PORT` (fornecida automaticamente pela plataforma, ex: `10000` ou `3001`)
   - `CLIENT_ORIGIN` (opcional: URL pública do seu app, ex: `https://drinkz-game.onrender.com`, ou `*`)
   - `DB_PATH` e `UPLOAD_DIR` apontando para um volume persistente, se desejar manter histórico e uploads entre deploys.
