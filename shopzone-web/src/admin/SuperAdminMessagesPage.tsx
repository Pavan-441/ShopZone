import { useCallback, useEffect, useState } from 'react';
import { useToast } from '../context/ToastContext';
import { api } from '../core/api';
import { errorMessage, type ContactMessage } from '../core/models';

type Decision = { action: 'accept' | 'decline'; request: ContactMessage };

const formatDate = (value: string) => new Date(value).toLocaleDateString();

/** The buttons of a waiting renewal request, or how it was decided. Ordinary messages need no action. */
function RequestCell({ message, onDecide }: { message: ContactMessage; onDecide: (decision: Decision) => void }) {
  if (message.requestStatus === 'PENDING') {
    return (
      <div className="row" style={{ flexWrap: 'nowrap' }}>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => onDecide({ action: 'accept', request: message })}>
          Accept
        </button>
        <button type="button" className="btn btn-outline btn-sm" onClick={() => onDecide({ action: 'decline', request: message })}>
          Decline
        </button>
      </div>
    );
  }
  if (!message.requestStatus) return <span className="subtle">—</span>;
  const accepted = message.requestStatus === 'ACCEPTED';
  return (
    <div>
      <span className={`badge ${accepted ? 'success' : 'danger'}`}>{accepted ? 'Accepted' : 'Declined'}</span>
      {message.decidedAt && <div className="subtle">{formatDate(message.decidedAt)}</div>}
      {message.decisionNote && <div className="subtle">{message.decisionNote}</div>}
    </div>
  );
}

function DecisionDialog({
  decision,
  onClose,
  onDecided,
}: {
  decision: Decision;
  onClose: () => void;
  onDecided: () => Promise<void>;
}) {
  const toast = useToast();
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const { action, request } = decision;
  const accepting = action === 'accept';

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      if (accepting) {
        const store = await api.acceptRenewal(request.id);
        toast.success(
          `${store.storeName} renewed${store.planExpiresAt ? ` until ${formatDate(store.planExpiresAt)}` : ''}`,
        );
      } else {
        await api.declineRenewal(request.id, reason.trim() || undefined);
        toast.success('Renewal request declined');
      }
    } catch (err) {
      toast.error(errorMessage(err));
    }
    // Also after an error: someone else may have decided it first, and the list then shows how.
    await onDecided();
  }

  return (
    <div className="backdrop" role="dialog" aria-modal="true" aria-labelledby="decision-title">
      <form className="modal" onSubmit={submit}>
        <div className="card-head">
          <h2 id="decision-title">{accepting ? 'Accept renewal' : 'Decline renewal'}</h2>
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}>
            <i className="fas fa-xmark" />
          </button>
        </div>
        <div className="card-body stack">
          <strong>{request.subject.replace(/^Renewal request: /, '')}</strong>
          <p style={{ whiteSpace: 'pre-line' }}>{request.message}</p>
          {accepting ? (
            <p>
              {request.paymentRef
                ? `Check that payment ${request.paymentRef} has reached you. `
                : 'The owner gave no payment reference, so check that the rent has reached you. '}
              Accepting adds {request.requestDays} days to the plan and makes the store active.
            </p>
          ) : (
            <div className="field">
              <label htmlFor="decline-reason">Reason for the store owner (optional)</label>
              <textarea
                id="decline-reason"
                className="textarea"
                maxLength={300}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="e.g. No payment received yet"
              />
            </div>
          )}
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
            <button type="submit" className={`btn ${accepting ? 'btn-primary' : 'btn-danger'}`} disabled={saving}>
              {saving && <span className="spinner" />}{' '}
              {accepting ? `Accept and add ${request.requestDays} days` : 'Decline request'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

export function SuperAdminMessagesPage() {
  const toast = useToast();
  const [messages, setMessages] = useState<ContactMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [decision, setDecision] = useState<Decision | null>(null);

  const load = useCallback(
    () =>
      api
        .getContactMessages()
        .then(setMessages)
        .catch((err) => toast.error(errorMessage(err)))
        .finally(() => setLoading(false)),
    [toast],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const waiting = messages.filter((m) => m.requestStatus === 'PENDING').length;

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>Platform Inquiries ({messages.length})</h1>
          <p className="subtle">
            Renewal requests from store owners and contact messages received on the root platform.
          </p>
        </div>
        {waiting > 0 && (
          <span className="badge warning">
            {waiting} renewal {waiting === 1 ? 'request' : 'requests'} waiting
          </span>
        )}
      </div>

      <section className="card table-wrap">
        {loading ? (
          <div className="card-body subtle">Loading messages...</div>
        ) : messages.length === 0 ? (
          <div className="card-body empty"><p>No inquiries yet.</p></div>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>From</th>
                <th>Email</th>
                <th>Subject</th>
                <th>Message</th>
                <th>Date</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {messages.map((m) => (
                <tr key={m.id}>
                  <td><strong>{m.name}</strong></td>
                  <td className="subtle">{m.email}</td>
                  <td>{m.subject}</td>
                  <td>{m.message}</td>
                  <td className="subtle">{m.createdAt ? new Date(m.createdAt).toLocaleString() : '—'}</td>
                  <td><RequestCell message={m} onDecide={setDecision} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {decision && (
        <DecisionDialog
          decision={decision}
          onClose={() => setDecision(null)}
          onDecided={async () => {
            await load();
            setDecision(null);
          }}
        />
      )}
    </div>
  );
}
