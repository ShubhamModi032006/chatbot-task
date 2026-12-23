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

## Request Flow Structure

```mermaid
flowchart TD
    A["1. User sends message (React Frontend)"] --> B["2. Express API + Auth Check"]
    B --> C["3. Load Chat History & Memories (MongoDB)"]
    C --> D["4. Intent Router (Groq LLM)"]

    D -->|"Needs live info / images"| E["Serper Search API (Web & Images)"]
    D -->|"Needs schedule / events"| F["Google Calendar API (Read / Confirm Write)"]
    D -->|"Normal chat / remember fact"| G["Groq LLM + Memory (MongoDB)"]

    E --> H["5. Groq LLM writes final answer"]
    F --> H
    G --> H

    H -->|"6. Stream reply live (SSE) & save to MongoDB"| A
```

### How a Request Flows (Step-by-Step)

1. **User Request**: The user types a message in `ChatPage.jsx`, which sends `POST /api/chats/:id/messages` (or `id = "new"` for a new chat).
2. **Auth & Context**: `requireAuth` validates the JWT cookie, and the server loads recent messages and saved user memories from **MongoDB**.
3. **Smart Routing (`classifyUserIntent`)**: **Groq LLM** checks what the user is asking for and routes the request:
   - **Web / Image Search** → Calls **Serper API** (`searchWeb` / `searchImages`) to fetch live links or images.
   - **Calendar** → Calls **Google Calendar API** (`listEvents` / `checkFreeTime`) to read schedule data, or creates a `PendingAction` card (`Confirm / Edit / Cancel`) before creating/updating any event.
   - **Normal Chat / Memory** → Answers directly or saves important user facts to **MongoDB** (`save_memory`).
4. **Live Reply**: **Groq LLM** (`streamChatCompletion`) combines any tool results into a final response, streams it live back to the browser via **SSE**, and saves the message in **MongoDB**.

---

## Backend Routes & Functions

### 1. API Routes (`server/routes/`)

#### Health (`server/index.js`)
| Method & Path | Purpose |
| :--- | :--- |
| `GET /api/health` | Health check returning `{ status: 'ok' }` |

#### Auth (`server/routes/auth.js` → `/api/auth`)
| Method & Path | Purpose |
| :--- | :--- |
| `POST /api/auth/signup` | Register a new user, hash password, and set HTTP-only JWT cookie |
| `POST /api/auth/login` | Verify credentials and set HTTP-only JWT cookie |
| `POST /api/auth/logout` | Clear the auth cookie |
| `GET /api/auth/me` | Return the currently logged-in user (protected by `requireAuth`) |

#### Chats (`server/routes/chats.js` → `/api/chats`)
| Method & Path | Purpose |
| :--- | :--- |
| `POST /api/chats` | Create a new chat |
| `GET /api/chats` | List all chats for the logged-in user |
| `GET /api/chats/:id/messages` | Load a chat and all its messages (with populated `pendingActions`) |
| `DELETE /api/chats/:id` | Delete a chat and all of its messages |
| `POST /api/chats/:id/messages` | Save user message, route intent, run LLM/tools, and stream reply via SSE |

#### Memories (`server/routes/memories.js` → `/api/memories`)
| Method & Path | Purpose |
| :--- | :--- |
| `GET /api/memories` | List all saved memories for the logged-in user |
| `PUT /api/memories/:id` | Update a specific memory's key or value |
| `DELETE /api/memories/:id` | Delete a specific memory |

#### Calendar (`server/routes/calendar.js` → `/api/calendar`)
| Method & Path | Purpose |
| :--- | :--- |
| `GET /api/calendar/status` | Check if Google Calendar is connected, needs reconnect, and user timezone |
| `POST /api/calendar/timezone` | Save the browser's IANA timezone to the user profile |
| `GET /api/calendar/connect` | Generate Google OAuth 2.0 URL with signed `state` cookie |
| `GET /api/calendar/callback` | Verify OAuth `state`, encrypt refresh token, and redirect back to client |
| `POST /api/calendar/disconnect` | Remove encrypted Google refresh token from the user record |
| `PUT /api/calendar/pending/:id` | Edit a pending calendar event before confirming |
| `POST /api/calendar/pending/:id/confirm` | Confirm and execute a pending `create_event` or `update_event` on Google Calendar |
| `POST /api/calendar/pending/:id/cancel` | Cancel a pending calendar action |

