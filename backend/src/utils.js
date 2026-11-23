class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/** Wrap async route handlers so rejections reach the error middleware. */
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const clean = (v) => (typeof v === 'string' ? v.trim() : v);

function str(body, key, { required = false, max = 255 } = {}) {
  const v = clean(body[key]);
  if (v === undefined || v === null || v === '') {
    if (required) throw new HttpError(400, `${key.replace(/_/g, ' ')} is required`);
    return null;
  }
  if (typeof v !== 'string') throw new HttpError(400, `${key} must be text`);
  if (v.length > max) throw new HttpError(400, `${key} is too long`);
  return v;
}

function num(body, key, { required = false, min = 0, int = false, def = null } = {}) {
  let v = body[key];
  if (v === undefined || v === null || v === '') {
    if (required) throw new HttpError(400, `${key.replace(/_/g, ' ')} is required`);
    return def;
  }
  v = Number(v);
  if (!Number.isFinite(v)) throw new HttpError(400, `${key} must be a number`);
  if (int && !Number.isInteger(v)) throw new HttpError(400, `${key} must be a whole number`);
  if (v < min) throw new HttpError(400, `${key} must be at least ${min}`);
  return v;
}

function id(value, label = 'id') {
  const v = Number(value);
  if (!Number.isInteger(v) || v <= 0) throw new HttpError(400, `Invalid ${label}`);
  return v;
}

/** Validate and merge line items: [{product_id, quantity, ...}] */
function items(list, extraKey) {
  if (!Array.isArray(list) || list.length === 0) throw new HttpError(400, 'Add at least one item');
  if (list.length > 100) throw new HttpError(400, 'Too many items');
  const merged = new Map();
  for (const it of list) {
    const pid = id(it.product_id, 'product');
    const quantity = num(it, 'quantity', { required: true, min: 1, int: true });
    const extra = extraKey ? num(it, extraKey, { min: 0, def: null }) : null;
    const prev = merged.get(pid);
    if (prev) prev.quantity += quantity;
    else merged.set(pid, { product_id: pid, quantity, [extraKey]: extra });
  }
  return [...merged.values()];
}

const isEmail = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);

module.exports = { HttpError, wrap, str, num, id, items, isEmail };
