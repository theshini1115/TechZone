# TechZone — HTML / CSS / JavaScript UI Demo

## Open the demo

1. Extract this ZIP.
2. Open `index.html` in Chrome, Edge or Firefox.
3. No npm install, build step or server is required.

You can also use VS Code Live Server. Keep the assets folder beside index.html.

## Files

- `index.html`: page entry, stylesheet and script references.
- `style.css`: complete responsive CSS, including the original colors, spacing, typography, hover effects and layouts. It is already compiled; no Tailwind runtime is needed.
- `app.js`: readable plain JavaScript for native DOM rendering, routing, state, data, pages, forms, cart, checkout and administration. No React, Express or TypeScript runtime is included.
- `assets/`: original product photos and locally included Inter fonts.
- `THIRD_PARTY_NOTICES.txt`: icon and font licenses.

The JavaScript uses small local DOM/state helpers to retain the original screen structure and interactions. Screen functions are named Home, Shop, Offers, About, Cart, Checkout, ProductDetails, AdminLogin and AdminDashboard. Search their names in app.js to edit the UI. Product, offer and store data are in seedProducts, seedOffers and seedShopInfo. Rendering uses native document.createElement, attributes and event listeners.

Routes use hashes, for example `index.html#/shop` and `index.html#/admin/login`, so navigation and refresh work without server routing.

## Included demo functions

- Home, categories, product catalogue, search, filters and sorting.
- Product details and image gallery.
- Offers with date-based availability and automatically applied discounts.
- Cart: add/remove, quantity controls, select one or several products, and checkout selected items only.
- Checkout: selected items, delivery validation, card/COD selection, review and confirmation.
- Admin: demo login, dashboard, product creation/editing/deletion and image upload preview, offer management, order status/payment status, editable About & Contact content and reset sample data.
- Responsive navigation, hover highlights, dialogs and notifications.

## Admin login

Email: admin@techzone.lk
Password: Admin@123

Use the "Fill demo credentials" button on the login page.

## Demo card payment

Use test details only. No real transaction or delivery takes place.

- Success: 4242 4242 4242 4242
- Declined: 4000 0000 0000 0002
- Insufficient funds: 4000 0000 0000 9995

Use a future expiry date and any three-digit CVC. Cash on Delivery does not need card information. Card numbers and CVC are not saved in localStorage.

## Saved demo data

Products, offers, cart, orders, shop content and the demo session are stored in your browser under `techzone:` keys. Changes are local to that browser. Clear the site's browser data or use Admin → About & Contact → Reset demo data to restore the sample catalogue. Resetting catalogue data does not sign you out or clear the cart.

The original offer dates are preserved, so offers become upcoming or expired as your computer date changes. You can edit dates in Admin → Offers.

This is the requested UI demo. Authentication and payments are simulated.
