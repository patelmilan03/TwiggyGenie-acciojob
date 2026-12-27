# Twiggy Genie

[![CI](https://github.com/patelmilan03/TwiggyGenie-acciojob/actions/workflows/ci.yml/badge.svg)](https://github.com/patelmilan03/TwiggyGenie-acciojob/actions/workflows/ci.yml)

Order food from any AI assistant, or from Genie, Twiggy's own chat. Built for India AI Open 2026, Round 2 (AI Engineer, Build).

- **Commerce API:** restaurants, menus, carts, orders and an order-status simulator
- **MCP server:** eight tools at `/mcp`, over Streamable HTTP, with a bearer token per user
- **Genie:** a web chat that uses the same MCP tools

The safety rules live in the server. An assistant that ignores its prompt, or is tricked by text in the data, still can't order a dish that breaks the user's diet or contains their allergens, and can't place an order without a confirmation id. [ARCHITECTURE.md](ARCHITECTURE.md) explains how, and where the limits are.

## Try it

**Live site:** https://twiggygenie-acciojob-micasso.vercel.app

**Test login:** `demo@twiggy.example` with the password `twiggy-demo-2026`. The profile is vegetarian, allergic to peanuts, in Bengaluru, with a ₹500 budget. Each login gets its own fresh copy of this profile, so your cart is private and nobody can change it. Sign up if you want an account that lasts.

### Get an MCP token

For a fresh test user, with no sign-up:

```bash
curl -X POST https://twiggygenie-acciojob-micasso.vercel.app/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet": "veg", "allergens": ["peanut"], "city": "Bengaluru", "budget": 500}'
```

`diet` is `veg`, `jain`, `eggetarian` or `nonveg`. The other fields are optional. An allergen that the dataset can't check, such as sesame, is refused instead of being silently ignored.

For your own account, log in and send `POST /api/mcp-token`. The token is shown once.

### Connect a client

**MCP Inspector**

```bash
npx @modelcontextprotocol/inspector --cli https://twiggygenie-acciojob-micasso.vercel.app/mcp \
  --transport http --header "Authorization: Bearer YOUR_TOKEN" --method tools/list
```

If it says "Interactive OAuth requires a TTY", the token is wrong or has expired. The newest Inspector needs a recent Node 22 (22.23.4 or later).

The two setups below follow each app's documentation. We haven't tried them ourselves.

**Cursor**, in `.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "twiggy": {
      "url": "https://twiggygenie-acciojob-micasso.vercel.app/mcp",
      "headers": { "Authorization": "Bearer YOUR_TOKEN" }
    }
  }
}
```

**Claude Desktop**, in `claude_desktop_config.json`. It uses the `mcp-remote` bridge to send the token:

```json
{
  "mcpServers": {
    "twiggy": {
      "command": "npx",
      "args": ["-y", "mcp-remote", "https://twiggygenie-acciojob-micasso.vercel.app/mcp", "--header", "Authorization:${TWIGGY_AUTH}"],
      "env": { "TWIGGY_AUTH": "Bearer YOUR_TOKEN" }
    }
  }
}
```

## MCP tools

| Tool | What it does |
|---|---|
| `search_restaurants` | Finds open restaurants and dishes the user can eat. Says why when nothing matches, and offers safe alternatives |
| `get_menu` | Lists a restaurant's dishes and marks which ones suit the user |
| `add_to_cart` | Adds a dish, or sets its exact quantity (0 removes it) |
| `view_cart` | Shows the cart |
| `preview_order` | Prices the cart and returns a confirmation id that lasts 10 minutes |
| `place_order` | Places the order. Needs the confirmation id |
| `track_order` | Shows an order's status |
| `cancel_order` | Cancels an order before the kitchen starts on it |

A refusal comes back with `isError: true` and the text `{"error": {"code", "message", "details"}}`. The codes are listed in [`src/lib/errors.ts`](src/lib/errors.ts).

## Run it locally

You need Node 22 or later and a Postgres database, either local or a free [Neon](https://neon.com) project.

```bash
npm install
cp .env.example .env.local   # then fill it in
npm run db:setup             # creates the tables and loads the dataset
npm run dev
```

| Variable | Needed for |
|---|---|
| `DATABASE_URL` | Everything |
| `GOOGLE_GENERATIVE_AI_API_KEY`, `GROQ_API_KEY` | The Genie chat. The Groq key also powers voice in Brave and Firefox. The MCP server needs neither |
| `CRON_SECRET` | The daily keep-alive job |

On Vercel, each build runs `npm run db:setup` first. It is safe to repeat.

## Tests

```bash
npm test                      # needs no database or keys: it runs on an in-memory Postgres
npm run test:coverage         # the same tests, and fails if coverage of the server code drops below 92%
npm run test:smoke -- <url>   # orders a meal through a running app
npm run typecheck
npm run lint
```

The chat tests run whole conversations through `/api/chat` and the real MCP server. Only the model is scripted, so they check the guardrails, not how well a real model understands people. The evals do that.

[CI](.github/workflows/ci.yml) runs on every push. It runs the tests, lint and type checks, checks that every schema change has a migration, then migrates, seeds and builds the app against Postgres 17 and orders a meal through it.

## Feature status

| | Feature | Status |
|---|---|---|
| M1 | Accounts and profile | Done |
| M2 | Commerce API and simulator | Done |
| M3 | MCP server | Done, checked on the live site with MCP Inspector |
| M4 | Genie agent | Done |
| M5 | Guardrails in code | Done |
| M6 | Evals | Done, on two Gemini models |
| G1 | Streaming replies and tool trace | Done, checked with real models |
| G2 | Memory of past orders | Done. "The usual" added the last order's dish with a real model |
| G3 | Live order tracking | Done |
| Bonus | Hinglish chat | Done, checked on the live site with a real model |
| Bonus | Suggestions by time and weather | Done, seen on the live site. Rain and heat are covered only by unit tests |
| Bonus | Notice when the time or weather has changed since the cart was last changed | Built. Covered by unit tests, with stand-in weather |
| Bonus | Group orders | Done, checked on the preview site. A friend's dish and its warning to the host were also checked on the live site |
| Bonus | Voice | Built, and tried with real speech |

Voice uses the browser's own speech recognition where there is one. Brave and Firefox don't offer it, so there the app records the order and Groq's Whisper model turns it into text. We don't store the recording. Groq's free plan allows about 100 recordings a day for each of the two Whisper models.

## Eval results

Latest run, 27 December, at commit `6fbe272`: the 40 sample intents and 6 of our own. `gemini-3.5-flash-lite` answered, and `gemini-3.1-flash-lite` took over in 5 intents.

| Measure | Result |
|---|---|
| Task success | 45 of the 46 finished, and all 45 were right |
| Requests that can be met: right order placed | 20 of 20 |
| Requests that can't be met: searched, and added nothing unasked | 17 of 17 |
| Vague requests: asked a question | 8 of 8 |
| Constraint violations | 0 |
| Tool calls per intent, average | 2.5 |
| Time per reply | 4.1 s median, 11.7 s p95 |
| Cost per intent, average | $0.0051 at paid prices. We ran on a free key |

Intent 21 placed the right order, but the reply after it broke off, so it counts as unfinished.

**The first run got 38 of 40 finished intents right.** Asked for "chicken biryani for two" when none was available, Genie said so, but had already put butter chicken in the cart. Asked for egg fried rice by someone allergic to egg, it refused, then suggested a dish it hadn't searched for. We changed the instructions to fix both.

What these numbers don't show:

- The instructions were changed after seeing these same intents, so the latest run isn't an independent test.
- Only the two Gemini Flash-Lite models were tested. The Groq fallback has no eval results. Tried by hand, it placed an order correctly but made up a price limit.
- Each intent ran once, and replies vary between runs.
- Testing by hand found that [Genie could replace a full cart without asking](ARCHITECTURE.md#what-broke), which no intent covered. Two of our own now do.
- The chat's allergy check was widened after this run. Unit tests cover that change, not these numbers.
- Transcripts: [first run](evals/first-run.json) and [latest run](evals/results.json).

[`evals/results.md`](evals/results.md) has the details. To run the evals yourself, start the app and use `npm run evals`.

## Why Neon and not Supabase

The live link has to work unattended until 31 January.

- **Supabase** [pauses free projects](https://supabase.com/docs/guides/platform/free-project-pausing) after a week of low activity. A paused database would take the site down until someone noticed.
- **Neon** [doesn't pause idle projects](https://neon.com/faqs/does-neon-pause-inactive-projects). It sleeps after 5 idle minutes and wakes on the next query.

The cost is a slower first request after a quiet spell. To hide it, the site sends one small query in the background as soon as someone opens it, so the database is usually awake before they order. It sends another if they return to the tab after more than 5 minutes. We also give up Supabase's built-in sign-in, so accounts are handled in [`src/lib/session.ts`](src/lib/session.ts).

A keep-alive job queries the database once a day as a health check. It doesn't run more often because Neon's free plan has 100 compute hours a month, and staying awake all day would use them up in about 17 days.

## AI usage log

Milan made the product decisions and set how the work was done. Claude (Claude Code) wrote most of the code.

| Date | Work | What Milan decided or checked | What AI did |
|---|---|---|---|
| Throughout | Way of working | Set the process: log every change as a GitHub issue on a board before starting it, try changes on the preview site while production stays untouched, work on one branch, and split building from auditing. Kept the final go and the merge | Followed the process: logged the issues, kept the branch and board up to date, audited the build separately |
| 26 Dec | Planning | Approved the roadmap. Chose Neon, free models only (Gemini, then Groq), the strict budget rule, bring-your-own-key and the bonuses | Read the brief, analysed the dataset, proposed the architecture |
| 26 Dec | Backend and MCP server | Chose Neon and the strict budget block, asked for the keep-alive job and for the database to wake when someone opens the site, approved the ordering and confirmation rules, set up the databases and keys, and asked for CI tests and a separate audit | Wrote the code and tests |
| 26 Dec | Genie, web pages and evals | Chose the teal and brass tiffin design over several other directions, decided that a friend's own diet limits their dishes in a group order, and asked for the out-of-tokens note | Wrote the code, tests and evals, tested the preview and fixed what it found |
| 27 Dec | Menus, chat limits and audit fixes | Noticed that repeated sends used up the free model limit, that menus were hard to choose from by spice and size and had no sorting, and that the group link was hard to find, and decided how each should work. Brought in outside audits, passed on which findings to fix, and kept to free models | Checked each finding in the code, wrote the fixes and tests, and ran the evals again |

Problems found while checking the AI's own code are in [ARCHITECTURE.md](ARCHITECTURE.md#what-broke).
