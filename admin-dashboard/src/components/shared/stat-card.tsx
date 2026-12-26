import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import * as React from "react";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export interface StatCardProps {
  title: string;
  value: string | number;
  description?: string;
  icon?: React.ReactNode;
  trend?: {
    direction: "up" | "down" | "neutral";
    label: string;
  };
  className?: string;
}

export function StatCard({ title, value, description, icon, trend, className }: StatCardProps) {
  return (
    <Card className={cn("shadow-xs transition-shadow hover:shadow-sm", className)}>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-sm font-medium text-muted-foreground">{title}</CardTitle>
        {icon ? (
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary-soft text-primary">
            {icon}
          </div>
        ) : null}
      </CardHeader>
      <CardContent className="space-y-2">
        <div className="flex items-baseline justify-between gap-2">
          <p className="text-2xl font-bold tracking-tight text-foreground">{value}</p>
          {trend ? (
            <Badge
              variant={
                trend.direction === "up"
                  ? "success"
                  : trend.direction === "down"
                    ? "destructive"
                    : "neutral"
              }
              className="gap-1"
            >
              {trend.direction === "up" ? (
                <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
              ) : trend.direction === "down" ? (
                <ArrowDownRight className="h-3 w-3" aria-hidden="true" />
              ) : (
                <Minus className="h-3 w-3" aria-hidden="true" />
              )}
              <span>{trend.label}</span>
            </Badge>
          ) : null}
        </div>
        {description ? (
          <CardDescription className="text-xs leading-relaxed">{description}</CardDescription>
        ) : null}
      </CardContent>
    </Card>
  );
}

export function StatCardSkeleton() {
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <Skeleton className="h-4 w-28" />
        <Skeleton className="h-9 w-9 rounded-lg" />
      </CardHeader>
      <CardContent className="space-y-2">
        <Skeleton className="h-7 w-24" />
        <Skeleton className="h-3.5 w-40" />
      </CardContent>
    </Card>
  );
}
