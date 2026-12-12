const { defineConfig } = require('@playwright/test');

module.exports = defineConfig({
    testDir: '.',
    testMatch: '*.spec.js',
    workers: 1,
    retries: 0,
    use: {
        baseURL: process.env.APP_URL || 'http://localhost:8087',
        browserName: 'chromium',
        headless: true,
        trace: 'retain-on-failure'
    }
});
