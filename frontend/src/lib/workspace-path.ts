/** Existing WhatsApp bookmarks. Only rewrite known pages, never arbitrary paths. */
const aliases: Record<string, string> = {
  "/whatsapp": "/workspace/aotms/inbox",
  "/whatsapp-blast": "/workspace/aotms/blasting",
  "/whatsapp-leads": "/workspace/aotms/blasting",
  "/contacts": "/workspace/aotms/contacts",
  "/developer/clients": "/workspace/aotms/clients",
  "/integrations": "/workspace/aotms/integrations",
};

export function workspacePath(path: string): string {
  if (path === "/automation") return "/workspace";
  if (/^\/automation\/(inbox|contacts|campaigns|crm|qr-codes|templates|chatbot|automations|ai|analytics|whatsapp|instagram|team|billing|profile)$/.test(path)) {
    return "/workspace" + path.slice("/automation".length);
  }
  if (/^\/developer\/clients\/[\w-]+$/.test(path)) return path.replace("/developer", "/workspace/aotms");
  if (/^\/integrations\/(setup\/)?[\w-]+$/.test(path)) return "/workspace/aotms" + path;
  return Object.prototype.hasOwnProperty.call(aliases, path) ? aliases[path] : path;
}
