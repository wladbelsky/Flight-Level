// Real WebGPU, and what happens where it does not work: the page must come up with WebGL 2 by itself
const { test, expect } = require('@playwright/test');

const up = async (page, query = '') => {
  await page.goto('/?noloop&q=low&hour=12&from=UAAA' + query);
  await page.waitForFunction(() => typeof shadersReady !== 'undefined' && shadersReady, null, { timeout: 150000 });
  return page.evaluate(() => {
    renderer._nodes.nodeFrame.update();
    renderFrame();
    return {
      webgpu: !!renderer.backend.isWebGPUBackend,
      look: WATCH.look(),
      refused: WATCH.refused,
      errors: WATCH.errors,
    };
  });
};

test('WebGPU draws the panel, no shader is refused', async ({ page }) => {
  const s = await up(page);
  expect(s.webgpu).toBe(true);
  expect(s.look.black).toBe(false);
  expect(s.look.mean).toBeGreaterThan(20);
  expect(s.refused).toEqual([]);
  expect(s.errors).toEqual([]);
});

for (const [name, how] of [
  ['a shader the driver refuses', 'refuse'],
  ['a device that is not given', 'device'],
])
  test(`${name}: the page starts again with WebGL 2`, async ({ page }) => {
    await page.addInitScript(how => {
      if (!window.GPUDevice) return;
      const no = () =>
        new Error('CreateGraphicsPipelines failed with VK_ERROR_UNKNOWN [RenderPipeline "renderPipeline_x_1"]');
      if (how === 'refuse') {
        const was = GPUDevice.prototype.createRenderPipelineAsync;
        let n = 0;
        GPUDevice.prototype.createRenderPipelineAsync = function (d) {
          return ++n === 5 ? Promise.reject(no()) : was.call(this, d);
        };
      } else GPUAdapter.prototype.requestDevice = () => Promise.reject(new Error('no device'));
    }, how);
    const s = await up(page);
    expect(s.webgpu).toBe(false);
    expect(s.look.black).toBe(false);
    expect(s.look.mean).toBeGreaterThan(20);
    // and it remembers: the next start goes there at once
    if (how === 'refuse') expect(await page.evaluate(() => STORE.get('gl').webgl)).toBe(true);
  });
