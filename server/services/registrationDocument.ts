// Leitura do Certificado de Matrícula / Documento Único Automóvel (DUA) a partir do texto do OCR.
// O documento segue a Diretiva 1999/37/CE: cada campo tem um código fixo (A, B, D.1, D.3, E, J, P.1, P.2, P.3),
// normalmente acompanhado do nome em português. O OCR de fotografias é ruidoso, por isso cada campo é procurado
// pelo código, depois pelo nome e, por fim, pelo formato do próprio valor (matrícula, VIN, "cm3", "kW", marcas).
import { normalizeFuelType, type FuelType } from '@shared/fuel';

export interface RegistrationDocumentData {
  licensePlate?: string;
  registrationDate?: string; // AAAA-MM-DD (B: data da 1.ª matrícula)
  year?: number;
  brand?: string;
  model?: string;
  vin?: string;
  vehicleCategory?: string;
  engineDisplacement?: number;
  powerKW?: number;
  powerCV?: number;
  fuelType?: FuelType;
}

// Marcas mais comuns em Portugal (para reconhecer a marca mesmo quando o rótulo D.1 sai ilegível)
const BRANDS = [
  'Abarth', 'Alfa Romeo', 'Aprilia', 'Aston Martin', 'Audi', 'Bentley', 'BMW', 'BYD', 'Citroën', 'Cupra', 'Dacia', 'Daewoo',
  'Daihatsu', 'DS', 'Ducati', 'Ferrari', 'Fiat', 'Ford', 'Harley-Davidson', 'Honda', 'Hyundai', 'Isuzu', 'Iveco', 'Jaguar',
  'Jeep', 'Kawasaki', 'Kia', 'KTM', 'Lamborghini', 'Lancia', 'Land Rover', 'Lexus', 'Lynk & Co', 'Maserati', 'Mazda',
  'Mercedes-Benz', 'MG', 'Mini', 'Mitsubishi', 'Nissan', 'Opel', 'Peugeot', 'Piaggio', 'Polestar', 'Porsche', 'Renault',
  'Rover', 'Saab', 'Seat', 'Skoda', 'Smart', 'SsangYong', 'Subaru', 'Suzuki', 'Tesla', 'Toyota', 'Triumph', 'Vespa',
  'Volkswagen', 'Volvo', 'Yamaha', 'Kymco', 'SYM', 'Royal Enfield', 'Benelli', 'Husqvarna', 'MV Agusta', 'Zero',
];
const BRAND_ALIASES: Record<string, string> = {
  vw: 'Volkswagen', mercedes: 'Mercedes-Benz', 'mercedes benz': 'Mercedes-Benz', citroen: 'Citroën', 'land-rover': 'Land Rover',
  'harley davidson': 'Harley-Davidson', 'alfa-romeo': 'Alfa Romeo',
};

// Categoria (J) → texto usado na app (as regras de inspeção e as fotos reconhecem estas palavras)
const CATEGORY_LABELS: Record<string, string> = {
  M1: 'Ligeiro de passageiros', M2: 'Pesado de passageiros', M3: 'Pesado de passageiros',
  N1: 'Ligeiro de mercadorias', N2: 'Pesado de mercadorias', N3: 'Pesado de mercadorias',
  L1E: 'Ciclomotor', L2E: 'Ciclomotor (triciclo)', L3E: 'Motociclo', L4E: 'Motociclo com carro lateral',
  L5E: 'Triciclo', L6E: 'Quadriciclo ligeiro', L7E: 'Quadriciclo',
  O1: 'Reboque', O2: 'Reboque', O3: 'Reboque', O4: 'Reboque',
};

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Linhas do OCR já limpas (espaços normalizados, sem linhas vazias). */
function lines(text: string): string[] {
  return text.split(/\r?\n/).map((l) => l.replace(/[|_]+/g, ' ').replace(/\s+/g, ' ').trim()).filter(Boolean);
}

/**
 * Valor de um campo: na mesma linha a seguir ao código/nome, ou na linha seguinte.
 * `code` é tolerante ao OCR ("D.1", "D1", "D 1", "(D.1)"); os códigos de uma só letra só contam no início
 * da linha ou entre parênteses, porque "A", "B" e "E" aparecem em qualquer texto.
 */
