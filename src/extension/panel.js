(() => {
  const panel = document.createElement('section');
  panel.className = 'vk-ai-panel';
  panel.innerHTML = `
    <header class="vk-ai-header"><button class="vk-ai-toggle" type="button" aria-expanded="true" aria-label="Свернуть помощника" title="Свернуть помощника"><span aria-hidden="true"></span></button><div class="vk-ai-title-row"><h2><span aria-hidden="true">✦</span> Помощник ответа</h2><details class="vk-ai-about"><summary aria-label="О помощнике">ⓘ</summary><p class="vk-ai-about-status" role="status" aria-live="polite"></p></details></div><p>Опишите ответ, настройте стиль и перенесите текст в поле «Сообщение». <a class="vk-ai-author-link" href="https://reva-studio.online/" target="_blank" rel="noopener noreferrer">Сайт автора ↗</a></p></header>
    <div class="vk-ai-history" aria-live="polite"><div><div class="vk-ai-context-heading"><span aria-hidden="true">◷</span> Контекст <span class="vk-ai-count"></span></div><span class="vk-ai-context-date"></span></div><span class="vk-ai-help" tabindex="0" aria-label="Подсказка о контексте">?<span role="tooltip">Листайте ленту сообщений, чтобы подгрузить больше сообщений в контекст</span></span></div>
    <label><div class="vk-ai-flex-between">Что хотите ответить?<span class="vk-ai-help" tabindex="0" aria-label="Подсказка о контексте">?<span role="tooltip">Помощник составит ответ с учётом переписки.</span></span></div>
      <textarea rows="3" placeholder="Например, хочу поблагодарить за помощь"></textarea>
    </label>
    <details class="vk-ai-settings">
      <summary>Настройки ответа</summary>
      <div class="vk-ai-settings-body">
    <label>Тон<input type="range" min="0" max="100" value="50" name="tone"><span class="vk-ai-range"><span>сухой</span><span>дружелюбный</span></span></label>
    <label>Краткость<input type="range" min="0" max="100" value="50" name="brevity"><span class="vk-ai-range"><span>подробнее</span><span>короче</span></span></label>
    <label>Юмор<input type="range" min="0" max="100" value="0" name="humor"><span class="vk-ai-range"><span></span><span>смешнее</span></span></label>
      </div>
    </details>
    <button type="button">Подготовить черновик</button>
    <p class="vk-ai-generation-status" role="status" aria-live="polite"></p>
  `;

  const platform =
    navigator.userAgentData?.platform || navigator.platform || '';
  panel.classList.toggle('vk-ai-panel--mac', /mac/i.test(platform));
  const toggle = panel.querySelector('.vk-ai-toggle');
  function collapsePanel() {
    const collapsed = panel.classList.toggle('vk-ai-panel--collapsed');
    if (collapsed && about.open) about.open = false;
    toggle.setAttribute('aria-expanded', String(!collapsed));
    const label = collapsed ? 'Развернуть помощника' : 'Свернуть помощника';
    toggle.setAttribute('aria-label', label);
    toggle.title = label;
  }
  toggle.addEventListener('click', collapsePanel);
  panel.querySelector('.vk-ai-header').addEventListener('click', (event) => {
    if (event.target.closest('a, button, summary, .vk-ai-about')) return;
    collapsePanel();
  });

  const about = panel.querySelector('.vk-ai-about');
  const aboutStatus = panel.querySelector('.vk-ai-about-status');
  let versionRequest = 0;
  about.addEventListener('toggle', () => {
    if (!about.open) return;
    const requestId = ++versionRequest;
    const extensionVersion = chrome.runtime.getManifest().version;
    aboutStatus.textContent = `Версия расширения: ${extensionVersion}\nСервер · проверяется…`;
    chrome.runtime
      .sendMessage({ type: 'get-version' })
      .then((result) => {
        if (requestId !== versionRequest) return;
        const serverVersion = result?.serverVersion;
        aboutStatus.textContent = serverVersion
          ? `Версия расширения: ${extensionVersion}\nСервер · ${serverVersion}`
          : `Версия расширения: ${extensionVersion}\nСервер · не удалось получить версию`;
      })
      .catch(() => {
        if (requestId !== versionRequest) return;
        aboutStatus.textContent = `Версия расширения: ${extensionVersion}\nСервер · не удалось получить версию`;
      });
  });

  const intention = panel.querySelector('textarea');
  const button = panel.querySelector('button:not(.vk-ai-toggle)');
  const status = panel.querySelector('.vk-ai-generation-status');
  const sliders = [...panel.querySelectorAll('input')];
  const liveVk = location.hostname === 'vk.ru';
  const drafts = new Map();
  if (liveVk) intention.maxLength = 2000;
  const locked = new WeakSet();
  let activePeer;
  let consent = false;

  function currentPeer() {
    return location.pathname.match(/^\/im\/convo\/(\d+)\/?$/)?.[1];
  }

  let historyCache = {};
  const historyNotice = panel.querySelector('.vk-ai-context-date');
  const historyCount = panel.querySelector('.vk-ai-count');
  chrome.storage.local.get('historyCache').then((settings) => {
    historyCache = settings.historyCache ?? {};
    render();
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.historyCache) {
      historyCache = changes.historyCache.newValue ?? {};
      render();
    }
  });

  function render() {
    const peer = currentPeer();
    const messages = Object.values(historyCache[peer] ?? {});
    const earliest = messages.reduce(
      (date, item) => Math.min(date, item.date),
      Infinity,
    );
    const historyText = Number.isFinite(earliest)
      ? `с ${new Date(earliest * 1000).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}`
      : 'История ещё не загружена';
    if (historyCount.textContent !== `${messages.length} сообщ.`)
      historyCount.textContent = `${messages.length} сообщ.`;
    if (historyNotice.textContent !== historyText)
      historyNotice.textContent = historyText;
    if (liveVk) {
      if (!peer) {
        panel.remove();
        return;
      }
      panel.classList.add('vk-ai-panel--live');
      const state = drafts.get(peer);
      if (peer !== activePeer) {
        activePeer = peer;
        intention.value = state?.intention ?? '';
      }
      const waiting = state?.phase === 'waiting';
      intention.disabled = waiting;
      button.disabled = waiting || !intention.value.trim();
      const composer = document.querySelector(
        'span[data-testid="vkme_composer_input"]',
      );
      if (state?.phase === 'ready' && composer && !composer.innerText.trim()) {
        // Consume the draft before dispatching input, which calls render again.
        drafts.set(peer, { ...state, phase: 'inserted' });
        composer.innerText = state.reply;
        composer.dispatchEvent(new Event('input', { bubbles: true }));
        // VK also clears typing artifacts in its keyboard handlers.
        for (const type of ['keydown', 'keypress', 'keyup']) {
          composer.dispatchEvent(
            new KeyboardEvent(type, {
              key: ' ',
              code: 'Space',
              keyCode: 32,
              charCode: type === 'keypress' ? 32 : 0,
              which: 32,
              bubbles: true,
              cancelable: true,
              composed: true,
            }),
          );
        }
      }
      const message = waiting
        ? 'Подготовка ответа'
        : state?.phase === 'ready' && !composer
          ? 'Ожидание поля сообщения VK.'
          : state?.phase === 'ready' && drafts.get(peer)?.phase !== 'inserted'
            ? 'Ответ готов. Очистите поле сообщения, чтобы вставить его.'
            : drafts.get(peer)?.phase === 'inserted'
              ? 'Ответ вставлен в поле сообщения.'
              : (state?.error ?? '');
      if (status.textContent !== message) status.textContent = message;
      if (!panel.isConnected) document.body.append(panel);
      return;
    }
    const composer = document.querySelector('[data-vk-composer]');
    const slot = document.querySelector('[data-vk-assistant-slot]');
    if (!peer || !composer || !slot) {
      panel.remove();
      return;
    }
    const state = drafts.get(peer);
    if (peer !== activePeer) {
      activePeer = peer;
      intention.value = state?.intention ?? '';
    }
    if (panel.parentElement !== slot) slot.append(panel);

    const waiting = state?.phase === 'waiting';
    if (waiting && !composer.readOnly) {
      composer.readOnly = true;
      locked.add(composer);
    } else if (!waiting && locked.has(composer)) {
      composer.readOnly = false;
      locked.delete(composer);
    }

    if (state?.phase === 'ready' && !composer.value.trim()) {
      drafts.delete(peer);
      intention.value = '';
      composer.value = state.reply;
      composer.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }

    const occupied = Boolean(composer.value.trim());
    intention.disabled = occupied || waiting;
    button.disabled = intention.disabled || !intention.value.trim();
    const notice =
      state?.phase === 'ready'
        ? 'Ответ готов. Очистите поле ответа, чтобы вставить его.'
        : occupied
          ? 'В поле ответа уже есть текст'
          : '';
    panel.title = notice;
    const message =
      notice || (waiting ? 'Подготовка ответа' : (state?.error ?? ''));
    if (status.textContent !== message) status.textContent = message;
  }

  function saveInput() {
    if (activePeer) drafts.set(activePeer, { intention: intention.value });
    render();
  }

  intention.addEventListener('input', saveInput);
  chrome.storage.local.get(['sliders', 'consent']).then((settings) => {
    consent = settings.consent === true;
    for (const slider of sliders) {
      if (settings.sliders?.[slider.name] !== undefined)
        slider.value = settings.sliders[slider.name];
    }
  });

  function styleSettings() {
    return Object.fromEntries(
      sliders.map((slider) => [slider.name, Number(slider.value)]),
    );
  }

  for (const slider of sliders) {
    slider.addEventListener('change', () =>
      chrome.storage.local.set({ sliders: styleSettings() }),
    );
  }

  button.addEventListener('click', async () => {
    render();
    if (button.disabled) return;
    const peer = currentPeer();
    const request = buildGenerationRequest(
      historyCache,
      peer,
      intention.value.trim(),
      styleSettings(),
    );
    if (
      liveVk &&
      !(await chrome.storage.local
        .get('awsHistoryConsent')
        .then((settings) => settings.awsHistoryConsent))
    ) {
      if (
        !window.confirm(
          'Намерение и текст загруженных сообщений текущего диалога будут переданы в AWS и OpenRouter для подготовки черновика. Продолжить?',
        )
      )
        return;
      await chrome.storage.local.set({ awsHistoryConsent: true });
    }
    if (!liveVk && !consent) {
      consent = window.confirm(
        'В рабочей версии история диалога и вложения передаются в AWS, необходимые данные обрабатываются через OpenRouter, а данные генерации хранятся в AWS 90 дней. Этот стенд использует только обезличенную переписку. Продолжить?',
      );
      if (!consent) return;
      await chrome.storage.local.set({ consent });
    }
    if (
      currentPeer() !== peer ||
      document.querySelector('[data-vk-composer]')?.value.trim()
    )
      return;
    if (drafts.get(peer)?.phase === 'waiting') return;
    drafts.set(peer, { phase: 'waiting', intention: request.intention });
    render();
    try {
      const result = await chrome.runtime.sendMessage({
        type: 'generate',
        request,
      });
      if (!result?.reply)
        throw new Error(result?.error || 'Модель вернула пустой ответ.');
      drafts.set(peer, {
        phase: 'ready',
        reply: result.reply,
        intention: request.intention,
      });
    } catch (error) {
      drafts.set(peer, {
        phase: 'error',
        error: error.message,
        intention: request.intention,
      });
    }
    render();
  });

  document.addEventListener('input', render);
  new MutationObserver(render).observe(document.body, {
    childList: true,
    subtree: true,
  });
  setInterval(render, 300);
  render();
})();
