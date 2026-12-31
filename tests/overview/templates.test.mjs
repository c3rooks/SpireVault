// Unit tests for Web/lib/ui/overview/templates.js: the ready-made boards.
// Run: node --test tests/overview/*.test.mjs
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { TEMPLATES, miniature, templateLayout, usableTemplates } from "../../Web/lib/ui/overview/templates.js";
import { CATALOG, DEFAULT_ENTRIES } from "../../Web/lib/ui/overview/registry.js";
import { COLUMNS, sameArrangement, createLayout } from "../../Web/lib/ui/overview/layout.js";

const NOW = 1_800_000_000_000;

describe("the templates", () => {
  test("each has an id, a name and one line on what it is for", () => {
    const ids = new Set();
    for (const template of TEMPLATES) {
      assert.match(template.id, /^[a-z]+$/);
      assert.ok(!ids.has(template.id), template.id);
      ids.add(template.id);
      assert.ok(template.name.length > 0 && template.name.length <= 24, template.id);
      assert.ok(template.blurb.length > 20 && template.blurb.length <= 110, template.id);
    }
  });

  test("every widget a template names exists, at a size it offers", () => {
    for (const template of TEMPLATES) {
      for (const entry of template.entries) {
        assert.ok(CATALOG[entry.id], `${template.id}: ${entry.id}`);
        if (entry.size) assert.ok(CATALOG[entry.id].sizes.includes(entry.size), `${template.id}: ${entry.id} at ${entry.size}`);
      }
    }
  });

  test("a widget that cannot repeat is named once per template", () => {
    for (const template of TEMPLATES) {
      const once = template.entries.map((entry) => entry.id).filter((id) => !CATALOG[id].repeatable);
      assert.equal(new Set(once).size, once.length, template.id);
    }
  });

  test("every row of every template is full, so no board has a hole in it", () => {
    for (const template of TEMPLATES) {
      const rows = miniature(templateLayout(template, CATALOG, NOW), CATALOG);
      for (const row of rows) assert.equal(row.reduce((sum, cell) => sum + cell.span, 0), COLUMNS, `${template.id}: ${row.map((c) => c.id).join(" ")}`);
    }
  });

  test("the classic template is the default Overview", () => {
    const classic = TEMPLATES.find((template) => template.id === "classic");
    assert.ok(sameArrangement(templateLayout(classic, CATALOG, NOW), createLayout(DEFAULT_ENTRIES, CATALOG, NOW)));
  });
});

describe("templateLayout", () => {
  test("gives a valid board stamped now", () => {
    const layout = templateLayout(TEMPLATES[1], CATALOG, NOW);
    assert.equal(layout.updatedAt, NOW);
    assert.ok(layout.items.length >= 3);
    assert.equal(new Set(layout.items.map((item) => item.key)).size, layout.items.length);
  });

  test("leaves out widgets this game does not have", () => {
    const small = { hand: CATALOG.hand, winRate: CATALOG.winRate };
    const layout = templateLayout(TEMPLATES.find((template) => template.id === "classic"), small, NOW);
    assert.deepEqual(layout.items.map((item) => item.id), ["hand", "winRate"]);
  });
});

describe("usableTemplates", () => {
  test("Slay the Spire 2 gets all of them", () => {
    assert.equal(usableTemplates(CATALOG, false).length, TEMPLATES.length);
  });

  test("the first game does not get the co-op board", () => {
    const ids = usableTemplates(CATALOG, true).map((template) => template.id);
    assert.ok(!ids.includes("coop"));
    assert.ok(ids.includes("classic"));
  });

  test("a template that would come out nearly empty is not offered", () => {
    const small = { hand: CATALOG.hand };
    assert.deepEqual(usableTemplates(small, false), []);
  });
});

describe("miniature", () => {
  test("lays the board out in rows of cells with their spans", () => {
    const layout = createLayout([{ id: "hand" }, { id: "winRate" }, { id: "characters" }], CATALOG, NOW);
    assert.deepEqual(miniature(layout, CATALOG), [
      [{ id: "hand", span: 12 }],
      [{ id: "winRate", span: 5 }, { id: "characters", span: 7 }],
    ]);
  });
});
