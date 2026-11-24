// D6 measurement copy of the Phase 0 spec (one selector fix, see SPINNING). Originally: Bombadil spike T0.2: Library report consumption, copied report in the lane's My Reports.
export {
  noHttpErrorCodes,
  noUncaughtExceptions,
  noUnhandledPromiseRejections,
  noConsoleErrors,
} from "@antithesishq/bombadil/browser/defaults/properties";
import { scroll, clicks, inputs, waitOnce } from "@antithesishq/bombadil/browser/defaults/actions";
import { always, now, eventually } from "@antithesishq/bombadil";
import { actions, extract, weighted } from "@antithesishq/bombadil/browser";

const onLoginPage = extract((s) => s.window.location.pathname.includes("/auth/"));


// INV_ERR: an error dialog naming a server or engine error is visible.
const errorDialog = extract((s) => {
  const nodes = Array.from(s.document.querySelectorAll("[role=dialog], [role=alertdialog], .ant-modal, .mstrd-ErrorBox, .mstrd-ErrorDialog"));
  const visible = nodes.filter((n) => (n as HTMLElement).offsetParent !== null);
  const hit = visible.map((n) => (n as HTMLElement).innerText || "").find((t) => /(error|failed|exception|iServerCode|-21\d{8})/i.test(t));
  return hit ? hit.slice(0, 300) : null;
});
export const INV_ERR_noServerErrorDialog = always(() => errorDialog.current === null);

// INV_LOAD: a loading indicator always clears within 60 seconds.
// Only a spinner that is spinning counts; antd's "ant-spin-nested-loading" wrapper is always present.
// D6 fix (2026-11-24, M1): the prompt dialog shows a static span.icon-spinner (a stepper icon), which kept "busy" true forever.
const SPINNING = ".ant-spin-spinning, [aria-busy=true], [class*=spinner i]:not([class*=nested i]):not(.icon-spinner), .mstrd-LoadingIcon";
const loading = extract((s) => Array.from(s.document.querySelectorAll(SPINNING)).some((n) => (n as HTMLElement).offsetParent !== null));
export const INV_LOAD_spinnerClears = always(now(() => loading.current).implies(eventually(() => !loading.current).within(60, "seconds")));

// Destructive or session-ending controls are never clicked.
const BLOCK = /(delete|remove|share|save|duplicate|add to library|log ?out|sign ?out|subscri|export|send|email|account|preferences|reset|clear|microstrategy tutorial|my reports)/i;
const label = (f: any) => [f?.textContent, f?.accessibleName, f?.id, f?.testId, f?.nameAttr].filter(Boolean).join(" ");
// D6 fix (2026-11-24, M1): Cancel or Close on a report's first prompt returns to Library, outside --allow-url,
// which ends the run ("no actions available"). Block them only while the prompt dialog is open.
const promptOpen = extract((s) => Array.from(s.document.querySelectorAll(".mstrPromptEditor, [class*=PromptEditor]")).some((n) => (n as HTMLElement).offsetParent !== null));
const PROMPT_EXIT = /(cancel|close)/i;
const safeClicks = clicks.filter((a: any) => !(a && a.Click && (BLOCK.test(label(a.Click.fingerprint)) || (promptOpen.current && PROMPT_EXIT.test(label(a.Click.fingerprint))))));

// Login happens before Bombadil attaches (cdp-login.mjs). Losing the session is a run problem, not a product finding.
export const INV_SESSION_kept = always(() => !onLoginPage.current);
// Busy: a progress toast or spinner is visible. Never act while Library is busy.
const busy = extract((s) => {
  const visible = (sel: string) => Array.from(s.document.querySelectorAll(sel)).filter((n) => (n as HTMLElement).offsetParent !== null);
  const spinning = visible(SPINNING).length > 0;
  const toast = visible(".ant-message, .ant-notification, [role=status], [role=alert], [class*=toast i]")
    .some((n) => /(loading|canceling|cancelling|processing|executing|please wait)/i.test((n as HTMLElement).innerText || ""));
  return spinning || toast;
});
export const INV_BUSY_clears = always(now(() => busy.current).implies(eventually(() => !busy.current).within(90, "seconds")));
export const explore = weighted([
  [100, safeClicks],
  [40, inputs],
  [30, scroll],
  [60, waitOnce],
]).when(() => !onLoginPage.current && !busy.current);
export const waitWhileBusy = actions(() => (busy.current ? ["Wait"] : []));
