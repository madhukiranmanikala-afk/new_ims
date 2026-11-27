const http = require('http');

// First login as owner
const loginData = JSON.stringify({ email: 'owner@demo.com', password: 'Password@123' });
const loginOpts = {
  hostname: 'localhost',
  port: 5001,
  path: '/api/auth/login',
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'Content-Length': loginData.length }
};

const loginReq = http.request(loginOpts, (loginRes) => {
  let loginBody = '';
  loginRes.on('data', chunk => loginBody += chunk);
  loginRes.on('end', () => {
    try {
      const loginData = JSON.parse(loginBody);
      const token = loginData.token;
      
      // Edit user 9's role to sales_manager
      const editData = JSON.stringify({ name: 'Edited User', email: 'edited@test.com', role: 'sales_manager' });
      const editOpts = {
        hostname: 'localhost',
        port: 5001,
        path: '/api/users/9',
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'Content-Length': editData.length, Authorization: 'Bearer ' + token }
      };
      
      const editReq = http.request(editOpts, (editRes) => {
        let editBody = '';
        editRes.on('data', chunk => editBody += chunk);
        editRes.on('end', () => {
          console.log('=== EDIT ROLE RESULT ===');
          console.log('Status:', editRes.statusCode);
          console.log('Response:', editBody);
        });
      });
      
      editReq.on('error', (e) => {
        console.error('Error:', e.message);
      });
      
      editReq.write(editData);
      editReq.end();
      
    } catch (e) {
      console.error('JSON parse error:', e.message);
    }
  });
});

loginReq.on('error', (e) => {
  console.error('Login error:', e.message);
});

loginReq.write(loginData);
loginReq.end();