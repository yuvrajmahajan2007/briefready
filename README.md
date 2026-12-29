# BriefReady

**Team:** VitalSpark  
**Solo Leader:** Yuvraj Prafulla Mahajan  

**BriefReady** is a zero-assumption web application that turns a single pasted client project request (email, chat, or message) into a **quote-grounded**, editable project brief, deliverables checklist, and prioritized client questions.

---

## Live Deployment

- **Live Demo (Frontend):** https://briefready-indol-alpha.vercel.app
- **Live API (Backend):** https://briefready-api-9vgk.onrender.com
- **API Health Check:** https://briefready-api-9vgk.onrender.com/health
- **Interactive Docs:** https://briefready-api-9vgk.onrender.com/docs

## How to Use (Quick Walkthrough for Judges)

1. Open the Live Demo URL and confirm **API Connected** is green in the top right.
2. Click **Load sample** (or paste any client email / WhatsApp message) and click **Analyze & Verify Quotes**.
3. Review the **Vague-Term Warnings**, **Editable Project Brief** (every Confirmed/Unclear item is backed by an exact source quote), **Deliverables Checklist**, and **Client Questions**.
4. Edit any field inline if needed and use **Copy Brief**, **Copy Checklist**, or **Copy Questions** to copy clean text. All inputs are auto-saved locally in the browser.

---

## Problem Solved & Zero-Assumption Architecture

Freelancers and small teams routinely lose time to misunderstood scope caused by vague requests (*"build a modern, simple website ASAP"*). Standard AI summarizers silently invent requirements that the client never asked for.

BriefReady prevents silent assumptions with two deterministic safeguards:

1. **Deterministic Quote Verification Validator (`verify_quote` & `enforce_quote_grounding`):**  
   Every `Confirmed` or `Unclear` requirement extracted across the 6 core dimensions (`Scope / Pages`, `Core Features`, `Content & Assets Provider`, `Deadline / Timeline`, `Budget / Constraints`, `Definition of Done`) must carry an exact **case-insensitive, whitespace-normalized substring** of the original pasted text. If verification fails, the backend automatically downgrades the item to `Unclear / To be confirmed`.
2. **Vague-Term Detector (`detect_vague_terms`):**  
   Deterministically flags ambiguous trigger words (`modern`, `simple`, `clean`, `ASAP`, `quickly`, `fast`, `jaldi`, `affordable`, `cheap`, `nice`, `user-friendly`, `scalable`, `basic`) alongside the quoted sentence and a concise explanation of why clarification is needed.

---

## Local Project Structure

```text
briefready/
├── backend/
│   ├── requirements.txt
│   └── app.py
├── frontend/
│   ├── package.json
│   ├── vite.config.js
│   ├── index.html
│   ├── postcss.config.js
│   ├── tailwind.config.js
│   └── src/
│       ├── main.jsx
│       ├── index.css
│       └── App.jsx
└── README.md
```

---

## Local Setup & Run Commands

> No deployment, no login, and no external API keys are required.

### 1. Backend (`http://localhost:8000`)

```bash
cd backend
python -m venv .venv
```

Activate the virtual environment:
- **Windows (PowerShell):** `.\.venv\Scripts\Activate.ps1`
- **macOS / Linux:** `source .venv/bin/activate`

Install dependencies and start FastAPI:

```bash
pip install -r requirements.txt
uvicorn app:app --reload --port 8000
```

> **Port 8000 already in use?** Run the backend on port `8011` as a fallback:
> ```bash
> uvicorn app:app --reload --port 8011
> ```
> Then start the frontend with `VITE_API_URL=http://localhost:8011` (PowerShell: `$env:VITE_API_URL="http://localhost:8011"; npm run dev`).

Available endpoints:
- `GET http://localhost:8000/health` — API health check
- `POST http://localhost:8000/api/analyze` — Analyze raw project text (`{"text": "..."}`)

### 2. Frontend (`http://localhost:5173`)

In a second terminal:

```bash
cd frontend
npm install
npm run dev
```

Open **http://localhost:5173** in your browser. Click **Load sample** to test the built-in bakery request right away. All inputs and inline edits auto-save in `localStorage`.

---

## API, Library & AI Disclosures

- **Backend:** Python, FastAPI, Pydantic v2, Uvicorn (CORS enabled for local development).
- **Frontend:** React 18, Vite, Tailwind CSS, `lucide-react` icons.
- **Runtime AI Disclosure:** The BriefReady MVP runs with a **deterministic rule-based extractor** (`deterministic-rules-v1`) so it works immediately offline with zero API keys and zero hallucinated requirements. The backend analysis pipeline is structured cleanly so an LLM API adapter can be plugged in later while keeping the deterministic Quote Verification Validator strictly enforced.
- **Development AI Tool Disclosure:** This project was scaffolded, edited, and verified locally with the assistance of **Antigravity** (AI coding assistant).
- **Persistence:** Client-side `localStorage` only; no external database or third-party integrations.

---

## Planned Improvements for Round 3

1. **One-click PDF/DOCX export of the approved brief**
2. **Hinglish & multilingual vague-term extraction**
3. **Follow-up mode (paste the client's reply to resolve "To be confirmed" items)**
