# Design

Twiggy Genie looks like a steel tiffin on its way to you: enamel blue, pale steel and one yellow lid.

## Colour

Defined once, in `src/app/globals.css`.

| Token | Value | Use |
|---|---|---|
| `brand` | `#1a3fb0` | Navigation, the customer's messages, links, ordinary buttons |
| `sun` | `#ffb400` | The cart total, and the button that moves an order forward |
| `paper` | `#e6ecf2` | Page background |
| `card` | `#ffffff` | Lists, forms and Genie's order preview |
| `ink`, `muted` | `#0b1533`, `#3f4b66` | Text |
| `ok`, `chilli` | `#0b6e33`, `#b3261e` | Success and refusal, always with words |

Yellow is never decoration. If a button is yellow, pressing it takes the customer closer to an order.

## Type

Baloo 2 for headings and totals, Mukta for everything else. Both were drawn in India, and Mukta covers Devanagari, so Hindi and English look alike in the chat.

## The tiffin

`src/components/tiffin.tsx` draws the cart: a lid with the restaurant, one tier for each dish, and a yellow base with the total. It appears in the chat, on menus, at checkout and on the home page. Nothing else gets the steel finish.

## Layout

- From 1024 px: a blue menu on the left with the customer's diet, allergies and budget, the page in the middle, the cart on the right.
- Below that: a blue bar on top, and the cart opens from the bottom of the chat.
- Lists sit on one white panel with hairlines, not one box per item.

## Rules

- Text has a contrast of at least 4.5 to 1. Buttons are at least 40 px tall.
- Motion only shows a change of state, and stops when the system asks for reduced motion.
- Prices use tabular figures, so totals line up.
- The green and red food marks follow the Indian packaging standard and are never recoloured.
