(() => {
  'use strict';

  const buttons = Array.from(document.querySelectorAll('.letter-play[data-audio]'));
  if (!buttons.length) return;

  const audio = new Audio();
  audio.preload = 'metadata';
  let active = null;

  const labels = {
    idle: name => 'Прослушать: ' + name,
    loading: name => 'Загрузка: ' + name,
    playing: name => 'Пауза: ' + name,
    paused: name => 'Продолжить: ' + name
  };

  function setState(btn, state) {
    btn.dataset.state = state;
    const text = labels[state](btn.dataset.name);
    btn.setAttribute('aria-label', text);
    btn.title = text;
  }

  async function toggle(btn) {
    if (active === btn) {
      if (btn.dataset.state === 'loading') return;
      if (!audio.paused) {
        audio.pause();
        setState(btn, audio.ended ? 'idle' : 'paused');
        return;
      }
      if (audio.ended) audio.currentTime = 0;
      setState(btn, 'loading');
      try {
        await audio.play();
        if (active === btn) setState(btn, 'playing');
      } catch (error) {
        if (active === btn) setState(btn, 'idle');
      }
      return;
    }

    if (active) setState(active, 'idle');
    audio.pause();
    active = btn;
    audio.src = btn.dataset.audio;
    setState(btn, 'loading');

    try {
      await audio.play();
      if (active === btn) setState(btn, 'playing');
    } catch (error) {
      if (active === btn) {
        setState(btn, 'idle');
        console.warn('Не удалось воспроизвести: ' + btn.dataset.audio, error);
      }
    }
  }

  for (const btn of buttons) {
    btn.addEventListener('click', () => toggle(btn));
  }

  audio.addEventListener('ended', () => {
    if (active) setState(active, 'idle');
  });

  audio.addEventListener('error', () => {
    if (active) {
      setState(active, 'idle');
      console.warn('Не удалось загрузить: ' + active.dataset.audio);
    }
  });

  window.addEventListener('pagehide', () => audio.pause());
})();
