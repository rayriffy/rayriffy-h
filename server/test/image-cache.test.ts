import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";

test("fresh and cached images vary by origin and share the same cache policy", async () => {
  // The server keeps its filesystem cache under the working directory.
  const cwd = await mkdtemp(join(tmpdir(), "riffyh-image-"));
  try {
    await sharp({ create: { width: 2, height: 2, channels: 3, background: "red" } })
      .webp()
      .toFile(join(cwd, "fixture.webp"));
    await Bun.write(
      join(cwd, "riffyh.config.ts"),
      `let used = false;
       export default {
         hostname: "127.0.0.1", port: 0,
         secretboxKey: Buffer.alloc(32).toString("base64"),
         dataSources: [{
           key: "fixture",
           async getImage() {
             if (used) throw new Error("Expected an image cache hit");
             used = true;
             return Buffer.from(await Bun.file("fixture.webp").arrayBuffer());
           }
         }]
       };`,
    );
    const server = Bun.spawn([process.execPath, join(import.meta.dir, "../src/index.ts")], {
      cwd,
      env: { ...process.env, RIFFYH_CONFIG_PATH: "./riffyh.config.ts" },
      stdout: "pipe",
      stderr: "inherit",
    });
    try {
      const { value } = await server.stdout.getReader().read();
      const base = new TextDecoder().decode(value).match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
      expect(base).toBeDefined();
      const url = `${base}/image?url=fixture&format=webp&dataSource=fixture&type=cover`;
      for (const origin of [null, "https://reader.example"]) {
        const response = await fetch(url, { headers: origin ? { Origin: origin } : {} });
        expect(response.status).toBe(200);
        expect(response.headers.get("vary")).toBe("Origin");
        expect(response.headers.get("access-control-allow-origin")).toBe(origin ?? "*");
        expect(response.headers.get("cache-control")).toBe("public, max-age=86400");
        for (const name of ["cdn-cache-control", "cloudflare-cdn-cache-control"]) {
          expect(response.headers.get(name)).toBe("public, max-age=2592000");
        }
        await response.arrayBuffer();
      }
    } finally {
      server.kill();
      await server.exited;
    }
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});