---

### 2. LLM & Memory Functions (`server/services/groq.js`, `server/services/memoryService.js`)

| Function | File | Purpose |
| :--- | :--- | :--- |
| `getGroqClient()` | `services/groq.js` | Lazily initializes the Groq SDK client using `GROQ_API_KEY` |
| `classifyUserIntent({ userMessage })` | `services/groq.js` | Classifies user input into `chat`, `search_web`, `search_images`, or `calendar` |
| `streamChatCompletion({ messages, tools, signal })` | `services/groq.js` | Streams chat completions and tool calls from Groq (`GROQ_MODEL`) |
| `summarizeMessages({ existingSummary, messagesToSummarize })` | `services/groq.js` | Summarizes older chat messages into 3–5 bullet points to save tokens |
| `getFriendlyGroqError(error)` | `services/groq.js` | Maps Groq API errors (such as 429 rate limits) to user-friendly messages |
| `updateChatSummaryIfNeeded(chat)` | `services/memoryService.js` | Triggers batch summarization when a chat grows past recent message limits |
| `buildSystemPrompt({ memories, summary, timezone })` | `services/memoryService.js` | Builds the system prompt with user memories, chat summary, and timezone |

---

### 3. Serper Search Functions (`server/services/serper.js`, `server/tools/searchTools.js`)

| Function | File | Purpose |
| :--- | :--- | :--- |
| `searchWeb(query, userId)` | `services/serper.js` | Queries `google.serper.dev/search` (up to 5 results, 5-min cache, 40/day limit) |
| `searchImages(query, userId)` | `services/serper.js` | Queries `google.serper.dev/images` with SafeSearch (up to 6 images, 5-min cache) |
| `runSearchWeb(args, { userId })` | `tools/searchTools.js` | Tool wrapper returning formatted web results + `sources` for SSE |
| `runSearchImages(args, { userId })` | `tools/searchTools.js` | Tool wrapper returning image URLs + `images` for SSE |

---

### 4. Google Calendar Functions (`server/services/googleCalendar.js`, `server/tools/calendarTools.js`)

| Function | File | Purpose |
| :--- | :--- | :--- |
| `createOAuthClient()` | `services/googleCalendar.js` | Creates a Google OAuth2 client from `GOOGLE_CLIENT_ID` & `GOOGLE_CLIENT_SECRET` |
| `getGoogleAuthUrl(state)` | `services/googleCalendar.js` | Generates the Google OAuth consent URL with calendar & freebusy scopes |
| `listEvents({ userId, startDate, endDate })` | `services/googleCalendar.js` | Fetches upcoming events from the user's primary Google Calendar |
| `checkFreeTime({ userId, startDate, endDate })` | `services/googleCalendar.js` | Checks busy blocks on the user's primary calendar for a date range |
| `createGoogleEvent(...)` | `services/googleCalendar.js` | Creates an event on Google Calendar (called after user confirms) |
| `updateGoogleEvent(...)` | `services/googleCalendar.js` | Updates an existing event on Google Calendar (called after user confirms) |
| `runListEvents(args, { userId })` | `tools/calendarTools.js` | Tool wrapper for `list_events` |
| `runCheckFreeTime(args, { userId })` | `tools/calendarTools.js` | Tool wrapper for `check_free_time` |
| `runCreateEvent(args, { userId, chatId, timezone })` | `tools/calendarTools.js` | Creates a `PendingAction` in MongoDB instead of writing directly |
| `runUpdateEvent(args, { userId, chatId, timezone })` | `tools/calendarTools.js` | Creates a `PendingAction` in MongoDB for event updates |

---

### 5. Tool Registry & Memory Tool (`server/tools/index.js`, `server/tools/saveMemory.js`)

| Function | File | Purpose |
| :--- | :--- | :--- |
| `getToolDefinitions()` | `tools/index.js` | Returns all 7 tool schemas passed to Groq (`save_memory`, `search_web`, `search_images`, `list_events`, `check_free_time`, `create_event`, `update_event`) |
| `executeTool(name, rawArgs, context)` | `tools/index.js` | Parses tool JSON arguments and dispatches execution to the matching handler |
| `runSaveMemory(args, { userId })` | `tools/saveMemory.js` | Upserts a key-value user memory in MongoDB |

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
