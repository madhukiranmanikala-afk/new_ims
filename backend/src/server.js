
require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const { query } = require('./db');
const { authenticate } = require('./middleware/auth');

const app = express();
app.set('trust proxy', 1);

// CORS CONFIGURATION
const allowedOrigins = (process.env.CLIENT_ORIGIN || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

app.use(helmet());

app.use(cors({
  origin: (origin, callback) => {
    // Allow requests without an Origin header
    if (!origin) {
      return callback(null, true);
    }

    // Allow configured frontend origins
    if (allowedOrigins.includes(origin)) {
      return callback(null, true);
    }

    // Allow localhost and 127.0.0.1 on any port
    const isLocalhost =
      /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin);

    if (isLocalhost) {
      return callback(null, true);
    }

    return callback(new Error('CORS blocked: Origin not allowed'));
  },
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  optionsSuccessStatus: 204
}));

app.use(express.json({ limit: '200kb' }));
app.use(morgan(process.env.NODE_ENV === 'production' ? 'combined' : 'dev'));

// HOME PAGE ROUTE
app.get('/', (req, res) => {
  res.send('Inventory Management Backend is Running Successfully!');
});

// DATABASE HEALTH CHECK
app.get('/api/health', async (_req, res) => {
  try {
    await query('select 1');
    res.json({
      status: 'ok',
      database: 'connected',
      time: new Date().toISOString()
    });
  } catch (err) {
    res.status(503).json({
      status: 'error',
      database: 'unreachable',
      message: err.message
    });
  }
});

// AUTH ROUTES
app.use('/api/auth', require('./routes/auth'));

// PROTECTED API ROUTES
app.use('/api', authenticate);
app.use('/api/dashboard', require('./routes/dashboard'));
app.use('/api/products', require('./routes/products'));
app.use('/api/categories', require('./routes/categories'));
app.use('/api/stock', require('./routes/stock'));
app.use('/api/suppliers', require('./routes/suppliers'));
app.use('/api/purchase-orders', require('./routes/purchaseOrders'));
app.use('/api/customers', require('./routes/customers'));
app.use('/api/orders', require('./routes/orders'));
app.use('/api/users', require('./routes/users'));
app.use('/api/attendance', require('./routes/attendance'));
app.use('/api/activity', require('./routes/activity'));
app.use('/api/notifications', require('./routes/notifications'));

app.get('/api/branches', async (_req, res) => {
  try {
    const { rows } = await query('select id, name, code, address, is_active from branches where is_active order by id');
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// API NOT FOUND
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// ERROR HANDLING
app.use((err, _req, res, _next) => {
  if (err.status) {
    return res.status(err.status).json({ error: err.message });
  }

  if (err.code === '23505') {
    return res.status(409).json({
      error: 'That value already exists (must be unique)'
    });
  }

  if (err.code === '23503') {
    return res.status(409).json({
      error: 'This record is in use by other records and cannot be removed'
    });
  }

  if (err.code === '23514') {
    return res.status(400).json({
      error: 'A value is out of the allowed range'
    });
  }

  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Invalid JSON body' });
  }

  console.error(err);
  res.status(500).json({
    error: 'Something went wrong on the server'
  });
});

// START SERVER
const port = process.env.PORT || 5000;

process.on('uncaughtException', (err) => {
  console.error('Uncaught Exception:', err);
});
process.on('unhandledRejection', (reason, promise) => {
  console.error('Unhandled Rejection at:', promise, 'reason:', reason);
});

if (require.main === module) {
  app.listen(port, () => {
    console.log(`Inventory API running on http://localhost:${port}`);
  });
}

module.exports = app;
