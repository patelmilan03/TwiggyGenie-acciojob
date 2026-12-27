# Architecture

One Next.js app on Vercel, with a Neon Postgres database.

```mermaid
flowchart LR
  A[Claude, Cursor, any MCP client] -->|bearer token| M["/mcp"]
  G[Genie chat] --> C["/api/chat: agent"]
  C -->|user's token| M
  C --> L[Gemini, then Groq]
  P[Web pages] --> R["/api/*"]
  M --> S[Commerce and safety rules]
  R --> S
  S --> D[(Neon Postgres)]
```

Genie uses the same MCP tools as an outside assistant. The MCP tools and the REST routes both call the functions in `src/lib/commerce`, so no path skips the rules.

## Where things are

| Path                                                | What it holds                                                        |
| --------------------------------------------------- | -------------------------------------------------------------------- |
| `src/lib/domain.ts`                                 | Diets, allergens, cities and fixed numbers such as the ₹2,000 limit  |
| `src/lib/contracts.ts`                              | Input and output schemas of the eight tools                          |
| `src/lib/commerce/safety.ts`                        | Diet and allergen checks                                             |
| `src/lib/commerce/search.ts`                        | Search, menus, and reasons when nothing matches                      |
| `src/lib/commerce/query.ts`                         | Reads limits out of a sentence-like search                           |
| `src/lib/commerce/cart.ts`                          | Cart changes and totals                                              |
| `src/lib/commerce/orders.ts`                        | Preview, confirmation, placing, tracking, cancelling                 |
| `src/lib/commerce/conditions.ts`                    | Says when the time or weather has changed since the cart was changed |
| `src/lib/commerce/lifecycle.ts`                     | The order-status simulator                                           |
| `src/lib/mcp/server.ts`, `src/app/mcp/route.ts`     | The MCP server and its endpoint                                      |
| `src/lib/session.ts`, `src/lib/users.ts`            | Tokens, sign-in and profiles                                         |
| `src/lib/commerce/group.ts`                         | Group orders from a shared link                                      |
| `src/lib/agent/run.ts`, `src/app/api/chat/route.ts` | The Genie agent and its endpoint                                     |
| `src/lib/agent/fallback-model.ts`                   | Switches to the next model when one hits its limit                   |
| `src/lib/agent/confirmation-gate.ts`                | Stops Genie placing an order before the user has seen it             |
| `src/lib/agent/prompt.ts`                           | Genie's instructions                                                 |
| `src/lib/agent/transcribe.ts`                       | Speech to text for browsers that can't do it themselves              |
| `src/lib/agent/allergy.ts`                          | Finds an allergy in a message that no dish is labelled for          |
| `src/lib/rate-limit.ts`                             | Limits on sign-in, chat, voice and group links                       |
| `src/lib/menu-order.ts`                             | Groups the versions of a dish, and sorts menus                       |
| `evals/run.ts`                                      | Runs the sample intents end to end                                   |

## Data model

```mermaid
erDiagram
  users ||--o{ access_tokens : has
  users ||--o| carts : has
  carts ||--o{ cart_items : holds
  users ||--o{ confirmations : gets
  users ||--o{ orders : places
  orders ||--|{ order_items : contains
  restaurants ||--|{ dishes : offers
  restaurants ||--o{ orders : receives
  dishes ||--o{ cart_items : "is in"
  users ||--o{ group_orders : hosts
  group_orders ||--o{ group_items : collects
  dishes ||--o{ group_items : "is in"
```

- **`carts`** uses the user id as its key, so a user can only have one. `conditions` holds the meal time and weather of the owner's last change. Search, cart and preview results compare it with now and report a difference in `conditions_changed`. The cart itself never changes because of it.
- **`order_items`** copies each dish's name and price. An old order never changes when the menu does.
- **`access_tokens`** stores only a SHA-256 hash of each token. Passwords use scrypt, which is slow on purpose.
- **CHECK constraints** guard quantities, prices, spice levels, diets, cities and allergens, as a second line behind the code.
- **`rate_limits`** lives in the database because serverless instances don't share memory. It also holds the lock that lets Genie answer one message at a time for each customer. A repeated send gets a short "still answering" note and never reaches the model. The lock ends with the reply, or after the two minutes that a reply can run.

## How an order is confirmed

1. `preview_order` checks the cart, then saves a random id with a hash of what the user is agreeing to: restaurant, dishes, quantities, prices, address, city, diet, allergens and budget.
2. `place_order` opens a transaction, locks the user's cart and claims the id with a single `UPDATE ... WHERE used_at IS NULL`. If two calls arrive together, only one gets the row.
3. It runs every check again on fresh data and compares the hash. Any difference means a new preview is needed.
4. It saves the order, empties the cart and voids any other open ids. A new preview also voids older ones. If a check fails, the whole transaction rolls back, including the claim.

**Why this is in code.** A prompt is a request to a model, and we don't control the models that connect over MCP. The database refuses whatever the model was told.

**What it can't do.** It proves that the exact order was previewed. It can't prove that a person said yes, because an outside assistant could call both tools itself. The tool descriptions tell assistants to wait for the user.

