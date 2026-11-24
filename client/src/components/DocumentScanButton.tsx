import { useRef, useState } from "react";
import { Camera, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { post } from "@/lib/apiUtils";
import { toastApiError } from "@/lib/planLimit";

/** Campos lidos do Certificado de Matrícula / DUA (ver server/services/registrationDocument.ts). */
export interface ScannedVehicle {
  licensePlate?: string;
  registrationDate?: string;
  year?: number;
  brand?: string;
  model?: string;
  vin?: string;
  vehicleCategory?: string;
  engineDisplacement?: number;
  powerKW?: number;
  powerCV?: number;
  fuelType?: string;
}

const LABELS: Partial<Record<keyof ScannedVehicle, string>> = {
  licensePlate: "matrícula", registrationDate: "data da matrícula", brand: "marca", model: "modelo",
  vehicleCategory: "categoria", engineDisplacement: "cilindrada", powerKW: "potência", fuelType: "combustível",
};

/**
 * Fotografar (ou escolher) o documento do veículo e preencher o formulário.
 * Sem `capture`, o telemóvel deixa escolher entre a câmara e a galeria.
 */
export default function DocumentScanButton({ onScanned, variant = "default", className }: {
  onScanned: (data: ScannedVehicle) => void;
  variant?: "default" | "outline";
  className?: string;
}) {
  const { toast } = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  const scan = async (file: File) => {
    setBusy(true);
    try {
      const body = new FormData();
      body.append("document", file);
      const data = await post<ScannedVehicle>("/api/vehicle-document/scan", body);
      onScanned(data);
      const read = (Object.keys(LABELS) as (keyof ScannedVehicle)[]).filter((k) => data[k] !== undefined).map((k) => LABELS[k]);
      toast({ title: "Documento lido", description: `Preenchemos: ${read.join(", ")}. Confirme se está tudo certo.` });
    } catch (error) {
      toastApiError(toast, error, "Não foi possível ler o documento.");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  };

  return (
    <>
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp,application/pdf"
        className="hidden"
        aria-hidden="true"
        tabIndex={-1}
        onChange={(e) => e.target.files?.[0] && scan(e.target.files[0])}
      />
      <Button type="button" variant={variant} className={className} disabled={busy} onClick={() => input.current?.click()}>
        {busy ? <Loader2 className="h-4 w-4 mr-2 animate-spin" aria-hidden="true" /> : <Camera className="h-4 w-4 mr-2" aria-hidden="true" />}
        {busy ? "A ler o documento..." : "Fotografar o documento do veículo"}
      </Button>
    </>
  );
}
