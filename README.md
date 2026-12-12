# Chat with your documents

Sign up, upload your own documents and ask questions in plain language. Every answer cites the passages it came from. When your documents don't hold the answer, the app says so instead of guessing.

**Try it:** <https://virallens-th.vercel.app>. Any email works, because none is sent. It accepts PDF, DOCX, TXT and Markdown files up to 20 MB each. PDFs can have up to 500 pages.

**Sample files:** [`sample-documents`](sample-documents) holds five to upload:

- [NIST AI Risk Management Framework](https://nvlpubs.nist.gov/nistpubs/ai/NIST.AI.100-1.pdf) (PDF, 48 pages)
- [IRS Publication 501](https://www.irs.gov/pub/irs-pdf/p501.pdf) (PDF, 31 pages, with tables)
- [FCC ruling on AI voices in robocalls](https://docs.fcc.gov/public/attachments/FCC-24-17A1.docx) (DOCX)
- [United States Constitution](https://www.gutenberg.org/ebooks/5) (TXT, from Project Gutenberg)
- [GitHub Community Guidelines](https://github.com/github/site-policy/blob/main/Policies/github-terms/github-community-guidelines.md) (Markdown, CC0)

## Run it locally

You need Node 24, pnpm 12.3.4, Postgres with the [pgvector](https://github.com/pgvector/pgvector) extension installed, a Cloudflare API token made from the "Workers AI" template, and a private Vercel Blob store. The commands below use port 5434 to match `.env.example`. Start Postgres first. Use a role that matches your local username and can create a database and enable pgvector, or adjust the example for your setup.

```sh
pnpm install
cp .env.example .env
createdb -h localhost -p 5434 virallens
```

Set these values in `.env`. If your Postgres uses a different port or role, update the database command and the connection string to match.

| Variable                | Value                                                                 |
| ----------------------- | --------------------------------------------------------------------- |
| `DATABASE_URL`          | Your Postgres, such as `postgres://localhost:5434/virallens`          |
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

- **Passages:** about 400 tokens each. A PDF passage stays on one page. The app keeps recognized table rows together and includes table titles and units when it identifies them.
- **Search:** the 20 closest passages by meaning and the 20 best by words are merged into one ranking, and up to eight passages go to the answer model.
- **Tables:** for a PDF, the model gets the whole page around a passage when it fits, so it sees a figure with its column headings.
- **Early refusal:** if no passage scores 0.55 or more and full-text search finds no matches, the app skips answer generation. Search still uses the embedding model.
- **Citation check:** a reply with no citation, or one that points at a passage the model wasn't given, is shown as a refusal.
- **New versions:** the old version answers questions until the new one is ready. Then one transaction switches over and deletes the old passages, then the app attempts to delete the old file. The file can no longer be opened through the app.
- **Deletion:** deleting a document removes its files and passages. The chat replaces each reply that cites it with a removal notice.
- **Privacy:** the document and chat queries in `apps/api/src/store` filter on the signed-in user's ID.

## What the early users asked for

| They said                                         | What the app does                                                                                                                                            |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| "A wrong answer is worse than no answer"          | It refuses when it finds nothing, and each citation opens the passage or the PDF page so you can check it.                                                   |
| "My documents are private"                        | Another user's documents, chats and files all return 404. A two-user test covers this.                                                                       |
| "I can't have answers coming from the old one"    | Only the current version is searched. Older answers that cite a replaced version say so.                                                                     |
| "My files are long PDFs full of tables"           | Table rows stay together with their units, including tables printed sideways, and citations name the page.                                                   |
| "I don't always know what's in them"              | A successful overview has three to five sentences with checked citations and three suggested questions. Clicking a question starts a chat for that document. |
| "When I delete something, I expect it to be gone" | Deleting a document removes its files, passages and cited reply text. Deleting an account also removes its sessions and chats.                               |

## Decisions and trade-offs

- **Cloudflare Workers AI for the models.** I chose its free allocation and [published data commitments](https://developers.cloudflare.com/workers-ai/platform/data-usage/). The daily allowance is shared, and answer quality depends on Llama 4 Scout.
- **Answers are not streamed.** You wait for the whole answer, because it is checked before you see any of it.
- **Search by meaning and by words.** Embeddings miss exact terms such as "Table 1.2", and word search misses different wording.
- **A measured threshold.** With the real model, questions the test documents answer scored 0.63 to 0.85, and the others scored up to 0.59. The threshold is 0.55, so a few of those others still reach the model. Its own "not found" reply and the citation check are there for them.
- **Privacy is enforced in the app's code**, in one module, with a two-user test. Postgres row-level security would be a second layer. I left it out to keep the first version's access checks in one place. The test exercises those checks with two accounts.

**Left out, and why**

- Text recognition for scanned PDFs: too heavy for the free hosting. The app names the pages it can't read.
- Re-ranking search results: I found no free service with acceptable data terms.
- Confidence scores: the app shows the source instead.
- Browsing old versions: the app keeps their source cards for context and searches only the current version.
- Email verification and password reset: the app sends no email.

## Biggest risks

- **A cited answer can still be wrong.** When a table's column headings are printed in scattered fragments, the model can read the wrong column. That happened in 1 of 5 test questions on an IRS table. It is why each PDF card opens the page.
- **The daily AI allowance is shared.** [Workers AI](https://developers.cloudflare.com/workers-ai/platform/pricing/) includes 10,000 free neurons a day. At 4,000 input tokens and 400 output tokens, a Llama 4 Scout answer uses about 129 neurons. Uploads, long prompts and follow-ups reduce how many answers fit. The allowance resets at 00:00 UTC.
- **Deleted database rows stay in [Neon's six-hour history](https://neon.com/docs/introduction/plans).** Neon keeps this history for recovery, including data removed when a version is replaced.
- **Passages leave the app.** Each question, and the passages found for it, go to Cloudflare. So does each document's text, when it is uploaded. That content leaves the app's control and is subject to Cloudflare's data policies.
- **One missing filter could leak data.** The two-user tests exercise the ownership checks on documents, files and chats.
- **A document can contain instructions aimed at the model.** The app labels retrieved text as quoted content and checks citations. Text in a user's own documents can still change the answer the model gives them.
- **Free hosting limits.** Exceeding [Vercel's Blob allowance](https://vercel.com/docs/vercel-blob/usage-and-pricing) can prevent uploads and file reads for 30 days. Large PDFs can take longer to process on the deployed API than in local extraction tests.

## The decision I'd defend

**Never show an answer whose citations haven't been checked.** The app checks that each citation points at a passage it sent to the model. The source card shows an excerpt from the stored passage. This requires buffering the full reply and can reject a correct answer with missing citations. Users can consult the source before relying on the answer.

It has a limit. A valid citation shows which passage the model saw. Open the source card to check how the passage supports the answer.

## Tests

| Where                                | What runs                                                                                                                              |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- |
| Every pull request                   | Formatting, lint, types, unused code, the build, the api tests on a real Postgres with a stubbed model, and browser tests (Playwright) |
| Every deploy                         | A check that the live site runs the new commit, then the smoke and sign-in browser tests against it                                    |
| Sample documents with the real model | The retrieval threshold, the IRS table questions and the PDF checks below                                                              |

The browser tests on pull requests use stand-ins for the model and the file store. The real model would use up the daily allowance and could reply differently each time, and CI holds no file store token. So the automated tests exercise the app's handling of model replies. The real-model checks above measure answer quality on the sample questions.

```sh
pnpm test
pnpm lint
pnpm typecheck
```

`pnpm test` creates a throwaway database on the server in `DATABASE_URL` and drops it afterwards. The database role needs permission to create that database and enable pgvector.

### Deployed PDF checks

The [development checks for commit `9fcd930`](https://github.com/aniketmandloi/virallens-TH/pull/45#issuecomment-7650420292) covered one IRS figure and one upload:

- The real model returned the correct 2020 student loan interest deduction with its scale. The citation identified PDF page 1, which is printed as page 22.
- A 400-page text PDF reached Ready in 6.207 seconds from the start of upload, including status polling. The API logged 4.813 seconds of ingestion at 83.1 pages per second. Each page contained one short inventory line. Dense reports and PDF rendering in a browser still need a hands-on check.

## AI setup

I built this with Claude Code and used Codex to finish and verify the remaining slices.

- **Instructions:** [`AGENTS.md`](AGENTS.md) holds the commands, conventions and 13 code rules. [`CLAUDE.md`](CLAUDE.md) points to it, so every agent reads the same file.
- **Issues are the specs:** research and decisions came first, each in its own GitHub issue, and led to [one spec](https://github.com/aniketmandloi/virallens-TH/issues/17). The spec was cut into small issues with acceptance criteria.
- **Agents write the code:** each issue gets its own branch and pull request.
- **CI decides what merges:** the pull request checks above, plus a script that rejects unfinished-work markers.

### One place the AI was wrong

I asked for the total adjusted gross income in an IRS table. The app answered **$12,591,788,823**, with a citation that looked right. The page says its amounts are in thousands, so the answer was wrong by 1,000 times.

Every automated test had passed. What caught it was running the real model against a table whose values were already known. The passage with the figure had been cut from the page without the line that says "in thousands".

The parser now looks for table titles and units on the page, and the answer prompt tells the model to state the unit with the number.

In the [PDF extraction experiment](https://github.com/aniketmandloi/virallens-TH/issues/7#issuecomment-7626985806), grouping text by line height mixed the two columns of prose. Comparing the extracted text with the page caught the mix-up. Extraction now preserves the order in which the PDF draws its text.
