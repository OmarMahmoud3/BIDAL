/**
 * BIDAL Admin Dashboard — Task 6 UI Foundation Verification
 * Checks RTL/LTR readiness, design tokens, theme parity, accessibility attributes,
 * zero inline styles, and zero Supabase leakage in UI components.
 *
 * Run from admin-dashboard/: node scripts/test-ui-foundation.mjs
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();

function collectFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) collectFiles(full, out);
    else if (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx")) out.push(full);
  }
  return out;
}

// 1. Verify all required reusable components & layout modules exist
const requiredFiles = [
  "src/config/design-tokens.ts",
  "src/config/i18n.ts",
  "src/config/navigation.ts",
  "src/components/layout/dashboard-shell.tsx",
  "src/components/layout/sidebar.tsx",
  "src/components/layout/sidebar-nav.tsx",
  "src/components/layout/mobile-nav-drawer.tsx",
  "src/components/layout/header.tsx",
  "src/components/layout/notifications-entry.tsx",
  "src/components/layout/breadcrumbs.tsx",
  "src/components/layout/page-container.tsx",
  "src/components/layout/page-header.tsx",
  "src/components/layout/user-profile-menu.tsx",
  "src/components/ui/dropdown-menu.tsx",
  "src/components/ui/confirm-dialog.tsx",
  "src/components/ui/form-field.tsx",
  "src/components/ui/input.tsx",
  "src/components/ui/select.tsx",
  "src/components/ui/textarea.tsx",
  "src/components/shared/data-table.tsx",
  "src/components/shared/search-input.tsx",
  "src/components/shared/filter-bar.tsx",
  "src/components/shared/date-range-filter.tsx",
  "src/components/shared/pagination.tsx",
  "src/components/shared/status-badge.tsx",
  "src/components/shared/stat-card.tsx",
  "src/components/shared/state-views.tsx",
  "src/components/shared/theme-toggle.tsx",
];

for (const rel of requiredFiles) {
  assert.ok(fs.existsSync(path.join(ROOT, rel)), `Missing required UI file: ${rel}`);
}
console.log(
  `PASS: 1. All ${requiredFiles.length} modular layout, primitive, and shared UI files present`
);

// 2. Verify zero inline styles & zero Supabase imports in src/components and src/features/overview
const uiFiles = [
  ...collectFiles(path.join(ROOT, "src", "components")),
  ...collectFiles(path.join(ROOT, "src", "features", "overview", "components")),
];
for (const file of uiFiles) {
  const src = fs.readFileSync(file, "utf8");
  assert.equal(
    /style=\{\{/.test(src),
    false,
    `Unexpected inline style found in ${path.relative(ROOT, file)}`
  );
  assert.equal(
    /from\s+["'].*lib\/supabase|@supabase/.test(src),
    false,
    `Unexpected Supabase import in UI component ${path.relative(ROOT, file)}`
  );
}
console.log(
  `PASS: 2. Zero inline styles and zero Supabase imports across ${uiFiles.length} UI files`
);

// 3. Verify RTL & LTR readiness (logical directional chevrons + i18n helper)
const i18nSrc = fs.readFileSync(path.join(ROOT, "src/config/i18n.ts"), "utf8");
assert.ok(i18nSrc.includes('"rtl"') && i18nSrc.includes('"ltr"'));
const breadcrumbsSrc = fs.readFileSync(
  path.join(ROOT, "src/components/layout/breadcrumbs.tsx"),
  "utf8"
);
assert.ok(breadcrumbsSrc.includes("rtl:rotate-180"), "Breadcrumbs chevron should flip in RTL/LTR");
const paginationSrc = fs.readFileSync(
  path.join(ROOT, "src/components/shared/pagination.tsx"),
  "utf8"
);
assert.ok(paginationSrc.includes("rtl:rotate-180"), "Pagination chevrons should flip in RTL/LTR");
console.log("PASS: 3. RTL default & LTR readiness verified (logical properties + rtl:rotate-180)");

// 4. Verify Light/Dark theme token parity & focus-visible accessibility in globals.css
const css = fs.readFileSync(path.join(ROOT, "src/app/globals.css"), "utf8");
const rootMatch = css.match(/:root\s*\{([\s\S]*?)\}/);
const darkMatch = css.match(/\.dark\s*\{([\s\S]*?)\}/);
assert.ok(rootMatch && darkMatch, "Expected both :root and .dark theme blocks");
for (const token of [
  "--background",
  "--foreground",
  "--surface",
  "--primary",
  "--border",
  "--shadow-md",
]) {
  assert.ok(rootMatch[1].includes(token), `Missing ${token} in :root`);
  assert.ok(darkMatch[1].includes(token), `Missing ${token} in .dark`);
}
assert.ok(css.includes(":focus-visible"), "Expected global :focus-visible accessibility ring");
console.log("PASS: 4. Light/Dark CSS token parity and :focus-visible accessibility verified");

// 5. Verify accessibility semantics in key interactive components
const confirmSrc = fs.readFileSync(path.join(ROOT, "src/components/ui/confirm-dialog.tsx"), "utf8");
assert.ok(confirmSrc.includes('role="alertdialog"') && confirmSrc.includes('aria-modal="true"'));
const drawerSrc = fs.readFileSync(
  path.join(ROOT, "src/components/layout/mobile-nav-drawer.tsx"),
  "utf8"
);
assert.ok(drawerSrc.includes('role="dialog"') && drawerSrc.includes('aria-modal="true"'));
const tableSrc = fs.readFileSync(path.join(ROOT, "src/components/shared/data-table.tsx"), "utf8");
assert.ok(tableSrc.includes('scope="col"') && tableSrc.includes("aria-sort"));
console.log("PASS: 5. ARIA dialog, alertdialog, and table accessibility semantics verified");

console.log("\nALL_UI_FOUNDATION_TESTS_PASSED");
