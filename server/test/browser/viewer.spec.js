import { test, expect } from "@playwright/test";
import { modelBySlug } from "../../../vue-demo/src/model-map.js";

// Render WebGL in headless Chrome, including runners without a physical GPU.
test.use({
  launchOptions: {
    executablePath: process.env.CHROME_PATH || "/opt/google/chrome/chrome",
    args: [
      "--no-sandbox",
      "--use-angle=swiftshader",
      "--enable-unsafe-swiftshader",
      "--renderer-process-limit=1",
    ],
  },
});

test("3D models load their color textures under the application CSP", async ({
  page,
}) => {
  test.setTimeout(120000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  for (const slug of Object.keys(modelBySlug)) {
    await page.goto(`/product-detail.html?sp=${slug}&view=3d`, {
      waitUntil: "domcontentloaded",
    });
    const viewer = page.locator("model-viewer");
    await expect(viewer).toBeVisible();
    await expect
      .poll(() => viewer.evaluate((element) => element.loaded), {
        message: `${slug}: model should load`,
        timeout: 30000,
      })
      .toBe(true);
    const textures = await viewer.evaluate((element) =>
      element.model.materials.map(
        (material) => !!material.pbrMetallicRoughness.baseColorTexture.texture,
      ),
    );
    expect(textures.length, `${slug}: materials should be present`).toBeGreaterThan(0);
    expect(textures, `${slug}: every material needs its color texture`).not.toContain(false);
  }
  expect(errors).toEqual([]);
});
