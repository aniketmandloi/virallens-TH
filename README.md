# Chat with your documents

Sign up, upload your own documents and ask questions in plain language. Every answer cites the passages it came from. When your documents don't hold the answer, the app says so instead of guessing.

**Try it:** <https://virallens-th.vercel.app>. Any email works, because none is sent. It takes PDF, DOCX, TXT and Markdown files, up to 20 MB and 500 pages each.

## Run it locally

You need Node 24, pnpm 12.3.4, Postgres with the [pgvector](https://github.com/pgvector/pgvector) extension installed, a Cloudflare API token made from the "Workers AI" template, and a private Vercel Blob store. Start Postgres before running these commands. The database example assumes your Postgres role matches your local username and can create a database and enable pgvector.

```sh
pnpm install
cp .env.example .env
createdb -h localhost -p 5432 virallens
```

Set these values in `.env`. If your Postgres uses a different port or role, update the database command and the connection string to match.

| Variable                | Value                                                                 |
| ----------------------- | --------------------------------------------------------------------- |
| `DATABASE_URL`          | Your Postgres, such as `postgres://localhost:5432/virallens`          |
| `BETTER_AUTH_SECRET`    | The output of `openssl rand -base64 32`                               |
| `BLOB_READ_WRITE_TOKEN` | A read-write token from a private store for local development         |
| `LLM_BASE_URL`          | Replace `your-account-id` in the address with your Cloudflare account |
| `LLM_API_KEY`           | The Cloudflare token                                                  |

```sh
pnpm --filter api migrate
pnpm dev
```

Open <http://localhost:3000>. The API runs on port 3001.

## How it works

`apps/web` is Next.js with Tailwind CSS. `apps/api` is Express. Postgres holds everything except the files, and runs both the vector and the text search.

```mermaid
flowchart TB
  subgraph Upload
    direction LR
    file[File] --> blob[(Private Blob store)] --> extract[Extract text by page or heading] --> chunk[Split into passages] --> embed[Embed] --> db[(Postgres with pgvector)]
  end
  subgraph Answer
    direction LR
    question[Question] --> standalone[Follow-up? Make it standalone] --> search[Search by meaning and by words] --> found{Anything close?}
    found -- no --> refusal[Refusal with the closest passages]
    found -- yes --> model[Model answers from numbered passages] --> check{Every citation valid?}
    check -- no --> refusal
    check -- yes --> answer[Answer with source cards]
  end
  Upload --> Answer
```

- **Passages:** about 400 tokens each. A passage stays on one page and never splits a table row. It carries the titles and units of the tables on its page.
- **Search:** the 20 closest passages by meaning and the 20 best by words are merged into one ranking, and the best go to the model.
- **Tables:** for a PDF, the model gets the whole page around a passage when it fits, so it sees a figure with its column headings.
- **Refusal before the model:** if no passage scores 0.55 or more and no passage matches the question's words, the model is never called.
- **Citation check:** a reply with no citation, or one that points at a passage the model wasn't given, is shown as a refusal.
- **New versions:** the old version answers questions until the new one is ready. Then one transaction switches over and deletes the old passages, and the old file is deleted.
- **Deletes are real:** deleting a document removes its files, passages and every answer that cites it.
- **Privacy:** every query is in `apps/api/src/store`, takes the signed-in user's id and filters on it.

## What the early users asked for

| They said                                         | What the app does                                                                                                |
| ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| "A wrong answer is worse than no answer"          | It refuses when it finds nothing, and each citation opens the passage or the PDF page so you can check it.       |
| "My documents are private"                        | Another user's documents, chats and files all return 404. A two-user test covers this.                           |
| "I can't have answers coming from the old one"    | Only the current version is searched. Older answers that cite a replaced version say so.                         |
| "My files are long PDFs full of tables"           | Table rows stay together with their units, including tables printed sideways, and citations name the page.       |
| "I don't always know what's in them"              | Each document gets a short overview with citations, and three suggested questions.                               |
| "When I delete something, I expect it to be gone" | Files, passages and the answers that cite them are deleted, not hidden. The same goes for deleting your account. |

## Decisions and trade-offs

- **Cloudflare Workers AI for the models.** It was the only free hosted option I found with written terms against training on inputs or keeping them. The cost is a small daily allowance and a smaller model (Llama 4 Scout).
- **Answers are not streamed.** You wait for the whole answer, because it is checked before you see any of it.
- **Search by meaning and by words.** Embeddings miss exact terms such as "Table 1.2", and word search misses different wording.
- **A measured threshold.** With the real model, questions the test documents answer scored 0.63 to 0.85, and the others scored up to 0.59. The threshold is 0.55, so a few of those others still reach the model. Its own "not found" reply and the citation check are there for them.
- **Privacy is enforced in the app's code**, in one module, with a two-user test. Postgres row-level security would be a second layer. I left it out because the test covers the same risk.

**Left out, and why**

- Text recognition for scanned PDFs: too heavy for the free hosting. The app names the pages it can't read.
- Re-ranking search results: I found no free service with acceptable data terms.
- Confidence scores: the app shows the source instead.
- Browsing old versions: a replaced version is deleted.
- Email verification and password reset: the app sends no email.

## Biggest risks

- **A cited answer can still be wrong.** When a table's column headings are printed in scattered fragments, the model can read the wrong column. That happened in 1 of 5 test questions on an IRS table. It is why each PDF card opens the page.
- **The daily AI allowance is shared.** An answer uses about 140 of the 10,000 free daily units, so all users together get about 70 answers a day. After that the app says the allowance is used up until 00:00 UTC.
- **Deleted data stays in the database provider's history for 6 hours.** Neon keeps it for recovery. This covers replaced versions too.
- **Passages leave the app.** Each question, and the passages found for it, go to Cloudflare. So does each document's text, when it is uploaded. The protection is Cloudflare's terms, not a technical guarantee.
- **One missing filter could leak data.** That is why every query is in one place and tested with two users.
- **A document can contain instructions aimed at the model.** Passages are marked as data and citations are checked, but a document could still sway an answer. It could only affect the person who uploaded it.
- **Free hosting limits.** Going over Vercel's limits can pause the app for 30 days.

## The decision I'd defend

**Never show an answer whose citations haven't been checked.** The model's reply is treated as untrusted. Code checks that every citation points at a passage that was sent, and the source card shows the stored text, never the model's version of it. This costs streaming, and it sometimes refuses an answer that was right. For people making real decisions, that is the better mistake.

It has a limit. A valid citation proves the passage exists and was given to the model. It does not prove the model read the figure correctly. The card is there so that you can check.

## Tests

| Where                        | What runs                                                                                                                              |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Every pull request           | Formatting, lint, types, unused code, the build, the api tests on a real Postgres with a stubbed model, and browser tests (Playwright) |
| Every deploy                 | A check that the live site runs the new commit, then the smoke and sign-in browser tests against it                                    |
| By hand, with the real model | The threshold and the table questions above                                                                                            |

The browser tests on pull requests use stand-ins for the model and the file store. The real model would use up the daily allowance and could reply differently each time, and CI holds no file store token. So the automated tests show that the app handles a reply correctly, not that the real model replies well.

```sh
pnpm test
pnpm lint
pnpm typecheck
```

`pnpm test` creates a throwaway database on the server in `DATABASE_URL` and drops it afterwards. The database role needs permission to create that database and enable pgvector.

## AI setup

I built this with Claude Code.

- **Instructions:** [`AGENTS.md`](AGENTS.md) holds the commands, conventions and 13 code rules. [`CLAUDE.md`](CLAUDE.md) points to it, so every agent reads the same file.
- **Issues are the specs:** research and decisions came first, each in its own GitHub issue, and led to [one spec](https://github.com/aniketmandloi/virallens-TH/issues/17). The spec was cut into small issues with acceptance criteria.
- **Agents write the code:** each issue gets its own branch and pull request.
- **CI decides what merges:** the pull request checks above, plus a script that rejects unfinished-work markers.

### One place the AI was wrong

I asked for the total adjusted gross income in an IRS table. The app answered **$12,591,788,823**, with a citation that looked right. The page says its amounts are in thousands, so the answer was wrong by 1,000 times.

Every automated test had passed. What caught it was running the real model against a table whose values were already known. The passage with the figure had been cut from the page without the line that says "in thousands".

The fix: every passage now carries the titles and units of the tables on its page, and the model gets the whole page and is told to state the unit with the number.

An earlier one, from the PDF experiment: rebuilding lines by their height on the page mixed the two columns of two-column text together, so lines are now read in the order the file stores them.
