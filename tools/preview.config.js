// Review sheets: powershell -ExecutionPolicy Bypass -File tools/test.ps1 -c tools/preview.config.js → review/*.png
const path = require('path');
const base = require('../playwright.config.js');

module.exports = {
  ...base,
  testDir: __dirname,
  testMatch: /(preview|routes|cabin)\.spec\.js/,
  fullyParallel: true,
  workers: 3,
  webServer: { ...base.webServer, cwd: path.resolve(__dirname, '..') },
};
