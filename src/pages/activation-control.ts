import { ACTIVATION_KEY, DURATIONS, evaluateActivation, readActivation, saveActivation, type Activation } from '../shared/activation';

class ActivationControl extends HTMLElement {
  private timer?: number;
  private revision = 0;

  connectedCallback(): void {
    this.innerHTML = `
      <div class="title-row">
        <h2>Global rule enforcement</h2>
        <span class="badge" role="status">Loading</span>
      </div>
      <p class="muted"></p>
      <fieldset disabled>
        <select aria-label="Duration">
          <option value="">Indefinitely</option>
          ${DURATIONS.map(m => `<option value="${m}">${m} min</option>`).join('')}
        </select>
        <button type="button" class="primary" value="enable">Enable</button>
        <button type="button" class="secondary" value="disable">Disable</button>
      </fieldset>
      <p role="alert" class="status status--error" hidden></p>
    `;
    this.querySelectorAll('button').forEach(button => {
      button.onclick = () => void this.save(button.value === 'enable');
    });
    chrome.storage.onChanged.addListener(this.onChange);
    void this.refresh();
  }

  disconnectedCallback(): void {
    this.revision++;
    window.clearTimeout(this.timer);
    chrome.storage.onChanged.removeListener(this.onChange);
  }

  private onChange = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    if (area === 'local' && ACTIVATION_KEY in changes) void this.refresh();
  };

  private async save(enabled: boolean): Promise<void> {
    const controls = this.querySelector('fieldset')!;
    const error = this.querySelector<HTMLElement>('[role=alert]')!;
    controls.disabled = true;
    error.hidden = true;
    try {
      const duration = this.querySelector('select')!.value;
      const revision = ++this.revision;
      const activation = await saveActivation(enabled, duration ? Number(duration) : null);
      if (revision === this.revision) this.display(activation);
    } catch {
      error.textContent = 'Could not save blocking settings. Try again.';
      error.hidden = false;
    } finally {
      controls.disabled = false;
    }
  }

  private async refresh(): Promise<void> {
    const revision = ++this.revision;
    try {
      const activation = await readActivation();
      if (revision !== this.revision) return;
      this.display(activation);
    } catch (error) {
      if (revision !== this.revision) return;
      console.error('Could not read global rule settings.', error);
      window.clearTimeout(this.timer);
      this.querySelector('.badge')!.textContent = 'Unknown';
      this.querySelector('p')!.textContent = 'Could not read the current setting. Choose Enable or Disable to set it.';
    } finally {
      if (revision === this.revision) this.querySelector('fieldset')!.disabled = false;
    }
  }

  private display(state: Activation): void {
    window.clearTimeout(this.timer);
    const now = Date.now();
    const { enabled, expiresAt } = evaluateActivation(state, now);
    const badge = this.querySelector('.badge')!;
    badge.textContent = enabled ? 'Enabled' : 'Disabled';
    badge.classList.toggle('badge--warning', !enabled);
    const info = this.querySelector('p')!;
    if (expiresAt === null) {
      info.textContent = 'Indefinitely on this device · Rule settings stay unchanged.';
      return;
    }
    const seconds = Math.ceil((expiresAt - now) / 1000);
    const time = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
    info.textContent = `${time} remaining · Then ${enabled ? 'disabled' : 'enabled'}`;
    this.timer = window.setTimeout(() => this.display(state), (expiresAt - now) % 1000 || 1000);
  }
}

customElements.define('activation-control', ActivationControl);