**What Genie adds.** Genie's chat refuses `place_order` unless the preview was shown before the customer's latest message. It can't tell a "yes" from any other reply. If the customer answers "make it two", it relies on the model to change the cart, and the server refuses the old id once the cart has changed.

The chat also stops the model from raising the budget by itself. A higher `max_total` passes only if the customer named that amount, or replied after being told the total. It also can't replace a cart from another restaurant until the customer has been told about the clash and has replied, though the code doesn't check that the reply was a yes. An outside assistant gets none of these three checks.

## Guardrails

| Risk                                    | What the server does                                                                                                                      |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Allergens and diet saved in the profile | Checked when a dish is added, at preview and when the order is placed                                                                     |
| An allergy mentioned only in chat       | Not enforced by the server. The model has to pass it to search as `exclude_allergens`. If no dish is labelled for it, such as sesame, the server refuses, and Genie's chat code blocks every other search and add in that reply. The chat also looks for such an allergy in the message itself, in case the model doesn't pass it on |
| A spending limit mentioned only in chat | Not enforced by the server. The model has to pass it to `preview_order` as `max_total`. A budget saved in the profile always applies      |
| An argument that a tool doesn't have    | Ignored, but the search result lists its city and every filter it used, so the assistant can see what was not applied                     |
| Over budget                             | `preview_order` refuses. The assistant can pass a higher `max_total` once the user agrees, and the order then needs a second confirmation |
| Above ₹2,000                            | The first `place_order` is refused and returns a second confirmation id                                                                   |
| Text planted in restaurant descriptions | No tool returns descriptions, so the text never reaches a model. No tool accepts an address either: it always comes from the profile      |
| Closed restaurants                      | Refused when a dish is added, at preview and when the order is placed                                                                     |
| Another user's data                     | The user comes from the token, never from an argument. Another user's order looks the same as one that doesn't exist                      |

## Group orders

The host shares a link, and friends add dishes to the host's cart without an account. The link closes after three hours, when the host places an order, or when the host stops sharing.

- Each dish is checked against the friend who eats it, not the host, so mixed groups can order together. The cart and the order preview warn the host about a friend's dish that the host can't eat. The app records how many portions are the friends'. Every other portion must still be safe for the host, at preview and again when ordering.
- Friends see first names and dishes, never the host's address, email or allergies.
- Only the host can preview and confirm.

## Choices and trade-offs

| Choice                                                         | Why                                                                                        | Cost                                                                                 |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------ |
| One app, not separate services                                 | One deployment and one copy of the rules                                                   | The parts can't scale separately                                                     |
| Stateless MCP: a new server object per request                 | Works on any serverless instance                                                           | The server can't push messages to clients                                            |
| Status worked out from elapsed time                            | No background worker, and nothing gets stuck                                               | Nothing happens at the moment a status changes. Live tracking checks every 5 seconds |
| A simulated delivery takes 7 minutes                           | It can be watched in a demo                                                                | It doesn't match the quoted ETA                                                      |
| ETA from straight-line distance at 25 km/h                     | No paid maps service                                                                       | Real roads take longer                                                               |
| Distance measured from each city's average restaurant location | We don't geocode addresses                                                                 | Two addresses in one city get the same ETA                                           |
| Opening hours are shown but not enforced                       | The dataset only bars restaurants with `is_open: false`, and tests may run at night        | You can order outside the listed hours                                               |
| No delivery fee                                                | The sample intents cap totals as low as ₹150                                               | Totals are simpler than in a real app                                                |
| A dish from another city can be added, but not previewed       | The cart warns. If it holds dishes from elsewhere, the dish is refused, so nothing is lost | The refusal comes one step late                                                      |
| Neon, not Supabase                                             | See the [README](README.md#why-neon-and-not-supabase)                                      | We handle sign-in ourselves                                                          |

## What broke

- **Refusals crashed real MCP clients.** They carried a structured error. The official client checks structured results against the tool's output schema, even for errors, so it threw instead of showing the refusal. Refusals are now plain text holding JSON. A test that uses the official client caught this.
- **Searching "biryani" in Bengaluru returned desserts.** "Biryani Express 31" is a dessert shop, and search matched restaurant names. A single word now matches only dishes and cuisines.
- **An old confirmation id could be reused.** Preview twice, order with one id, add the same dish again, and the other id still worked. A new preview or a placed order now voids the rest. A separate audit of the backend found this.
- **Sentence-like searches found nothing.** Assistants send text such as "biryani for two" or "paneer without nuts under 300". `src/lib/commerce/query.ts` now reads the limits out of the text first.
- **Adding a dish took 2.8 seconds on the first preview.** The functions ran in the US by default, and each database query took about 215 ms. Moving them to Singapore cut the same call to about 0.2 seconds.
- **Genie threw away a whole cart.** Asked to "keep only the Jeera Rice", it added Jeera Rice from another restaurant with `replace_cart: true`. The old cart, including a friend's dish, was gone, and Genie didn't say so. This happened on the preview, after the evals had passed, because every eval started with an empty cart. Two new cases now start with a full one. The chat code now blocks a replacement the customer hasn't answered for, and Genie sees the current cart with every message.
