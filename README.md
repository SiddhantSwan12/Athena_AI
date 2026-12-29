# Athena.ai

[![CI](https://github.com/SiddhantSwan12/Athena_AI/actions/workflows/ci.yml/badge.svg)](https://github.com/SiddhantSwan12/Athena_AI/actions/workflows/ci.yml)

A question-answering app that cites its sources. Upload documents, ask a question in any of ten domains, and Athena answers from your files, a shared knowledge base and live web search. It can also analyse images, audio and YouTube videos, and fact-check the claims in them.

**Live demo:** https://atheenaai.vercel.app

![The front page: a real search of the sample library, with the matching sentence marked](docs/landing.jpg)

The search on the front page is real and needs no account. **Try it as a guest** opens the full app without any details; a guest's chats and files are deleted after 24 hours.

![A chat: the answer on the left, its sources beside it with the line to check marked](docs/chat.jpg)

*The answer model is switched off in this screenshot, so Athena quotes its sources and says so.*

## How it works

```mermaid
flowchart LR
  Q["Question"] --> R["Route to one of 10 domains"]
  R --> H["Hybrid retrieval<br/>embeddings + BM25"]
  R --> W["Live web search"]
  H --> C["Claude, with sources<br/>marked as untrusted"]
  W --> C
  C --> S["Streamed answer<br/>with citations"]
  U["Upload"] --> K["Chunk and embed"] --> M[("MongoDB<br/>per-user")]
  M --> H
```

| Layer | Choice |
| --- | --- |
| Frontend | React 18, Tailwind, server-sent events |
| API | FastAPI, 22 endpoints, JWT sign-in |
| Data | MongoDB (async PyMongo) |
| Models | Claude for answers, Gemini for embeddings and vision, a small OpenAI model for routing |

## Decisions worth explaining

**Retrieval cannot run without a user.** `retrieve_chunks` takes `user_id` as a required argument, and one function, `visible_chunks`, defines what a user may search: their own uploads plus the shared documents. The first version filtered by domain only, so one person's upload could surface in someone else's answer. [`test_tenant_isolation.py`](backend/tests/test_tenant_isolation.py) covers this through the real API.

**Retrieved text is treated as hostile.** Web pages and uploads can contain instructions aimed at the model.

- Sources go in the user turn between random markers, never in the system prompt.
- Images in answers are not loaded, because an image address can carry private text to another server.
- Diagrams render in Mermaid's strict mode with active HTML removed.
- A Content Security Policy blocks anything that gets past those.

**Rate limits live in the database.** Serverless instances share no memory, so a counter in process memory gives an attacker a new allowance on each instance. Emails and IP addresses are stored only as keyed hashes.

**A broken server explains itself.** The live demo once went down because its database address had stopped existing, and the driver raised that error while the API was being imported, so every request failed the same opaque way. Now the API starts regardless. `/api/health` answers 503 with the kind of problem, never the address or a secret, and the app turns it into a sentence, keeps the reader's question, and reconnects by itself. The front-page search needs no database, so it keeps working. [`test_setup.py`](backend/tests/test_setup.py) starts the API in each broken state.

**Model names are configuration.** Providers retire models on a schedule. Athena tries each model in `ANTHROPIC_MODELS` in turn, and if none answers it quotes the best sources and says that it did.

## Measured quality

`python -m evals.run` scores retrieval against 33 labelled questions about the seeded documents, plus 10 questions they cannot answer. A hit means that the passage with the answer came back, not just the right document.

| Keyword retrieval (no API keys) | Result |
| --- | --- |
| Right passage ranked first | 82% |
| Right passage in the top 5 | 85% |
| Returned nothing for an unanswerable question | 80% |

Things to know about these numbers:

- The set is small, I wrote it by hand, and the relevance threshold was chosen on it. Treat it as a regression check, not a benchmark.
- They describe the fallback. `python -m evals.run --hybrid` scores the full version with embeddings and needs a Gemini key.
- Keyword routing is weak: 98% on questions that use obvious topic words, 13% on plainly worded ones. That is why retrieval no longer filters by domain, and why routing normally uses a model.

Writing the tests also exposed a chunking bug: whenever a chunk ended early on a sentence, the text up to the next chunk was skipped. On generated text of mixed sentence lengths that lost 5% on average, and 12% in the worst document. Chunks now always overlap.

## Run it locally

You need Python 3.12, Node 24 and MongoDB.

```bash
cd backend
python -m venv .venv && source .venv/bin/activate
pip install -r requirements-dev.txt
cp .env.example .env        # set JWT_SECRET
python seed_kb.py           # loads the shared documents; safe to rerun
uvicorn server:app --port 8001 --reload
```

```bash
cd frontend
npm ci
REACT_APP_BACKEND_URL=http://localhost:8001 npm start
```

### Running without keys

Only MongoDB is required. Each missing key switches one feature to its fallback:

| Key | Used for | Without it |
| --- | --- | --- |
| `ANTHROPIC_API_KEY` | Answers, fact-checking | Quotes the best passages |
| `GEMINI_API_KEY` | Embeddings, image and video analysis | Keyword retrieval; analysis off |
| `OPENAI_API_KEY` | Routing questions to a domain | Keyword matching |
| `TAVILY_API_KEY` | Live web search | Off |
| `ELEVENLABS_API_KEY` | Speech | Off |

Documents uploaded without a Gemini key have no embeddings. Upload them again after adding one, and rerun `seed_kb.py`.

### When something is wrong

Open `/api/health` (on Vercel, `/_/backend/api/health`). Its `problem` field says where to look:

| `problem` | Meaning |
| --- | --- |
| `not_configured` | A setting is missing or malformed; `missing_settings` lists the names |
| `address_not_found` | The host in `MONGO_URL` does not exist. On Atlas, the cluster was deleted or is paused |
| `login_rejected` | The database user name or password is wrong |
| `no_response` | The address exists but nothing answers. On Atlas, check Network Access |

Set `GUEST_ACCESS=false` to switch guest sessions off.

## Tests

```bash
cd backend && pytest              # no keys, services or network needed
cd frontend && npm test
```

The backend suite covers tenant isolation, sign-in, guests, broken setups, rate limits, uploads, retrieval, model failures and the investigation pipeline. The frontend suite covers citations, stopping and retrying a question, connection problems and the report panels. `tests/test_athena_backend.py` runs against a live server when `ATHENA_LIVE_URL` is set; CI does that with a real MongoDB.

## Known limits

- The session token is kept in `localStorage`, so a script injection would expose it. The measures above reduce that risk; an `HttpOnly` cookie would remove it.
- Similarity is computed in the API process. That suits thousands of chunks per user, not millions; MongoDB Atlas Vector Search is the next step.
- Signing up with a registered email says so. Hiding that needs email verification.
- Create React App is no longer maintained, and its build tools account for the remaining `npm audit` findings. None of them ship to the browser.
- Image authenticity results are screening, not proof.

## License

[MIT](LICENSE)
