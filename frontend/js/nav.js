export const ROLE_LABELS = {
  owner: 'Owner',
  product_manager: 'Product Manager',
  sales_manager: 'Sales Manager',
  stock_manager: 'Stock Manager',
  purchase_manager: 'Purchase Manager',
  order_manager: 'Order Manager',
};

export const PAGES = {
  dashboard: { label: 'Dashboard', icon: 'dashboard', subtitle: '' },
  products: { label: 'Products', icon: 'box', subtitle: 'Your product catalogue' },
  categories: { label: 'Categories', icon: 'tag', subtitle: 'Group products so they are easy to find' },
  stock: { label: 'Stock', icon: 'layers', subtitle: 'Levels, adjustments and movement history' },
  suppliers: { label: 'Suppliers', icon: 'truck', subtitle: 'Who you buy from' },
  purchases: { label: 'Purchase orders', icon: 'clipboard', subtitle: 'Order stock from suppliers and receive it' },
  customers: { label: 'Customers', icon: 'users', subtitle: 'Who you sell to' },
  orders: { label: 'Orders', icon: 'cart', subtitle: 'Sales orders from placement to delivery' },
  users: { label: 'Users & roles', icon: 'shield', subtitle: 'Control who can sign in and what they can do' },
  activity: { label: 'Activity History', icon: 'activity', subtitle: 'Team logins, sessions and attendance' },
};

/** Which pages each role sees in the sidebar (the API enforces the same rules). */
export const NAV = {
  owner: ['dashboard', 'products', 'categories', 'stock', 'suppliers', 'purchases', 'customers', 'orders', 'users', 'activity'],
  product_manager: ['dashboard', 'products', 'categories'],
  sales_manager: ['dashboard', 'orders', 'customers', 'products'],
  stock_manager: ['dashboard', 'stock', 'products'],
  purchase_manager: ['dashboard', 'purchases', 'suppliers', 'products'],
  order_manager: ['dashboard', 'orders', 'customers'],
};

export const can = (user, page) => !!user && (NAV[user.role] || []).includes(page);
export const isRole = (user, ...roles) => !!user && (user.role === 'owner' || roles.includes(user.role));
