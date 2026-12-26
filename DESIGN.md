# Design

Twiggy Genie looks like a brass tiffin on its way to you: deep teal, polished brass and one orange base.

## Colour

Defined once, in `src/app/globals.css`.

| Token | Value | Use |
|---|---|---|
| `brand` | `#0f4a4f` | Navigation, the customer's messages, links, ordinary buttons |
| `sun` | `#ff8a4c` | The cart total, and the button that moves an order forward |
| `paper` | `#e4efed` | Page background |
| `card` | `#ffffff` | Lists, forms and Genie's order preview |
| `ink`, `muted` | `#0b2426`, `#334b4d` | Text |
| `metal`, `shine`, `shade`, `rim` | golds | The tiffin and the logo, nothing else |
| `ok`, `chilli` | `#0b6e33`, `#b3261e` | Success and refusal, always with words |

Orange is never decoration. If a button is orange, pressing it takes the customer closer to an order.

## Type

Baloo 2 for headings and totals, Mukta for everything else. Both were drawn in India, and Mukta covers Devanagari, so Hindi and English look alike in the chat.

## The tiffin

`src/components/tiffin.tsx` draws the cart: a lid with the restaurant, one tier for each dish, and an orange base with the total. It appears in the chat, on menus, at checkout and on the home page. Nothing else gets the brass finish.

A dish that joins the cart drops the last few pixels onto the stack. On a phone, the orange base stays at the bottom of the chat and of menus (`cart-bar`), so the total is always in reach.

On the landing, login and sign-up pages the tiffin stands on an edge and stacks itself up once, from the base (`stacking`).

## Landing page

One example order runs down the page. The tiffin holds it, then each promise is the next message, answered in the server's own words. Its dishes, prices and time come from the dataset, so check them if the data changes.

## Layout

- From 1024 px: a teal menu on the left with the customer's diet, allergies and budget, the page in the middle, the cart on the right.
- Below that: a teal bar on top, and the cart opens from the bottom of the chat.
- Every page inside the app uses the `page` utility, so its content starts at the same left edge. Checkout and tracking use a second column on wide screens.
- A dish looks the same in every list (`src/components/dish-facts.tsx`): food mark and name, then the price, then rating, time, spice and allergens.
- Lists sit on one white panel with hairlines, not one box per item.

## Rules

- Text has a contrast of at least 4.5 to 1. Main buttons and quantity buttons are at least 44 px tall.
- Motion only shows a change of state, and stops when the system asks for reduced motion.
- Icons are drawn in `src/components/icons.tsx`. Text characters never stand in for them.
- Tracking shows all five steps, including the ones still to come.
- Loading, errors and unknown addresses have pages in the site's own style.
- Prices use tabular figures, so totals line up.
- The green and red food marks follow the Indian packaging standard and are never recoloured.