function field(ls: string[], code: string, labels: RegExp): string | undefined {
  const [letter, digit] = code.split('.');
  const codeRe = digit
    ? new RegExp(`(?:^|[\\s(])${letter}\\s?[.,:]?\\s?${digit}\\)?(?=[\\s:.\\-]|$)`, 'i')
    : new RegExp(`(?:^\\(?${letter}\\)?(?=[\\s:.\\-])|\\(${letter}\\))`);
  for (let i = 0; i < ls.length; i++) {
    const line = ls[i];
    const m = codeRe.exec(line) ?? labels.exec(norm(line));
    if (!m) continue;
    let rest = line.slice(m.index + m[0].length);
    // tira o nome do campo que vem a seguir ao código (ex.: "D.1 Marca: RENAULT")
    rest = rest.replace(/^[\s:.\-)]*/, '');
    const labelHere = labels.exec(norm(rest));
    if (labelHere && labelHere.index === 0) rest = rest.slice(labelHere[0].length);
    rest = rest.replace(/^[\s:.\-)]*/, '').trim();
    if (rest.length >= 1) return rest;
    if (ls[i + 1]) return ls[i + 1];
  }
  return undefined;
}

// Matrícula portuguesa: AA-00-00, 00-00-AA, 00-AA-00 ou AA-00-AA (o OCR troca hífens por espaços ou pontos)
const PLATE_RE = /\b([A-Z0-9]{2})[\s.\-]?([A-Z0-9]{2})[\s.\-]?([A-Z0-9]{2})\b/g;
const VALID_PLATES = ['LDD', 'DDL', 'DLD', 'LDL'];
// Confusões típicas do OCR entre letras e algarismos
const TO_LETTER: Record<string, string> = { '0': 'O', '1': 'I', '2': 'Z', '4': 'A', '5': 'S', '6': 'G', '7': 'T', '8': 'B' };
const TO_DIGIT: Record<string, string> = { O: '0', D: '0', Q: '0', I: '1', L: '1', Z: '2', A: '4', S: '5', G: '6', T: '7', B: '8' };

/**
 * Cada par de uma matrícula é só letras ou só algarismos. Com `fix`, um par misto ("X2") é corrigido
 * para o tipo que o padrão português exige ("XZ"); sem `fix` só aceita matrículas exatas.
 */
function plate(text: string, fix = false): string | undefined {
  for (const m of text.toUpperCase().matchAll(PLATE_RE)) {
    const options = [m[1], m[2], m[3]].map((p) => {
      const kinds: { kind: 'L' | 'D'; value: string }[] = [];
      if (/^[A-Z]{2}$/.test(p)) kinds.push({ kind: 'L', value: p });
      else if (/^\d{2}$/.test(p)) kinds.push({ kind: 'D', value: p });
      else if (fix) {
        const asLetters = [...p].map((c) => (/[A-Z]/.test(c) ? c : TO_LETTER[c])).join('');
        const asDigits = [...p].map((c) => (/\d/.test(c) ? c : TO_DIGIT[c])).join('');
        if (/^[A-Z]{2}$/.test(asLetters)) kinds.push({ kind: 'L', value: asLetters });
        if (/^\d{2}$/.test(asDigits)) kinds.push({ kind: 'D', value: asDigits });
      }
      return kinds;
    });
    for (const a of options[0]) for (const b of options[1]) for (const c of options[2]) {
      if (VALID_PLATES.includes(a.kind + b.kind + c.kind)) return [a.value, b.value, c.value].join('-');
    }
  }
  return undefined;
}

function date(value: string | undefined): Date | undefined {
  if (!value) return undefined;
  const m = /\b(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})\b/.exec(value) ?? /\b(\d{4})[\/.\-](\d{1,2})[\/.\-](\d{1,2})\b/.exec(value);
  if (!m) return undefined;
  const [y, mo, d] = m[1].length === 4 ? [+m[1], +m[2], +m[3]] : [+m[3], +m[2], +m[1]];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCMonth() !== mo - 1 || y < 1900 || dt.getTime() > Date.now()) return undefined;
  return dt;
}

/** Data mais antiga do documento (a 1.ª matrícula vem antes da data de emissão e de averbamentos). */
function earliestDate(text: string): Date | undefined {
  const found = [...text.matchAll(/\b\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{4}\b|\b\d{4}[\/.\-]\d{1,2}[\/.\-]\d{1,2}\b/g)]
    .map((m) => date(m[0])).filter((d): d is Date => !!d);
  return found.sort((a, b) => a.getTime() - b.getTime())[0];
}

function brandIn(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const v = ` ${norm(value).replace(/[^a-z0-9& -]/g, ' ')} `;
  for (const [alias, brand] of Object.entries(BRAND_ALIASES)) if (v.includes(` ${alias} `)) return brand;
  // as mais longas primeiro ("Land Rover" antes de "Rover", "Mercedes-Benz" antes de "Mercedes")
  for (const brand of [...BRANDS].sort((a, b) => b.length - a.length)) {
    if (v.includes(` ${norm(brand).replace(/-/g, ' ')} `) || v.includes(` ${norm(brand)} `)) return brand;
  }
  return undefined;
}

