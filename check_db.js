const { Pool } = require('pg');
const pool = new Pool({ connectionString: 'postgresql://postgres:madhu1234@127.0.0.1:5432/inventory_test' });
pool.query('SELECT * FROM attendance LIMIT 5', (err, res) => {
  console.log('attendance table rows:', err ? err.message : res.rows.length);
  pool.end();
});