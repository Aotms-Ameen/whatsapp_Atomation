/** The columns the address-book import reads, in template order. */
export const CONTACT_TEMPLATE_CSV = "Name,Phone,Email,Labels\r\n";

/** Hands the browser a text file without keeping the object URL alive. */
export function downloadTextFile(
  filename: string,
  content: string,
  mime = "text/csv;charset=utf-8;",
): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
