const http = require('http');

// Step 1: Login as owner
const loginData = JSON.stringify({ email: 'owner@demo.com', password: 'Password@123' });
const loginOpts = {
  hostname: 'localhost', port: 5001, path: '/api/auth/login', method: 'POST',
  headers: { 'Content-Type': 'application/json', 'Content-Length': loginData.length }
};

const loginReq = http.request(loginOpts, (loginRes) => {
  let loginBody = '';
  loginRes.on('data', chunk => loginBody += chunk);
  loginRes.on('end', () => {
    try {
      const loginData = JSON.parse(loginBody);
      const token = loginData.token;
      
      // Test 1: Add user
      const addData = JSON.stringify({ name: 'New User', email: 'new@example.com', password: 'Password@123', role: 'stock_manager' });
      const addOpts = {
        hostname: 'localhost', port: 5001, path: '/api/users', method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Content-Length': addData.length, Authorization: 'Bearer ' + token }
      };
      
      const addReq = http.request(addOpts, (addRes) => {
        let addBody = '';
        addRes.on('data', chunk => addBody += chunk);
        addRes.on('end', () => {
          console.log('=== ADD USER ===');
          console.log('Status:', addRes.statusCode);
          console.log('Response:', addBody);
          
          // Test 2: Edit user role (user 9)
          const editData = JSON.stringify({ name: 'Edited', email: 'edited@example.com', role: 'sales_manager' });
          const editOpts = {
            hostname: 'localhost', port: 5001, path: '/api/users/9', method: 'PUT',
            headers: { 'Content-Type': 'application/json', 'Content-Length': editData.length, Authorization: 'Bearer ' + token }
          };
          
          const editReq = http.request(editOpts, (editRes) => {
            let editBody = '';
            editRes.on('data', chunk => editBody += chunk);
            editRes.on('end', () => {
              console.log('=== EDIT USER ===');
              console.log('Status:', editRes.statusCode);
              console.log('Response:', editBody);
              
              // Test 3: Delete user 9
              const delOpts = {
                hostname: 'localhost', port: 5001, path: '/api/users/9', method: 'DELETE',
                headers: { Authorization: 'Bearer ' + token }
              };
              
              const delReq = http.request(delOpts, (delRes) => {
                let delBody = '';
                delRes.on('data', chunk => delBody += chunk);
                delRes.on('end', () => {
                  console.log('=== DELETE USER ===');
                  console.log('Status:', delRes.statusCode);
                  console.log('Response:', delBody);
                });
              });
              delReq.on('error', (e) => console.error('Delete error:', e.message));
              delReq.end();
            });
          });
          editReq.on('error', (e) => console.error('Edit error:', e.message));
          editReq.write(editData);
          editReq.end();
        });
      });
      addReq.on('error', (e) => console.error('Add error:', e.message));
      addReq.write(addData);
      addReq.end();
      
    } catch (e) {
      console.error('JSON parse error:', e.message);
    }
  });
});

loginReq.on('error', (e) => console.error('Login error:', e.message));
loginReq.write(loginData);
loginReq.end();