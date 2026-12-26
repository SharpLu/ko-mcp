import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// What the guides must not teach again: a key in the server URL (addresses end up in logs), and hosts or pages
// that are closed. AGENTS.md is left out: it records the old names for whoever maintains this repository.
const root = fileURLToPath(new URL("../../../", import.meta.url));
const listed = spawnSync("git", ["-C", root, "ls-files", "*.md", "*.txt", "cookbook/*.py"], { encoding: "utf8" });
const guides = (listed.stdout ?? "").split("\n").filter((f) => f && f !== "AGENTS.md" && !f.startsWith("server/docs/"));

describe("guides", () => {
  it("cover the README, llms.txt, every client and the cookbook", () => {
    if (listed.status !== 0) return; // not a git checkout (a source tarball)
    for (const f of ["README.md", "llms.txt", "docs/clients/cursor.md", "python/README.md", "cookbook/10_macro_dashboard.py"]) {
      expect(guides).toContain(f);
    }
  });

  it.each([
    ["a key in the URL", /[?&](api_)?key=/i],
    ["a ko.io address", /\bko\.io\b/i],
  ])("none has %s", (_what, pattern) => {
    expect(guides.filter((f) => pattern.test(readFileSync(root + f, "utf8")))).toEqual([]);
  });
});
