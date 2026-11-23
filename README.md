# Inventory Management – Backend (Node.js + Express + Supabase PostgreSQL)

## Setup
1. Create a project at https://supabase.com. Go to **Project Settings → Database → Connection string (URI)** and copy it.
2. `npm install`
3. Copy `.env.example` to `.env`, then paste your `DATABASE_URL` (with your DB password) and set a long random `JWT_SECRET`.
4. Create the tables and demo data: `npm run seed`
   (`npm run db:init` creates the tables only. You can also paste `sql/schema.sql` into the Supabase SQL editor.)
5. Start: `npm start` (or `npm run dev`) → http://localhost:5000/api/health should say `connected`.

Demo logins (password `Password@123`): owner@demo.com, product@demo.com, sales@demo.com, stock@demo.com,
purchase@demo.com, orders@demo.com. **Delete or change them before real use.**

## API (all under /api, JSON, `Authorization: Bearer <token>`)
| Area | Endpoints | Roles (owner can do everything) |
|---|---|---|
| Auth | POST /auth/login, GET /auth/me | any |
| Dashboard | GET /dashboard (shape depends on the role) | any |
| Products | GET /products, GET/PUT/DELETE /products/:id, POST /products | read: all · write: product_manager |
| Categories | GET/POST /categories, PUT/DELETE /categories/:id | read: all · write: product_manager |
| Stock | GET /stock/movements, POST /stock/adjust | stock_manager |
| Suppliers | CRUD /suppliers | purchase_manager |
| Purchase orders | GET/POST /purchase-orders, GET /:id, PATCH /:id/status | purchase_manager |
| Customers | GET /customers · POST/PUT/DELETE | read: sales, order · write: sales_manager |
| Orders | GET /orders, GET /:id, POST /orders, PATCH /:id/status | read: sales, order · create: sales_manager · fulfil: order_manager |
| Users | CRUD /users | owner only |

Business rules done inside database transactions: creating an order removes stock and logs it; cancelling restores it;
receiving a purchase order adds stock and logs it; stock can never go below zero.

## Deploying
Host on Render/Railway/Fly: set the same env vars, plus `CLIENT_ORIGIN` = your frontend URL. Put the deployed URL in the frontend's `js/config.js`.
Never commit `.env`.
