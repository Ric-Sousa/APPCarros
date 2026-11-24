import { useState, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { get, post } from '@/lib/apiUtils';

export interface AutocompleteResult {
  value: string;
  label: string;
  category: 'oil' | 'tire';
}

export interface VehicleRecommendations {
  oilRecommendations: {
    recommendedType: string;
    recommendedBrands: string[];
    capacity: string;
    intervalKm: number;
    intervalMonths: number;
    description: string;
  };
  tireRecommendations: {
    recommendedSize: string;
    recommendedBrands: string[];
    intervalKm: number;
    description: string;
  };
  found: boolean;
}

export interface OilIntervalInfo {
  intervalKm: number;
  intervalMonths: number;
  description: string;
}

/** Value that only changes after `delay` ms without changes (for typing). */
export function useDebounced<T>(value: T, delay = 400): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(id);
  }, [value, delay]);
  return debounced;
}

/** Sugestões de marcas de óleo/pneus enquanto o utilizador escreve. */
export function useAutocomplete(query: string, type: 'oil' | 'tire' | 'both', minLength = 2) {
  const q = useDebounced(query.trim(), 300);
  const { data, isFetching } = useQuery<AutocompleteResult[]>({
    queryKey: ['/api/autocomplete', type, q],
    queryFn: () => get<AutocompleteResult[]>(`/api/autocomplete/${type}?q=${encodeURIComponent(q)}`),
    enabled: q.length >= minLength,
  });
  return { suggestions: q.length >= minLength ? data ?? [] : [], loading: isFetching };
}

/** Recomendações de óleo e pneus para marca/modelo (/api/vehicle-specs). */
export function useVehicleSpecs(brand: string, model: string) {
  return useQuery<VehicleRecommendations>({
    queryKey: ['/api/vehicle-specs', brand, model],
    queryFn: () => get<VehicleRecommendations>(`/api/vehicle-specs/${encodeURIComponent(brand)}/${encodeURIComponent(model)}`),
    enabled: !!brand && !!model,
  });
}

/** Intervalo de mudança de óleo para uma marca de óleo (null se falhar). */
export async function fetchOilInterval(oilBrand: string, vehicleBrand: string, vehicleModel: string): Promise<OilIntervalInfo | null> {
  try {
    return await post<OilIntervalInfo>('/api/oil-interval', { oilBrand, vehicleBrand, vehicleModel });
  } catch {
    return null;
  }
}

export interface CatalogSuggestion {
  matches: number;
  engineDisplacement?: number;
  powerKW?: number;
  powerCV?: number;
  fuelType?: string;
  vehicleCategory?: string;
}

/** Dados técnicos mais comuns para marca + modelo (+ ano), a partir dos veículos já registados na app. */
export function useCatalogSuggestion(brand: string, model: string, year?: number | string) {
  // debounce de um texto (um objeto novo a cada render nunca estabilizava)
  const key = useDebounced([brand.trim(), model.trim(), Number(year) || ''].join('|'), 600);
  const [b, m, y] = key.split('|');
  const q = { brand: b, model: m, year: y ? Number(y) : undefined };
  const { data } = useQuery<CatalogSuggestion>({
    queryKey: ['/api/vehicle-catalog', q.brand, q.model, q.year],
    queryFn: () => get<CatalogSuggestion>(`/api/vehicle-catalog?${new URLSearchParams({ brand: q.brand, model: q.model, ...(q.year ? { year: String(q.year) } : {}) })}`),
    enabled: q.brand.length > 1 && q.model.length > 0,
    staleTime: 10 * 60 * 1000,
  });
  return data?.matches ? data : undefined;
}
