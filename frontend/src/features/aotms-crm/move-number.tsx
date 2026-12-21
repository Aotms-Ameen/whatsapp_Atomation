"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { useAccess } from "@/components/workspace/access-provider";
import { request } from "@/lib/api/http";

/** Mirrors `NumberMoveView` in Backend/src/workspaces/number-move.service.ts. */
interface View {
  state: "missing" | "here" | "ready" | "blocked";
  number: string;
  name: string | null;
  connected: boolean;
  from: { id: string; name: string } | null;
  chats: number;
  messages: number;
  chatbots: number;
  members: number;
  membersOutside: number;
  undo: {
    moveId: string;
    toName: string;
    movedAt: string;
    newChats: number;
    newMessages: number;
    blocked: boolean;
  } | null;
}

const PATH = "/v1/workspaces/number-move";
const count = (value: number) => value.toLocaleString("en-IN");
const india = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short",
});
const people = (value: number) => (value === 1 ? "1 person" : `${count(value)} people`);

export function MoveNumber() {
  const { directoryOwner, role } = useAccess();

  if (!directoryOwner || role !== "OWNER") {
    return <p className="rounded-2xl border bg-background p-5 text-sm">Only the main owner of the AOTMS workspace can open this page.</p>;
  }
  return <OwnerView />;
}

