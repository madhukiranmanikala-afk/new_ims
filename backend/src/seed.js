/**
 * npm run db:init  -> create the tables only
 * npm run seed     -> create the tables and add demo data (only if the database is empty)
 */
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const { pool, tx } = require('./db');

const DEMO_PASSWORD = 'Password@123';

const USERS = [
  ['Olivia Owner', 'owner@demo.com', 'owner'],
  ['Priya Product', 'product@demo.com', 'product_manager'],
  ['Sam Sales', 'sales@demo.com', 'sales_manager'],
  ['Sara Stock', 'stock@demo.com', 'stock_manager'],
  ['Paul Purchase', 'purchase@demo.com', 'purchase_manager'],
  ['Omar Orders', 'orders@demo.com', 'order_manager'],
];

const CATEGORIES = ['Electronics', 'Furniture', 'Stationery', 'Safety Gear', 'Packaging'];

// sku, name, category, price, cost, stock, reorder
const PRODUCTS = [
  ['EL-1001', 'Barcode Scanner Pro', 'Electronics', 5200, 3600, 42, 10],
  ['EL-1002', 'Wireless Tablet 10"', 'Electronics', 18500, 14200, 18, 8],
  ['EL-1003', 'Thermal Label Printer', 'Electronics', 9800, 7100, 6, 8],
  ['EL-1004', 'USB-C Charging Hub', 'Electronics', 1650, 980, 120, 25],
  ['FU-2001', 'Steel Storage Rack', 'Furniture', 7400, 5200, 14, 5],
  ['FU-2002', 'Ergonomic Office Chair', 'Furniture', 6900, 4600, 3, 6],
  ['FU-2003', 'Packing Table', 'Furniture', 11200, 8300, 9, 4],
  ['ST-3001', 'A4 Paper Ream (500)', 'Stationery', 380, 260, 260, 60],
  ['ST-3002', 'Permanent Markers (12)', 'Stationery', 220, 130, 85, 30],
  ['ST-3003', 'Clipboard Set', 'Stationery', 450, 290, 0, 15],
  ['SG-4001', 'Hard Hat', 'Safety Gear', 540, 340, 70, 20],
  ['SG-4002', 'Hi-Vis Vest', 'Safety Gear', 310, 180, 11, 25],
  ['SG-4003', 'Safety Gloves (pair)', 'Safety Gear', 190, 105, 150, 40],
  ['PK-5001', 'Cardboard Box Medium (50)', 'Packaging', 950, 640, 48, 20],
  ['PK-5002', 'Bubble Wrap Roll', 'Packaging', 720, 480, 22, 12],
  ['PK-5003', 'Packing Tape (6)', 'Packaging', 420, 270, 5, 20],
];

const SUPPLIERS = [
  ['TechSource Distribution', 'Anita Rao', 'sales@techsource.example', '+91 98765 10001', 'Bengaluru'],
  ['OfficeWorld Supplies', 'Rahul Mehta', 'orders@officeworld.example', '+91 98765 10002', 'Mumbai'],
  ['SafeWorks Industrial', 'Neha Kapoor', 'hello@safeworks.example', '+91 98765 10003', 'Pune'],
  ['PackRight Materials', 'Vikram Singh', 'team@packright.example', '+91 98765 10004', 'Chennai'],
];

const CUSTOMERS = [
  ['Northwind Traders', 'buy@northwind.example', '+91 90000 20001', 'Delhi'],
  ['Blue Harbour Retail', 'accounts@blueharbour.example', '+91 90000 20002', 'Kochi'],
  ['Greenfield Logistics', 'ops@greenfield.example', '+91 90000 20003', 'Hyderabad'],
  ['Sunrise Stores', 'hello@sunrise.example', '+91 90000 20004', 'Jaipur'],
  ['Metro Build Co.', 'procure@metrobuild.example', '+91 90000 20005', 'Kolkata'],
];

const rnd = (n) => Math.floor(Math.random() * n);

async function applySchema() {
  const sql = fs.readFileSync(path.join(__dirname, '..', 'sql', 'schema.sql'), 'utf8');
  await pool.query(sql);
  console.log('Schema is ready.');
}

