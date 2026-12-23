# chatbot-task

A full-stack MERN AI Chatbot application powered by **Groq LLM**, **Serper** (web & image search), **Google Calendar** (OAuth 2.0 + event management with user confirmation), and **persistent user memory** with real-time Server-Sent Events (SSE) streaming.

---

## Folder Structure

```text
chatbot/
├── .gitignore
├── README.md
├── client/                         # React + Vite + Tailwind CSS frontend
│   ├── index.html
│   ├── package.json
│   ├── package-lock.json
│   ├── vite.config.js
│   └── src/
│       ├── App.jsx                 # App routes & AuthProvider wrapper
│       ├── index.css               # Global styles & Tailwind setup
│       ├── main.jsx                # React DOM entry point
│       ├── components/
│       │   ├── MessageBubble.jsx   # Markdown message, sources & image grid renderer
│       │   ├── PendingActionCard.jsx # Confirm / Edit / Cancel card for calendar actions
│       │   ├── ProtectedRoute.jsx  # Auth guard for private routes
│       │   └── Sidebar.jsx         # Chat history, navigation & calendar connection status
│       ├── context/
│       │   └── AuthContext.jsx     # JWT cookie auth state & user session management
│       └── pages/
│           ├── ChatPage.jsx        # Main chat interface with SSE stream consumer
│           ├── Login.jsx           # User login page
│           ├── MemoryPage.jsx      # View, add, edit, and delete saved user memories
│           └── Signup.jsx          # User registration page
└── server/                         # Node.js + Express + MongoDB backend
    ├── .env.example                # Environment variable template
    ├── index.js                    # Express app setup, security middleware & route mounting
    ├── nodemon.json
    ├── package.json
    ├── package-lock.json
    ├── config/
    │   └── db.js                   # Mongoose MongoDB connection
    ├── middleware/
    │   ├── auth.js                 # JWT verification middleware (requireAuth)
    │   └── errorHandler.js         # Centralized Express error handler
    ├── models/
    │   ├── Chat.js                 # Chat metadata & rolling conversation summary
    │   ├── Memory.js               # Long-term key-value user memories
    │   ├── Message.js              # Chat messages with sources, images & pendingActions refs
    │   ├── PendingAction.js        # Queued calendar create/update actions awaiting approval
    │   └── User.js                 # User credentials, timezone & encrypted Google refresh token
    ├── routes/
    │   ├── auth.js                 # /api/auth (signup, login, logout, me)
    │   ├── calendar.js             # /api/calendar (OAuth connect/callback/disconnect, pending actions)
    │   ├── chats.js                # /api/chats (CRUD + POST /:id/messages SSE pipeline)
    │   └── memories.js             # /api/memories (CRUD for user memories)
    ├── services/
    │   ├── googleCalendar.js       # Google Calendar v3 OAuth client & event/freebusy operations
    │   ├── groq.js                 # Groq SDK client, intent classifier, streaming & summarization
    │   ├── memoryService.js        # System prompt builder & batch conversation summarizer
    │   └── serper.js               # Serper web/image search API client with 5-min cache & rate limit
    ├── tools/
    │   ├── calendarTools.js        # list_events, check_free_time, create_event, update_event
    │   ├── index.js                # Tool registry & executeTool dispatcher
    │   ├── saveMemory.js           # save_memory tool definition & handler
    │   └── searchTools.js          # search_web & search_images tool definitions & handlers
    └── utils/
        └── crypto.js               # AES encryption/decryption for Google OAuth refresh tokens
```

---

## Request & System Flow Structure

When a user sends a message in `ChatPage.jsx`, the request flows through the Express API, intent router, external APIs (Groq LLM, Serper Search, Google Calendar), and MongoDB before streaming back over SSE:

