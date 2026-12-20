/** Only the recorded owner of the configured company workspace can list tenants. */
export function canViewDirectory(
  home: string | undefined,
  member: { workspaceId: string; userId: string; role: string },
  ownerId: string | undefined,
): boolean {
  return Boolean(home && member.workspaceId === home && member.role === "OWNER" &&
    ownerId && ownerId === member.userId);
}

type Summary = {
  name: string;
  plan: string;
  replyMode: string;
  _count: { members: number; messages: number };
  whatsapp: { status: string; lastEventAt: Date | null }[];
};

/** Whitelist the response. Never serialize Prisma records or customer content. */
export function summarizeWorkspace(row: Summary) {
  const linked = row.whatsapp.filter((a) => a.status !== "DISCONNECTED");
  const verified = linked.filter((a) => a.status === "VERIFIED").length;
  const dates = linked.flatMap((a) => a.lastEventAt ? [a.lastEventAt.getTime()] : []);
  return {
    name: row.name,
    plan: row.plan,
    replyMode: row.replyMode,
    members: row._count.members,
    messages: row._count.messages,
    numbers: linked.length,
    verified,
    lastEvent: dates.length ? new Date(Math.max(...dates)).toISOString() : null,
  };
}
