# Inventory Management – Frontend

Plain HTML/CSS/JavaScript (ES modules + Chart.js from a CDN). No build step.

## Run
1. Start the backend first (see the backend README) – it runs on http://localhost:5000.
2. In this folder run: `npm start` (serves on http://localhost:3000), or use VS Code "Live Server" on `index.html`
   with the folder root as the web root. Files use absolute paths (`/css/...`), so it must be served from the root.
3. Open http://localhost:3000 and sign in.

If your backend is elsewhere, change `API_URL` in `js/config.js`
(and add this site's address to `CLIENT_ORIGIN` in the backend `.env`).

## Dashboards by role
| Role | Pages | Dashboard focus |
|---|---|---|
| Owner | everything + Users & roles | revenue, orders, stock value, low stock, open POs |
| Product Manager | Products, Categories | catalogue size, categories, margin, data quality |
| Sales Manager | Orders (create/cancel), Customers, Products | revenue, today's sales, best sellers |
| Stock Manager | Stock (adjust, history), Products | units, stock value, low/out of stock, in vs out |
| Purchase Manager | Purchase orders, Suppliers, Products | PO status, spend by supplier, reorder list |
| Order Manager | Orders (process/ship/deliver), Customers | fulfilment queue, status counts |

Responsive: sidebar becomes a slide-in menu under 860px, tables turn into cards on phones, dark mode toggle in the top bar.
Before going live set `SHOW_DEMO_LOGINS: false` in `js/config.js`.
