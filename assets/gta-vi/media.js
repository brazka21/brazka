'use strict';

(() => {
  const section = document.getElementById('gta-media');
  if (!section) return;

  const video = section.querySelector('video');
  const toggle = section.querySelector('.gta-loop-toggle');
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let visible = false;
  let pausedByUser = motion.matches;

  function updatePlayback() {
    if (!visible || pausedByUser || document.hidden) {
      video.pause();
      return;
    }
    if (!video.hasAttribute('src')) video.src = video.dataset.videoSrc;
    video.play().catch(() => {});
  }

  toggle.hidden = false;
  toggle.addEventListener('click', () => {
    pausedByUser = !video.paused;
    updatePlayback();
  });
  const syncToggle = () => {
    toggle.textContent = video.paused ? 'Включить анимацию' : 'Пауза';
  };
  syncToggle();
  video.addEventListener('play', syncToggle);
  video.addEventListener('pause', syncToggle);
  document.addEventListener('visibilitychange', updatePlayback);
  motion.addEventListener('change', event => {
    pausedByUser = event.matches;
    updatePlayback();
  });
  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    updatePlayback();
  }, { threshold: .35 });
  observer.observe(video);

  const dialog = section.querySelector('.gta-lightbox');
  if (typeof dialog.showModal !== 'function') return;
  const fullImage = dialog.querySelector('img');
  const caption = dialog.querySelector('figcaption');
  for (const link of section.querySelectorAll('.gta-gallery figure a')) {
    link.addEventListener('click', event => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0) return;
      event.preventDefault();
      fullImage.src = link.href;
      fullImage.alt = link.querySelector('img').alt;
      caption.textContent = link.nextElementSibling.textContent;
      dialog.showModal();
    });
  }
})();