async function seed() {
  const { rows } = await pool.query('select count(*)::int as n from users');
  if (rows[0].n > 0) {
    console.log('Database already has users - skipping demo data.');
    return;
  }

  await tx(async (db) => {
    const hash = await bcrypt.hash(DEMO_PASSWORD, 10);
    const userIds = {};
    for (const [name, email, role] of USERS) {
      const r = await db.query(
        'insert into users (name, email, password_hash, role) values ($1,$2,$3,$4) returning id', [name, email, hash, role]);
      userIds[role] = r.rows[0].id;
    }

    const cat = {};
    for (const name of CATEGORIES) {
      cat[name] = (await db.query('insert into categories (name) values ($1) returning id', [name])).rows[0].id;
    }

    const prod = [];
    for (const [sku, name, c, price, cost, stock, reorder] of PRODUCTS) {
      const r = await db.query(
        `insert into products (sku, name, category_id, price, cost, stock, reorder_level)
         values ($1,$2,$3,$4,$5,$6,$7) returning id`, [sku, name, cat[c], price, cost, stock, reorder]);
      prod.push({ id: r.rows[0].id, price, cost, stock });
      if (stock > 0) {
        await db.query(
          `insert into stock_movements (product_id, type, quantity, balance, note, user_id, created_at)
           values ($1,'in',$2,$2,'Opening stock',$3, now() - interval '20 days')`,
          [r.rows[0].id, stock, userIds.stock_manager]);
      }
    }

    const sup = [];
    for (const s of SUPPLIERS) sup.push((await db.query(
      'insert into suppliers (name, contact_person, email, phone, address) values ($1,$2,$3,$4,$5) returning id', s)).rows[0].id);

    const cus = [];
    for (const c of CUSTOMERS) cus.push((await db.query(
      'insert into customers (name, email, phone, address) values ($1,$2,$3,$4) returning id', c)).rows[0].id);

    // ~40 orders spread over the last 14 days (stock figures above are left as the "current" numbers).
    const statuses = ['new', 'processing', 'shipped', 'delivered', 'delivered', 'delivered', 'cancelled'];
    for (let i = 0; i < 40; i++) {
      const daysAgo = rnd(14);
      const status = daysAgo === 0 ? ['new', 'processing'][rnd(2)] : statuses[rnd(statuses.length)];
      const lines = [];
      const picked = new Set();
      const count = 1 + rnd(3);
      while (lines.length < count) {
        const p = prod[rnd(prod.length)];
        if (picked.has(p.id)) continue;
        picked.add(p.id);
        lines.push({ ...p, qty: 1 + rnd(5) });
      }
      const total = lines.reduce((s, l) => s + l.qty * l.price, 0);
      const o = await db.query(
        `insert into orders (customer_id, status, total, created_by, created_at)
         values ($1,$2,$3,$4, now() - ($5 || ' days')::interval - ($6 || ' hours')::interval) returning id`,
        [cus[rnd(cus.length)], status, total, userIds.sales_manager, String(daysAgo), String(rnd(8))]);
      for (const l of lines) {
        await db.query(
          'insert into order_items (order_id, product_id, quantity, unit_price) values ($1,$2,$3,$4)',
          [o.rows[0].id, l.id, l.qty, l.price]);
      }
    }

    // A few purchase orders in different states.
    const poStatuses = ['received', 'received', 'approved', 'pending', 'pending', 'cancelled'];
    for (let i = 0; i < poStatuses.length; i++) {
      const lines = [prod[rnd(prod.length)], prod[rnd(prod.length)]].filter((p, idx, arr) => arr.indexOf(p) === idx);
      const total = lines.reduce((s, p) => s + 20 * p.cost, 0);
      const po = await db.query(
        `insert into purchase_orders (supplier_id, status, total, created_by, created_at, received_at)
         values ($1,$2,$3,$4, now() - ($5 || ' days')::interval,
                 case when $2 = 'received' then now() - ($5 || ' days')::interval + interval '2 days' end)
         returning id`,
        [sup[rnd(sup.length)], poStatuses[i], total, userIds.purchase_manager, String(2 + i * 2)]);
      for (const p of lines) {
        await db.query(
          'insert into purchase_order_items (purchase_order_id, product_id, quantity, unit_cost) values ($1,$2,20,$3)',
          [po.rows[0].id, p.id, p.cost]);
      }
    }
  });

  console.log('Demo data added.');
  console.log(`Sign in with any of the demo accounts below. Password for all: ${DEMO_PASSWORD}`);
  USERS.forEach(([, email, role]) => console.log(`  ${role.padEnd(17)} ${email}`));
}

(async () => {
  try {
    await applySchema();
    if (!process.argv.includes('--schema-only')) await seed();
  } catch (err) {
    console.error('Setup failed:', err.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
})();
