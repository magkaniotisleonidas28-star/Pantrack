'use client';

import { useEffect } from 'react';

export default function FormViewport() {
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const style = document.documentElement.style;
    const clear = () => {
      style.removeProperty('--form-viewport-height');
      style.removeProperty('--form-viewport-bottom');
    };
    const update = () => {
      if (viewport.scale !== 1) {
        clear();
        return;
      }
      // Mobile browsers can shrink just the visual viewport when the keyboard opens.
      const bottom = Math.max(0, window.innerHeight - viewport.offsetTop - viewport.height);
      style.setProperty('--form-viewport-height', `${viewport.height}px`);
      style.setProperty('--form-viewport-bottom', `${bottom}px`);
    };
    update();
    viewport.addEventListener('resize', update);
    viewport.addEventListener('scroll', update);
    window.addEventListener('resize', update);
    return () => {
      viewport.removeEventListener('resize', update);
      viewport.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
      clear();
    };
  }, []);

  return null;
}
