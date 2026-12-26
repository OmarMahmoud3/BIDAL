"use client";

import { ImageOff } from "lucide-react";
import Image from "next/image";
import * as React from "react";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

import type { ListingImageItem } from "../types/listing.types";

interface ListingImageGalleryProps {
  title: string;
  images: ReadonlyArray<ListingImageItem>;
}

export function ListingImageGallery({ title, images }: ListingImageGalleryProps) {
  const [selectedIndex, setSelectedIndex] = React.useState(0);
  const [failedIds, setFailedIds] = React.useState<Record<string, boolean>>({});

  const activeImage = images[selectedIndex] ?? images[0] ?? null;

  return (
    <Card className="shadow-xs">
      <CardHeader>
        <CardTitle className="text-base">معرض صور الإعلان</CardTitle>
        <CardDescription>
          {images.length > 0
            ? `${images.length.toLocaleString("ar-EG")} صورة مرفقة عبر روابط العناصر المحددة فقط.`
            : "لم يرفق البائع صورًا لهذا الإعلان."}
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-3">
        {!activeImage || !activeImage.imageUrl || failedIds[activeImage.id] ? (
          <div className="flex h-64 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-surface-subtle text-muted-foreground">
            <ImageOff className="h-8 w-8" aria-hidden="true" />
            <p className="text-xs">
              {images.length === 0 ? "لا توجد صور مرفقة" : "تعذر تحميل الصورة الحالية"}
            </p>
          </div>
        ) : (
          <div className="relative h-72 w-full overflow-hidden rounded-xl border border-border bg-surface-subtle">
            <Image
              src={activeImage.imageUrl}
              alt={`${title} - صورة ${selectedIndex + 1}`}
              fill
              unoptimized
              className="object-contain"
              onError={() =>
                setFailedIds((prev) => ({
                  ...prev,
                  [activeImage.id]: true,
                }))
              }
            />
          </div>
        )}

        {images.length > 1 ? (
          <div className="flex flex-wrap gap-2" role="list" aria-label="صور الإعلان المصغّرة">
            {images.map((img, index) => {
              const isSelected = index === selectedIndex;
              return (
                <button
                  key={img.id}
                  type="button"
                  onClick={() => setSelectedIndex(index)}
                  aria-label={`عرض الصورة ${index + 1}`}
                  aria-pressed={isSelected}
                  className={cn(
                    "relative h-16 w-16 overflow-hidden rounded-lg border bg-surface-subtle transition-all",
                    isSelected
                      ? "border-primary ring-2 ring-ring"
                      : "border-border opacity-80 hover:opacity-100"
                  )}
                >
                  {img.imageUrl && !failedIds[img.id] ? (
                    <Image
                      src={img.imageUrl}
                      alt={`${title} - مصغّرة ${index + 1}`}
                      fill
                      unoptimized
                      className="object-cover"
                      onError={() =>
                        setFailedIds((prev) => ({
                          ...prev,
                          [img.id]: true,
                        }))
                      }
                    />
                  ) : (
                    <span className="flex h-full w-full items-center justify-center text-muted-foreground">
                      <ImageOff className="h-4 w-4" aria-hidden="true" />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
