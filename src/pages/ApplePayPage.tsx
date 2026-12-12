// How to have an iPhone ask, right after an Apple Pay payment, whether to split it. An iPhone
// Shortcuts automation opens /new with the place and amount in the link (see lib/import/prefill.ts).

import { Link } from "react-router-dom";
import { CATEGORIES } from "../config";
import { usePageTitle } from "../lib/usePageTitle";
import { useToast } from "../state/toasts";
import { SourceIcon } from "../components/FileDrop";

export function ApplePayPage() {
  usePageTitle("Split Apple Pay payments");
  const toast = useToast();
  const origin = window.location.origin;
  const host = window.location.host;
  const template = `${origin}/new?from=applepay&amount=AMOUNT&title=MERCHANT`;
  const example = `/new?from=applepay&amount=${encodeURIComponent("$18.40")}&title=${encodeURIComponent("Blue Bottle Coffee")}`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(template);
      toast("Link copied. Paste it into the Open URLs action.", { tone: "success" });
    } catch {
      toast("Couldn't copy. Select the link and copy it yourself.", { tone: "error" });
    }
  }

  return (
    <>
      <header className="page-head">
        <div>
          <h1>Split Apple Pay payments as you go</h1>
          <p className="page-lede">
            Set up an automation on your iPhone once. When you pay by tapping your phone or watch, a notification asks
            whether to run it. Tap it, and Aftertab opens with the place and the amount already filled in.
          </p>
        </div>
        <Link className="button small" to="/new">
          Back to new bill
        </Link>
      </header>

      <div className="applepay">
        <section className="panel applepay-steps" aria-labelledby="setup-title">
          <h2 id="setup-title">Set it up in Shortcuts</h2>
          <ol className="howto">
            <li>
              Open <strong>Shortcuts</strong> on your iPhone, go to <strong>Automation</strong> and tap{" "}
              <strong>+</strong>. Choose <strong>Transaction</strong>.
            </li>
            <li>
              Pick the cards to watch. To be asked only about some spending, choose categories too, like Food &amp;
              Drinks. Select <strong>Run After Confirmation</strong>, then tap <strong>Next</strong>.
            </li>
            <li>
              Tap <strong>New Blank Automation</strong> and add the <strong>Open URLs</strong> action.
            </li>
            <li>
              Paste the link into the action. Select the word AMOUNT, tap <strong>Shortcut Input</strong> above the
              keyboard, then tap what was inserted and choose <strong>Amount</strong>. Do the same for MERCHANT,
              choosing <strong>Merchant</strong>.
            </li>
            <li>
              Tap <strong>Done</strong>. Next time you pay with one of those cards, tap the notification and add who
              was there.
            </li>
          </ol>
        </section>

        <div className="applepay-side">
          <section className="panel applepay-link" aria-labelledby="link-title">
            <h2 id="link-title">The link for step 4</h2>
            <div className="shortcut-action" aria-hidden="true">
              <span className="shortcut-action-name">
                <SourceIcon name="tap" />
                Open URLs
              </span>
              <p className="shortcut-url">
                {host}/new?from=applepay&amp;amount=<span className="shortcut-var">Amount</span>&amp;title=
                <span className="shortcut-var">Merchant</span>
              </p>
            </div>
            <label className="field">
              <span className="visually-hidden">Link to paste</span>
              <input className="link-text" readOnly value={template} onFocus={(e) => e.currentTarget.select()} />
            </label>
            <div className="applepay-actions">
              <button type="button" className="button primary" onClick={copy}>
                Copy link
              </button>
              <Link className="button" to={example}>
                See what opens
              </Link>
            </div>
          </section>

          <section className="applepay-notes" aria-labelledby="notes-title">
            <h2 id="notes-title">Good to know</h2>
            <ul>
              <li>It needs iOS 17 or later.</li>
              <li>
                It runs when you hold your iPhone or Apple Watch near a card reader. Online and in-app Apple Pay
                purchases don't set it off.
              </li>
              <li>Aftertab only gets what's in the link. Nothing is added until you press Add bill.</li>
            </ul>
          </section>
        </div>
      </div>

      <section className="panel link-format" aria-labelledby="format-title">
        <h2 id="format-title">Starting a bill from any app</h2>
        <p>
          Anything that can open a link can start a bill the same way: another phone's automations, a spreadsheet, a
          bookmark. Add what you know to <code>{origin}/new</code>.
        </p>
        <dl className="params">
          <div>
            <dt>
              <code>title</code>
            </dt>
            <dd>What it was for, like Blue Bottle Coffee.</dd>
          </div>
          <div>
            <dt>
              <code>amount</code>
            </dt>
            <dd>The total, like 18.40 or $18.40.</dd>
          </div>
          <div>
            <dt>
              <code>date</code>
            </dt>
            <dd>The day, like 2026-03-14. Leave it out for today.</dd>
          </div>
          <div>
            <dt>
              <code>category</code>
            </dt>
            <dd>One of {CATEGORIES.map((c) => c.id).join(", ")}.</dd>
          </div>
        </dl>
        <p className="hint">
          For example: <code>{origin}/new?title=Cabin&amp;amount=640&amp;category=housing</code>
        </p>
      </section>
    </>
  );
}
