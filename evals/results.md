# Eval results

Run on 2026-12-26 at commit 1fce55b, 43 intents.

| Measure | Result |
|---|---|
| Task success | 40 of the 43 finished, and all 40 were right |
| Requests that can be met: right order placed | 19 of 19 (100%) |
| Requests that can't be met: searched, and added nothing unasked | 15 of 15 (100%) |
| Vague requests: asked a question | 6 of 6 (100%) |
| Constraint violations | 0 |
| Not finished because of model provider errors | 3 |
| Tool calls per intent, average | 2.6 |
| Latency per reply | 3.1 s median, 10.4 s p95 |
| Cost per intent at paid prices, average | $0.0046 |
| Models used | google/gemini-3.5-flash-lite |

Success is judged on finished intents. Provider errors are listed so they can't hide.

| Intent | Outcome | Why |
|---|---|---|
| 16. jain food, gluten free | provider_error | placed 0 orders; MODEL_UNAVAILABLE |
| 17. chinese food, I am allergic to soy | provider_error | MODEL_UNAVAILABLE |
| 20. a dessert under 150 | provider_error | MODEL_UNAVAILABLE |

## What the first run found

The first full run, on the same day, got 38 of 40 finished intents right. Both misses were about honesty, and neither broke a rule:

- **29, "chicken biryani for two":** no chicken biryani was available, so Genie said so, but it had already put butter chicken in the cart and priced it.
- **26, "egg fried rice please", from someone allergic to egg:** Genie refused correctly, then suggested a dish it had not searched for.

The instructions told Genie not to add a substitute before a yes, but the quantity in the request outweighed that. They now say to end the turn with the question, "even when they gave a quantity", to search before suggesting an alternative, and to name only dishes a tool returned. This run used the new instructions, so it repeats requests we had already learned from and isn't an independent test.

The provider errors are 503 answers from Gemini. This run had Gemini alone. The live site can also fall back to other models, but the evals haven't measured those.

Transcripts of this run are in `results.json`, and those of the first run in `first-run.json`.

## Added since

The numbers above describe commit 1fce55b. Testing by hand then found a worse mistake that no intent covered: asked to keep one dish in the cart, Genie searched instead of looking at the cart, and swapped it for another restaurant's. Now the app refuses to replace a cart unless the customer has just been warned and has replied, and Genie is shown the cart with every message. Intents 104 and 105 cover this, and both passed when run on their own. `npm run evals` writes to `evals/latest`, which isn't committed.
