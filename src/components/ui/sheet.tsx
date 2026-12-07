"use client";

import { Dialog } from "radix-ui";
import { X } from "lucide-react";
import * as React from "react";
import { cn } from "@/lib/utils";

export const Sheet = Dialog.Root;
export const SheetTitle = Dialog.Title;
export const SheetDescription = Dialog.Description;

export function SheetContent({
  className,
  children,
  side = "right",
  ...props
}: React.ComponentProps<typeof Dialog.Content> & { side?: "right" | "left" }) {
  return (
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-40 bg-black/50 backdrop-blur-[2px]" />
      <Dialog.Content
        className={cn(
          "fixed inset-y-0 z-50 flex w-full max-w-md flex-col gap-4 overflow-y-auto border-l bg-surface p-6 shadow-2xl focus:outline-none",
          side === "right" ? "right-0" : "left-0 border-r border-l-0",
          className,
        )}
        {...props}
      >
        {children}
        <Dialog.Close className="absolute top-2.5 right-2.5 grid size-10 place-items-center rounded-md text-muted hover:bg-surface-2 hover:text-foreground" aria-label="닫기">
          <X className="size-5" />
        </Dialog.Close>
      </Dialog.Content>
    </Dialog.Portal>
  );
}
