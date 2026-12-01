"use client";

import { createContext, useContext, useMemo } from "react";
import { BRANDS } from "@/data/brands";
import type { Brand } from "@/data/types";

interface BrandsValue {
  brands: Brand[];
  byId: Record<string, Brand>;
}

const make = (brands: Brand[]): BrandsValue => ({ brands, byId: Object.fromEntries(brands.map((b) => [b.id, b])) });

const Ctx = createContext<BrandsValue>(make(BRANDS));

/** Firestore `brands`에서 읽은 목록 (사용자 요청으로 추가된 사이트 포함) */
export function BrandsProvider({ brands, children }: { brands: Brand[]; children: React.ReactNode }) {
  const value = useMemo(() => make(brands), [brands]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useBrands = () => useContext(Ctx);
