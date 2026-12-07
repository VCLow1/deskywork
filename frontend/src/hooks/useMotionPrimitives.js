// hooks/useMotionPrimitives.js — Primitives GSAP légères pour Dashboard, Modales, Plans 2D et Listes
import { useCallback, useRef } from 'react';
import { gsap, Flip, useGSAP, prefersReducedMotion } from '../lib/gsap';

/**
 * Animation fluide d'ouverture pour modale (overlay fade + panneau scale 0.96 -> 1 + opacity).
 * Protège contre le FOUC en restaurant clearProps: 'transform,opacity'.
 */
export function useModalMotion(isOpen, overlayRef, panelRef, { duration = 0.26 } = {}) {
  useGSAP(
    () => {
      if (!isOpen || prefersReducedMotion()) return;
      if (overlayRef?.current) {
        gsap.fromTo(
          overlayRef.current,
          { opacity: 0 },
          { opacity: 1, duration: duration * 0.85, ease: 'power2.out', clearProps: 'opacity' }
        );
      }
      if (panelRef?.current) {
        gsap.fromTo(
          panelRef.current,
          { opacity: 0, scale: 0.96, y: 10 },
          {
            opacity: 1,
            scale: 1,
            y: 0,
            duration,
            ease: 'power3.out',
            clearProps: 'transform,opacity',
          }
        );
      }
    },
    { dependencies: [isOpen] }
  );
}

/**
 * Slide GPU fluide pour tiroir latéral / dropdown (x ou y).
 */
export function useDrawerMotion(isOpen, drawerRef, { x = -24, y = 0, duration = 0.28 } = {}) {
  useGSAP(
    () => {
      if (!isOpen || !drawerRef?.current || prefersReducedMotion()) return;
      gsap.fromTo(
        drawerRef.current,
        { opacity: 0, x, y },
        { opacity: 1, x: 0, y: 0, duration, ease: 'power3.out', clearProps: 'transform,opacity' }
      );
    },
    { dependencies: [isOpen] }
  );
}

/**
 * Apparition en cascade rapide (0.25s - 0.42s, stagger 0.045s) sur KPIs, cartes, onglets ou lignes de tableau.
 */
export function useStaggerReveal(scopeRef, selector, dependencies = [], options = {}) {
  const {
    duration = 0.38,
    stagger = 0.055,
    y = 16,
    x = 0,
    scale = 0.985,
    enabled = true,
  } = options;

  useGSAP(
    () => {
      if (!enabled || !scopeRef?.current || prefersReducedMotion()) return;
      const targets = gsap.utils.toArray(selector, scopeRef.current);
      if (!targets.length) return;
      gsap.fromTo(
        targets,
        { opacity: 0, y, x, scale },
        {
          opacity: 1,
          y: 0,
          x: 0,
          scale: 1,
          duration,
          stagger,
          ease: 'power3.out',
          clearProps: 'transform,opacity',
          overwrite: 'auto',
        }
      );
    },
    { scope: scopeRef, dependencies: [enabled, ...dependencies] }
  );
}

/**
 * Capture et joue un état GSAP Flip lors de changements de filtres / onglets / réordonnancements.
 */
export function useFlipMotion(containerRef, selector = '[data-flip-item]', dependencies = [], options = {}) {
  const flipStateRef = useRef(null);
  const { duration = 0.38, stagger = 0.025, ease = 'power3.out' } = options;

  const captureFlip = useCallback(() => {
    if (typeof window === 'undefined' || !containerRef?.current || prefersReducedMotion()) {
      flipStateRef.current = null;
      return;
    }
    const targets = gsap.utils.toArray(selector, containerRef.current);
    flipStateRef.current = targets.length ? Flip.getState(targets) : null;
  }, [containerRef, selector]);

  useGSAP(
    () => {
      const state = flipStateRef.current;
      if (!state || prefersReducedMotion() || !containerRef?.current) return;
      flipStateRef.current = null;
      Flip.from(state, {
        duration,
        stagger,
        ease,
        absolute: false,
        scale: false,
        nested: true,
        clearProps: 'transform,opacity',
        onEnter: (elements) =>
          gsap.fromTo(
            elements,
            { opacity: 0, y: 10, scale: 0.97 },
            { opacity: 1, y: 0, scale: 1, duration: 0.3, ease: 'power3.out', clearProps: 'transform,opacity' }
          ),
        onLeave: (elements) =>
          gsap.to(elements, { opacity: 0, scale: 0.96, duration: 0.16 }),
      });
    },
    { scope: containerRef, dependencies }
  );

  return captureFlip;
}
