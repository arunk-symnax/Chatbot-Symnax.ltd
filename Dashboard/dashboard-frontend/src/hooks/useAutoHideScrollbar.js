import { useEffect } from 'react';

export function useAutoHideScrollbar(ref, isPageScrollbar = false) {
  useEffect(() => {
    const element = isPageScrollbar ? document.documentElement : ref?.current;
    const eventTarget = isPageScrollbar ? window : element;
    if (!element || !eventTarget) return undefined;

    if (!isPageScrollbar) element.dataset.autoHideScrollbar = '';
    let hideTimer;

    function revealScrollbar(event) {
      if (
        isPageScrollbar &&
        event.target instanceof Element &&
        event.target.closest('[data-auto-hide-scrollbar]')
      ) {
        return;
      }

      element.classList.add('is-scrolling');
      clearTimeout(hideTimer);
      hideTimer = setTimeout(() => element.classList.remove('is-scrolling'), 800);
    }

    eventTarget.addEventListener('scroll', revealScrollbar, { passive: true });
    eventTarget.addEventListener('wheel', revealScrollbar, { passive: true });
    eventTarget.addEventListener('touchmove', revealScrollbar, { passive: true });

    return () => {
      clearTimeout(hideTimer);
      element.classList.remove('is-scrolling');
      if (!isPageScrollbar) delete element.dataset.autoHideScrollbar;
      eventTarget.removeEventListener('scroll', revealScrollbar);
      eventTarget.removeEventListener('wheel', revealScrollbar);
      eventTarget.removeEventListener('touchmove', revealScrollbar);
    };
  }, [ref, isPageScrollbar]);
}
