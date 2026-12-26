import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';

// Transpile exact production TypeScript modules directly via installed TypeScript compiler API
const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bidal-sec-test-'));

function transpileToTemp(relPath) {
  const source = fs.readFileSync(path.resolve(relPath), 'utf8');
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
    fileName: relPath,
  });
  const dest = path.join(outDir, relPath.replace(/\.ts$/, '.js'));
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, transpiled.outputText, 'utf8');
  return dest;
}

try {
  const validationJs = transpileToTemp('src/utils/validation.ts');
  transpileToTemp('src/features/search/constants.ts');
  const sanitizeJs = transpileToTemp('src/features/search/utils/sanitize.ts');

  const validationMod = await import(pathToFileURL(validationJs).href);
  const sanitizeMod = await import(pathToFileURL(sanitizeJs).href);

  const { isValidUuid, clampPagination, clampLimit } =
    validationMod.default ?? validationMod;
  const {
    sanitizeSearchText,
    buildListingsSearchOrFilter,
    LISTING_SEARCH_COLUMNS,
    validatePriceRange,
  } = sanitizeMod.default ?? sanitizeMod;

  let passed = 0;
  const test = (name, fn) => {
    fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  };

  // --- F-01: sanitizeSearchText & buildListingsSearchOrFilter ---
  test('F-01 preserves natural Arabic book titles and diacritics', () => {
    assert.equal(
      sanitizeSearchText('كتاب الامتحان فيزياء - الصف الثالث الثانوي'),
      'كتاب الامتحان فيزياء - الصف الثالث الثانوي'
    );
    assert.equal(
      sanitizeSearchText('بِدَال ملزمة كيمياء ٣ ثانوي'),
      'بِدَال ملزمة كيمياء ٣ ثانوي'
    );
  });

  test('F-01 preserves natural English book/tool names (Casio fx-991EX, C++)', () => {
    assert.equal(sanitizeSearchText('Casio fx-991EX'), 'Casio fx-991EX');
    assert.equal(
      sanitizeSearchText('C++ Primer 5th Edition'),
      'C++ Primer 5th Edition'
    );
  });

  test('F-01 strips invisible control chars (NUL, CR, LF, TAB, DEL, C1)', () => {
    assert.equal(
      sanitizeSearchText('فيزياء\u0000\r\n\t\u001F\u007Fكيمياء'),
      'فيزياء كيمياء'
    );
  });

  test('F-01 neutralizes SQLi & PostgREST .or() injection payloads', () => {
    const payloads = [
      "'",
      '"',
      "' OR '1'='1",
      "book' -- /* comment */",
      "' UNION SELECT id, email FROM auth.users --",
      'a%,status.eq.paused,title.ilike.%a',
      'test),owner_id.neq.00000000-0000-0000-0000-000000000000,and(status.eq.sold',
      'foo.eq.bar:baz',
    ];

    for (const p of payloads) {
      const clean = sanitizeSearchText(p);
      assert.equal(
        /[\u0000-\u001F\u007F-\u009F,():.%_*\\"'`;]/.test(clean),
        false
      );

      const expr = buildListingsSearchOrFilter(p);
      if (expr !== null) {
        const clauses = expr.split(',');
        assert.equal(
          clauses.length,
          LISTING_SEARCH_COLUMNS.length,
          `Unexpected clause count for payload: ${p}`
        );
        clauses.forEach((clause, idx) => {
          assert.ok(
            clause.startsWith(`${LISTING_SEARCH_COLUMNS[idx]}.ilike.%`) &&
              clause.endsWith('%'),
            `Unexpected clause format: ${clause}`
          );
        });
      }
    }
  });

  test('F-01 returns null for empty or delimiter-only input', () => {
    assert.equal(buildListingsSearchOrFilter('   '), null);
    assert.equal(buildListingsSearchOrFilter(',()::."\'%;'), null);
  });

  // --- F-02: Pagination Clamping ---
  test('F-02 clamps normal pagination accurately', () => {
    assert.deepEqual(clampPagination(0, 12, 12), {
      page: 0,
      pageSize: 12,
      from: 0,
      to: 11,
      toLookahead: 12,
    });
    assert.deepEqual(clampPagination(2, 10, 10), {
      page: 2,
      pageSize: 10,
      from: 20,
      to: 29,
      toLookahead: 30,
    });
  });

  test('F-02 clamps negative, NaN, Infinity, floats, and oversized pageSize', () => {
    assert.equal(clampPagination(-5, 10).page, 0);
    assert.equal(clampPagination(Number.NaN, 10).page, 0);
    assert.equal(clampPagination(Number.POSITIVE_INFINITY, 10).page, 0);
    assert.equal(clampPagination(Number.NEGATIVE_INFINITY, 10).page, 0);
    assert.equal(clampPagination(2.9, 10).page, 2);

    assert.equal(clampPagination(0, 0, 12).pageSize, 1);
    assert.equal(clampPagination(0, -10, 12).pageSize, 1);
    assert.equal(clampPagination(0, 5000, 12).pageSize, 50);
    assert.equal(clampPagination(0, Number.NaN, 12).pageSize, 12);
    assert.equal(clampPagination(0, Number.POSITIVE_INFINITY, 12).pageSize, 12);

    assert.equal(clampLimit(-3, 6, 50), 1);
    assert.equal(clampLimit(999, 6, 50), 50);
    assert.equal(clampLimit(Number.NaN, 6, 50), 6);
  });

  // --- F-03: Unified UUID Validation ---
  test('F-03 accepts valid canonical UUIDs (lowercase & uppercase)', () => {
    assert.equal(isValidUuid('550e8400-e29b-41d4-a716-446655440000'), true);
    assert.equal(isValidUuid('550E8400-E29B-41D4-A716-446655440000'), true);
  });

  test('F-03 rejects malformed, padded, empty, non-string, and SQLi UUID inputs', () => {
    const badInputs = [
      '',
      ' ',
      'not-a-uuid',
      ' 550e8400-e29b-41d4-a716-446655440000 ',
      "550e8400-e29b-41d4-a716-446655440000' OR '1'='1",
      '550e8400-e29b-41d4-a716-44665544000g',
      '550e8400e29b41d4a716446655440000',
      null,
      undefined,
      12345,
      {},
    ];
    for (const bad of badInputs) {
      assert.equal(isValidUuid(bad), false, `Should reject: ${String(bad)}`);
    }
  });

  // --- Price Range Regression ---
  test('Price range validation handles Arabic numerals and rejects negative/inverted ranges', () => {
    assert.deepEqual(validatePriceRange('٥٠', '٢٠٠'), {
      ok: true,
      minPrice: 50,
      maxPrice: 200,
    });
    assert.equal(validatePriceRange('-10', '100').ok, false);
    assert.equal(validatePriceRange('200', '100').ok, false);
    assert.equal(validatePriceRange('abc', '').ok, false);
  });

  console.log(`\nALL_SECURITY_REGRESSION_TESTS_PASSED (${passed}/${passed})`);
} finally {
  fs.rmSync(outDir, { recursive: true, force: true });
}