const firstNumber = (value: string | undefined) => {
  const m = value?.match(/\d[\d .]*(?:,\d+)?/);
  if (!m) return undefined;
  const n = Number(m[0].replace(/[ .]/g, '').replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : undefined;
};

const titleCase = (s: string) => s.toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (_, p, c) => p + c.toUpperCase());
/** Texto livre do documento: corta o que já é outro campo e limita o tamanho. */
const clean = (s: string | undefined) => {
  const v = s?.replace(/\s(?:\(?[A-Z](?:\.\d)?\)|[A-Z]\.\d)\s.*$/, '').replace(/[^\p{L}\p{N} .\-/+&]/gu, '').trim();
  return v && v.length <= 60 ? v : undefined;
};

export function parseRegistrationDocument(text: string): RegistrationDocumentData {
  const ls = lines(text);
  const all = ls.join('\n');
  const out: RegistrationDocumentData = {};

  out.licensePlate = plate(field(ls, 'A', /^matricula\b/) ?? '', true) ?? plate(all);

  const reg = date(field(ls, 'B', /data d[ae] (?:1\.?\s?[aª]|primeira) matricula|1\.?\s?[aª] matricula/)) ?? earliestDate(all);
  if (reg) {
    out.registrationDate = reg.toISOString().slice(0, 10);
    out.year = reg.getUTCFullYear();
  }

  const brandRaw = field(ls, 'D.1', /^marca\b/);
  out.brand = brandIn(brandRaw) ?? (clean(brandRaw) ? titleCase(clean(brandRaw)!) : undefined) ?? brandIn(all);

  const modelRaw = field(ls, 'D.3', /^(?:denominacao comercial|modelo)\b/) ?? field(ls, 'D.2', /^(?:tipo|variante|versao)\b/);
  let model = clean(modelRaw);
  if (model && out.brand && norm(model).startsWith(norm(out.brand))) model = model.slice(out.brand.length).trim();
  if (model) out.model = model.toUpperCase() === model ? model : titleCase(model);

  const vinRaw = field(ls, 'E', /^(?:n\.?[ºo°]?\s*de\s*)?(?:identificacao|quadro|chassis|vin)\b/);
  // No campo E o OCR às vezes parte o VIN em blocos: junta-os. No resto do texto só conta uma "palavra" de 17 caracteres.
  const isVin = (s: string) => /^[A-HJ-NPR-Z0-9]{17}$/.test(s) && /\d/.test(s) && /[A-Z]/.test(s);
  const vinFromField = (vinRaw ?? '').toUpperCase().replace(/[\s-]/g, '').match(/[A-HJ-NPR-Z0-9]{17}/)?.[0];
  out.vin = [vinFromField, ...all.toUpperCase().split(/[^A-Z0-9]+/)].find((s): s is string => !!s && isVin(s));

  const catRaw = (field(ls, 'J', /^categoria\b/) ?? '').toUpperCase();
  const cat = (catRaw.match(/\b([MNO][1-4]|L[1-7]E?)\b/) ?? all.toUpperCase().match(/\b(M1|N1|L[1-7]E)\b/))?.[1];
  if (cat) out.vehicleCategory = CATEGORY_LABELS[cat.endsWith('E') || !cat.startsWith('L') ? cat : `${cat}E`];

  const cc = firstNumber(field(ls, 'P.1', /^cilindrada\b/)) ?? firstNumber(all.match(/(\d[\d .]{1,6})\s*(?:cm3|cm³|cc)(?![a-z0-9])/i)?.[1]);
  if (cc && cc >= 40 && cc <= 9000) out.engineDisplacement = Math.round(cc);

  const kw = firstNumber(field(ls, 'P.2', /^potencia\b/)) ?? firstNumber(all.match(/(\d{1,4}(?:[.,]\d)?)\s*kw(?![a-z0-9])/i)?.[1]);
  if (kw && kw >= 1 && kw <= 1500) {
    out.powerKW = Math.round(kw);
    out.powerCV = Math.round(kw * 1.35962);
  }

  const fuelRaw = field(ls, 'P.3', /^(?:combustivel|fonte de energia|tipo de combustivel)\b/);
  out.fuelType = normalizeFuelType(fuelRaw) ?? normalizeFuelType(norm(all).match(/\b(gasoleo|diesel|gasolina|electrico|eletrico|gpl|hibrido)\b/)?.[1]);

  return Object.fromEntries(Object.entries(out).filter(([, v]) => v !== undefined && v !== '')) as RegistrationDocumentData;
}
