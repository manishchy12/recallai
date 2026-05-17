# RecallAI

RecallAI lets you chat with any video recording using AI — ask questions, get timestamped answers, and see an auto-generated dashboard of your session's key moments and metrics.

Built for the **VideoDB Hackathon** — *"Give Agents Eyes and Ears"*

---

## Quick Start

```bash
# 1. Clone / enter the project
cd recallai

# 2. Set up environment
cp .env.example .env
# Edit .env and fill in your keys (see below)

# 3. Install dependencies
pip install -r backend/requirements.txt

# 4. Run
python backend/main.py
# or: ./start.sh

# 5. Open http://localhost:8002
```

---

## Getting API Keys

**Anthropic (Claude)**
- Go to https://console.anthropic.com
- Create an API key → paste as `ANTHROPIC_API_KEY` in `.env`

**VideoDB**
- Go to https://videodb.io
- Create an account → copy your API key
- Enter it in the app's Setup screen (it's stored in your browser only)

**Google OAuth (optional)**
- Go to https://console.cloud.google.com
- Create a project → APIs & Services → Credentials → OAuth 2.0 Client ID
- Application type: **Web application**
- Authorized JavaScript origins: `http://localhost:8000`
- Copy the Client ID → paste as `GOOGLE_CLIENT_ID` in `.env`
- If not configured, use Demo Mode instead

---

## Demo Mode

No API keys needed. Click **"Try Demo Mode"** on the login screen to explore with a pre-loaded gaming session — full chat + dashboard with sample data.

---

## How It Works

1. **Login** — Google SSO or Demo Mode
2. **Setup** — Enter your VideoDB key + select your recording type (Gaming / Study / Work / Content)
3. **Load** — Upload a video or paste an existing VideoDB video ID
4. **Workspace** — Chat with your session and view the auto-generated dashboard

When you send a chat message:
1. The backend searches your video with VideoDB semantic search
2. The found timestamps + transcriptions are passed to Claude as context
3. Claude responds with insights, referencing `[MM:SS]` timestamps
4. Clickable timestamp chips appear below each response

The dashboard runs 3 parallel semantic searches on load and sends all results to Claude to generate metrics, an activity timeline, and key moments.

---

## Project Structure

```
recallai/
├── backend/
│   ├── main.py           FastAPI app — all endpoints
│   ├── use_cases.py      Use case configs (prompts, queries, labels)
│   ├── videodb_client.py VideoDB API wrapper
│   ├── claude_client.py  Anthropic API wrapper
│   └── requirements.txt
├── frontend/
│   ├── index.html        Single-page app (4 screens)
│   ├── style.css         All styles
│   └── app.js            All frontend logic
├── .env.example
├── start.sh
└── README.md
```

---

## Environment Variables

| Variable | Required | Description |
|---|---|---|
| `ANTHROPIC_API_KEY` | Yes | Claude API key |
| `GOOGLE_CLIENT_ID` | No | Google OAuth client ID |
| `PORT` | No | Server port (default: 8000) |

The VideoDB API key is entered by the user in the UI — it's never stored on the server.
