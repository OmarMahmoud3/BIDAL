export type AppLocale = "ar" | "en";

export interface NavItem {
  key: string;
  labelAr: string;
  labelEn: string;
  href: string;
  icon:
    | "layout-dashboard"
    | "users"
    | "book-open"
    | "flag"
    | "arrow-left-right"
    | "bell"
    | "bar-chart-3"
    | "settings";
  ready: boolean;
}

export interface BreadcrumbItem {
  label: string;
  href?: string;
}
