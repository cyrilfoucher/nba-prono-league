// Un champ absent ou un fichier envoyé à sa place devient une chaîne vide.
export function readText(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}
