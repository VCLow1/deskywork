// lib/gsap.js — Architecture GSAP centralisée (GSAP 3.15.1 ESM + useGSAP + matchMedia + helpers)
import { useEffect, useLayoutEffect, useRef } from 'react';
import { gsap } from '../vendor/gsap-esm/index.js';
import ScrollTrigger from '../vendor/gsap-esm/ScrollTrigger.js';
import SplitText from '../vendor/gsap-esm/SplitText.js';
import Flip from '../vendor/gsap-esm/Flip.js';
import ScrollToPlugin from '../vendor/gsap-esm/ScrollToPlugin.js';

if (typeof window !== 'undefined') {
  gsap.registerPlugin(ScrollTrigger, SplitText, Flip, ScrollToPlugin);
  gsap.config({ nullTargetWarn: false });
  ScrollTrigger.config({ ignoreMobileResize: true });
}

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

export function prefersReducedMotion() {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Hook useGSAP compatible avec l'API officielle @gsap/react.
 * Garantit un nettoyage strict via gsap.context(scope) à chaque changement de route ou dépendance.
 */
export function useGSAP(callback, configOrDeps = []) {
  const isConfigObject =
    configOrDeps && !Array.isArray(configOrDeps) && typeof configOrDeps === 'object';
  const scope = isConfigObject ? configOrDeps.scope : undefined;
  const dependencies = isConfigObject
    ? Array.isArray(configOrDeps.dependencies)
      ? configOrDeps.dependencies
      : []
    : Array.isArray(configOrDeps)
      ? configOrDeps
      : [];
  const revertOnUpdate = isConfigObject ? Boolean(configOrDeps.revertOnUpdate) : false;

  const contextRef = useRef(null);
  const mountedRef = useRef(false);

  useIsomorphicLayoutEffect(() => {
    if (typeof window === 'undefined') return undefined;

    const scopeTarget = scope && typeof scope === 'object' && 'current' in scope ? scope.current : scope;
    if (scope && typeof scope === 'object' && 'current' in scope && !scope.current) {
      return undefined;
    }

    if (revertOnUpdate && contextRef.current) {
      contextRef.current.revert();
      contextRef.current = null;
    }

    const ctx = gsap.context((self, safe) => {
      if (typeof callback === 'function') {
        return callback(self, safe || ((fn) => self.add(null, fn)));
      }
      return undefined;
    }, scopeTarget || undefined);

    contextRef.current = ctx;
    mountedRef.current = true;

    return () => {
      ctx.revert();
      contextRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, dependencies);

  return {
    context: contextRef.current,
    contextSafe: (fn) => (...args) => {
      if (contextRef.current && typeof contextRef.current.add === 'function') {
        let result;
        contextRef.current.add(() => {
          result = fn(...args);
        });
        return result;
      }
      return fn(...args);
    },
  };
}

/**
 * Crée un gsap.matchMedia() avec breakpoints standards DeskyWork + prefers-reduced-motion.
 */
export function setupMotionMatchMedia(scopeEl, registerFn) {
  if (typeof window === 'undefined') return null;
  const mm = gsap.matchMedia(scopeEl || undefined);
  mm.add(
    {
      isDesktop: '(min-width: 992px)',
      isTablet: '(min-width: 640px) and (max-width: 991px)',
      isMobile: '(max-width: 639px)',
      reduceMotion: '(prefers-reduced-motion: reduce)',
    },
    (context) => registerFn(context.conditions, context)
  );
  return mm;
}

/**
 * Défilement fluide via ScrollToPlugin (remplace window.scrollTo smooth pour cohérence 60fps).
 */
export function scrollToSection(target, { offsetY = 85, duration = 0.8, ease = 'power3.out' } = {}) {
  if (typeof window === 'undefined') return;
  const isTop = target === 0 || target === '#top' || target === 'top';
  if (prefersReducedMotion()) {
    if (isTop) {
      window.scrollTo(0, 0);
    } else {
      const el = typeof target === 'string' ? document.querySelector(target) : target;
      if (el) {
        const y = el.getBoundingClientRect().top + window.pageYOffset - offsetY;
        window.scrollTo(0, Math.max(0, y));
      }
    }
    return;
  }

  gsap.to(window, {
    duration,
    ease,
    scrollTo: isTop
      ? { y: 0, autoKill: true }
      : { y: target, offsetY, autoKill: true },
    overwrite: 'auto',
  });
}

let refreshTimer = null;
/**
 * Rafraîchit ScrollTrigger après un changement de layout (FR/EN, Dark/Light, onglets ou fetch asynchrone).
 */
export function refreshScrollTriggerDebounced(delayMs = 100) {
  if (typeof window === 'undefined') return;
  if (refreshTimer) window.clearTimeout(refreshTimer);
  refreshTimer = window.setTimeout(() => {
    refreshTimer = null;
    requestAnimationFrame(() => {
      ScrollTrigger.refresh();
    });
  }, delayMs);
}

/**
 * Attache un effet magnétique fluide basé sur gsap.quickTo + rebond elastic.out(1, 0.4) aux gros CTAs.
 */
export function attachMagneticEffect(selectorOrElements, scopeEl, { strength = 0.28, scale = 1.04 } = {}) {
  if (typeof window === 'undefined' || prefersReducedMotion()) return () => {};
  const isTouch = window.matchMedia?.('(pointer: coarse)').matches;
  const els = gsap.utils.toArray(selectorOrElements, scopeEl);
  const cleanups = [];

  els.forEach((el) => {
    if (!el) return;
    const xTo = gsap.quickTo(el, 'x', { duration: 0.35, ease: 'power3.out' });
    const yTo = gsap.quickTo(el, 'y', { duration: 0.35, ease: 'power3.out' });

    const onEnter = () => {
      gsap.to(el, { scale, duration: 0.28, ease: 'power3.out', overwrite: 'auto' });
    };
    const onMove = (e) => {
      if (isTouch) return;
      const rect = el.getBoundingClientRect();
      const relX = e.clientX - (rect.left + rect.width / 2);
      const relY = e.clientY - (rect.top + rect.height / 2);
      xTo(Math.max(-14, Math.min(14, relX * strength)));
      yTo(Math.max(-10, Math.min(10, relY * strength)));
    };
    const onLeave = () => {
      gsap.to(el, {
        x: 0,
        y: 0,
        scale: 1,
        duration: 0.75,
        ease: 'elastic.out(1, 0.4)',
        clearProps: 'transform',
        overwrite: 'auto',
      });
    };

    el.addEventListener('mouseenter', onEnter);
    el.addEventListener('mousemove', onMove);
    el.addEventListener('mouseleave', onLeave);
    cleanups.push(() => {
      el.removeEventListener('mouseenter', onEnter);
      el.removeEventListener('mousemove', onMove);
      el.removeEventListener('mouseleave', onLeave);
    });
  });

  return () => cleanups.forEach((fn) => fn());
}

/**
 * Attache un Tilt 3D (rotateX/rotateY) + Spotlight curseur GPU (gsap.quickTo) sur des cartes.
 */
export function attach3DTiltSpotlight(selectorOrElements, scopeEl, { maxTilt = 6, liftY = -8 } = {}) {
  if (typeof window === 'undefined' || prefersReducedMotion()) return () => {};
  if (window.matchMedia?.('(pointer: coarse)').matches) return () => {};
  const els = gsap.utils.toArray(selectorOrElements, scopeEl);
  const cleanups = [];

  els.forEach((el) => {
    if (!el) return;
    const spot = el.querySelector('.gsap-spotlight-glow');
    const rxTo = gsap.quickTo(el, 'rotateX', { duration: 0.28, ease: 'power2.out' });
    const ryTo = gsap.quickTo(el, 'rotateY', { duration: 0.28, ease: 'power2.out' });
    const sxTo = spot ? gsap.quickTo(spot, 'x', { duration: 0.22, ease: 'power2.out' }) : null;
    const syTo = spot ? gsap.quickTo(spot, 'y', { duration: 0.22, ease: 'power2.out' }) : null;

    const onEnter = () => {
      gsap.to(el, { y: liftY, transformPerspective: 950, duration: 0.3, ease: 'power3.out', overwrite: 'auto' });
      if (spot) gsap.to(spot, { opacity: 1, duration: 0.25, overwrite: 'auto' });
    };
    const onMove = (e) => {
      const rect = el.getBoundingClientRect();
      const px = (e.clientX - rect.left) / rect.width;
      const py = (e.clientY - rect.top) / rect.height;
      ryTo((px - 0.5) * maxTilt * 2);
      rxTo((0.5 - py) * maxTilt * 2);
      if (sxTo && syTo) {
        sxTo(e.clientX - rect.left);
        syTo(e.clientY - rect.top);
      }
    };
    const onLeave = () => {
      gsap.to(el, {
        rotateX: 0,
        rotateY: 0,
        y: 0,
        duration: 0.65,
        ease: 'elastic.out(1, 0.5)',
        clearProps: 'transform',
        overwrite: 'auto',
      });
      if (spot) gsap.to(spot, { opacity: 0, duration: 0.3, overwrite: 'auto' });
    };

    el.addEventListener('mouseenter', onEnter);
    el.addEventListener('mousemove', onMove);
    el.addEventListener('mouseleave', onLeave);
    cleanups.push(() => {
      el.removeEventListener('mouseenter', onEnter);
      el.removeEventListener('mousemove', onMove);
      el.removeEventListener('mouseleave', onLeave);
    });
  });

  return () => cleanups.forEach((fn) => fn());
}

export { gsap, ScrollTrigger, SplitText, Flip, ScrollToPlugin };
