import '../styles/surfaces.css';
import {
  RUNTIME_MESSAGE,
  type RuntimeMessage,
  type RuntimeResponse,
} from '../shared/messages';
import { formatTargetUrl, readTargetUrl } from '../shared/interstitial';

type InterstitialMode = 'blocked' | 'confirm';

type InterstitialCopy = {
  badge: string;
  title: string;
  description: string;
  helper: string;
  secondaryAction: string;
};

const COPY: Record<InterstitialMode, InterstitialCopy> = {
  blocked: {
    badge: 'Hard block',
    title: 'Turn back before it starts',
    description:
      'blockr stopped this visit before the site could load. If you want a different behavior, change the rule from settings.',
    helper: 'Go back keeps the rule intact. Manage rules opens the options page in a new tab.',
    secondaryAction: 'Manage rules',
  },
  confirm: {
    badge: 'Confirm visit',
    title: 'Decide before you enter',
    description:
      'This site is set to ask first. Proceed only if you are choosing the visit on purpose.',
    helper: 'Go back is the default path. If you proceed, blockr will ask again next time.',
    secondaryAction: 'Proceed anyway',
  },
};

export function mountInterstitial(mode: InterstitialMode): void {
  const app = document.querySelector<HTMLDivElement>('#app');
  if (!app) {
    throw new Error('Missing interstitial app root.');
  }

  const targetUrl = readTargetUrl(window.location.search);
  const copy = COPY[mode];
  const targetLabel = targetUrl ? formatTargetUrl(targetUrl) : 'Target URL unavailable';
  const targetHostname = targetUrl ? formatHostname(targetUrl) : 'Unknown site';

  app.innerHTML = `
    <section class="surface surface--interstitial">
      <section class="card interstitial-card stack">
        <div class="stack stack--compact">
          <span class="badge">${copy.badge}</span>
          <h1>${copy.title}</h1>
          <p class="muted">${copy.description}</p>
        </div>

        <section class="target-card" aria-label="Target site">
          <span class="target-card__eyebrow">Site</span>
          <strong class="target-card__title">${escapeHtml(targetHostname)}</strong>
          <p class="target-card__detail">${escapeHtml(targetLabel)}</p>
        </section>

        <p class="caption">${copy.helper}</p>

        <p id="interstitial-status" class="status" hidden aria-live="polite"></p>

        <div class="actions actions--stack-on-small">
          <button class="primary" id="go-back-action" type="button">Go back</button>
          <button class="secondary" id="secondary-action" type="button" ${
            mode === 'confirm' && !targetUrl ? 'disabled' : ''
          }>
            ${copy.secondaryAction}
          </button>
        </div>
      </section>
    </section>
  `;

  const goBackButton = document.querySelector<HTMLButtonElement>('#go-back-action');
  const secondaryButton = document.querySelector<HTMLButtonElement>('#secondary-action');
  const status = document.querySelector<HTMLParagraphElement>('#interstitial-status');

  goBackButton?.focus();

  goBackButton?.addEventListener('click', () => {
    void runAction({ type: RUNTIME_MESSAGE.goBack }, 'Going back…');
  });

  secondaryButton?.addEventListener('click', () => {
    if (mode === 'confirm') {
      if (!targetUrl) {
        setStatus('error', 'The original destination is missing, so blockr cannot continue this visit.', status);
        return;
      }

      void runAction({ type: RUNTIME_MESSAGE.proceed, targetUrl }, 'Opening site…');
      return;
    }

    void runAction({ type: RUNTIME_MESSAGE.openOptions }, 'Opening settings…');
  });

  window.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') {
      return;
    }

    event.preventDefault();
    void runAction({ type: RUNTIME_MESSAGE.goBack }, 'Going back…');
  });

  async function runAction(message: RuntimeMessage, pendingLabel: string): Promise<void> {
    if (goBackButton) {
      goBackButton.disabled = true;
    }
    if (secondaryButton) {
      secondaryButton.disabled = true;
    }

    setStatus('pending', pendingLabel, status);

    try {
      const response = (await chrome.runtime.sendMessage(message)) as RuntimeResponse;
      if (!response?.ok) {
        throw new Error(response?.error ?? 'Runtime message failed.');
      }
    } catch {
      if (goBackButton) {
        goBackButton.disabled = false;
      }
      if (secondaryButton) {
        secondaryButton.disabled = mode === 'confirm' && !targetUrl;
      }
      setStatus('error', 'blockr could not finish that action. Try again from the same page.', status);
    }
  }
}

function setStatus(
  tone: 'pending' | 'error',
  message: string,
  element: HTMLParagraphElement | null,
): void {
  if (!element) {
    return;
  }

  element.hidden = false;
  element.className = `status status--${tone}`;
  element.textContent = message;
}

function formatHostname(targetUrl: string): string {
  try {
    return new URL(targetUrl).hostname.replace(/^www\./u, '');
  } catch {
    return targetUrl;
  }
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}
