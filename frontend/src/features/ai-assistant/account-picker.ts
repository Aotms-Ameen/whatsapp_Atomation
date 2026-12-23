import type { ChannelAccountOption } from "./types";

/**
 * The accounts the creator may bind a new agent to.
 *
 * A disconnected account keeps its row so history and already-bound agents stay
 * readable, but it cannot answer and the server refuses it as a target, so the
 * picker leaves it out.
 */
export function openCreatorAccounts(
  accounts: readonly ChannelAccountOption[],
): ChannelAccountOption[] {
  return accounts.filter((row) => row.status !== "DISCONNECTED");
}

/** One open account is not a choice, so the picker only appears for two or more. */
export function showsCreatorPicker(
  accounts: readonly ChannelAccountOption[],
): boolean {
  return openCreatorAccounts(accounts).length > 1;
}

/**
 * The account a new agent will answer on: the number the owner picked while it
 * is still open, otherwise the first open account, otherwise null so create
 * stays disabled until something can answer.
 */
export function creatorAccountTarget(
  accounts: readonly ChannelAccountOption[],
  chosen: string | null,
): string | null {
  const open = openCreatorAccounts(accounts);

  if (chosen && open.some((row) => row.id === chosen)) return chosen;

  return open[0]?.id ?? null;
}