function OwnerView() {
  const [view, setView] = useState<View | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [moving, setMoving] = useState(false);
  const [done, setDone] = useState<"moved" | "undone" | null>(null);

  const load = useCallback(() => {
    setError(null);
    setAsking(false);
    return request<View>(PATH, { method: "GET" })
      .then(setView)
      .catch((cause) => setError(sentence(cause)));
  }, []);

  useEffect(() => {
    let live = true;
    request<View>(PATH, { method: "GET" })
      .then((next) => { if (live) setView(next); })
      .catch((cause) => { if (live) setError(sentence(cause)); });
    return () => { live = false; };
  }, []);

  async function send(kind: "moved" | "undone", path: string, body: object) {
    if (moving) return;
    setMoving(true);
    setError(null);
    try {
      setView(await request<View>(path, { method: "POST", body: JSON.stringify(body) }));
      setDone(kind);
    } catch (cause) {
      setError(sentence(cause));
    } finally {
      setAsking(false);
      setMoving(false);
    }
  }

  return (
    <section aria-label="Move number" className="max-w-2xl space-y-5 rounded-2xl border bg-background p-5">
      {error ? (
        <div role="alert" className="space-y-3 rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-900">
          <p>{error}</p>
          <button type="button" onClick={load} className="rounded-lg border border-red-300 px-3 py-1.5 font-medium">Check again</button>
        </div>
      ) : null}

      {!view ? (error ? null : <p className="text-sm text-muted-foreground">Checking where the number is…</p>) : (
        <>
          <div>
            <h2 className="text-xl font-semibold">{view.number}</h2>
            {view.name ? <p className="text-sm text-muted-foreground">{view.name}</p> : null}
          </div>

          {view.state === "missing" ? (
            <p className="text-sm">No workspace has this number, so there is nothing to move. You can <Link className="underline" href="/workspace/whatsapp">connect it here</Link>.</p>
          ) : null}

          {view.state === "here" ? (
            <p role="status" className="rounded-xl border border-green-300 bg-green-50 p-4 text-sm text-green-900">
              {done === "moved" ? "Done. The number is now in AOTMS" : "This number is already in AOTMS"}, with {count(view.chats)} chats and {count(view.messages)} messages.{" "}
              <Link className="underline" href="/workspace/inbox">Open the Inbox</Link>
            </p>
          ) : null}

          {view.undo ? (
            <Undo asking={asking} moving={moving} onAsk={setAsking} undo={view.undo}
              onUndo={(moveId) => send("undone", `${PATH}/undo`, { moveId })} />
          ) : null}

          {view.from && done === "undone" ? (
            <p role="status" className="rounded-xl border border-green-300 bg-green-50 p-4 text-sm text-green-900">
              Undone. The number and its chats are back in “{view.from.name}”.
            </p>
          ) : null}

          {view.from ? (
            <>
              <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
                <Row label="Now in workspace" value={view.from.name} />
                <Row label="Will move to" value="AOTMS (this workspace)" />
                <Row label="Chats" value={count(view.chats)} />
                <Row label="Messages" value={count(view.messages)} />
              </dl>
              <ul className="list-disc space-y-1.5 pl-5 text-sm">
                <li>The {people(view.members)} in “{view.from.name}” will no longer see these chats there.
                  {view.membersOutside > 0 ? ` ${count(view.membersOutside)} of them ${view.membersOutside === 1 ? "is" : "are"} not in the AOTMS team.` : " All of them are already in the AOTMS team."}</li>
                {view.chatbots > 0 ? <li>{view.chatbots === 1 ? "Its chatbot moves" : `Its ${count(view.chatbots)} chatbots move`} too, switched off, so customers never get two answers.</li> : null}
                <li>Old campaigns stay in “{view.from.name}”.</li>
                <li>The CRM keeps sending and receiving on this number.</li>
                {view.connected ? null : <li>The number is not connected right now. Its chats will still move, and you can reconnect it here afterwards.</li>}
              </ul>
            </>
          ) : null}

          {view.state === "blocked" ? (
            <p role="alert" className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
              A campaign is still sending or scheduled on this number. Stop it first, then move the number.
            </p>
          ) : null}

          {view.state === "ready" && !asking ? (
            <button type="button" onClick={() => setAsking(true)} className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">
              Move this number
            </button>
          ) : null}

          {view.state === "ready" && asking ? (
            <div className="space-y-3 rounded-xl border p-4">
              <p className="text-sm font-medium">Move {view.number} from “{view.from?.name}” to AOTMS now? You can undo this from this page.</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={moving} onClick={() => view.from && send("moved", PATH, { fromWorkspaceId: view.from.id })} className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-60">
                  {moving ? "Moving…" : "Yes, move it"}
                </button>
                <button type="button" disabled={moving} onClick={() => setAsking(false)} className="rounded-lg border px-4 py-2 text-sm font-medium disabled:opacity-60">Cancel</button>
              </div>
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}

function Undo({ undo, asking, moving, onAsk, onUndo }: {
  undo: NonNullable<View["undo"]>;
  asking: boolean;
  moving: boolean;
  onAsk: (asking: boolean) => void;
  onUndo: (moveId: string) => void;
}) {
  return (
    <div className="space-y-3 rounded-xl border p-4 text-sm">
      <p>Moved from “{undo.toName}” on {india.format(new Date(undo.movedAt))}. If that was a mistake, you can put everything back.</p>
      {undo.blocked ? (
        <p role="alert" className="text-amber-900">A campaign is still sending or scheduled on this number. Stop it first, then undo.</p>
      ) : asking ? (
        <>
          <p className="font-medium">Send the number and all its chats back to “{undo.toName}”?</p>
          <ul className="list-disc space-y-1.5 pl-5">
            {undo.newMessages > 0 ? (
              <li>{count(undo.newMessages)} new {undo.newMessages === 1 ? "message" : "messages"} since the move{undo.newChats > 0 ? `, including ${count(undo.newChats)} new ${undo.newChats === 1 ? "chat" : "chats"},` : ""} will go back too.</li>
            ) : null}
            <li>The chatbot there stays switched off, so customers never get two answers.</li>
          </ul>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={moving} onClick={() => onUndo(undo.moveId)} className="rounded-lg bg-primary px-4 py-2 font-medium text-primary-foreground disabled:opacity-60">
              {moving ? "Undoing…" : "Yes, undo it"}
            </button>
            <button type="button" disabled={moving} onClick={() => onAsk(false)} className="rounded-lg border px-4 py-2 font-medium disabled:opacity-60">Cancel</button>
          </div>
        </>
      ) : (
        <button type="button" onClick={() => onAsk(true)} className="rounded-lg border px-4 py-2 font-medium">Undo the move</button>
      )}
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-semibold">{value}</dd>
    </div>
  );
}

function sentence(cause: unknown): string {
  return cause instanceof Error && cause.message ? cause.message : "Could not reach the server. Try again.";
}