```mermaid
flowchart TD
    User["React Client (ChatPage.jsx)"] -->|"POST /api/chats/:id/messages (SSE)"| Express["Express Server (server/index.js)"]
    Express -->|"Helmet, CORS, Cookie-Parser, Rate Limiter"| Auth["Auth Middleware (middleware/auth.js)"]
    Auth -->|"JWT Validated"| ChatRoute["Chat Route (routes/chats.js)"]

    ChatRoute -->|"1. Save user message & load context"| DB[("MongoDB: Chat, Message, Memory")]
    ChatRoute -->|"2. Summarize older msgs if needed"| MemSvc["Memory Service (memoryService.js)"]
    MemSvc -->|"Summarize batch"| GroqLLM["Groq LLM API (services/groq.js)"]

    ChatRoute -->|"3. classifyUserIntent()"| GroqLLM
    GroqLLM -->|"Intent: chat | search_web | search_images | calendar"| Router{"Intent Router"}

    Router -->|"search_web / search_images"| SerperTool["Search Tools (tools/searchTools.js)"]
    SerperTool -->|"5-min Cache & 40/day limit"| SerperAPI["Serper API (google.serper.dev)"]
    SerperAPI -->|"Sources / Images via SSE"| User

    Router -->|"calendar"| CalFilter["Filter Calendar & Memory Tools"]
    Router -->|"chat"| AllTools["Enable All Tools"]

    SerperTool -->|"Inject search context"| ToolLoop
    CalFilter --> ToolLoop
    AllTools --> ToolLoop

    subgraph ToolLoop["4. Streaming & Tool-Calling Loop (up to 3 rounds)"]
        Stream["streamChatCompletion() -> Groq LLM"] -->|"delta tokens (SSE)"| User
        Stream -->|"tool_calls"| Dispatcher["Tool Dispatcher (tools/index.js)"]
        Dispatcher -->|"search_web / search_images"| SerperAPI
        Dispatcher -->|"save_memory"| DB
        Dispatcher -->|"list_events / check_free_time"| GCalAPI["Google Calendar API v3 (services/googleCalendar.js)"]
        Dispatcher -->|"create_event / update_event"| PendingDB[("MongoDB: PendingAction")]
        PendingDB -->|"pending_action event (SSE)"| User
    end

    ToolLoop -->|"5. Save final assistant message"| DB
    ToolLoop -->|"done event (SSE)"| User

    User -->|"User clicks Confirm on PendingActionCard"| CalRoute["Calendar Route (routes/calendar.js)"]
    CalRoute -->|"Decrypt refresh token (utils/crypto.js)"| GCalAPI
    GCalAPI -->|"Create / Update Event"| CalRoute
```

### Step-by-Step Request Lifecycle

1. **Client Request**: `ChatPage.jsx` sends `POST /api/chats/:id/messages` (using `id = "new"` for a new conversation) with `{ content }` and opens an SSE stream.
2. **Security & Auth**: `server/index.js` applies `helmet`, `cors`, `cookie-parser`, and `messageLimiter` (20 req/min). `requireAuth` validates the HTTP-only JWT cookie.
3. **Persistence & Memory Context**:
   - The user message is saved to MongoDB (`Message`).
   - `memoryService.js` checks if older messages need rolling summarization via Groq and loads up to 15 user `Memory` records plus the last 10 messages into the system prompt.
4. **Intent Classification (`classifyUserIntent`)**:
   - `services/groq.js` classifies the message into one of four routes: `search_web`, `search_images`, `calendar`, or `chat`.
   - **`search_web` / `search_images`**: Calls `services/serper.js` (`https://google.serper.dev/search` or `/images`) with a 5-minute in-memory cache and a 40 requests/day per-user cap, emits `sources` or `images` over SSE, and injects the results into the LLM context.
   - **`calendar`**: Restricts active tools to calendar & memory tools (`list_events`, `check_free_time`, `create_event`, `update_event`, `save_memory`).
   - **`chat`**: Exposes all registered tools to the LLM.
5. **Streaming & Tool-Calling Loop (`MAX_TOOL_ROUNDS = 3`)**:
   - `streamChatCompletion` streams tokens from Groq to the client as `delta` SSE events.
   - If the LLM invokes tools, `tools/index.js` executes them server-side:
     - **Calendar reads** (`list_events`, `check_free_time`) decrypt the user's OAuth refresh token via `utils/crypto.js` and query Google Calendar v3.
     - **Calendar writes** (`create_event`, `update_event`) create a `PendingAction` document in MongoDB and emit a `pending_action` SSE event so the user can **Confirm**, **Edit**, or **Cancel** in `PendingActionCard.jsx` before any change hits Google Calendar.
     - **Memory writes** (`save_memory`) upsert key-value memories in MongoDB and emit `memory_updated`.
6. **Completion**: The final assistant message (with `sources`, `images`, and `pendingActions` references) is saved to MongoDB, and a `done` SSE event closes the stream.

---

## API Endpoints Overview

| Prefix | Purpose |
| :--- | :--- |
| `GET /api/health` | Server health check |
| `/api/auth` | User signup, login, logout, and current session (`/me`) |
| `/api/chats` | Create/list/delete chats, fetch messages, and stream AI replies (`POST /:id/messages`) |
| `/api/memories` | List, create, update, and delete persistent user memories |
| `/api/calendar` | Google Calendar OAuth 2.0 flow (`/connect`, `/callback`, `/disconnect`), timezone sync, and pending action confirm/edit/cancel |

---

## Getting Started

### 1. Backend Setup

```bash
cd server
npm install
cp .env.example .env
# Fill in MongoDB URI, JWT_SECRET, ENCRYPTION_KEY, GROQ_API_KEY, SERPER_API_KEY, and Google OAuth credentials
npm run dev
```

### 2. Frontend Setup

```bash
cd client
npm install
npm run dev
```
