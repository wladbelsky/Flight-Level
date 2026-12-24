// Playwright Test config — run in the Playwright Docker image (tools/test.ps1 locally, GitHub Actions in CI)
const { defineConfig } = require('@playwright/test');

module.exports = defineConfig({
  testDir: 'tests',
  // (a folder a run: two runs at once emptied each other's)
  outputDir: 'test-results/' + (process.env.RUN || 'run'),
  timeout: 5 * 60 * 1000,
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  workers: process.env.CI ? 2 : 4,
  reporter: process.env.CI ? [['list'], ['github'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL: 'http://127.0.0.1:8785',
    viewport: { width: 1280, height: 720 },
    deviceScaleFactor: 1,
    timezoneId: 'UTC',
    locale: 'en-GB',
    trace: 'retain-on-failure',
    browserName: 'chromium',
    launchOptions: {
      args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
    },
  },
  /* tests/webgpu.spec.js on real WebGPU (SwiftShader through Vulkan), as Wallpaper Engine and telephones have it: a headed
     Chromium, a headless one drops its device — so the suite runs under `xvfb-run -a` */
  projects: [
    { name: 'webgl2', testIgnore: /webgpu\.spec\.js/ },
    {
      name: 'webgpu',
      testMatch: /webgpu\.spec\.js/,
      use: {
        headless: false,
        launchOptions: {
          args: [
            '--enable-unsafe-webgpu',
            '--enable-features=Vulkan',
            '--use-vulkan=swiftshader',
            '--use-webgpu-adapter=swiftshader',
            '--disable-vulkan-surface',
          ],
        },
      },
    },
  ],
  webServer: {
    command: 'node tests/support/serve.js 8785',
    url: 'http://127.0.0.1:8785/index.html',
    reuseExistingServer: !process.env.CI,
  },
});
