/** The columns the import reads, in the order the template shows them. */
export const CONTACT_TEMPLATE_CSV = "First name,Phone,Email,Identity\r\n";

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
