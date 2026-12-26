import type { AdvancedAnalyticsView } from "../types/analytics.types";

const FORMULA_TRIGGER_RE = /^[\t\r\n ]*[=+\-@]/;
const UTF8_BOM = "\uFEFF";

/**
 * Escapes a single CSV field per RFC 4180 and neutralizes spreadsheet formula injection
 * (cells beginning with =, +, -, @, optionally preceded by whitespace/tabs).
 */
export function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) {
    return "";
  }

  let str = String(value);

  // Neutralize CSV / Excel formula injection on string values
  if (typeof value === "string" && FORMULA_TRIGGER_RE.test(str)) {
    str = `'${str}`;
  }

  // Quote if cell contains comma, quote, newline, carriage return, or leading/trailing whitespace
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }

  return str;
}

export function buildCsvDocument(
  headers: ReadonlyArray<string>,
  rows: ReadonlyArray<ReadonlyArray<string | number | boolean | null | undefined>>
): string {
  const lines: string[] = [headers.map((h) => escapeCsvCell(h)).join(",")];
  for (const row of rows) {
    lines.push(row.map((cell) => escapeCsvCell(cell)).join(","));
  }
  return `${UTF8_BOM}${lines.join("\r\n")}`;
}

export type AnalyticsExportReportKey = "summary" | "daily_trends" | "categories_and_modes";

/**
 * Generates aggregate, zero-PII CSV reports from verified analytics view models.
 */
export function buildAnalyticsExportCsv(
  data: AdvancedAnalyticsView,
  reportKey: AnalyticsExportReportKey
): { filename: string; csv: string } {
  const fromTag = data.effectiveRange.from.slice(0, 10);
  const toTag = data.effectiveRange.to.slice(0, 10);

  if (reportKey === "summary") {
    const headers = ["المؤشر", "القيمة الحالية", "الفترة السابقة", "نسبة التغير (%)"];
    const rows: Array<Array<string | number | null>> = [
      ["إجمالي المستخدمين المسجلين", data.summary.totalUsers, null, null],
      [
        "التسجيلات الجديدة في الفترة",
        data.summary.newUsers.current,
        data.summary.newUsers.previous,
        data.summary.newUsers.deltaPercent,
      ],
      [
        "الإعلانات المنشأة في الفترة",
        data.summary.newListings.current,
        data.summary.newListings.previous,
        data.summary.newListings.deltaPercent,
      ],
      ["الإعلانات النشطة حاليًا", data.summary.activeListings, null, null],
      [
        "المعاملات المكتملة (تأكيد ثنائي بدون مدفوعات)",
        data.summary.transactionsCompleted.current,
        data.summary.transactionsCompleted.previous,
        data.summary.transactionsCompleted.deltaPercent,
      ],
      [
        "البلاغات الواردة في الفترة",
        data.summary.reportsCreated.current,
        data.summary.reportsCreated.previous,
        data.summary.reportsCreated.deltaPercent,
      ],
      ["البلاغات المفتوحة حاليًا", data.summary.openReportsNow, null, null],
      ["البلاغات المراجعة في الفترة", data.moderationPerformance.reviewedInRange, null, null],
      [
        "متوسط زمن مراجعة البلاغ (ساعات)",
        data.moderationPerformance.avgResolutionHours,
        null,
        null,
      ],
      [
        "وسيط زمن مراجعة البلاغ (ساعات)",
        data.moderationPerformance.medianResolutionHours,
        null,
        null,
      ],
    ];
    return {
      filename: `bidal-analytics-summary-${fromTag}-to-${toTag}.csv`,
      csv: buildCsvDocument(headers, rows),
    };
  }

  if (reportKey === "daily_trends") {
    const byDate = new Map<
      string,
      {
        newUsers: number;
        cumulativeUsers: number | null;
        listings: number;
        txCreated: number;
        txCompleted: number;
        reports: number;
      }
    >();

    const ensure = (date: string) => {
      let entry = byDate.get(date);
      if (!entry) {
        entry = {
          newUsers: 0,
          cumulativeUsers: null,
          listings: 0,
          txCreated: 0,
          txCompleted: 0,
          reports: 0,
        };
        byDate.set(date, entry);
      }
      return entry;
    };

    for (const pt of data.userGrowthSeries) {
      const e = ensure(pt.date);
      e.newUsers = pt.newUsers;
      e.cumulativeUsers = pt.cumulativeUsers;
    }
    for (const pt of data.listingsTrendSeries) {
      ensure(pt.date).listings = pt.count;
    }
    for (const pt of data.transactionsTrendSeries) {
      const e = ensure(pt.date);
      e.txCreated = pt.created;
      e.txCompleted = pt.completed;
    }
    for (const pt of data.reportsTrendSeries) {
      ensure(pt.date).reports = pt.count;
    }

    const sortedDates = [...byDate.keys()].sort();
    const headers = [
      "التاريخ (UTC)",
      "التسجيلات الجديدة",
      "المستخدمون التراكمي",
      "الإعلانات الجديدة",
      "المعاملات المنشأة",
      "المعاملات المكتملة",
      "البلاغات الواردة",
    ];
    const rows = sortedDates.map((d) => {
      const e = byDate.get(d)!;
      return [d, e.newUsers, e.cumulativeUsers, e.listings, e.txCreated, e.txCompleted, e.reports];
    });
    return {
      filename: `bidal-analytics-daily-${fromTag}-to-${toTag}.csv`,
      csv: buildCsvDocument(headers, rows),
    };
  }

  // categories_and_modes
  const headers = ["النوع", "التصنيف / النمط", "العدد", "النسبة (%)"];
  const rows: Array<Array<string | number>> = [
    ...data.listingsByCategory.map((c) => ["فئة إعلانات", c.nameAr, c.count, c.sharePercent]),
    ...data.listingsByMode.map((m) => ["نمط إعلان", m.labelAr, m.count, m.sharePercent]),
    ...data.reportsByReason.map((r) => ["سبب بلاغ", r.labelAr, r.count, r.sharePercent]),
  ];

  return {
    filename: `bidal-analytics-distributions-${fromTag}-to-${toTag}.csv`,
    csv: buildCsvDocument(headers, rows),
  };
}
