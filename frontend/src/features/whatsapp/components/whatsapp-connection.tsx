"use client";

import * as React from "react";
import { ChevronDown, Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { useToast } from "@/components/ui/toast";
import { notifyWhatsAppStatus } from "@/lib/api/whatsapp-status";

import { AccountCard } from "./account-card";
import { isDisconnected } from "./accounts";
import {
  ApiError,
  checkAccount,
  fetchAccountConnection,
  fetchAccounts,
  fetchSignupConfig,
  type AccountListPayload,
  type AccountSummary,
  type ConnectionPayload,
  type SignupConfig,
  type Verdict,
  type WhatsAppAccount,
} from "./api";
import { CheckList } from "./check-list";
import { ConnectForm } from "./connect-form";
import { EmbeddedSignup } from "./embedded-signup";
import { ErrorPanel } from "./error-panel";
import { LivePanel } from "./live-panel";
import { MetaRequirements } from "./meta-requirements";
import { WaitingPanel } from "./waiting-panel";
import { WebhookPanel } from "./webhook-panel";

const SOURCES = [
  "Meta Business settings → Users → System users → generate a token with whatsapp_business_messaging.",
  "WhatsApp Manager → Phone numbers → copy the numeric ID under the display number.",
  "App settings → Basic → App secret → Show. It signs every webhook delivery.",
  "Copy the version from the top of Meta's WhatsApp Cloud API docs, e.g. v23.0.",
  "Business settings → Accounts → WhatsApp accounts → copy the WhatsApp Account ID.",
];

/** How long the waiting step watches closely before dropping to a slow poll. */
const WAIT_MS = 120_000;
const POLL_MS = 3_000;
/** After the first two minutes: still watching, because a late save is common. */
const SLOW_POLL_MS = 15_000;

type DetailView = "auto" | "details" | "waiting" | "reconnect";

function readError(error: unknown, fallback: string): string {
  return error instanceof ApiError ? error.message : fallback;
}

/**
 * The owner's WhatsApp screen: every number the workspace holds, one card
 * each, with only the selected card opening its wizard or details.
 *
 * The list is the source of truth; a card's connection payload is fetched on
 * demand for the one number whose details are open, so a workspace with
 * several numbers neither assumes a default nor lets one number's wizard
 * overwrite another's view.
 */
export function WhatsAppConnection() {
  const toast = useToast();
  const [list, setList] = React.useState<AccountListPayload | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [signup, setSignup] = React.useState<SignupConfig | null>(null);
  const [signupResolved, setSignupResolved] = React.useState(false);
  const [adding, setAdding] = React.useState(false);
  const [addVerdict, setAddVerdict] = React.useState<Verdict | null>(null);
  const [expandedId, setExpandedId] = React.useState<string | null>(null);
  const [detail, setDetail] = React.useState<ConnectionPayload | null>(null);
  const [detailLoading, setDetailLoading] = React.useState(false);
  const [detailError, setDetailError] = React.useState<string | null>(null);
  const [detailView, setDetailView] = React.useState<DetailView>("auto");
  const [detailVerdict, setDetailVerdict] = React.useState<Verdict | null>(null);
  const [checkingId, setCheckingId] = React.useState<string | null>(null);
  const [waitingExpired, setWaitingExpired] = React.useState(false);
  const detailSeq = React.useRef(0);

  const load = React.useCallback(async (): Promise<AccountListPayload | null> => {
    try {
      const next = await fetchAccounts();
      setList(next);
      setLoadError(null);
      return next;
    } catch (error) {
      setLoadError(readError(error, "Could not read the stored numbers."));
      return null;
    }
  }, []);

  // The first read is inline rather than through `load` so the state updates
  // stay in the promise callbacks instead of the effect body.
  React.useEffect(() => {
    let active = true;

    fetchAccounts()
      .then((next) => {
        if (!active) return;
        setList(next);
        setLoadError(null);
      })
      .catch((error: unknown) => {
        if (active) {
          setLoadError(readError(error, "Could not read the stored numbers."));
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    // A missing or failing signup-config is not an error: it means this
    // deployment has no platform Meta app, and the screen falls back to the
    // credentials form exactly as it did before one-click existed.
    fetchSignupConfig()
      .then((next) => {
        if (active) setSignup(next);
      })
      .catch(() => {
        if (active) setSignup(null);
      })
      .finally(() => {
        if (active) setSignupResolved(true);
      });

    return () => {
      active = false;
    };
  }, []);

  const refreshDetail = React.useCallback(
    async (accountId: string): Promise<ConnectionPayload | null> => {
      const seq = ++detailSeq.current;
      setDetailLoading(true);

      try {
        const next = await fetchAccountConnection(accountId);
        if (detailSeq.current !== seq) return null;
        setDetail(next);
        setDetailError(null);
        return next;
      } catch (error) {
        if (detailSeq.current !== seq) return null;
        setDetailError(
          readError(error, "Could not read this number's connection."),
        );
        return null;
      } finally {
        if (detailSeq.current === seq) setDetailLoading(false);
      }
    },
    [],
  );

  const accounts = React.useMemo(() => list?.accounts ?? [], [list]);
  const accountIds = React.useMemo(
    () => accounts.map((account) => account.id),
    [accounts],
  );

  const handleAccountChanged = React.useCallback(
    async (accountId: string) => {
      await load();
      notifyWhatsAppStatus();
      if (expandedId === accountId) {
        await refreshDetail(accountId);
      }
    },
    [expandedId, load, refreshDetail],
  );

  const waitingForId = detailView === "waiting" ? expandedId : null;

  // A handshake that lands while this card is open ends the wait on its own.
  React.useEffect(() => {
    if (!waitingForId) return;

    let active = true;
    const startedAt = Date.now();
    let timer = 0;

    const tick = async () => {
      if (!active) return;

      let next: ConnectionPayload | null = null;

      try {
        next = await fetchAccountConnection(waitingForId);
      } catch {
        next = null;
      }

      if (!active) return;

      if (next && next.stage !== "webhook") {
        detailSeq.current += 1;
        setDetail(next);
        setDetailError(null);
        setDetailLoading(false);
        setDetailView("auto");
        void load();
        notifyWhatsAppStatus();
        return;
      }

      // The wait does not end at two minutes: it only slows down. A customer
      // who saves Meta's panel later must still see the card move, and a
      // stopped screen looks like a broken one.
      const late = Date.now() - startedAt >= WAIT_MS;

      if (late) setWaitingExpired(true);

      timer = window.setTimeout(tick, late ? SLOW_POLL_MS : POLL_MS);
    };

    timer = window.setTimeout(tick, POLL_MS);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [waitingForId, load]);

  /** Re-reads the expanded number's own row. Instant, because it never leaves the API. */
  async function checkForHandshake() {
    if (!expandedId) return;

    const id = expandedId;
    setCheckingId(id);
    const next = await refreshDetail(id);
    setCheckingId(null);

    if (next && next.stage !== "webhook") {
      setDetailView("auto");
      await load();
      notifyWhatsAppStatus();
    } else {
      toast.push({
        tone: "info",
        title: "Still waiting",
        description: next?.account?.webhook.lastUnmatchedAt
          ? "A call arrived with a verify token that is not this workspace's — Meta still holds an earlier one."
          : "Meta has not called this endpoint yet, so the pair below is not saved in the app.",
      });
    }
  }

  /** Asks Graph again for one number, then refreshes its card and the sidebar. */
  async function recheckDetail(account: AccountSummary) {
    setCheckingId(account.id);

    try {
      const status = await checkAccount(account.id);

      if (status.state === "live") {
        toast.push({
          tone: "success",
          title: "Meta still accepts these credentials",
          description: "Nothing has changed on the API side.",
        });
      } else if (status.state === "error") {
        toast.push({
          tone: "error",
          title: "Meta rejected the stored credentials",
          description: status.reason ?? "Update the credentials to reconnect.",
          duration: 0,
        });
      } else {
        toast.push({
          tone: "info",
          title: "Still waiting for Meta",
          description:
            "The credentials are stored; Meta has not confirmed the webhook yet.",
        });
      }

      await load();
      notifyWhatsAppStatus();
      await refreshDetail(account.id);
    } catch (error) {
      toast.push({
        tone: "error",
        title: "Could not reach Meta",
        description: readError(error, "The request failed."),
        duration: 0,
      });
    } finally {
      setCheckingId(null);
    }
  }

  /** A number was added or refreshed from the add flow (or the first-run one). */
  async function handleAdded(next: WhatsAppAccount) {
    setAddVerdict(null);
    setAdding(false);
    setExpandedId(next.id);
    setDetail(null);
    setDetailError(null);
    setDetailVerdict(null);
    setDetailView("auto");
    setWaitingExpired(false);

    await load();
    notifyWhatsAppStatus();
    await refreshDetail(next.id);
  }

  /** A connect, reconnect or credential update inside one card's details. */
  async function handleDetailConnected(next: WhatsAppAccount) {
    setDetailVerdict(null);
    setDetailView("auto");
    setWaitingExpired(false);
    setExpandedId(next.id);
    setDetail(null);
    setDetailError(null);

    await load();
    notifyWhatsAppStatus();
    await refreshDetail(next.id);
  }

  async function handleDetailDisconnected() {
    const id = expandedId;
    setDetailView("auto");
    setWaitingExpired(false);

    await load();
    notifyWhatsAppStatus();
    if (id) await refreshDetail(id);
  }

  function toggleDetails(account: AccountSummary) {
    if (expandedId === account.id) {
      detailSeq.current += 1;
      setExpandedId(null);
      setDetail(null);
      setDetailError(null);
      setDetailVerdict(null);
      setDetailLoading(false);
      setDetailView("auto");
      setWaitingExpired(false);
      return;
    }

    setAdding(false);
    setExpandedId(account.id);
    setDetail(null);
    setDetailError(null);
    setDetailVerdict(null);
    setDetailView("auto");
    setWaitingExpired(false);
    void refreshDetail(account.id);
  }

  function reconnectAccount(account: AccountSummary) {
    setAdding(false);
    setExpandedId(account.id);
    setDetail(null);
    setDetailError(null);
    setDetailVerdict(null);
    setWaitingExpired(false);
    setDetailView("reconnect");
    void refreshDetail(account.id);
  }

  function openReconnect() {
    setDetailVerdict(null);
    setDetailView("reconnect");
  }

  function openDetails() {
    setDetailVerdict(null);
    setDetailView("details");
  }

  function renderDetail(account: AccountSummary) {
    const payload = detail;
    const publicAccount = payload?.account ?? null;
    const stage = payload?.stage ?? "details";
    const callbackUrl = payload?.callbackUrl ?? null;

    if (detailView === "reconnect") {
      const source = publicAccount?.source ?? account.source;

      if (source === "EMBEDDED_SIGNUP") {
        if (!signupResolved) {
          return (
            <p className="text-sm text-muted-foreground">
              Checking reconnect options…
            </p>
          );
        }

        if (signup?.enabled && signup.appId && signup.configId) {
          return (
            <div className="space-y-4">
              <EmbeddedSignup
                config={signup}
                knownAccountIds={accountIds}
                mode="reconnect"
                onConnected={handleDetailConnected}
                targetAccountId={account.id}
              />
              <Collapsible className="rounded-xl border border-border bg-card">
                <CollapsibleTrigger className="group flex w-full items-start justify-between gap-3 px-4 py-3.5 text-left sm:px-5">
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-foreground">
                      Reconnect with Meta app credentials instead
                    </span>
                    <span className="mt-0.5 block text-[12px] leading-relaxed text-muted-foreground">
                      No Facebook sign-in. Paste a token and app secret for this
                      same number; its inbox and history stay as they are.
                    </span>
                  </span>
                  <ChevronDown
                    aria-hidden="true"
                    className="mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform group-data-[state=open]:rotate-180"
                  />
                </CollapsibleTrigger>
                <CollapsibleContent>
                  <div className="border-t border-border p-4 sm:p-5">
                    {publicAccount ? (
                      <ReconnectWithCredentials
                        account={publicAccount}
                        onCancel={() => setDetailView("auto")}
                        onConnected={handleDetailConnected}
                        onVerdict={setDetailVerdict}
                        verdict={detailVerdict}
                      />
                    ) : (
                      <p className="text-sm text-muted-foreground">
                        Loading this number&apos;s connection…
                      </p>
                    )}
                  </div>
                </CollapsibleContent>
              </Collapsible>
              <Button
                onClick={() => setDetailView("auto")}
                size="sm"
                type="button"
                variant="ghost"
              >
                Cancel
              </Button>
            </div>
          );
        }
      }

      if (!publicAccount) {
        return (
          <p className="text-sm text-muted-foreground">
            Loading this number&apos;s connection…
          </p>
        );
      }

      return (
        <div className="space-y-4">
          {source === "EMBEDDED_SIGNUP" ? (
            <p className="rounded-lg bg-secondary px-3 py-2.5 text-[13px] leading-relaxed text-muted-foreground">
              One-click setup is not configured on this server. Reconnect with
              your own Meta app credentials below.
            </p>
          ) : null}
          <ReconnectWithCredentials
            account={publicAccount}
            onCancel={() => setDetailView("auto")}
            onConnected={handleDetailConnected}
            onVerdict={setDetailVerdict}
            verdict={detailVerdict}
          />
        </div>
      );
    }

    if (detailLoading && !payload) return <DetailSkeleton />;

    if (detailError && !payload) {
      return (
        <div className="space-y-3">
          <p className="text-sm leading-relaxed text-muted-foreground">
            {detailError}
          </p>
          <Button
            onClick={() => void refreshDetail(account.id)}
            size="sm"
            type="button"
            variant="outline"
          >
            Try again
          </Button>
        </div>
      );
    }

    if (isDisconnected(account)) {
      return (
        <div className="space-y-4">
          <p className="text-[13.5px] leading-relaxed text-muted-foreground">
            This number is disconnected. Its credentials were deleted and its
            chat history is kept. Reconnect it to bring the same inbox back.
          </p>
          <Button
            onClick={() => reconnectAccount(account)}
            size="sm"
            type="button"
            variant="brand"
          >
            Reconnect
          </Button>
        </div>
      );
    }

    if (detailView === "details" && publicAccount) {
      return (
        <div className="space-y-4">
          <ConnectForm
            existing
            initialValues={{
              phoneNumberId: publicAccount.phoneNumberId,
              businessAccountId: publicAccount.businessAccountId,
              graphVersion: publicAccount.graphVersion,
              appId: publicAccount.appId ?? "",
            }}
            key={`details-${account.id}`}
            onCancel={() => setDetailView("auto")}
            onConnected={handleDetailConnected}
            onVerdict={setDetailVerdict}
            reconnect={stage === "error"}
          />
          {detailVerdict ? <VerdictBox verdict={detailVerdict} /> : null}
        </div>
      );
    }

    if (stage === "error" && publicAccount) {
      return (
        <ErrorPanel
          account={publicAccount}
          accountId={account.id}
          checking={checkingId === account.id}
          onDisconnected={handleDetailDisconnected}
          onEditCredentials={openDetails}
          onReconnect={openReconnect}
          onRecheck={() => void recheckDetail(account)}
        />
      );
    }

    if (detailView === "waiting" && publicAccount) {
      return (
        <WaitingPanel
          callbackUrl={callbackUrl}
          webhook={publicAccount.webhook}
          checking={checkingId === account.id}
          expired={waitingExpired}
          onBack={() => setDetailView("auto")}
          onCheck={() => void checkForHandshake()}
          onEditDetails={openDetails}
        />
      );
    }

    if (stage === "live" && publicAccount) {
      return (
        <LivePanel
          account={publicAccount}
          accountId={account.id}
          callbackUrl={callbackUrl}
          checking={checkingId === account.id}
          onDisconnected={handleDetailDisconnected}
          onReconnect={openReconnect}
          onRecheck={() => void recheckDetail(account)}
        />
      );
    }

    if (stage === "webhook" && publicAccount) {
      return (
        <WebhookPanel
          account={publicAccount}
          accountId={account.id}
          callbackUrl={callbackUrl}
          onContinue={() => {
            setWaitingExpired(false);
            setDetailView("waiting");
          }}
          onEditDetails={openDetails}
          onRotated={() => {
            void refreshDetail(account.id);
            void handleAccountChanged(account.id);
          }}
        />
      );
    }

    return (
      <p className="text-sm text-muted-foreground">
        Loading this number&apos;s connection…
      </p>
    );
  }

  if (loading) {
    return (
      <section
        aria-busy="true"
        className="rounded-xl border border-border bg-card p-5"
      >
        <div aria-hidden="true" className="space-y-2">
          {[0, 1, 2, 3].map((row) => (
            <div
              key={row}
              className="h-5 animate-pulse rounded bg-secondary"
              style={{ width: `${55 + row * 11}%` }}
            />
          ))}
        </div>
      </section>
    );
  }

  if (loadError && !list) {
    return (
      <section className="rounded-xl border border-destructive/30 bg-card p-5">
        <h2 className="text-base font-semibold text-foreground">
          Could not read the stored numbers
        </h2>
        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
          {loadError}
        </p>
      </section>
    );
  }

  const firstRun = accounts.length === 0;
  const showingAdd = adding || firstRun;

  if (showingAdd) {
    return (
      <AddNumberPanel
        first={firstRun}
        knownAccountIds={accountIds}
        onCancel={firstRun ? undefined : () => setAdding(false)}
        onConnected={handleAdded}
        onVerdict={setAddVerdict}
        signup={signup}
        signupResolved={signupResolved}
        verdict={addVerdict}
      />
    );
  }

  const count = list?.count ?? accounts.length;

  return (
    <div className="space-y-4">
      <section className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-foreground">
            WhatsApp numbers
          </h2>
          <p className="mt-0.5 text-[13px] text-muted-foreground">
            {count === 1
              ? "1 number in this workspace."
              : `${count} numbers in this workspace.`}{" "}
            Each number is its own inbox.
          </p>
        </div>
        <Button
          onClick={() => {
            setAddVerdict(null);
            setExpandedId(null);
            setDetail(null);
            setAdding(true);
          }}
          size="lg"
          type="button"
          variant="brand"
        >
          <Plus aria-hidden="true" />
          Add WhatsApp number
        </Button>
      </section>

      <div className="space-y-3">
        {accounts.map((account) => (
          <AccountCard
            account={account}
            expanded={expandedId === account.id}
            key={account.id}
            onChanged={handleAccountChanged}
            onReconnect={reconnectAccount}
            onToggleDetails={() => toggleDetails(account)}
            owner
          >
            {expandedId === account.id ? renderDetail(account) : null}
          </AccountCard>
        ))}
      </div>
    </div>
  );
}

/** The additive connect flow: one-click when configured, manual below. */
function AddNumberPanel({
  first,
  signup,
  signupResolved,
  verdict,
  knownAccountIds,
  onConnected,
  onVerdict,
  onCancel,
}: {
  first: boolean;
  signup: SignupConfig | null;
  signupResolved: boolean;
  verdict: Verdict | null;
  knownAccountIds: readonly string[];
  onConnected: (account: WhatsAppAccount) => void;
  onVerdict: (verdict: Verdict) => void;
  onCancel?: () => void;
}) {
  return (
    <div className="space-y-4">
      <section className="rounded-xl border border-border bg-card p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-foreground">
              {first
                ? "Connect your first WhatsApp number"
                : "Add WhatsApp number"}
            </h2>
            <p className="mt-1 text-[13.5px] leading-relaxed text-muted-foreground">
              {first
                ? "Sign in to Meta and pick the WhatsApp Business account and number. Meta verifies them and reports the result straight back here, so there are no keys to copy."
                : "This adds another inbox to the workspace. Existing numbers keep their tokens, default flag and history."}
            </p>
          </div>
          {onCancel ? (
            <Button onClick={onCancel} size="sm" type="button" variant="ghost">
              Cancel
            </Button>
          ) : null}
        </div>

        <div className="mt-5">
          {signup?.enabled && signup.appId && signup.configId ? (
            <EmbeddedSignup
              config={signup}
              knownAccountIds={knownAccountIds}
              mode="add"
              onConnected={onConnected}
            />
          ) : (
            <p className="text-[13px] leading-relaxed text-muted-foreground">
              {signupResolved
                ? "One-click setup is not configured on this server. Use the credentials form below."
                : "Checking whether one-click setup is available…"}
            </p>
          )}
        </div>
      </section>

      <Collapsible className="rounded-xl border border-border bg-card">
        <CollapsibleTrigger className="group flex w-full items-start justify-between gap-3 px-4 py-3.5 text-left sm:px-5">
          <span className="min-w-0">
            <span className="block text-sm font-semibold text-foreground">
              I already have my own Meta app
            </span>
            <span className="mt-0.5 block text-[12px] leading-relaxed text-muted-foreground">
              Enter the token, ids and app secret yourself. Each value is
              checked against Graph before anything is stored.
            </span>
          </span>
          <ChevronDown
            aria-hidden="true"
            className="mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform group-data-[state=open]:rotate-180"
          />
        </CollapsibleTrigger>
        <CollapsibleContent>
          <div className="border-t border-border p-4 sm:p-5">
            <CredentialsPanel
              existing={false}
              onConnected={onConnected}
              onVerdict={onVerdict}
              verdict={verdict}
            />
          </div>
        </CollapsibleContent>
      </Collapsible>

      <MetaRequirements />
    </div>
  );
}

/**
 * The credentials form: five values, checked against Meta before anything is
 * stored, plus where each one lives in Meta's console.
 */
function CredentialsPanel({
  existing,
  verdict,
  onConnected,
  onVerdict,
}: {
  existing: boolean;
  verdict: Verdict | null;
  onConnected: (account: WhatsAppAccount) => void;
  onVerdict: (verdict: Verdict) => void;
}) {
  return (
    <div className="space-y-5">
      <ConnectForm
        existing={existing}
        onConnected={onConnected}
        onVerdict={onVerdict}
      />

      {verdict ? <VerdictBox verdict={verdict} /> : null}

      <div className="border-t border-border pt-5">
        <h3 className="text-base font-semibold text-foreground">
          Where each value comes from
        </h3>
        <ol className="mt-3 space-y-3">
          {SOURCES.map((source, index) => (
            <li key={source} className="flex gap-3">
              <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-secondary text-[11px] font-semibold text-muted-foreground">
                {index + 1}
              </span>
              <span className="text-[13.5px] leading-relaxed text-muted-foreground">
                {source}
              </span>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

/**
 * Pasted credentials for one existing number. Shared by the reconnect view for
 * manual rows and the expandable alternative on signup-created rows, so a
 * number whose Facebook popup is unwanted can still be reconnected by hand.
 */
function ReconnectWithCredentials({
  account,
  verdict,
  onCancel,
  onConnected,
  onVerdict,
}: {
  account: WhatsAppAccount;
  verdict: Verdict | null;
  onCancel: () => void;
  onConnected: (account: WhatsAppAccount) => void;
  onVerdict: (verdict: Verdict) => void;
}) {
  return (
    <div className="space-y-4">
      <ConnectForm
        existing
        initialValues={{
          phoneNumberId: account.phoneNumberId,
          businessAccountId: account.businessAccountId,
          graphVersion: account.graphVersion,
          appId: account.appId ?? "",
        }}
        key={`reconnect-${account.id}`}
        onCancel={onCancel}
        onConnected={onConnected}
        onVerdict={onVerdict}
        reconnect
      />
      {verdict ? <VerdictBox verdict={verdict} /> : null}
    </div>
  );
}

function VerdictBox({ verdict }: { verdict: Verdict }) {
  if (verdict.ok) return null;

  return (
    <div className="rounded-lg border border-destructive/35 bg-background p-4">
      <h3 className="text-[15px] font-semibold text-foreground">
        Meta did not accept these details
      </h3>
      <p className="mt-1 text-[13.5px] leading-relaxed text-muted-foreground">
        {verdict.summary}
      </p>
      {verdict.checks.length ? (
        <div className="mt-3">
          <CheckList checks={verdict.checks} />
        </div>
      ) : null}
    </div>
  );
}

function DetailSkeleton() {
  return (
    <div aria-busy="true" className="space-y-2" aria-label="Loading connection details">
      <div aria-hidden="true" className="space-y-2">
        {["w-3/5", "w-4/5", "w-11/12"].map((width) => (
          <div
            key={width}
            className={`h-4 animate-pulse rounded bg-secondary ${width}`}
          />
        ))}
      </div>
    </div>
  );
}
