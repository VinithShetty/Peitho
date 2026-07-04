export interface ShipExport {
  headline: string;
  body: string;
  platform: string;
  platformLabel: string;
  composite: number | null;
}

export function exportToClipboardText(e: ShipExport): string {
  return `${e.headline}\n\n${e.body}`;
}

export function exportToJson(e: ShipExport): string {
  return JSON.stringify(e, null, 2);
}

export function exportToCsv(e: ShipExport): string {
  const esc = (s: string) => `"${s.replace(/"/g, '""')}"`;
  return [
    "headline,body,platform,composite",
    [esc(e.headline), esc(e.body), esc(e.platformLabel), e.composite ?? ""].join(","),
  ].join("\n");
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function downloadFile(name: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}
