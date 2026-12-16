// @vitest-environment node
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import postcss from "postcss";
import { beforeAll, describe, expect, it } from "vitest";
import config from "../../postcss.config.js";

let compiled: postcss.Root;
let source: string;

beforeAll(async () => {
  const plugins = await Promise.all(
    Object.entries(config.plugins).map(async ([name, options]) => {
      const { default: plugin } = await import(name);
      return plugin(options);
    }),
  );
  const path = fileURLToPath(new URL("./globals.css", import.meta.url));
  source = await readFile(path, "utf8");
  compiled = (await postcss(plugins).process(source, { from: path })).root;
});

function declarations(selector: string) {
  const values: Record<string, string> = {};
  compiled.walkRules(selector, (rule) => {
    for (const node of rule.nodes) {
      if (node.type === "decl") values[node.prop] = node.value;
    }
  });
  return values;
}

describe("Tailwind 4 application styling", () => {
  it("test_surface_and_accent_colors_resolve_to_theme_variables", () => {
    expect(declarations(".bg-surface-1")["background-color"]).toMatch(/var\(--bg-sidebar\)/);
    expect(declarations(".text-accent").color).toMatch(/var\(--accent\)/);
    expect(declarations(".text-ink-dim").color).toMatch(/var\(--text-dim\)/);
    expect(declarations(".bg-ok")["background-color"]).toMatch(/var\(--ok\)/);
  });

  it("test_composes_the_shared_button_utility_with_variant_colors", () => {
    const primary = declarations(".btn-primary");
    const secondary = declarations(".btn-secondary");
    const danger = declarations(".btn-danger");
    expect(primary["background-color"]).toMatch(/var\(--accent\)/);
    expect(primary.color).toMatch(/var\(--on-accent\)/);
    expect(secondary["background-color"]).toMatch(/var\(--panel-2\)/);
    expect(secondary.color).toMatch(/var\(--text\)/);
    expect(danger.color).toMatch(/var\(--err\)/);
    expect(primary["padding-inline"]).toBeTruthy();
    expect(secondary["padding-inline"]).toBe(primary["padding-inline"]);
  });

  it("test_preserves_the_disabled_select_dimming", () => {
    expect(declarations("select.input:disabled").opacity).toBe("0.7");
  });

  it("test_preserves_input_borders_and_the_button_pointer", () => {
    const input = declarations(".input");
    expect(input["background-color"]).toMatch(/var\(--panel\)/);
    expect(input["border-color"]).toMatch(/var\(--border\)/);
    expect(compiled.toString()).toMatch(/cursor:\s*pointer/);
  });

  it("test_defines_three_themes_and_zero_radius_tokens", () => {
    expect(source).toContain(':root[data-theme="light"]');
    expect(source).toContain(':root[data-theme="dark"]');
    expect(source).toContain(':root[data-theme="poster"]');
    for (const token of ["--bg:", "--panel:", "--text:", "--text-faint:", "--accent:", "--accent-soft:", "--on-accent:", "--ok:", "--warn:", "--err:"]) {
      // each theme block carries the full token set
      expect(source.split(token).length - 1).toBeGreaterThanOrEqual(3);
    }
    expect(source).toContain("--r-md: 0px;");
    expect(source).toContain("prefers-reduced-motion: reduce");
    expect(source).toContain(':root[data-text="compact"]');
    expect(source).toContain(':root[data-text="comfortable"]');
  });
});