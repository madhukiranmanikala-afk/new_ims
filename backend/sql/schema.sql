-- Inventory Management schema (PostgreSQL / Supabase)
-- Safe to run more than once.

create table if not exists users (
  id            serial primary key,
  name          text not null,
  email         text not null unique,
  password_hash text not null,
  role          text not null check (role in
                  ('owner','product_manager','sales_manager','stock_manager','purchase_manager','order_manager')),
  active        boolean not null default true,
  created_at    timestamptz not null default now()
);

create table if not exists categories (
  id          serial primary key,
  name        text not null unique,
  description text
);

create table if not exists products (
  id            serial primary key,
  sku           text not null unique,
  name          text not null,
  category_id   int references categories(id) on delete set null,
  price         numeric(12,2) not null check (price >= 0),
  cost          numeric(12,2) not null default 0 check (cost >= 0),
  stock         int not null default 0 check (stock >= 0),
  reorder_level int not null default 10 check (reorder_level >= 0),
  description   text,
  active        boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table if not exists suppliers (
  id             serial primary key,
  name           text not null,
  contact_person text,
  email          text,
  phone          text,
  address        text,
  created_at     timestamptz not null default now()
);

create table if not exists customers (
  id         serial primary key,
  name       text not null,
  email      text,
  phone      text,
  address    text,
  created_at timestamptz not null default now()
);

create table if not exists stock_movements (
  id         serial primary key,
  product_id int not null references products(id) on delete cascade,
  type       text not null check (type in ('in','out','set')),
  quantity   int not null,
  balance    int not null,
  note       text,
  user_id    int references users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists purchase_orders (
  id          serial primary key,
  supplier_id int not null references suppliers(id) on delete restrict,
  status      text not null default 'pending'
              check (status in ('pending','approved','received','cancelled')),
  total       numeric(14,2) not null default 0,
  notes       text,
  created_by  int references users(id) on delete set null,
  created_at  timestamptz not null default now(),
  received_at timestamptz
);

create table if not exists purchase_order_items (
  id                serial primary key,
  purchase_order_id int not null references purchase_orders(id) on delete cascade,
  product_id        int not null references products(id) on delete restrict,
  quantity          int not null check (quantity > 0),
  unit_cost         numeric(12,2) not null check (unit_cost >= 0)
);

create table if not exists orders (
  id          serial primary key,
  customer_id int not null references customers(id) on delete restrict,
  status      text not null default 'new'
              check (status in ('new','processing','shipped','delivered','cancelled')),
  total       numeric(14,2) not null default 0,
  notes       text,
  created_by  int references users(id) on delete set null,
  created_at  timestamptz not null default now()
);

create table if not exists order_items (
  id         serial primary key,
  order_id   int not null references orders(id) on delete cascade,
  product_id int not null references products(id) on delete restrict,
  quantity   int not null check (quantity > 0),
  unit_price numeric(12,2) not null check (unit_price >= 0)
);

create index if not exists idx_products_category  on products(category_id);
create index if not exists idx_movements_product  on stock_movements(product_id, created_at desc);
create index if not exists idx_orders_created     on orders(created_at);
create index if not exists idx_orders_status      on orders(status);
create index if not exists idx_po_status          on purchase_orders(status);
create index if not exists idx_order_items_order  on order_items(order_id);
create index if not exists idx_po_items_po        on purchase_order_items(purchase_order_id);

-- Supabase exposes the "public" schema through its REST API. This backend connects directly
-- with the database role (which bypasses RLS), so we lock the tables against anon/public access.
alter table users                enable row level security;
alter table categories           enable row level security;
alter table products             enable row level security;
alter table suppliers            enable row level security;
alter table customers            enable row level security;
alter table stock_movements      enable row level security;
alter table purchase_orders      enable row level security;
alter table purchase_order_items enable row level security;
alter table orders               enable row level security;
alter table order_items          enable row level security;
