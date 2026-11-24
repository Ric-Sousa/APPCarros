// Época de uma matrícula portuguesa pelo formato. Indica quando o veículo foi matriculado em Portugal:
// um veículo importado usado recebe uma matrícula nova, por isso pode ser mais antigo do que o formato sugere.
const ERAS: { pattern: RegExp; from?: number; to?: number }[] = [
  { pattern: /^[A-Z]{2}-\d{2}-\d{2}$/, to: 1992 },
  { pattern: /^\d{2}-\d{2}-[A-Z]{2}$/, from: 1992, to: 2005 },
  { pattern: /^\d{2}-[A-Z]{2}-\d{2}$/, from: 2005, to: 2020 },
  { pattern: /^[A-Z]{2}-\d{2}-[A-Z]{2}$/, from: 2020 },
];

export function plateEra(plate: string): { from?: number; to?: number; label: string } | undefined {
  const p = plate.trim().toUpperCase();
  const era = ERAS.find((e) => e.pattern.test(p));
  if (!era) return undefined;
  const label = era.from && era.to ? `entre ${era.from} e ${era.to}` : era.from ? `desde ${era.from}` : `até ${era.to}`;
  return { from: era.from, to: era.to, label };
}
