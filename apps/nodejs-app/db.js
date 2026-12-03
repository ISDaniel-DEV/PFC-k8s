const mysql = require('mysql2/promise');

module.exports = mysql.createPool({
    host: process.env.MYSQL_HOST || process.env.MYSQL_SERVICE_HOST || 'localhost',
    port: Number(process.env.MYSQL_PORT || 3306),
    user: process.env.MYSQL_USER,
    password: process.env.MYSQL_PASSWORD,
    database: process.env.MYSQL_DATABASE || 'pfc-bbdd',
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0
});
