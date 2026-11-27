@echo off
cd "D:\invertory 3\backend"
set DATABASE_URL=postgresql://postgres:madhu1234@127.0.0.1:5432/inventory_test
node src\seed.js --schema-only