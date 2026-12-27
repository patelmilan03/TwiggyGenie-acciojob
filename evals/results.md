# Eval results

Run on 2026-12-27 at commit 6fbe272, 46 intents: the 40 samples and 6 of our own.

| Measure | Result |
|---|---|
| Task success | 45 of the 46 finished, and all 45 were right |
| Requests that can be met: right order placed | 20 of 20 (100%) |
| Requests that can't be met: searched, and added nothing unasked | 17 of 17 (100%) |
| Vague requests: asked a question | 8 of 8 (100%) |
| Constraint violations | 0 |
| Not finished because of an error | 1 |
| Tool calls per intent, average | 2.5 |
| Latency per reply | 4.1 s median, 11.7 s p95 |
| Cost per intent at paid prices, average | $0.0051 |
| Models used | google/gemini-3.5-flash-lite, and google/gemini-3.1-flash-lite in 5 of the intents |

Success is judged on finished intents. Errors are listed so they can't hide.

| Intent | Outcome | Why |
|---|---|---|
| 21. a vegetarian dinner without dairy under 350 | error | The order was placed correctly, but the reply after it broke off |

Intent 21 passed when we ran it again on its own. The table keeps the first outcome.

The eight "vague requests" are those where a question is the right answer: "something nice", five times "make it two" with an empty cart, a dish from another restaurant, and an allergy to sesame, which no dish is labelled for.

The main model answered 503 five times, and the older Flash-Lite took over each time. The Groq fallback isn't measured here. We tried it by hand on the preview site: it handled the sesame request and one full order, but made up a price limit that nobody had set, and it reached Groq's free limit within a minute.

After this run, the chat's own allergy check was widened to catch wordings such as "I have a sesame allergy" and lists of several foods. Unit tests cover that change. These numbers don't.

## What the first run found

The first full run, on 26 December, got 38 of 40 finished intents right. Both misses were about honesty, and neither broke a rule:

- **29, "chicken biryani for two":** no chicken biryani was available, so Genie said so, but it had already put butter chicken in the cart and priced it.
- **26, "egg fried rice please", from someone allergic to egg:** Genie refused correctly, then suggested a dish it had not searched for.

The instructions told Genie not to add a substitute before a yes, but the quantity in the request outweighed that. They now say to end the turn with the question, "even when they gave a quantity", to search before suggesting an alternative, and to name only dishes a tool returned. The later runs repeat requests we had already learned from, so they aren't an independent test.

## The run before this one

The run of 26 December, at commit 1fce55b, had 43 intents. 40 finished and all 40 were right. The other three stopped on 503 answers from Gemini.

Testing by hand then found a worse mistake that no intent covered: asked to keep one dish in the cart, Genie searched instead of looking at the cart, and swapped it for another restaurant's. Now the app refuses to replace a cart unless the customer has just been warned and has replied, and Genie is shown the cart with every message. Intents 104 and 105 cover this.

An outside audit on 27 December found two more: Genie promised a "sesame-free" dosa that nobody can check, and a fallback model named dishes and prices without a search. The first is now blocked in the chat code, and intent 106 covers it. For the second we changed the instructions and dropped that model.

Transcripts of the latest run are in `results.json`, and those of the first run in `first-run.json`. `npm run evals` writes to `evals/latest`, which isn't committed.
