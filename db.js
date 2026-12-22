// MySQL bağlantı havuzu (mysql2/promise)
const mysql = require('mysql2/promise');
const config = require('./config');

const havuz = mysql.createPool({
  ...config.db,
  charset: 'utf8mb4',
  waitForConnections: true,
  connectionLimit: 10,
  decimalNumbers: true, // DECIMAL alanlar sayı olarak gelsin
  timezone: '+03:00'
});

module.exports = havuz;
