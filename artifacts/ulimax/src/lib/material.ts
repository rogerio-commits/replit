// Material do projeto — madeira ou alumínio.
//
// São duas fábricas diferentes dentro da Ulimax: muda quem produz, o prazo e
// quem instala. Por isso o material é informação de identidade do projeto, não
// um detalhe de cadastro — e por isso a cor é sempre a mesma em toda tela
// (âmbar = madeira, azul = alumínio), igual ao recorte do Dashboard.

export const MATERIAIS = ["madeira", "aluminio"] as const;
export type MaterialId = (typeof MATERIAIS)[number];

export const MATERIAL_META: Record<MaterialId, { label: string; dot: string; bar: string; text: string; chip: string }> = {
  madeira: {
    label: "Madeira",
    dot: "bg-amber-500",
    bar: "bg-amber-500",
    text: "text-amber-700 dark:text-amber-400",
    chip: "bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-900/30 dark:text-amber-400 dark:border-amber-800/40",
  },
  aluminio: {
    label: "Alumínio",
    dot: "bg-blue-500",
    bar: "bg-blue-500",
    text: "text-blue-700 dark:text-blue-400",
    chip: "bg-blue-100 text-blue-800 border-blue-300 dark:bg-blue-900/30 dark:text-blue-400 dark:border-blue-800/40",
  },
};

export function ehMaterial(v: unknown): v is MaterialId {
  return v === "madeira" || v === "aluminio";
}

/** Rótulo para exibição; `null`/desconhecido vira o traço, nunca um palpite. */
export function materialLabel(v: unknown): string {
  return ehMaterial(v) ? MATERIAL_META[v].label : "—";
}

export function materialChip(v: unknown): string {
  return ehMaterial(v)
    ? MATERIAL_META[v].chip
    : "bg-muted text-muted-foreground border-border";
}
