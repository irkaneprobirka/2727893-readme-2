const { copyFileSync, existsSync } = require('node:fs');
const path = require('node:path');
require('./setup-notifications-env.cjs');
const directory = path.join(__dirname, '../apps/api-gateway');
if (!existsSync(path.join(directory, '.env'))) copyFileSync(path.join(directory, '.env.example'), path.join(directory, '.env'));
console.log('Prepared API Gateway settings; existing values preserved.');
