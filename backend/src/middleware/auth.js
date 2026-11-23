const jwt = require('jsonwebtoken');
const { query } = require('../db');
const { HttpError, wrap } = require('../utils');

const ROLES = ['owner', 'product_manager', 'sales_manager', 'stock_manager', 'purchase_manager', 'order_manager'];

function secret() {
  if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET is not set');
  return process.env.JWT_SECRET;
}

const signToken = (user) =>
  jwt.sign({ sub: user.id, role: user.role }, secret(), { expiresIn: process.env.JWT_EXPIRES_IN || '8h' });

/** Require a valid token. Loads the user fresh so disabled users are cut off immediately. */
const authenticate = wrap(async (req, _res, next) => {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) throw new HttpError(401, 'Authentication required');
  let payload;
  try {
    payload = jwt.verify(token, secret());
  } catch (_) {
    throw new HttpError(401, 'Session expired. Please sign in again.');
  }
  const { rows } = await query('select id, name, email, role, active from users where id = $1', [payload.sub]);
  const user = rows[0];
  if (!user || !user.active) throw new HttpError(401, 'Account not available');
  req.user = user;
  next();
});

/** Allow only the listed roles. The owner can always access everything. */
const allow = (...roles) => (req, _res, next) => {
  if (req.user.role === 'owner' || roles.includes(req.user.role)) return next();
  next(new HttpError(403, 'You do not have permission to do that'));
};

module.exports = { ROLES, signToken, authenticate, allow };
