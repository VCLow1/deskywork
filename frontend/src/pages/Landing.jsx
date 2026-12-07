
import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { guestApi } from '../services/api';
import { API_URL } from '../services/api';
import Navbar from '../components/layout/Navbar';
import BrandLogo from '../components/layout/BrandLogo';
import { useTheme } from '../context/ThemeContext';
import { useLanguage } from '../context/LanguageContext';
import { SAAS_PACKS } from '../constants/saasPacks';
import { PLANS } from '../config/plans';
import Money from '../components/common/Money';
import PackDetailPanel from '../components/packs/PackDetailPanel';
import { formatDT, formatDateTunis, formatTimeTunis, formatPrice, getTodayTunisYmd } from '../utils/format';
import { getDisplayedSpaceRate } from '../utils/pricingMath';
import {
  gsap,
  ScrollTrigger,
  SplitText,
  useGSAP,
  setupMotionMatchMedia,
  scrollToSection,
  refreshScrollTriggerDebounced,
  attachMagneticEffect,
  attach3DTiltSpotlight,
  prefersReducedMotion,
} from '../lib/gsap';
import { useModalMotion, useFlipMotion } from '../hooks/useMotionPrimitives';
import { PARTNER_THIRTY_THREE_BASE64, PARTNER_NERO_BASE64 } from '../assets/partners/partnerLogos';
const partnerThirtyThree = PARTNER_THIRTY_THREE_BASE64;
const partnerNero = PARTNER_NERO_BASE64;

/* ─── Charte DeskyWork dynamique ─── */
function getThemeColors(dark) {
  return {
    navy: dark ? '#fbffff' : '#100f0d',
    navyMid: dark ? '#282623' : '#1c1b18',
    cobalt: '#f95d00',
    cobaltLight: dark ? 'rgba(249,93,0,0.18)' : '#ffedd8',
    cobaltDim: '#ffb599',
    onNavy: dark ? '#cfcac3' : '#798bac',
    white: dark ? '#1b1a18' : '#ffffff',
    cardBg: dark ? '#1b1a18' : '#ffffff',
    bg: dark ? '#100f0d' : '#fbf9fb',
    bgLow: dark ? '#151412' : '#f5f3f6',
    text: dark ? '#fbffff' : '#1b1b1e',
    muted: dark ? '#a3a09b' : '#44474d',
    outline: dark ? 'rgba(255,255,255,0.1)' : '#cfcac3',
    success: '#2fbe8f',
  };
}

/* ─── KPI Counter (GSAP ScrollTrigger) ─── */
function KpiCounter({ value, suffix, label, dark }) {
  const wrapRef = useRef(null);
  const numRef = useRef(null);
  const EC = getThemeColors(dark);

  useGSAP(
    () => {
      if (!wrapRef.current || !numRef.current) return;
      if (prefersReducedMotion()) {
        numRef.current.textContent = String(value);
        return;
      }
      const counter = { val: 0 };
      numRef.current.textContent = '0';
      const tl = gsap.timeline({
        scrollTrigger: {
          trigger: wrapRef.current,
          start: 'top 86%',
          once: true,
        },
      });
      tl.fromTo(
        wrapRef.current,
        { y: 24, opacity: 0, scale: 0.86 },
        { y: 0, opacity: 1, scale: 1, duration: 0.55, ease: 'back.out(1.6)', clearProps: 'transform,opacity' }
      ).to(
        counter,
        {
          val: Number(value) || 0,
          duration: 1.7,
          ease: 'expo.out',
          snap: { val: 1 },
          onUpdate: () => {
            if (numRef.current) {
              numRef.current.textContent = String(Math.round(counter.val));
            }
          },
          onComplete: () => {
            gsap.fromTo(
              wrapRef.current,
              { scale: 1.06 },
              { scale: 1, duration: 0.35, ease: 'back.out(2)', clearProps: 'transform' }
            );
          },
        },
        0.05
      );
    },
    { scope: wrapRef, dependencies: [value] }
  );

  return (
    <div ref={wrapRef} className="text-center px-2 gsap-kpi-item">
      <div style={{ fontSize: 'clamp(2rem,4vw,2.8rem)', fontWeight: 800, color: dark ? '#ffb599' : '#dae2ff', fontFamily: 'Sora,sans-serif', lineHeight: 1 }}>
        <span ref={numRef}>{value}</span>{suffix}
      </div>
      <div style={{ color: EC.onNavy, fontSize: '.875rem', marginTop: 6 }}>{label}</div>
    </div>
  );
}

/* ─── Feature Card (Tilt 3D GPU + Bounce icône) ─── */
function FeatureCard({ icon, title, desc, dark }) {
  const [hov, setHov] = useState(false);
  const cardRef = useRef(null);
  const iconBoxRef = useRef(null);
  const EC = getThemeColors(dark);

  const handleMouseMove = (e) => {
    if (prefersReducedMotion() || !cardRef.current || window.matchMedia?.('(pointer: coarse)').matches) return;
    const rect = cardRef.current.getBoundingClientRect();
    const dx = (e.clientX - (rect.left + rect.width / 2)) / (rect.width / 2);
    const dy = (e.clientY - (rect.top + rect.height / 2)) / (rect.height / 2);
    gsap.to(cardRef.current, {
      rotateY: dx * 5,
      rotateX: -dy * 5,
      y: -8,
      transformPerspective: 900,
      duration: 0.25,
      ease: 'power2.out',
      overwrite: 'auto',
    });
  };

  const handleMouseEnter = () => {
    setHov(true);
    if (prefersReducedMotion()) return;
    if (iconBoxRef.current) {
      gsap.to(iconBoxRef.current, { scale: 1.14, rotation: -6, duration: 0.3, ease: 'back.out(1.8)' });
    }
  };

  const handleMouseLeave = () => {
    setHov(false);
    if (prefersReducedMotion()) return;
    if (cardRef.current) {
      gsap.to(cardRef.current, {
        rotateY: 0,
        rotateX: 0,
        y: 0,
        duration: 0.42,
        ease: 'power3.out',
        clearProps: 'transform',
        overwrite: 'auto',
      });
    }
    if (iconBoxRef.current) {
      gsap.to(iconBoxRef.current, { scale: 1, rotation: 0, duration: 0.35, ease: 'power3.out', clearProps: 'transform' });
    }
  };

  return (
    <div className="col-md-6 col-lg-4 gsap-feature-card">
      <div
        ref={cardRef}
        onMouseEnter={handleMouseEnter}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        style={{
          backgroundColor: EC.cardBg,
          borderRadius: 20,
          padding: '2rem',
          height: '100%',
          border: `1.5px solid ${hov ? EC.cobalt : EC.outline}`,
          boxShadow: hov
            ? (dark ? '0 18px 42px rgba(0,0,0,.65)' : '0 18px 42px rgba(249,93,0,.18)')
            : (dark ? '0 2px 10px rgba(0,0,0,.3)' : '0 2px 8px rgba(0,13,35,.05)'),
          transition: 'border-color .25s ease, box-shadow .25s ease',
          transformStyle: 'preserve-3d',
        }}
      >
        <div
          ref={iconBoxRef}
          style={{
            width: 52, height: 52, borderRadius: 14,
            backgroundColor: hov ? EC.cobalt : EC.cobaltLight,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            marginBottom: '1.25rem', transition: 'background .25s',
          }}
        >
          <span className="material-symbols-outlined" style={{ color: hov ? '#ffffff' : (dark ? '#ff8a3d' : '#f95d00'), fontSize: 26 }}>{icon}</span>
        </div>
        <h5 style={{ fontFamily: 'Sora,sans-serif', fontWeight: 700, color: EC.navy, marginBottom: '.5rem' }}>{title}</h5>
        <p style={{ color: EC.muted, fontSize: '.9rem', lineHeight: 1.75, margin: 0 }}>{desc}</p>
      </div>
    </div>
  );
}

/* ─── Pricing Card (Awwwards 3D Tilt + Spotlight + Numeric Counter + Pro Shine) ─── */
function PricingCard({ badge, title, priceHt, customPriceLabel, period, desc, features, highlighted, cta, ctaTo, onCtaClick, onInspect, isInspected, dark }) {
  const [hov, setHov] = useState(false);
  const cardWrapRef = useRef(null);
  const priceNumRef = useRef(null);
  const prevPriceRef = useRef(0);
  const EC = getThemeColors(dark);

  useGSAP(
    () => {
      if (customPriceLabel || !priceNumRef.current) return;
      const targetVal = Number(priceHt) || 0;
      if (prefersReducedMotion()) {
        priceNumRef.current.textContent = formatPrice(targetVal);
        prevPriceRef.current = targetVal;
        return;
      }
      const fromVal = prevPriceRef.current;
      const obj = { val: fromVal };
      const isInitial = fromVal === 0;
      if (isInitial) {
        priceNumRef.current.textContent = formatPrice(0);
      }
      gsap.to(obj, {
        val: targetVal,
        duration: isInitial ? 1.2 : 0.65,
        ease: 'expo.out',
        snap: { val: 1 },
        ...(isInitial && cardWrapRef.current
          ? { scrollTrigger: { trigger: cardWrapRef.current, start: 'top 86%', once: true } }
          : {}),
        onUpdate: () => {
          if (priceNumRef.current) {
            priceNumRef.current.textContent = formatPrice(Math.round(obj.val));
          }
        },
        onComplete: () => {
          prevPriceRef.current = targetVal;
          if (priceNumRef.current) {
            priceNumRef.current.textContent = formatPrice(targetVal);
          }
        },
      });
    },
    { scope: cardWrapRef, dependencies: [priceHt, customPriceLabel] }
  );

  const cardBg = highlighted
    ? (dark ? '#1a0e04' : '#100f0d')
    : EC.cardBg;

  const borderColor = isInspected
    ? EC.cobalt
    : hov
      ? EC.cobalt
      : highlighted
        ? EC.cobalt
        : EC.outline;

  const shadow = hov || isInspected
    ? '0 22px 58px rgba(249,93,0,.28)'
    : highlighted
      ? '0 10px 40px rgba(249,93,0,.20)'
      : (dark ? '0 2px 12px rgba(0,0,0,.35)' : '0 2px 12px rgba(0,13,35,.06)');

  return (
    <div ref={cardWrapRef} className={`col-md-4 mb-4 gsap-pricing-card ${highlighted ? 'gsap-pro-card' : ''}`}>
      <div
        className="gsap-tilt-spotlight"
        onMouseEnter={() => setHov(true)}
        onMouseLeave={() => setHov(false)}
        style={{
          backgroundColor: cardBg,
          borderRadius: 28,
          padding: '2rem 1.75rem',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          border: `2px solid ${borderColor}`,
          boxShadow: shadow,
          transition: 'border-color .25s ease, box-shadow .25s ease',
          position: 'relative', overflow: 'hidden',
          transformStyle: 'preserve-3d',
        }}
      >
        {/* Curseur Spotlight GPU */}
        <div
          className="gsap-spotlight-glow"
          aria-hidden="true"
          style={{
            position: 'absolute',
            top: -140,
            left: -140,
            width: 280,
            height: 280,
            borderRadius: '50%',
            background: highlighted
              ? 'radial-gradient(circle, rgba(249,93,0,0.34) 0%, transparent 70%)'
              : 'radial-gradient(circle, rgba(249,93,0,0.16) 0%, transparent 70%)',
            opacity: 0,
            pointerEvents: 'none',
            zIndex: 0,
          }}
        />
        {/* Glow top-right + animated shine sweep for highlighted Pro card */}
        {highlighted && (
          <>
            <div style={{
              position: 'absolute', top: -60, right: -60,
              width: 220, height: 220,
              background: 'radial-gradient(circle, rgba(249,93,0,.42) 0%, transparent 70%)',
              pointerEvents: 'none',
            }} />
            <div
              className="gsap-pro-shine"
              aria-hidden="true"
              style={{
                position: 'absolute',
                top: 0,
                bottom: 0,
                left: 0,
                width: '55%',
                background: 'linear-gradient(110deg, transparent 15%, rgba(255,255,255,0.12) 50%, transparent 85%)',
                transform: 'translateX(-140%)',
                pointerEvents: 'none',
                zIndex: 1,
              }}
            />
          </>
        )}

        {/* Badge row */}
        <div style={{ marginBottom: '1.25rem', minHeight: 28 }}>
          {badge && (
            <span style={{
              display: 'inline-flex', alignItems: 'center', gap: 5,
              backgroundColor: highlighted ? EC.cobalt : (dark ? 'rgba(249,93,0,.18)' : '#fff3ea'),
              color: highlighted ? '#ffffff' : (dark ? '#ff8a3d' : '#c94800'),
              fontSize: '.7rem', fontWeight: 800, letterSpacing: '.07em', textTransform: 'uppercase',
              padding: '5px 13px', borderRadius: 100,
            }}>
              {highlighted && <span style={{ fontSize: 12 }}>★</span>}
              {badge}
            </span>
          )}
        </div>

        {/* Pack name */}
        <h3 style={{
          fontFamily: 'Sora,sans-serif', fontWeight: 800,
          fontSize: 'clamp(1.4rem,3vw,1.75rem)',
          color: highlighted ? '#ffffff' : EC.navy,
          margin: '0 0 .3rem',
          letterSpacing: '-.02em',
        }}>
          {title}
        </h3>

        {/* Tagline */}
        <p style={{
          color: highlighted ? 'rgba(255,255,255,.65)' : EC.muted,
          fontSize: '.83rem', lineHeight: 1.5,
          margin: '0 0 1.5rem', minHeight: 38,
        }}>
          {desc}
        </p>

        {/* Price block */}
        <div className="gsap-price-value" style={{ marginBottom: '1.75rem' }}>
          {customPriceLabel ? (
            <>
              <div style={{
                fontSize: 'clamp(1.9rem,4vw,2.4rem)', fontWeight: 900,
                fontFamily: 'Sora,sans-serif',
                color: highlighted ? '#ffffff' : EC.navy,
                lineHeight: 1,
              }}>
                {customPriceLabel}
              </div>
              <div style={{ color: highlighted ? 'rgba(255,255,255,.5)' : EC.muted, fontSize: '.78rem', marginTop: 6 }}>
                Briques à partir de <strong style={{ color: highlighted ? 'rgba(255,255,255,.75)' : EC.navy }}>70 DT HT</strong> · Remise jusqu'à −15%
              </div>
            </>
          ) : (
            <>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, flexWrap: 'wrap' }}>
                <span
                  ref={priceNumRef}
                  style={{
                    fontSize: 'clamp(2.2rem,5vw,2.8rem)', fontWeight: 900,
                    fontFamily: 'Sora,sans-serif',
                    color: highlighted ? '#ffffff' : EC.navy,
                    lineHeight: 1,
                    letterSpacing: '-.03em',
                  }}
                >
                  {formatPrice(priceHt)}
                </span>
                <span style={{
                  fontSize: '.78rem', fontWeight: 600,
                  color: highlighted ? 'rgba(255,255,255,.55)' : EC.muted,
                  textTransform: 'uppercase', letterSpacing: '.04em',
                }}>
                  HT{period ? ` ${period}` : ''}
                </span>
              </div>
              <div style={{ marginTop: 6, display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{
                  display: 'inline-flex', alignItems: 'center', gap: 4,
                  backgroundColor: highlighted ? 'rgba(47,190,143,.2)' : 'rgba(47,190,143,.1)',
                  color: highlighted ? '#6ee7b7' : '#047857',
                  fontSize: '.7rem', fontWeight: 700,
                  padding: '3px 10px', borderRadius: 100,
                }}>
                  ✓ 1er mois gratuit
                </span>
                <span style={{ color: highlighted ? 'rgba(255,255,255,.4)' : EC.muted, fontSize: '.7rem' }}>
                  · Sans engagement
                </span>
              </div>
            </>
          )}
        </div>

        {/* Feature list */}
        <ul style={{ listStyle: 'none', padding: 0, margin: '0 0 1.75rem 0', display: 'flex', flexDirection: 'column', gap: 11, flex: 1 }}>
          {features.map((f, i) => (
            <li key={i} style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
              <span style={{
                flexShrink: 0, marginTop: 2,
                width: 18, height: 18, borderRadius: '50%',
                backgroundColor: highlighted ? 'rgba(249,93,0,.25)' : (dark ? 'rgba(249,93,0,.18)' : '#fff3ea'),
                display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}>
                <span className="material-symbols-outlined" style={{
                  color: highlighted ? '#ffb599' : EC.cobalt,
                  fontSize: 13, fontVariationSettings: "'FILL' 1",
                }}>check</span>
              </span>
              <span style={{
                color: highlighted ? 'rgba(255,255,255,.8)' : (dark ? '#d6d3ce' : '#44474d'),
                fontSize: '.84rem', lineHeight: 1.5,
              }}>
                {f}
              </span>
            </li>
          ))}
        </ul>

        {/* CTA */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {onCtaClick ? (
            <button
              type="button"
              onClick={onCtaClick}
              className="gsap-magnetic-cta"
              style={{
                width: '100%', textAlign: 'center', fontWeight: 700, fontSize: '.92rem',
                fontFamily: 'Sora,sans-serif',
                background: highlighted
                  ? `linear-gradient(135deg, #f95d00 0%, #c94800 100%)`
                  : (dark ? '#1f1d1a' : '#100f0d'),
                color: '#ffffff',
                border: 'none',
                borderRadius: 14, padding: '13px 0', cursor: 'pointer',
                boxShadow: highlighted ? '0 4px 20px rgba(249,93,0,.4)' : 'none',
                transition: 'all .22s',
                letterSpacing: '.01em',
              }}
            >
              {cta}
            </button>
          ) : (
            <Link to={ctaTo} className="gsap-magnetic-cta" style={{
              display: 'block', textAlign: 'center', textDecoration: 'none',
              fontWeight: 700, fontSize: '.92rem', fontFamily: 'Sora,sans-serif',
              background: highlighted
                ? `linear-gradient(135deg, #f95d00 0%, #c94800 100%)`
                : 'transparent',
              color: highlighted ? '#ffffff' : EC.cobalt,
              border: highlighted ? 'none' : `2px solid ${EC.cobalt}`,
              borderRadius: 14, padding: '13px 0',
              boxShadow: highlighted ? '0 4px 20px rgba(249,93,0,.4)' : 'none',
              transition: 'all .22s',
              letterSpacing: '.01em',
            }}>
              {cta}
            </Link>
          )}
          {onInspect && (
            <button
              type="button"
              onClick={onInspect}
              style={{
                display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 5,
                width: '100%', background: 'transparent', border: 'none', cursor: 'pointer',
                padding: '4px 0', fontSize: '.78rem', fontWeight: 600,
                color: isInspected ? EC.cobalt : (highlighted ? 'rgba(255,255,255,.45)' : EC.muted),
                transition: 'color .2s',
              }}
            >
              <span className="material-symbols-outlined" style={{ fontSize: 15 }}>
                {isInspected ? 'expand_less' : 'info'}
              </span>
              {isInspected ? 'Masquer les détails' : 'Voir les détails'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/* ─── Testimonial Card ─── */
function TestiCard({ quote, name, role, initial, dark }) {
  const EC = getThemeColors(dark);
  return (
    <div className="col-md-4 gsap-testi-card">
      <div style={{
        backgroundColor: EC.cardBg, borderRadius: 20, padding: '2rem', height: '100%',
        border: `1.5px solid ${EC.outline}`, display: 'flex', flexDirection: 'column',
        boxShadow: dark ? '0 2px 10px rgba(0,0,0,.3)' : '0 2px 8px rgba(0,13,35,.04)',
      }}>
        <div className="d-flex align-items-center gap-1 mb-3">
          {[...Array(5)].map((_, i) => (
            <span key={i} className="material-symbols-outlined" style={{ color: '#f59e0b', fontSize: 18, fontVariationSettings: "'FILL' 1" }}>star</span>
          ))}
        </div>
        <p style={{ color: EC.navy, fontSize: '.95rem', lineHeight: 1.75, flex: 1, marginBottom: '1.5rem', fontStyle: 'italic' }}>
          "{quote}"
        </p>
        <div className="d-flex align-items-center gap-3">
          <div style={{
            width: 44, height: 44, borderRadius: '50%',
            backgroundColor: EC.cobalt, color: '#ffffff',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontWeight: 700, fontSize: '1.1rem', flexShrink: 0,
          }}>
            {initial}
          </div>
          <div>
            <div style={{ fontFamily: 'Sora,sans-serif', fontWeight: 700, color: EC.navy, fontSize: '.95rem' }}>{name}</div>
            <div style={{ color: EC.muted, fontSize: '.8rem' }}>{role}</div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ─── Diaporama d'images en fond ─── */
const HERO_SLIDES = [
  { src: '/images/coworking/space-1.jpg', title: 'Open Space', tag: 'Travail collaboratif' },
  { src: '/images/coworking/space-2.jpg', title: 'Bureaux privatifs', tag: 'Concentration totale' },
  { src: '/images/coworking/space-3.jpg', title: 'Bureaux dédiés', tag: 'Équipes & startups' },
  { src: '/images/coworking/space-4.jpg', title: 'Salles de réunion', tag: 'Réunions & workshops' },
  { src: '/images/coworking/space-5.jpg', title: 'Espace lounge', tag: 'Pause & networking' },
];

/* ─── Modale Promos ─── */
function PromoModal({ tenant, onClose, dark, bookingUrl }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const overlayRef = useRef(null);
  const panelRef = useRef(null);

  useModalMotion(Boolean(tenant), overlayRef, panelRef, { duration: 0.28 });

  useEffect(() => {
    if (!tenant) return;
    setLoading(true);
    fetch(`${API_URL}/api/public/coworkings/${tenant.id}/promos`)
      .then((r) => r.json())
      .then((d) => { setData(d); setLoading(false); })
      .catch(() => setLoading(false));
  }, [tenant]);

  if (!tenant) return null;

  return (
    <div
      ref={overlayRef}
      style={{
        position: 'fixed', inset: 0, zIndex: 9999,
        background: 'rgba(0,0,0,0.65)', backdropFilter: 'blur(6px)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem',
      }}
      onClick={onClose}
    >
      <div
        ref={panelRef}
        style={{
          background: dark ? '#181614' : '#ffffff',
          color: dark ? '#fbffff' : '#100f0d',
          borderRadius: 24, maxWidth: 520, width: '100%', maxHeight: '85vh',
          overflowY: 'auto', border: `1.5px solid ${dark ? 'rgba(255,255,255,0.12)' : 'rgba(16,15,13,0.1)'}`,
          boxShadow: '0 24px 64px rgba(0,0,0,0.4)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{
          padding: '1.25rem 1.5rem',
          borderBottom: `1px solid ${dark ? 'rgba(255,255,255,0.08)' : 'rgba(16,15,13,0.08)'}`,
          display: 'flex', alignItems: 'center', justifyContent: 'between',
        }}>
          <div>
            <span style={{
              fontSize: '.68rem', fontWeight: 800, textTransform: 'uppercase',
              color: '#f95d00', letterSpacing: '.08em', display: 'block',
            }}>
              Offres Spéciales
            </span>
            <h3 className="sora fw-bold mb-0" style={{ fontSize: '1.2rem' }}>{tenant.nom}</h3>
          </div>
          <button
            onClick={onClose}
            style={{
              background: 'transparent', border: 'none', color: dark ? '#cfcac3' : '#797570',
              cursor: 'pointer', padding: 6, borderRadius: 8, marginLeft: 'auto',
            }}
          >
            <span className="material-symbols-outlined" style={{ fontSize: 22 }}>close</span>
          </button>
        </div>

        <div style={{ padding: '1.5rem' }}>
          {loading ? (
            <div style={{ textAlign: 'center', padding: '2rem 0', color: dark ? '#cfcac3' : '#797570' }}>
              Chargement des promotions…
            </div>
          ) : !data?.promos || data.promos.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '2rem 0', color: dark ? '#cfcac3' : '#797570' }}>
              Aucun code promo actif pour cet établissement pour le moment.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {data.promos.map((p) => {
                const isPct = p.type === 'percentage';
                const valStr = isPct ? `-${p.valeur}%` : `-${formatDT(p.valeur)}`;
                return (
                  <div
                    key={p.id}
                    style={{
                      border: `1.5px dashed ${dark ? 'rgba(249,93,0,0.5)' : '#f95d00'}`,
                      borderRadius: 16, padding: '1rem',
                      background: dark ? 'rgba(249,93,0,0.06)' : '#fff8f2',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                      <span style={{
                        fontFamily: 'monospace', fontWeight: 800, fontSize: '1.1rem',
                        letterSpacing: '.08em', color: '#f95d00',
                      }}>
                        {p.code}
                      </span>
                      <span style={{
                        background: '#f95d00', color: '#fff', borderRadius: 8,
                        padding: '3px 10px', fontSize: '.78rem', fontWeight: 800,
                      }}>
                        {valStr}
                      </span>
                    </div>
                    {p.description && (
                      <p style={{ margin: '0 0 6px 0', fontSize: '.84rem', color: dark ? '#cfcac3' : '#44474d' }}>
                        {p.description}
                      </p>
                    )}
                    <div style={{ fontSize: '.72rem', color: dark ? '#a3a09b' : '#797570' }}>
                      {p.valide_jusquau && `Valable jusqu'au ${new Date(p.valide_jusquau).toLocaleDateString('fr-FR')}`}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div style={{ marginTop: '1.5rem', display: 'flex', gap: 10 }}>
            <Link
              to={`/coworking/${tenant.id}`}
              onClick={onClose}
              style={{
                flex: 1, textAlign: 'center',
                border: `1.5px solid ${dark ? 'rgba(255,255,255,0.2)' : '#e2e8f0'}`,
                color: dark ? '#fbffff' : '#100f0d',
                borderRadius: 12, padding: '11px 0', fontWeight: 700, fontSize: '.86rem',
                textDecoration: 'none',
              }}
            >
              Voir l&apos;établissement
            </Link>
            <Link
              to={bookingUrl || `/book-guest?tenantId=${tenant.id}`}
              onClick={onClose}
              style={{
                flex: 1, textAlign: 'center', background: '#f95d00', color: '#fff',
                borderRadius: 12, padding: '11px 0', fontWeight: 800, fontSize: '.9rem',
                textDecoration: 'none',
              }}
            >
              Réserver maintenant
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

const STATIC_FALLBACK_TENANTS = [
  {
    id: 'a3333333-3333-4333-8333-333333333333',
    nom: 'Thirty Three Space',
    slug: 'thirty-three-space',
    ville: 'Tunis',
    adresse: 'Les Berges du Lac 2, Tunis',
    description: 'Espace de coworking moderne, bureaux privatifs et communauté innovante au Lac 2.',
    cover_url: 'https://images.unsplash.com/photo-1527192491265-7e15c55b1ed2?auto=format&fit=crop&w=1600&q=80',
    logo_url: partnerThirtyThree,
    is_featured: true,
    featured_badge: 'Recommandé',
    plan_code: 'pro',
    space_count: 6,
    member_count: 54,
    has_promo: true,
  },
  {
    id: 'a1111111-1111-4111-8111-111111111111',
    nom: 'Nero Coworking Space',
    slug: 'nero-coworking',
    ville: 'Tunis',
    adresse: 'Avenue Hédi Nouira, Ennasr 2, Tunis',
    description: 'Coworking premium, salles de réunion high-tech et flex office pour créatifs et équipes.',
    cover_url: 'https://images.unsplash.com/photo-1497366216548-37526070297c?auto=format&fit=crop&w=1600&q=80',
    logo_url: partnerNero,
    is_featured: true,
    featured_badge: 'Recommandé',
    plan_code: 'pro',
    space_count: 8,
    member_count: 68,
    has_promo: true,
  },
];

const STATIC_FALLBACK_ESPACES = [
  {
    id: 'esp-open-33',
    tenant_id: 'a3333333-3333-4333-8333-333333333333',
    nom: 'Poste Nomade (Open Space)',
    type: 'open_space',
    capacite: 30,
    tarif_horaire: 5,
    photo_url: 'https://images.unsplash.com/photo-1497366216548-37526070297c?w=800&h=600&fit=crop',
    equipements: ['Wi-Fi Fibre', 'Climatisation', 'Café/Thé', 'Prises dédiées'],
    tenants: { nom: 'Thirty Three Space', ville: 'Tunis' },
  },
  {
    id: 'esp-bureau-nero',
    tenant_id: 'a1111111-1111-4111-8111-111111111111',
    nom: 'Bureau Privatif 4 Personnes',
    type: 'private_office',
    capacite: 4,
    tarif_horaire: 22,
    photo_url: 'https://images.unsplash.com/photo-1527192491265-7e15c55b1ed2?w=800&h=600&fit=crop',
    equipements: ['Wi-Fi Fibre', 'Climatisation', 'Écran 4K', 'Tableau blanc'],
    tenants: { nom: 'Nero Coworking Space', ville: 'Tunis' },
  },
  {
    id: 'esp-reunion-33',
    tenant_id: 'a3333333-3333-4333-8333-333333333333',
    nom: 'Salle de Réunion Vision',
    type: 'meeting_room',
    capacite: 10,
    tarif_horaire: 35,
    photo_url: 'https://images.unsplash.com/photo-1517502884422-41eaead166d4?w=800&h=600&fit=crop',
    equipements: ['Wi-Fi Fibre', 'Visioconférence', 'Projecteur', 'Tableau blanc'],
    tenants: { nom: 'Thirty Three Space', ville: 'Tunis' },
  },
];

/* ═══════════════════════════════════════════════════════════════════════════
   PAGE PRINCIPALE — LANDING PAGE (CDC DeskyWork v3.0)
═══════════════════════════════════════════════════════════════════════════ */
export default function Landing({ session }) {
  const { dark } = useTheme();
  const { lang, t } = useLanguage();
  const EC = getThemeColors(dark);
  const location = useLocation();
  const navigate = useNavigate();

  const landingRef = useRef(null);
  const heroDockRef = useRef(null);
  const rotatingWordRef = useRef(null);
  const marqueeTrackRef = useRef(null);
  const storyStepRef = useRef(null);
  const featuredGridRef = useRef(null);
  const formationsGridRef = useRef(null);
  const formationOverlayRef = useRef(null);
  const formationPanelRef = useRef(null);
  const pricingMountedRef = useRef(false);
  const heroSwitchMountedRef = useRef(false);

  const [isAtTop, setIsAtTop] = useState(true);
  const [featuredCityFilter, setFeaturedCityFilter] = useState('all');

  // Défilement fluide via ScrollToPlugin vers ancre hashée
  useEffect(() => {
    if (location.hash) {
      const hashId = location.hash.replace('#', '');
      const el = document.getElementById(hashId) || (hashId === 'partenaires' ? document.getElementById('entreprises') : null);
      if (el) {
        const timer = setTimeout(() => {
          scrollToSection(el, { offsetY: 85, duration: 0.85 });
        }, 120);
        return () => clearTimeout(timer);
      }
    }
  }, [location.hash]);

  useEffect(() => {
    const handleScroll = () => {
      setIsAtTop(window.scrollY < 300);
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const handleScrollButton = () => {
    if (isAtTop) {
      const target = document.getElementById('about') || document.getElementById('avantages');
      if (target) scrollToSection(target, { offsetY: 85, duration: 0.85 });
    } else {
      scrollToSection('top', { duration: 0.85 });
    }
  };

  const [contactForm, setContactForm] = useState({ nom: '', email: '', sujet: '', message: '' });
  const [contactStatus, setContactStatus] = useState({ type: '', text: '' });
  const [contactLoading, setContactLoading] = useState(false);

  const handleContactSubmit = async (event) => {
    event.preventDefault();
    setContactLoading(true);
    setContactStatus({ type: '', text: '' });
    try {
      const response = await fetch(`${API_URL}/api/contact`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(contactForm),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Impossible d’envoyer le message.');
      setContactForm({ nom: '', email: '', sujet: '', message: '' });
      setContactStatus({ type: 'success', text: t('landing.contactSuccess') });
    } catch (error) {
      setContactStatus({ type: 'error', text: error.message });
    } finally {
      setContactLoading(false);
    }
  };

  const [tenants, setTenants] = useState(STATIC_FALLBACK_TENANTS);
  const [publicEspaces, setPublicEspaces] = useState(STATIC_FALLBACK_ESPACES);
  const [publicFormations, setPublicFormations] = useState([]);
  const [selectedCityKey, setSelectedCityKey] = useState('');
  const [citySearchFilter, setCitySearchFilter] = useState('');
  const [selectedBookingTenant, setSelectedBookingTenant] = useState(null);

  const userRole = String(session?.user?.user_metadata?.role || '').toLowerCase();
  const isBookerLoggedIn = Boolean(
    session?.user && ['member', 'membre', 'formateur', 'trainer', 'company', 'entreprise'].includes(userRole)
  );
  const getBookingUrlForTenant = (tenantId, extraParams = {}) => {
    if (!tenantId) return '/book-guest';
    const basePath = isBookerLoggedIn ? '/book/step1' : '/book-guest';
    const qs = new URLSearchParams({ tenantId, ...extraParams }).toString();
    return `${basePath}?${qs}`;
  };
  const trackTenantAction = (tenantId, action = 'click') => {
    if (!tenantId) return;
    try {
      fetch(`${API_URL}/api/public/coworkings/${tenantId}/track`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
        keepalive: true,
      }).catch(() => {});
    } catch (_) {}
  };
  const handleReserveTenant = (tenant) => {
    if (!tenant?.id) return;
    setSelectedBookingTenant(tenant);
    trackTenantAction(tenant.id, 'booking');
    navigate(getBookingUrlForTenant(tenant.id));
  };

  /* Onglets d'intention Hero (CDC v3.0 Premium) */
  const [activeHeroTab, setActiveHeroTab] = useState('espaces'); // 'espaces' | 'formations' | 'b2b'

  /* Recherche Formations */
  const [searchFormationKeyword, setSearchFormationKeyword] = useState('');
  const [searchFormationVille, setSearchFormationVille] = useState('');
  const [searchFormationDate, setSearchFormationDate] = useState('');
  const [selectedFormationModal, setSelectedFormationModal] = useState(null);

  /* Rotation dynamique de mot-clé H1 */
  const rotatingWords = useMemo(() => {
    return lang === 'en'
      ? ['private office', 'meeting room', 'workshop', 'open space']
      : ['bureau privé', 'salle de réunion', 'formation', 'open space'];
  }, [lang]);
  const [currentWordIdx, setCurrentWordIdx] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentWordIdx((prev) => (prev + 1) % rotatingWords.length);
    }, 2800);
    return () => clearInterval(timer);
  }, [rotatingWords.length]);

  const [slide, setSlide] = useState(0);
  const [hovering, setHovering] = useState(false);
  const FALLBACK_PARTNER_TENANTS = STATIC_FALLBACK_TENANTS;

  const FALLBACK_PARTNER_ESPACES = STATIC_FALLBACK_ESPACES;

  const [hidden, setHidden] = useState(false);
  const [promoTenant, setPromoTenant] = useState(null);
  const paused = hovering || hidden;

  useEffect(() => {
    fetchTenants();
    fetchMarketplaceData();
  }, []);

  const fetchTenants = async () => {
    try {
      const res = await guestApi.getCoworkings();
      if (res?.coworkings && res.coworkings.length > 0) {
        setTenants(res.coworkings);
      } else {
        setTenants(FALLBACK_PARTNER_TENANTS);
      }
    } catch (e) {
      setTenants(FALLBACK_PARTNER_TENANTS);
    }
  };

  const fetchMarketplaceData = async () => {
    try {
      const [espRes, formRes] = await Promise.all([
        guestApi.getPublicEspaces().catch(() => ({ espaces: [] })),
        guestApi.getPublicFormations(12).catch(() => ({ formations: [] })),
      ]);
      setPublicEspaces(espRes?.espaces && espRes.espaces.length > 0 ? espRes.espaces : FALLBACK_PARTNER_ESPACES);
      setPublicFormations(formRes?.formations || []);
    } catch (_) {
      setPublicEspaces(FALLBACK_PARTNER_ESPACES);
    }
  };

  const villesDisponibles = Array.from(
    new Set(
      [
        ...tenants.map((t) => t.ville),
        ...publicEspaces.map((e) => e.tenants?.ville),
      ].filter(Boolean)
    )
  ).sort();

  const minSpaceByTenant = useMemo(() => {
    const map = new Map();
    (publicEspaces || []).forEach((esp) => {
      if (!esp?.tenant_id) return;
      const info = getDisplayedSpaceRate(esp, 'horaire');
      if (!info || info.amount <= 0) return;
      const prev = map.get(esp.tenant_id);
      if (!prev || info.amount < prev.amount) {
        map.set(esp.tenant_id, info);
      }
    });
    return map;
  }, [publicEspaces]);

  // Étape 1 du tunnel Landing : villes disposant d'au moins un coworking avec espaces actifs
  const activeCities = useMemo(() => {
    const spaceCountByTenant = new Map();
    (publicEspaces || []).forEach((e) => {
      if (e?.tenant_id) {
        spaceCountByTenant.set(e.tenant_id, (spaceCountByTenant.get(e.tenant_id) || 0) + 1);
      }
    });
    const cityMap = new Map();
    (tenants || []).forEach((t) => {
      if (!t || t.statut === 'inactif') return;
      const totalSpaces = Number(t.space_count ?? spaceCountByTenant.get(t.id) ?? 0);
      if (totalSpaces <= 0) return;
      const rawCity = String(t.ville || '').trim();
      if (!rawCity) return;
      const key = rawCity.toLowerCase();
      if (!cityMap.has(key)) {
        cityMap.set(key, { key, label: rawCity, coworkings: [] });
      }
      cityMap.get(key).coworkings.push({
        ...t,
        effective_space_count: totalSpaces,
      });
    });
    return Array.from(cityMap.values()).sort((a, b) => a.label.localeCompare(b.label, 'fr'));
  }, [tenants, publicEspaces]);

  const selectedCityObj = useMemo(
    () => activeCities.find((c) => c.key === selectedCityKey) || null,
    [activeCities, selectedCityKey]
  );

  const filteredCityCoworkings = useMemo(() => {
    if (!selectedCityObj) return [];
    const list = [...selectedCityObj.coworkings];
    return list.sort((a, b) => {
      const aFeat = a.is_featured ? 1 : 0;
      const bFeat = b.is_featured ? 1 : 0;
      if (bFeat !== aFeat) return bFeat - aFeat;
      return String(a.nom || '').localeCompare(String(b.nom || ''), 'fr');
    });
  }, [selectedCityObj]);

  const filteredCityOptions = useMemo(() => {
    const q = citySearchFilter.trim().toLowerCase();
    if (!q) return activeCities;
    return activeCities.filter((c) => c.label.toLowerCase().includes(q));
  }, [activeCities, citySearchFilter]);

  const filteredPublicFormations = useMemo(() => {
    return publicFormations.filter((f) => {
      if (searchFormationKeyword) {
        const kw = searchFormationKeyword.toLowerCase().trim();
        const matchesTitle = f.titre?.toLowerCase().includes(kw);
        const matchesDesc = f.description?.toLowerCase().includes(kw);
        const matchesProg = f.programme?.toLowerCase().includes(kw);
        const matchesTrainer = (f.formateur_nom || f.formateur || '')?.toLowerCase().includes(kw);
        const matchesTenant = (f.etablissement || f.tenant_nom || '')?.toLowerCase().includes(kw);
        if (!matchesTitle && !matchesDesc && !matchesProg && !matchesTrainer && !matchesTenant) return false;
      }
      if (searchFormationVille) {
        const v = searchFormationVille.toLowerCase().trim();
        const matchesVille = f.ville?.toLowerCase().includes(v) || (f.etablissement && f.etablissement.toLowerCase().includes(v));
        if (!matchesVille) return false;
      }
      if (searchFormationDate) {
        if (!f.date_debut?.startsWith(searchFormationDate)) return false;
      }
      return true;
    });
  }, [publicFormations, searchFormationKeyword, searchFormationVille, searchFormationDate]);

  useEffect(() => {
    const onVis = () => setHidden(document.hidden);
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  useEffect(() => {
    if (paused) return;
    const t = setInterval(() => setSlide((s) => (s + 1) % HERO_SLIDES.length), 3000);
    return () => clearInterval(t);
  }, [paused]);

  const goSlide = (dir) => setSlide((s) => (s + dir + HERO_SLIDES.length) % HERO_SLIDES.length);

  const [pricingCycle, setPricingCycle] = useState('monthly'); // 'monthly' | 'quarterly'
  const [inspectedLandingPack, setInspectedLandingPack] = useState(null);

  /* Section « À la une / Recommandés » : UNIQUEMENT Pack Pro actif OU Brique Landing Page active (`featured_until > now()`) */
  const featuredTenants = useMemo(() => {
    if (!tenants || tenants.length === 0) return [];
    const realFeatured = tenants.filter((t) => t.statut !== 'inactif' && t.is_featured === true);
    if (realFeatured.length > 1) {
      const offset = Math.floor(Math.random() * realFeatured.length);
      return [...realFeatured.slice(offset), ...realFeatured.slice(0, offset)];
    }
    return realFeatured;
  }, [tenants]);

  const featuredCities = useMemo(() => {
    return Array.from(
      new Set(featuredTenants.map((t) => String(t.ville || '').trim()).filter(Boolean))
    ).sort((a, b) => a.localeCompare(b, 'fr'));
  }, [featuredTenants]);

  const filteredFeaturedTenants = useMemo(() => {
    if (featuredCityFilter === 'all') return featuredTenants;
    return featuredTenants.filter(
      (t) => String(t.ville || '').trim().toLowerCase() === featuredCityFilter.toLowerCase()
    );
  }, [featuredTenants, featuredCityFilter]);

  const captureFeaturedFlip = useFlipMotion(
    featuredGridRef,
    '[data-flip-featured]',
    [featuredCityFilter, filteredFeaturedTenants.length],
    { duration: 0.42, stagger: 0.04 }
  );

  const captureFormationsFlip = useFlipMotion(
    formationsGridRef,
    '[data-flip-formation]',
    [filteredPublicFormations.length, searchFormationKeyword, searchFormationVille, searchFormationDate],
    { duration: 0.36, stagger: 0.03 }
  );

  useModalMotion(Boolean(selectedFormationModal), formationOverlayRef, formationPanelRef, { duration: 0.28 });

  // ── GSAP Master Setup (Awwwards Motion Design: Hero Chars, Scrub Parallax, Marquee, Pinned Storytelling, SplitText Headings, 3D Tilt Spotlight) ──
  useGSAP(
    () => {
      if (!landingRef.current) return undefined;

      const splitCleanups = [];
      const mm = setupMotionMatchMedia(landingRef.current, ({ isDesktop, isMobile, reduceMotion }) => {
        if (reduceMotion) return;

        // 0. Halos ambiants flottants dans le Hero (yoyo GPU continu)
        gsap.to('.hero-orb-1', {
          x: isMobile ? 16 : 42,
          y: isMobile ? -12 : -30,
          scale: 1.14,
          duration: 5.5,
          ease: 'sine.inOut',
          yoyo: true,
          repeat: -1,
        });
        gsap.to('.hero-orb-2', {
          x: isMobile ? -14 : -36,
          y: isMobile ? 14 : 28,
          scale: 1.12,
          duration: 6.8,
          ease: 'sine.inOut',
          yoyo: true,
          repeat: -1,
        });

        // 1. Timeline Hero cinématique : Badge -> SplitText par caractères (chars + rotateX) -> Sous-titre -> Onglets -> Dock -> Réassurance
        const heroTl = gsap.timeline({ delay: 0.06, defaults: { ease: 'expo.out' } });

        heroTl.fromTo(
          '.gsap-hero-badge',
          { y: 22, opacity: 0, scale: 0.85 },
          { y: 0, opacity: 1, scale: 1, duration: 0.58, ease: 'back.out(1.7)', clearProps: 'transform,opacity' }
        );

        const heroSplitTargets = gsap.utils.toArray('.hero-split-text', landingRef.current);
        if (heroSplitTargets.length) {
          gsap.set(heroSplitTargets, { perspective: 800 });
          const heroSplit = SplitText.create(heroSplitTargets, {
            type: 'words,chars',
            mask: 'chars',
          });
          splitCleanups.push(() => heroSplit.revert());
          const charUnits = isMobile ? heroSplit.words : heroSplit.chars;
          if (charUnits?.length) {
            heroTl.fromTo(
              charUnits,
              { yPercent: 120, rotateX: -45, opacity: 0, transformPerspective: 700 },
              {
                yPercent: 0,
                rotateX: 0,
                opacity: 1,
                duration: isMobile ? 0.55 : 0.72,
                stagger: isMobile ? 0.045 : 0.025,
                ease: 'expo.out',
                clearProps: 'transform,opacity',
              },
              '-=0.25'
            );
          }
        }

        heroTl
          .fromTo(
            '.gsap-hero-sub',
            { y: 28, opacity: 0 },
            { y: 0, opacity: 1, duration: 0.6, clearProps: 'transform,opacity' },
            '-=0.45'
          )
          .fromTo(
            '.gsap-hero-tabs',
            { y: 26, opacity: 0, scale: 0.95 },
            { y: 0, opacity: 1, scale: 1, duration: 0.55, clearProps: 'transform,opacity' },
            '-=0.4'
          )
          .fromTo(
            '.gsap-hero-dock',
            { y: 40, opacity: 0, scale: 0.96 },
            { y: 0, opacity: 1, scale: 1, duration: 0.68, ease: 'power4.out', clearProps: 'transform,opacity' },
            '-=0.38'
          );

        const reassuranceItems = gsap.utils.toArray('.gsap-hero-reassurance .reassurance-item', landingRef.current);
        heroTl.fromTo(
          reassuranceItems.length ? reassuranceItems : '.gsap-hero-reassurance',
          { y: 18, opacity: 0 },
          { y: 0, opacity: 1, duration: 0.48, stagger: 0.075, clearProps: 'transform,opacity' },
          '-=0.36'
        );

        // 2. Parallaxe multi-vitesses au scroll (scrub: 1) sur le Hero
        gsap.fromTo(
          '.hero-bg',
          { yPercent: 0, scale: 1.08 },
          {
            yPercent: isMobile ? 8 : 22,
            scale: 1,
            ease: 'none',
            scrollTrigger: { trigger: '#search', start: 'top top', end: 'bottom top', scrub: 1 },
          }
        );
        gsap.to('.hero-vignette, .hero-orb-1, .hero-orb-2', {
          yPercent: isMobile ? -8 : -22,
          ease: 'none',
          scrollTrigger: { trigger: '#search', start: 'top top', end: 'bottom top', scrub: 1 },
        });
        gsap.to('.gsap-hero-badge', {
          y: isMobile ? -18 : -72,
          ease: 'none',
          scrollTrigger: { trigger: '#search', start: 'top top', end: 'bottom top', scrub: 1 },
        });
        gsap.to('.gsap-hero-title, .gsap-hero-sub', {
          y: isMobile ? -12 : -46,
          ease: 'none',
          scrollTrigger: { trigger: '#search', start: 'top top', end: 'bottom top', scrub: 1 },
        });
        gsap.to('.gsap-hero-dock', {
          y: isMobile ? -6 : -18,
          ease: 'none',
          scrollTrigger: { trigger: '#search', start: 'top top', end: 'bottom top', scrub: 1 },
        });
        gsap.to('.gsap-hero-reassurance', {
          y: isMobile ? -10 : -56,
          ease: 'none',
          scrollTrigger: { trigger: '#search', start: 'top top', end: 'bottom top', scrub: 1 },
        });

        // 3. Ruban Infini (Marquee cinétique réactif à la vitesse & sens du scroll)
        if (marqueeTrackRef.current) {
          const marqueeTween = gsap.to(marqueeTrackRef.current, {
            xPercent: -50,
            repeat: -1,
            duration: isMobile ? 20 : 26,
            ease: 'none',
          });
          let settleTween = null;
          ScrollTrigger.create({
            trigger: document.documentElement,
            start: 'top top',
            end: 'bottom bottom',
            onUpdate: (self) => {
              const vel = self.getVelocity();
              const dir = vel < 0 ? -1 : 1;
              const boost = Math.min(4.2, 1 + Math.abs(vel) / 360);
              marqueeTween.timeScale(dir * boost);
              if (settleTween) settleTween.kill();
              settleTween = gsap.to(marqueeTween, {
                timeScale: dir,
                duration: 0.9,
                ease: 'power2.out',
                overwrite: 'auto',
              });
            },
          });
        }

        // 4. Trust bar logos en cascade + flottement respirant continu
        const trustCards = gsap.utils.toArray('.trust-circle-card', landingRef.current);
        if (trustCards.length) {
          gsap.fromTo(
            trustCards,
            { y: 28, opacity: 0, scale: 0.84 },
            {
              y: 0,
              opacity: 1,
              scale: 1,
              duration: 0.65,
              stagger: 0.14,
              ease: 'back.out(1.6)',
              clearProps: 'transform,opacity',
              scrollTrigger: { trigger: '#partenaires-logos', start: 'top 86%', once: true },
              onComplete: () => {
                if (!isMobile) {
                  gsap.to(trustCards, {
                    y: -7,
                    duration: 2.5,
                    stagger: { each: 0.6, repeat: -1, yoyo: true },
                    ease: 'sine.inOut',
                    repeat: -1,
                    yoyo: true,
                  });
                }
              },
            }
          );
        }

        // 5. Section Épinglée Storytelling (#storytelling-pin) — Pin Desktop avec Stacking Cards synchronisées (sans pin sur mobile)
        const stackCards = gsap.utils.toArray('.gsap-stack-card', landingRef.current);
        if (stackCards.length === 4) {
          if (isDesktop) {
            gsap.set(stackCards[0], { yPercent: 0, scale: 1, opacity: 1, zIndex: 1 });
            stackCards.slice(1).forEach((card, idx) => {
              gsap.set(card, { yPercent: 108, scale: 1, opacity: 1, zIndex: idx + 2 });
            });

            const storyTl = gsap.timeline({
              scrollTrigger: {
                trigger: '#storytelling-pin',
                start: 'top 82px',
                end: '+=1900',
                pin: true,
                scrub: 1,
                anticipatePin: 1,
                onUpdate: (self) => {
                  const idx = Math.min(3, Math.floor(self.progress * 3.99));
                  if (storyStepRef.current) {
                    storyStepRef.current.textContent = `0${idx + 1}`;
                  }
                },
              },
            });

            storyTl.fromTo(
              '.gsap-story-progress',
              { scaleX: 0.25 },
              { scaleX: 1, ease: 'none', duration: 3 },
              0
            );

            [1, 2, 3].forEach((stepIdx, tPos) => {
              storyTl
                .to(
                  stackCards[tPos],
                  { y: -24, scale: 0.92, opacity: 0, duration: 0.72, ease: 'power2.in' },
                  tPos
                )
                .to(
                  stackCards[stepIdx],
                  { yPercent: 0, scale: 1, opacity: 1, duration: 0.95, ease: 'power2.out' },
                  tPos
                );
            });
          } else {
            gsap.fromTo(
              stackCards,
              { y: 28, opacity: 0 },
              {
                y: 0,
                opacity: 1,
                duration: 0.55,
                stagger: 0.1,
                ease: 'power3.out',
                clearProps: 'transform,opacity',
                scrollTrigger: { trigger: '#storytelling-pin', start: 'top 85%', once: true },
              }
            );
          }
        }

        // 6. SplitText systématique sur TOUS les titres de section (start: "top 85%", ease: "power4.out")
        gsap.utils.toArray('.gsap-split-heading', landingRef.current).forEach((heading) => {
          const secSplit = SplitText.create(heading, {
            type: 'words',
            mask: 'words',
          });
          splitCleanups.push(() => secSplit.revert());
          if (secSplit.words?.length) {
            gsap.fromTo(
              secSplit.words,
              { yPercent: 115, opacity: 0 },
              {
                yPercent: 0,
                opacity: 1,
                duration: 0.78,
                stagger: 0.045,
                ease: 'power4.out',
                clearProps: 'transform,opacity',
                scrollTrigger: { trigger: heading, start: 'top 85%', once: true },
              }
            );
          }
        });

        // Révélation des badges & sous-titres de section
        gsap.utils.toArray('.gsap-sec-head', landingRef.current).forEach((head) => {
          const subEls = head.querySelectorAll('.sec-badge, p');
          if (!subEls.length) return;
          gsap.fromTo(
            subEls,
            { y: 24, opacity: 0 },
            {
              y: 0,
              opacity: 1,
              duration: 0.65,
              stagger: 0.08,
              ease: 'power4.out',
              clearProps: 'transform,opacity',
              scrollTrigger: { trigger: head, start: 'top 85%', once: true },
            }
          );
        });

        // 7. Section À propos (#about) : 6 FeatureCards en éventail dynamique
        const featureCards = gsap.utils.toArray('.gsap-feature-card', landingRef.current);
        if (featureCards.length) {
          gsap.fromTo(
            featureCards,
            { y: isMobile ? 32 : 58, scale: 0.92, opacity: 0 },
            {
              y: 0,
              scale: 1,
              opacity: 1,
              duration: 0.72,
              stagger: isMobile ? 0.06 : 0.1,
              ease: 'back.out(1.25)',
              clearProps: 'transform,opacity',
              scrollTrigger: { trigger: '.gsap-features-grid', start: 'top 84%', once: true },
            }
          );
        }

        // 8. Tarifs & Abonnements (#tarifs) : 3 cartes en cascade + brillance continue Pro + Tilt/Spotlight
        const pricingCards = gsap.utils.toArray('.gsap-pricing-card', landingRef.current);
        if (pricingCards.length) {
          gsap.fromTo(
            pricingCards,
            { y: isMobile ? 36 : 62, scale: 0.93, opacity: 0 },
            {
              y: 0,
              scale: 1,
              opacity: 1,
              duration: 0.74,
              stagger: 0.13,
              ease: 'power4.out',
              clearProps: 'transform,opacity',
              scrollTrigger: { trigger: '.gsap-pricing-grid', start: 'top 84%', once: true },
            }
          );
        }
        const proShine = landingRef.current.querySelector('.gsap-pro-shine');
        if (proShine) {
          gsap.fromTo(
            proShine,
            { xPercent: -140 },
            {
              xPercent: 280,
              duration: 1.35,
              ease: 'power2.inOut',
              repeat: -1,
              repeatDelay: 3.4,
            }
          );
        }

        // 9. Partenaires (#partenaires) : glissement opposé
        const partnerCards = gsap.utils.toArray('#partenaires .partner-card', landingRef.current);
        if (partnerCards.length) {
          partnerCards.forEach((card, idx) => {
            const dir = idx % 2 === 0 ? -1 : 1;
            gsap.fromTo(
              card,
              {
                x: isMobile ? 0 : dir * 48,
                y: isMobile ? 32 : 24,
                rotation: isMobile ? 0 : dir * 1.4,
                opacity: 0,
              },
              {
                x: 0,
                y: 0,
                rotation: 0,
                opacity: 1,
                duration: 0.78,
                ease: 'power3.out',
                clearProps: 'transform,opacity',
                scrollTrigger: { trigger: '#partenaires', start: 'top 82%', once: true },
              }
            );
          });
        }

        // 10. Section Entreprises B2B (#entreprises) : slide latéral croisé
        const b2bBlocks = gsap.utils.toArray('.gsap-b2b-block', landingRef.current);
        b2bBlocks.forEach((blk, idx) => {
          const dir = idx === 0 ? -1 : 1;
          gsap.fromTo(
            blk,
            { x: isMobile ? 0 : dir * 48, y: isMobile ? 28 : 0, opacity: 0 },
            {
              x: 0,
              y: 0,
              opacity: 1,
              duration: 0.74,
              ease: 'power3.out',
              clearProps: 'transform,opacity',
              scrollTrigger: { trigger: '#entreprises', start: 'top 82%', once: true },
            }
          );
        });

        // 11. Témoignages (#temoignages)
        const testiCards = gsap.utils.toArray('.gsap-testi-card', landingRef.current);
        if (testiCards.length) {
          gsap.fromTo(
            testiCards,
            { y: 50, scale: 0.94, opacity: 0 },
            {
              y: 0,
              scale: 1,
              opacity: 1,
              duration: 0.7,
              stagger: 0.12,
              ease: 'power3.out',
              clearProps: 'transform,opacity',
              scrollTrigger: { trigger: '#temoignages', start: 'top 84%', once: true },
            }
          );
        }

        // 12. Contact (#contact)
        const contactBlocks = gsap.utils.toArray('.gsap-contact-block', landingRef.current);
        contactBlocks.forEach((blk, idx) => {
          const dir = idx === 0 ? -1 : 1;
          gsap.fromTo(
            blk,
            { x: isMobile ? 0 : dir * 36, y: isMobile ? 28 : 16, opacity: 0 },
            {
              x: 0,
              y: 0,
              opacity: 1,
              duration: 0.72,
              ease: 'power3.out',
              clearProps: 'transform,opacity',
              scrollTrigger: { trigger: '#contact', start: 'top 84%', once: true },
            }
          );
        });
      });

      const detachMagnetic = attachMagneticEffect('.gsap-magnetic-cta', landingRef.current, {
        strength: 0.28,
        scale: 1.04,
      });
      const detachSpotlight = attach3DTiltSpotlight('.gsap-tilt-spotlight', landingRef.current, {
        maxTilt: 6,
        liftY: -8,
      });

      return () => {
        detachMagnetic();
        detachSpotlight();
        splitCleanups.forEach((fn) => fn());
        mm?.revert();
      };
    },
    { scope: landingRef, dependencies: [lang] }
  );

  // Animation GSAP dynamique à chaque rotation de mot-clé H1
  useGSAP(
    () => {
      if (prefersReducedMotion() || !rotatingWordRef.current) return;
      gsap.fromTo(
        rotatingWordRef.current,
        { yPercent: 110, opacity: 0, scale: 0.94 },
        {
          yPercent: 0,
          opacity: 1,
          scale: 1,
          duration: 0.52,
          ease: 'back.out(1.4)',
          clearProps: 'transform,opacity',
        }
      );
    },
    { scope: landingRef, dependencies: [currentWordIdx, lang] }
  );

  // Révélation par Clip-Path + dézoom image + Tilt 3D Spotlight sur les espaces recommandés (#featured)
  useGSAP(
    () => {
      if (prefersReducedMotion() || !landingRef.current) return undefined;
      const cards = gsap.utils.toArray('#featured .gsap-featured-card', landingRef.current);
      if (!cards.length) return undefined;

      gsap.fromTo(
        cards,
        { y: 55, opacity: 0 },
        {
          y: 0,
          opacity: 1,
          duration: 0.75,
          stagger: 0.14,
          ease: 'power4.out',
          clearProps: 'transform,opacity',
          scrollTrigger: { trigger: '#featured', start: 'top 84%', once: true },
        }
      );

      cards.forEach((card, idx) => {
        const clipBox = card.querySelector('.gsap-clip-reveal');
        const img = card.querySelector('.gsap-featured-img');
        if (clipBox) {
          gsap.fromTo(
            clipBox,
            { clipPath: 'inset(100% 0% 0% 0%)' },
            {
              clipPath: 'inset(0% 0% 0% 0%)',
              duration: 0.92,
              delay: idx * 0.1,
              ease: 'power4.out',
              clearProps: 'clipPath',
              scrollTrigger: { trigger: '#featured', start: 'top 82%', once: true },
            }
          );
        }
        if (img) {
          gsap.fromTo(
            img,
            { scale: 1.16 },
            {
              scale: 1,
              duration: 1.08,
              delay: idx * 0.1,
              ease: 'power3.out',
              clearProps: 'transform',
              scrollTrigger: { trigger: '#featured', start: 'top 82%', once: true },
            }
          );
        }
      });

      const detachFeaturedTilt = attach3DTiltSpotlight('#featured .space-card', landingRef.current, {
        maxTilt: 6,
        liftY: -8,
      });

      return () => detachFeaturedTilt();
    },
    { scope: landingRef, dependencies: [featuredTenants.length] }
  );

  // Cascade au scroll sur les formations (#formations)
  useGSAP(
    () => {
      if (prefersReducedMotion() || !landingRef.current) return;
      const cards = gsap.utils.toArray('#formations .gsap-formation-card', landingRef.current);
      if (!cards.length) return;
      gsap.fromTo(
        cards,
        { y: 46, scale: 0.94, opacity: 0 },
        {
          y: 0,
          scale: 1,
          opacity: 1,
          duration: 0.64,
          stagger: 0.1,
          ease: 'power3.out',
          clearProps: 'transform,opacity',
          scrollTrigger: { trigger: '#formations', start: 'top 84%', once: true },
        }
      );
    },
    { scope: landingRef, dependencies: [publicFormations.length] }
  );

  // Bascule 3D verticale fluide des prix au changement Mensuel <-> Trimestriel
  useGSAP(
    () => {
      if (!pricingMountedRef.current) {
        pricingMountedRef.current = true;
        return;
      }
      if (prefersReducedMotion() || !landingRef.current) return;
      gsap.fromTo(
        '.gsap-price-value',
        { y: 16, rotationX: -45, opacity: 0, transformPerspective: 600 },
        {
          y: 0,
          rotationX: 0,
          opacity: 1,
          duration: 0.44,
          stagger: 0.06,
          ease: 'back.out(1.4)',
          clearProps: 'transform,opacity',
        }
      );
    },
    { scope: landingRef, dependencies: [pricingCycle] }
  );

  // Transition douce lors du changement d'onglet Hero ou d'étape du tunnel
  useGSAP(
    () => {
      if (!heroSwitchMountedRef.current) {
        heroSwitchMountedRef.current = true;
        return;
      }
      if (prefersReducedMotion() || !heroDockRef.current) return;
      gsap.fromTo(
        heroDockRef.current,
        { y: 10, opacity: 0 },
        { y: 0, opacity: 1, duration: 0.28, ease: 'power3.out', clearProps: 'transform,opacity' }
      );
    },
    { scope: landingRef, dependencies: [activeHeroTab, selectedCityKey] }
  );

  // Sync ScrollTrigger après changement Dark/Light, Langue FR/EN, onglet, panneau ou données async
  useEffect(() => {
    refreshScrollTriggerDebounced(110);
  }, [dark, lang, activeHeroTab, inspectedLandingPack, selectedCityKey, featuredCityFilter, featuredTenants.length, publicFormations.length]);

  /* CDC v3.0 — 6 Atouts réels DeskyWork SaaS & Marketplace */
  const features = [
    { icon: 'calendar_month', title: t('landing.adv1Title'), desc: t('landing.adv1Desc') },
    { icon: 'timer', title: t('landing.adv2Title'), desc: t('landing.adv2Desc') },
    { icon: 'dashboard', title: t('landing.adv3Title'), desc: t('landing.adv3Desc') },
    { icon: 'receipt_long', title: t('landing.adv4Title'), desc: t('landing.adv4Desc') },
    { icon: 'school', title: t('landing.adv5Title'), desc: t('landing.adv5Desc') },
    { icon: 'public', title: t('landing.adv6Title'), desc: t('landing.adv6Desc') },
  ];

  /* Grille Tarifaire Officielle DESKYWORK - VC LOW (source unique config/plans.js) */
  const isQuarterlyPricing = pricingCycle === 'quarterly';
  const plans = [
    {
      key: 'essentiel',
      badge: 'Gestion complète',
      title: PLANS.essentiel.name,
      priceHt: isQuarterlyPricing ? PLANS.essentiel.prix_trimestriel_ht : PLANS.essentiel.prix_mensuel_ht,
      period: isQuarterlyPricing ? '/ trimestre' : '/ mois',
      desc: PLANS.essentiel.tagline,
      features: [
        'Réservations, Plan 2D & Check-in QR',
        'Membres, Abonnements & Finance',
        'Formations & Rapports standards',
      ],
      cta: 'Essayer gratuitement',
      ctaTo: `/espaces-partenaires?pack=essentiel&cycle=${pricingCycle}`,
      onInspect: () => setInspectedLandingPack((prev) => (prev === 'essentiel' ? null : 'essentiel')),
      isInspected: inspectedLandingPack === 'essentiel',
      highlighted: false,
    },
    {
      key: 'pro',
      badge: 'Recommandé',
      title: PLANS.pro.name,
      priceHt: isQuarterlyPricing ? PLANS.pro.prix_trimestriel_ht : PLANS.pro.prix_mensuel_ht,
      period: isQuarterlyPricing ? '/ trimestre' : '/ mois',
      desc: PLANS.pro.tagline,
      features: [
        'Tout le pack Essentiel inclus',
        'Mise en avant permanente Landing Page',
        'Badge Recommandé + Support prioritaire',
      ],
      cta: 'Choisir Pro',
      ctaTo: `/espaces-partenaires?pack=pro&cycle=${pricingCycle}`,
      onInspect: () => setInspectedLandingPack((prev) => (prev === 'pro' ? null : 'pro')),
      isInspected: inspectedLandingPack === 'pro',
      highlighted: true,
    },
    {
      key: 'premium_custom',
      badge: 'À la carte',
      title: PLANS.premium_custom.name,
      customPriceLabel: 'Sur devis',
      period: '',
      desc: PLANS.premium_custom.tagline,
      features: [
        'Brique Landing Page (10j / 20j / 30j)',
        'Sponsoring Facebook & Instagram',
        'Module Réservation seul (fixe ou commission)',
      ],
      cta: 'Configurer mon pack',
      ctaTo: '/espaces-partenaires?pack=premium_custom',
      onInspect: () => setInspectedLandingPack((prev) => (prev === 'premium_custom' ? null : 'premium_custom')),
      isInspected: inspectedLandingPack === 'premium_custom',
      highlighted: false,
    },
  ];

  const testimonials = [
    { quote: t('landing.testi1Text'), name: t('landing.testi1Name'), role: t('landing.testi1Role'), initial: 'T' },
    { quote: t('landing.testi2Text'), name: t('landing.testi2Name'), role: t('landing.testi2Role'), initial: 'N' },
    { quote: t('landing.testi3Text'), name: t('landing.testi3Name'), role: t('landing.testi3Role'), initial: 'M' },
  ];

  return (
    <>
      {/* ── Styles globaux de la page ── */}
      <style>{`
        html { scroll-behavior:auto; scroll-padding-top:80px; }
        body {
          font-family:'Inter',sans-serif;
          background-color: ${EC.bg};
          color: ${EC.navy};
          transition: background-color .3s ease, color .3s ease;
        }
        .sora { font-family:'Sora',sans-serif !important; }

        /* HERO — Background moderne & lumineux avec overlay subtil */
        .hero-wrap {
          position:relative; min-height:860px; display:flex; align-items:center;
          padding:130px 0 110px;
          background:${dark ? '#0c0b0a' : '#f7f5f0'};
          transition:background .3s ease;
        }
        .hero-bg { position:absolute; inset:0; z-index:0; overflow:hidden; }
        .hero-bg-slide {
          position:absolute; inset:0; opacity:0; transition:opacity 1.2s ease-in-out;
        }
        .hero-bg-slide.active { opacity:1; }
        .hero-bg-slide img {
          width:100%; height:100%; object-fit:cover; display:block;
          filter:${dark ? 'brightness(0.70) saturate(1.15)' : 'brightness(0.94) saturate(1.08)'};
          transition:filter .4s ease;
        }

        /* Effet Ken Burns lent */
        @keyframes kbA {
          0%   { transform: scale(1) translate(0, 0); }
          50%  { transform: scale(1.06) translate(-1%, -1%); }
          100% { transform: scale(1) translate(0, 0); }
        }
        @keyframes kbB {
          0%   { transform: scale(1.06) translate(-1%, 0); }
          50%  { transform: scale(1) translate(1%, -1%); }
          100% { transform: scale(1.06) translate(-1%, 0); }
        }
        .hero-bg-slide.active img.kb-a { animation: kbA 20s ease-in-out infinite alternate; }
        .hero-bg-slide.active img.kb-b { animation: kbB 20s ease-in-out infinite alternate; }

        .hero-shade {
          position:absolute; inset:0; z-index:1;
          background:${dark
          ? 'linear-gradient(180deg, rgba(12,11,10,0.72) 0%, rgba(12,11,10,0.58) 42%, rgba(12,11,10,0.94) 100%)'
          : 'linear-gradient(180deg, rgba(255,255,255,0.78) 0%, rgba(255,255,255,0.58) 42%, rgba(255,255,255,0.95) 100%)'};
          pointer-events:none;
          transition:background .3s ease;
        }
        .hero-vignette {
          position:absolute; inset:0; z-index:1;
          background: radial-gradient(ellipse at 45% 25%, rgba(249,93,0,0.12) 0%, transparent 60%);
          pointer-events:none;
        }

        .hero-content { position:relative; z-index:2; }

        /* Badge live */
        .hero-live-pill {
          display:inline-flex; align-items:center; gap:9px;
          background:${dark ? 'rgba(249,93,0,0.14)' : 'rgba(255,255,255,0.88)'};
          border:1px solid ${dark ? 'rgba(249,93,0,0.35)' : 'rgba(249,93,0,0.3)'};
          box-shadow:0 4px 14px rgba(0,0,0,0.06);
          padding:6px 16px; border-radius:999px;
          backdrop-filter:blur(10px); -webkit-backdrop-filter:blur(10px);
        }
        .live-pulse-dot {
          width:8px; height:8px; border-radius:50%;
          background:#10b981;
          box-shadow:0 0 0 0 rgba(16,185,129,0.7);
          animation:liveGreenPulse 2s infinite;
        }
        @keyframes liveGreenPulse {
          0%   { box-shadow:0 0 0 0 rgba(16,185,129,0.7); }
          70%  { box-shadow:0 0 0 8px rgba(16,185,129,0); }
          100% { box-shadow:0 0 0 0 rgba(16,185,129,0); }
        }
        .live-pill-text {
          font-size:.76rem; font-weight:700;
          letter-spacing:.05em; text-transform:uppercase;
          color:${dark ? '#ffb599' : '#c2410c'};
        }

        /* Titre rotatif H1 */
        .hero-title-h1 {
          font-family:'Sora',sans-serif;
          font-weight:800;
          color:${dark ? '#ffffff' : '#0f172a'};
          font-size:clamp(2.1rem, 4.4vw, 3.5rem);
          line-height:1.15;
          letter-spacing:-.025em;
          margin-top:.85rem;
          margin-bottom:.85rem;
          max-width:880px;
        }
        .rotating-word-container {
          display:inline-flex;
          align-items:baseline;
          position:relative;
          vertical-align:bottom;
          overflow:hidden;
          height:1.22em;
        }
        .rotating-word-active {
          display:inline-block;
          color:#f95d00;
          font-weight:900;
          white-space:nowrap;
        }
        .hero-orb-1, .hero-orb-2 {
          position:absolute;
          border-radius:50%;
          pointer-events:none;
          z-index:1;
          filter:blur(56px);
        }
        .hero-orb-1 {
          width:360px; height:360px;
          top:-60px; right:8%;
          background:radial-gradient(circle, rgba(249,93,0,0.26) 0%, transparent 70%);
        }
        .hero-orb-2 {
          width:300px; height:300px;
          bottom:6%; left:4%;
          background:radial-gradient(circle, rgba(255,138,61,0.2) 0%, transparent 70%);
        }
        .hero-sub-text {
          color:${dark ? '#cbd5e1' : '#334155'};
          font-size:1.05rem;
          line-height:1.68;
          max-width:680px;
        }

        /* Onglets d'intention (Segmented Tabs) */
        .hero-tabs-wrapper { display:flex; align-items:center; }
        .hero-tabs-dock {
          display:inline-flex; align-items:center; padding:5px; gap:4px;
          background:${dark ? 'rgba(30, 26, 23, 0.78)' : 'rgba(255, 255, 255, 0.92)'};
          border:1px solid ${dark ? 'rgba(255, 255, 255, 0.16)' : 'rgba(16, 15, 13, 0.12)'};
          border-radius:999px;
          backdrop-filter:blur(16px); -webkit-backdrop-filter:blur(16px);
          box-shadow:0 8px 24px rgba(0, 0, 0, 0.14);
        }
        .hero-tab-btn {
          display:inline-flex; align-items:center; gap:8px;
          padding:9px 18px; border-radius:999px;
          font-size:.86rem; font-weight:700;
          border:none; background:transparent;
          color:${dark ? '#cbd5e1' : '#475569'};
          cursor:pointer;
          transition:all .22s cubic-bezier(0.16, 1, 0.3, 1);
          white-space:nowrap;
        }
        .hero-tab-btn:hover {
          color:${dark ? '#ffffff' : '#0f172a'};
          background:${dark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.04)'};
        }
        .hero-tab-btn.active {
          background:#f95d00 !important;
          color:#ffffff !important;
          box-shadow:0 4px 16px rgba(249, 93, 0, 0.4);
        }
        .hero-tab-badge {
          font-size:.64rem; font-weight:800;
          letter-spacing:.05em; padding:2px 8px;
          border-radius:999px;
          background:rgba(249, 93, 0, 0.14);
          color:#f95d00;
          transition:background .2s ease, color .2s ease;
        }
        .hero-tab-btn.active .hero-tab-badge {
          background:rgba(255, 255, 255, 0.25);
          color:#ffffff;
        }

        /* Moteur de recherche Hero — Dock Unifié & Élégant */
        .hero-search-dock {
          background:#ffffff;
          border-radius:24px;
          box-shadow:0 24px 60px -12px rgba(0,0,0,0.28), 0 0 0 1px rgba(255,255,255,0.85);
          transition:all .25s ease;
          position:relative;
          overflow:hidden;
        }
        .dark .hero-search-dock {
          background:rgba(26,24,22,0.96);
          box-shadow:0 24px 60px -12px rgba(0,0,0,0.65), 0 0 0 1px rgba(255,255,255,0.12);
        }

        .hero-dock-fields {
          display:grid;
          grid-template-columns: minmax(220px, 1.5fr) minmax(260px, 1.8fr) minmax(130px, 0.9fr) minmax(110px, 0.8fr) auto auto;
          align-items:center;
          padding:8px 12px;
          gap:6px;
        }
        @media(max-width:1199px) {
          .hero-dock-fields {
            grid-template-columns:1fr 1fr;
            gap:10px; padding:14px;
          }
        }
        @media(max-width:640px) {
          .hero-dock-fields {
            grid-template-columns:1fr;
            gap:10px; padding:14px;
          }
        }

        .hero-dock-cell {
          display:flex; align-items:center; gap:10px;
          padding:10px 14px; height:58px;
          border-radius:14px;
          transition:background .18s ease;
          position:relative;
        }
        .hero-dock-cell:hover, .hero-dock-cell:focus-within {
          background:${dark ? 'rgba(255,255,255,0.06)' : 'rgba(249,93,0,0.04)'};
        }
        @media(min-width:1200px) {
          .hero-dock-cell:not(:last-child):not(.no-divider)::after {
            content:''; position:absolute; right:0; top:20%; height:60%; width:1px;
            background:${dark ? 'rgba(255,255,255,0.1)' : 'rgba(16,15,13,0.08)'};
          }
        }
        @media(max-width:1199px) {
          .hero-dock-cell {
            border:1px solid ${dark ? 'rgba(255,255,255,0.1)' : 'rgba(0,13,35,0.08)'};
          }
        }

        .hero-cell-icon {
          width:36px; height:36px; border-radius:10px;
          background:rgba(249,93,0,0.1); color:#f95d00;
          display:flex; align-items:center; justify-content:center;
          flex-shrink:0;
        }
        .hero-cell-meta { flex:1; min-width:0; }
        .hero-cell-label {
          font-size:.65rem; font-weight:800;
          text-transform:uppercase; letter-spacing:.08em;
          color:${dark ? '#94a3b8' : '#64748b'};
          display:block; line-height:1.1; margin-bottom:2px;
        }
        .hero-cell-input, .hero-cell-select {
          border:none !important; outline:none !important;
          background:transparent !important; width:100%;
          font-size:.9rem; font-weight:600;
          color:${dark ? '#fbffff' : '#0f172a'};
          padding:0;
        }
        .hero-cell-input::placeholder {
          color:${dark ? '#64748b' : '#94a3b8'}; font-weight:500; font-size:.85rem;
        }
        .hero-cell-select {
          cursor:pointer; appearance:none; -webkit-appearance:none;
          padding-right:18px; font-size:.85rem;
          background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%23f95d00' stroke-width='2.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E");
          background-repeat:no-repeat; background-position:right center;
        }

        /* Bouton Filtres trigger */
        .btn-filter-trigger {
          height:52px; padding:0 18px;
          border-radius:14px;
          border:1.5px solid ${dark ? 'rgba(255,255,255,0.15)' : 'rgba(0,0,0,0.1)'};
          background:${dark ? 'rgba(255,255,255,0.06)' : '#ffffff'};
          color:${dark ? '#cbd5e1' : '#334155'};
          font-weight:700; font-size:.88rem;
          display:inline-flex; align-items:center; gap:8px;
          cursor:pointer; transition:all .2s ease;
          user-select:none;
        }
        .btn-filter-trigger:hover {
          border-color:#f95d00; color:#f95d00;
          background:${dark ? 'rgba(249,93,0,0.1)' : 'rgba(249,93,0,0.04)'};
        }
        .btn-filter-trigger.active {
          border-color:#f95d00;
          background:${dark ? 'rgba(249,93,0,0.18)' : '#fff7ed'};
          color:#ea580c;
        }
        .filter-badge-count {
          min-width:20px; height:20px; padding:0 6px; border-radius:10px;
          background:#f95d00; color:#fff;
          font-size:.72rem; font-weight:800;
          display:inline-flex; align-items:center; justify-content:center;
        }

        /* CTA principal shimmer */
        .btn-hero-cta {
          height:52px; padding:0 24px;
          border-radius:14px; border:none;
          background:linear-gradient(135deg, #f95d00 0%, #ff7624 100%);
          color:#ffffff !important; font-weight:700; font-size:.95rem;
          cursor:pointer; display:inline-flex; align-items:center; justify-content:center;
          gap:8px; box-shadow:0 8px 24px rgba(249,93,0,0.38);
          transition:all .22s ease; position:relative; overflow:hidden;
          white-space:nowrap;
        }
        .btn-hero-cta::before {
          content:''; position:absolute; top:0; left:-100%; width:60%; height:100%;
          background:linear-gradient(90deg, transparent, rgba(255,255,255,0.28), transparent);
          transform:skewX(-25deg); transition:all .75s ease;
        }
        .btn-hero-cta:hover {
          background:linear-gradient(135deg, #ff7624 0%, #f95d00 100%);
          transform:translateY(-1px) scale(1.02);
          box-shadow:0 12px 30px rgba(249,93,0,0.52);
        }
        .btn-hero-cta:hover::before { left:150%; }
        .btn-hero-cta:hover .cta-arrow { transform:translateX(3px); }
        .cta-arrow { transition:transform .2s ease; }

        /* Tiroir de filtres intégrés dans le dock — Version Premium */
        .hero-dock-expandable-filters {
          padding: 22px 26px 20px;
          border-top: 1.5px solid ${dark ? 'rgba(255,255,255,0.08)' : 'rgba(249,93,0,0.12)'};
          background: ${dark ? 'linear-gradient(180deg, rgba(28,24,21,0.98) 0%, rgba(19,17,15,0.99) 100%)' : 'linear-gradient(180deg, #ffffff 0%, #faf8f5 100%)'};
          border-bottom-left-radius: 24px;
          border-bottom-right-radius: 24px;
          animation: expandFilterTray .25s cubic-bezier(.16,1,.3,1) both;
          box-shadow: ${dark ? '0 12px 32px rgba(0,0,0,0.45)' : '0 16px 36px rgba(0,0,0,0.06)'};
        }
        @keyframes expandFilterTray {
          0% { opacity: 0; transform: translateY(-8px); }
          100% { opacity: 1; transform: translateY(0); }
        }

        .filter-drawer-header {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          margin-bottom: 18px;
          padding-bottom: 14px;
          border-bottom: 1px solid ${dark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)'};
        }
        .filter-drawer-title-group {
          display: flex;
          align-items: center;
          gap: 12px;
        }
        .filter-drawer-icon-box {
          width: 36px;
          height: 36px;
          border-radius: 10px;
          background: ${dark ? 'rgba(249,93,0,0.18)' : '#fff3eb'};
          color: #f95d00;
          display: flex;
          align-items: center;
          justify-content: center;
          border: 1px solid rgba(249,93,0,0.2);
          flex-shrink: 0;
        }
        .filter-drawer-title {
          font-family: 'Sora', sans-serif;
          font-size: .92rem;
          font-weight: 800;
          letter-spacing: .01em;
          color: ${dark ? '#f8fafc' : '#0f172a'};
          margin: 0 0 2px 0;
        }
        .filter-drawer-subtitle {
          font-size: .78rem;
          color: ${dark ? '#94a3b8' : '#64748b'};
          margin: 0;
        }

        .btn-filter-reset {
          display: inline-flex;
          align-items: center;
          gap: 4px;
          background: transparent;
          border: none;
          color: #f95d00;
          font-size: .78rem;
          font-weight: 700;
          cursor: pointer;
          padding: 6px 10px;
          border-radius: 8px;
          transition: all .2s;
        }
        .btn-filter-reset:hover {
          background: rgba(249,93,0,0.1);
        }
        .btn-filter-close-pill {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          background: ${dark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.04)'};
          border: 1px solid ${dark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.08)'};
          color: ${dark ? '#cbd5e1' : '#475569'};
          font-size: .78rem;
          font-weight: 700;
          cursor: pointer;
          padding: 6px 14px;
          border-radius: 100px;
          transition: all .2s;
        }
        .btn-filter-close-pill:hover {
          color: #f95d00;
          border-color: #f95d00;
          background: rgba(249,93,0,0.06);
        }

        .filter-chips-grid {
          display: flex;
          flex-wrap: wrap;
          gap: 10px;
          margin-bottom: 16px;
        }
        .filter-chip-pill {
          display: inline-flex;
          align-items: center;
          gap: 9px;
          padding: 9px 16px;
          border-radius: 14px;
          font-size: .86rem;
          font-weight: 600;
          cursor: pointer;
          transition: all .2s cubic-bezier(0.16, 1, 0.3, 1);
          background: ${dark ? 'rgba(255,255,255,0.05)' : '#ffffff'};
          border: 1.5px solid ${dark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.08)'};
          color: ${dark ? '#cbd5e1' : '#334155'};
          box-shadow: 0 1px 3px rgba(0,0,0,0.03);
          user-select: none;
        }
        .filter-chip-pill:hover {
          border-color: #f95d00;
          color: #f95d00;
          transform: translateY(-2px);
          box-shadow: 0 6px 16px rgba(249,93,0,0.14);
        }
        .filter-chip-pill .chip-icon {
          font-size: 19px;
          color: ${dark ? '#94a3b8' : '#64748b'};
          transition: color .2s;
        }
        .filter-chip-pill:hover .chip-icon {
          color: #f95d00;
        }
        .filter-chip-pill .chip-plus-badge {
          width: 18px;
          height: 18px;
          border-radius: 50%;
          background: ${dark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.05)'};
          color: ${dark ? '#94a3b8' : '#64748b'};
          display: inline-flex;
          align-items: center;
          justify-content: center;
          margin-left: 2px;
          transition: all .2s;
        }
        .filter-chip-pill:hover .chip-plus-badge {
          background: rgba(249,93,0,0.15);
          color: #f95d00;
        }
        .filter-chip-pill.active {
          background: ${dark ? 'rgba(249,93,0,0.18)' : '#fff7ed'};
          border-color: #f95d00;
          color: #ea580c;
          font-weight: 700;
          box-shadow: 0 4px 14px rgba(249,93,0,0.2);
          transform: translateY(-1px);
        }
        .filter-chip-pill.active .chip-icon {
          color: #f95d00;
        }
        .filter-chip-pill.active .chip-check-badge {
          width: 18px;
          height: 18px;
          border-radius: 50%;
          background: #f95d00;
          color: #ffffff;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          margin-left: 2px;
        }

        .filter-timeslot-row {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 12px;
          padding: 12px 14px;
          border-radius: 12px;
          background: ${dark ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.02)'};
          border: 1px dashed ${dark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.08)'};
          margin-bottom: 14px;
        }
        .filter-timeslot-label {
          display: inline-flex;
          align-items: center;
          gap: 8px;
          font-size: .82rem;
          font-weight: 700;
          color: ${dark ? '#cbd5e1' : '#334155'};
        }
        .filter-time-capsule {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          background: ${dark ? 'rgba(255,255,255,0.06)' : '#ffffff'};
          border: 1px solid ${dark ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.12)'};
          padding: 5px 10px;
          border-radius: 8px;
        }
        .filter-time-input {
          border: none;
          background: transparent;
          font-size: .82rem;
          font-weight: 700;
          color: ${dark ? '#f8fafc' : '#0f172a'};
          outline: none;
          cursor: pointer;
        }

        .filter-drawer-footer {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          padding-top: 14px;
          border-top: 1px solid ${dark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)'};
        }
        .filter-counter-text {
          font-size: .82rem;
          font-weight: 600;
          color: ${dark ? '#94a3b8' : '#64748b'};
        }
        .btn-apply-filter {
          display: inline-flex;
          align-items: center;
          gap: 8px;
          height: 40px;
          padding: 0 20px;
          border-radius: 12px;
          border: none;
          background: linear-gradient(135deg, #f95d00 0%, #ff7624 100%);
          color: #ffffff;
          font-weight: 700;
          font-size: .86rem;
          cursor: pointer;
          box-shadow: 0 4px 14px rgba(249,93,0,0.3);
          transition: all .2s;
        }
        .btn-apply-filter:hover {
          background: linear-gradient(135deg, #ff7624 0%, #f95d00 100%);
          transform: translateY(-1px);
          box-shadow: 0 6px 20px rgba(249,93,0,0.45);
        }

        /* Formations dock */
        .formations-dock-fields {
          display:grid;
          grid-template-columns:1.5fr 1.2fr 1fr auto;
          align-items:center;
          padding:8px 12px;
          gap:8px;
        }
        @media(max-width:991px) {
          .formations-dock-fields { grid-template-columns:1fr; }
        }

        /* B2B Card */
        .b2b-hero-card {
          padding:28px 32px;
          background:${dark ? 'rgba(26,24,22,0.96)' : '#ffffff'};
          border-radius:24px;
          box-shadow:0 24px 60px -12px rgba(0,0,0,0.35), 0 0 0 1px rgba(249,93,0,0.2);
        }
        .b2b-card-badge {
          display:inline-flex; align-items:center; gap:6px;
          background:rgba(249,93,0,0.12); color:#f95d00;
          border:1px solid rgba(249,93,0,0.25);
          font-size:.72rem; font-weight:800; text-transform:uppercase;
          letter-spacing:.08em; padding:4px 12px; border-radius:999px;
        }

        /* Barre de réassurance Hero */
        .hero-reassurance-bar {
          display:flex; flex-wrap:wrap; align-items:center; gap:14px;
          padding:10px 20px; border-radius:999px;
          background:${dark ? 'rgba(255, 255, 255, 0.05)' : 'rgba(255, 255, 255, 0.78)'};
          backdrop-filter:blur(12px); -webkit-backdrop-filter:blur(12px);
          border:1px solid ${dark ? 'rgba(255, 255, 255, 0.12)' : 'rgba(16, 15, 13, 0.08)'};
          box-shadow:0 6px 18px rgba(0,0,0,0.06);
          width:fit-content;
        }
        .reassurance-item {
          display:inline-flex; align-items:center; gap:6px;
          font-size:.78rem; font-weight:700;
          color:${dark ? '#e2e8f0' : '#1e293b'};
        }
        .reassurance-separator {
          width:4px; height:4px; border-radius:50%;
          background:rgba(249, 93, 0, 0.6);
        }
        @media(max-width:640px) {
          .hero-reassurance-bar {
            border-radius:18px; flex-direction:column; align-items:flex-start;
            gap:8px; padding:12px 18px;
          }
          .reassurance-separator { display:none; }
        }

        /* Boutons d'action B2B Hero */
        .btn-primary-hero {
          background:linear-gradient(135deg, #f95d00 0%, #ff7624 100%);
          color:#ffffff !important; border:none; border-radius:14px;
          padding:13px 26px; font-weight:700; font-size:.95rem;
          text-decoration:none !important; transition:all .25s ease;
          display:inline-flex; align-items:center; gap:8px;
          box-shadow:0 8px 24px rgba(249,93,0,.45);
        }
        .btn-primary-hero:hover {
          background:linear-gradient(135deg, #ff7624 0%, #f95d00 100%);
          transform:translateY(-2px);
          box-shadow:0 14px 32px rgba(249,93,0,.6);
        }
        .btn-ghost-hero {
          background:${dark ? 'rgba(255,255,255,0.08)' : '#ffffff'};
          color:${dark ? '#ffffff' : '#100f0d'} !important;
          border:1.5px solid ${dark ? 'rgba(255,255,255,0.2)' : 'rgba(16,15,13,0.15)'};
          border-radius:14px; padding:13px 24px; font-weight:700;
          font-size:.95rem; text-decoration:none !important;
          transition:all .25s ease; display:inline-flex;
          align-items:center; gap:8px; box-shadow:0 6px 18px rgba(0,0,0,.08);
        }
        .btn-ghost-hero:hover {
          border-color:#f95d00; color:#f95d00 !important;
          transform:translateY(-2px);
        }

        /* Flèches slideshow */
        .hero-arrow {
          position:absolute; top:50%; transform:translateY(-50%); z-index:2;
          width:44px; height:44px; border-radius:50%;
          background:rgba(16,15,13,.45); border:1.5px solid rgba(255,255,255,.28);
          color:#fff; display:flex; align-items:center; justify-content:center;
          cursor:pointer; transition:all .2s; backdrop-filter:blur(8px);
          -webkit-backdrop-filter:blur(8px);
        }
        .hero-arrow:hover {
          background:#f95d00; border-color:#f95d00;
          transform:translateY(-50%) scale(1.08);
          box-shadow:0 8px 22px rgba(249,93,0,.45);
        }
        .hero-arrow.prev { left:24px; }
        .hero-arrow.next { right:24px; }

        /* TRUST BAR — 2 LOGOS EN CERCLE (STATIQUES) */
        .trust-bar {
          background: ${dark ? '#1a1612' : '#ffedd8'};
          border-top: 1px solid ${dark ? 'rgba(249,93,0,.2)' : 'rgba(249,93,0,.12)'};
          border-bottom: 1px solid ${dark ? 'rgba(249,93,0,.2)' : 'rgba(249,93,0,.12)'};
          transition: background .3s ease;
        }
        .trust-circle-card {
          width: 104px;
          height: 104px;
          border-radius: 50%;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
          text-decoration: none;
          cursor: pointer;
          transition: transform .25s cubic-bezier(0.34, 1.56, 0.64, 1), border-color .25s ease, box-shadow .25s ease;
          position: relative;
          padding: 14px;
          box-sizing: border-box;
        }
        .trust-circle-card:hover {
          transform: translateY(-4px) scale(1.08);
          border-color: #f95d00 !important;
          box-shadow: 0 10px 26px rgba(249,93,0,0.32) !important;
        }
        .trust-circle-card.light-card {
          background: ${dark ? 'rgba(255,255,255,0.96)' : '#ffffff'};
          border: 2px solid ${dark ? 'rgba(249,93,0,0.28)' : 'rgba(249,93,0,0.18)'};
          box-shadow: 0 4px 16px rgba(0,0,0,0.06);
        }
        .trust-circle-card.dark-card {
          background: ${dark ? '#0c1222' : '#1e293b'};
          border: 2px solid ${dark ? 'rgba(249,93,0,0.35)' : '#334155'};
          box-shadow: 0 4px 18px rgba(0,0,0,0.22);
        }
        @media (max-width: 640px) {
          .trust-circle-card {
            width: 88px;
            height: 88px;
            padding: 10px;
          }
        }

        /* PARTNER CARD (EXCLUSIVE PARTNERS NERO & THIRTY THREE) */
        .partner-card {
          position: relative;
          background: ${EC.cardBg};
          border: 1.5px solid ${EC.outline};
          border-radius: 24px;
          overflow: hidden;
          display: flex;
          flex-direction: column;
          height: 100%;
          transition: transform 0.28s cubic-bezier(0.16, 1, 0.3, 1), box-shadow 0.28s ease, border-color 0.28s ease;
          box-shadow: ${dark ? '0 12px 32px rgba(0,0,0,0.4)' : '0 12px 32px rgba(15,23,42,0.06)'};
        }
        .partner-card:hover {
          transform: translateY(-6px);
          box-shadow: 0 22px 48px rgba(249,93,0,0.22);
          border-color: rgba(249,93,0,0.5);
        }
        .partner-card .partner-visual {
          width: 100%;
          height: 220px;
          display: flex;
          align-items: center;
          justify-content: center;
          position: relative;
          overflow: hidden;
          padding: 24px 32px;
        }
        .partner-card .partner-tag {
          display: inline-block;
          font-size: 0.78rem;
          font-weight: 600;
          padding: 5px 12px;
          border-radius: 8px;
          background: ${EC.bgLow};
          color: ${EC.navy};
          border: 1px solid ${EC.outline};
        }
        .btn-discover-partner {
          transition: transform 0.2s ease, box-shadow 0.2s ease, background 0.2s ease;
        }
        .btn-discover-partner:hover {
          transform: translateY(-2px);
          box-shadow: 0 12px 28px rgba(249,93,0,0.36) !important;
        }
        .btn-discover-partner:hover .material-symbols-outlined {
          transform: translateX(4px);
        }
        .btn-discover-partner .material-symbols-outlined {
          transition: transform 0.2s ease;
        }

        /* KPI */
        .kpi-strip { background:#100f0d; }

        /* SECTION BADGE */
        .sec-badge {
          display:inline-block; font-size:.72rem; font-weight:800;
          letter-spacing:.12em; text-transform:uppercase;
          color:#f95d00; background:rgba(249,93,0,.12);
          padding:5px 14px; border-radius:100px; margin-bottom:.75rem;
        }
        .sec-badge.inv {
          background:rgba(249,93,0,.22); color:#ffb599; border:1px solid rgba(249,93,0,.45);
        }

        /* SPACE CARD */
        .space-card {
          position:relative; border-radius:24px; overflow:hidden;
          border:1px solid rgba(255,255,255,.08);
          box-shadow:0 8px 32px rgba(0,0,0,.35);
          transition:box-shadow .3s ease, border-color .3s ease;
          transform-style: preserve-3d;
        }
        .space-card:hover { box-shadow:0 20px 52px rgba(249,93,0,.3); border-color:rgba(249,93,0,.55) !important; }
        .space-card img { width:100%; height:100%; object-fit:cover; }
        #featured .space-card h3 a,
        #featured .space-card h3 a[href] {
          color: #ffffff !important;
          transition: color .2s ease;
        }
        #featured .space-card:hover h3 a,
        #featured .space-card h3 a:hover {
          color: #ffb599 !important;
        }
        .partner-card .partner-visual img {
          transition: transform .42s cubic-bezier(.16,1,.3,1);
        }
        .partner-card:hover .partner-visual img {
          transform: scale(1.07);
        }
        .space-overlay {
          position:absolute; inset:0;
          background:linear-gradient(180deg, rgba(16,15,13,.1) 0%, rgba(16,15,13,.75) 65%, #100f0d 100%);
        }
        .space-body { position:absolute; bottom:0; left:0; right:0; padding:1.5rem; z-index:3; }

        /* CTA SECTION */
        .cta-sec {
          background: linear-gradient(135deg, #100f0d 0%, #1f140a 100%);
          position:relative; overflow:hidden;
        }
        .cta-grid {
          position:absolute; inset:0;
          background-image: linear-gradient(to right, rgba(249,93,0,.08) 1px, transparent 1px),
                            linear-gradient(to bottom, rgba(249,93,0,.08) 1px, transparent 1px);
          background-size:48px 48px; pointer-events:none;
        }

        /* INPUT */
        .ec-input {
          width:100%; padding:12px 16px; border-radius:12px;
          border:1.5px solid ${EC.outline};
          background:${EC.cardBg}; color:${EC.navy};
          font-size:.9rem; font-family:'Inter',sans-serif;
          transition:all .2s;
        }
        .ec-input:focus {
          outline:none; border-color:${EC.cobalt};
          box-shadow:0 0 0 3px rgba(249,93,0,.15);
        }

        /* BACK TO TOP */
        .back-to-top {
          position:fixed; bottom:28px; right:28px; z-index:99;
          width:50px; height:50px; border-radius:50%;
          background: #f95d00;
          color:#ffffff; border:none; box-shadow:0 6px 20px rgba(249,93,0,.45);
          display:flex; align-items:center; justify-content:center;
          cursor:pointer; transition:all .25s ease;
        }
        .back-to-top:hover {
          background: #ff7624;
          transform: translateY(-3px) scale(1.05);
          box-shadow:0 10px 28px rgba(249,93,0,.6);
        }

        /* BADGE PROMO */
        @keyframes promoPulse {
          0%,100% { box-shadow:0 4px 14px rgba(249,93,0,.55); }
          50%     { box-shadow:0 6px 22px rgba(249,93,0,.85); }
        }

        @media(max-width:991px) {
          .hero-arrow { display:none; }
        }
        @media(max-width:479px) {
          .hero-wrap { min-height:80vh; padding:80px 0 48px; }
          .btn-primary-hero, .btn-ghost-hero { padding:11px 20px; font-size:.9rem; }
        }

        /* ══ FOOTER STYLES (Dynamic Light & Dark Modes) ══ */
        .ec-footer {
          background: ${dark ? '#0c0e12' : '#f8fafc'} !important;
          border-top: 1px solid ${dark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.08)'} !important;
          color: ${dark ? '#cbd5e1' : '#475569'};
          transition: background .3s ease, border-color .3s ease, color .3s ease;
        }
        .ec-footer .footer-col-title {
          font-family: 'Sora', sans-serif;
          color: ${dark ? '#ffffff' : '#0f172a'} !important;
          font-size: .82rem;
          font-weight: 800;
          text-transform: uppercase;
          letter-spacing: .08em;
          margin-bottom: 1rem;
        }
        .ec-footer .footer-desc {
          color: ${dark ? '#94a3b8' : '#475569'} !important;
          font-size: .9rem;
          line-height: 1.8;
          max-width: 330px;
          margin: 0;
          font-weight: 500;
        }
        .ec-footer a.footer-link {
          color: ${dark ? '#94a3b8' : '#475569'} !important;
          font-weight: 500;
          font-size: .88rem;
          text-decoration: none !important;
          transition: all .2s ease;
          display: inline-block;
        }
        .ec-footer a.footer-link:hover {
          color: #f95d00 !important;
          transform: translateX(3px);
        }
        .ec-footer .soc-btn {
          border: 1px solid ${dark ? 'rgba(255,255,255,0.18)' : 'rgba(0,0,0,0.1)'} !important;
          background: ${dark ? 'rgba(255,255,255,0.05)' : '#ffffff'} !important;
          color: ${dark ? '#ffffff' : '#0f172a'} !important;
          border-radius: 50%;
          width: 40px;
          height: 40px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          text-decoration: none !important;
          box-shadow: ${dark ? 'none' : '0 1px 3px rgba(0,0,0,0.05)'};
          transition: all .2s ease;
        }
        .ec-footer .soc-btn:hover {
          border-color: #f95d00 !important;
          color: #f95d00 !important;
          transform: translateY(-2px);
          box-shadow: 0 4px 12px rgba(249,93,0,0.2) !important;
        }
        .ec-footer .footer-divider {
          border-color: ${dark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.08)'} !important;
          margin: 0;
        }
        .ec-footer .footer-bottom-text {
          color: ${dark ? '#888480' : '#64748b'} !important;
          font-size: .85rem;
          font-weight: 500;
        }

        /* ── AWWWARDS MOTION DESIGN : SPOTLIGHT 3D, MARQUEE & STACKING CARDS ── */
        .gsap-tilt-spotlight,
        #featured .space-card {
          transform-style: preserve-3d;
          will-change: transform;
        }
        .gsap-spotlight-glow {
          position: absolute;
          width: 280px;
          height: 280px;
          margin-left: -140px;
          margin-top: -140px;
          top: 0;
          left: 0;
          border-radius: 50%;
          background: radial-gradient(circle, rgba(249,93,0,0.22) 0%, rgba(255,138,61,0.08) 45%, transparent 72%);
          pointer-events: none;
          opacity: 0;
          z-index: 4;
          will-change: transform, opacity;
        }

        /* Ruban Infini (Marquee réactif au scroll) */
        .marquee-strip {
          position: relative;
          overflow: hidden;
          background: #100f0d;
          border-top: 1px solid rgba(249,93,0,0.24);
          border-bottom: 1px solid rgba(249,93,0,0.24);
          padding: 15px 0;
          user-select: none;
        }
        .marquee-strip::before,
        .marquee-strip::after {
          content: '';
          position: absolute;
          top: 0;
          bottom: 0;
          width: 72px;
          z-index: 2;
          pointer-events: none;
        }
        .marquee-strip::before {
          left: 0;
          background: linear-gradient(90deg, #100f0d 0%, transparent 100%);
        }
        .marquee-strip::after {
          right: 0;
          background: linear-gradient(270deg, #100f0d 0%, transparent 100%);
        }
        .marquee-track {
          display: flex;
          width: max-content;
          will-change: transform;
        }
        .marquee-group {
          display: flex;
          align-items: center;
          gap: 28px;
          padding-right: 28px;
        }
        .marquee-item {
          font-family: 'Sora', sans-serif;
          font-size: 0.78rem;
          font-weight: 800;
          letter-spacing: 0.16em;
          text-transform: uppercase;
          color: #f4efe8;
          white-space: nowrap;
          display: inline-flex;
          align-items: center;
          gap: 28px;
        }
        .marquee-item.accent {
          color: #ff8a3d;
        }
        .marquee-dot {
          width: 6px;
          height: 6px;
          border-radius: 50%;
          background: #f95d00;
          box-shadow: 0 0 10px rgba(249,93,0,0.85);
          flex-shrink: 0;
        }

        /* Section épinglée Storytelling (Desktop pin + Mobile normal flow) */
        .story-progress-shell {
          width: 100%;
          height: 6px;
          border-radius: 999px;
          background: ${dark ? 'rgba(255,255,255,0.1)' : 'rgba(16,15,13,0.1)'};
          overflow: hidden;
        }
        .gsap-story-progress {
          width: 100%;
          height: 100%;
          border-radius: 999px;
          background: linear-gradient(90deg, #f95d00 0%, #ffb599 100%);
          transform-origin: left center;
          transform: scaleX(0.25);
        }
        .story-deck {
          display: flex;
          flex-direction: column;
          gap: 16px;
        }
        .gsap-stack-card {
          position: relative;
          border-radius: 26px;
          padding: 2rem;
          background: ${dark ? 'linear-gradient(145deg, #1b1815 0%, #141210 100%)' : '#ffffff'};
          border: 1.5px solid ${dark ? 'rgba(249,93,0,0.28)' : 'rgba(16,15,13,0.1)'};
          box-shadow: ${dark ? '0 22px 54px rgba(0,0,0,0.48)' : '0 20px 48px rgba(16,15,13,0.09)'};
          display: flex;
          flex-direction: column;
          justify-content: space-between;
          will-change: transform, opacity;
        }
        @media (min-width: 992px) {
          .story-deck {
            position: relative;
            height: 368px;
            display: block;
            overflow: hidden;
            border-radius: 26px;
          }
          .gsap-stack-card {
            position: absolute;
            inset: 0;
            padding: 2.35rem;
          }
        }
      `}</style>

      <div ref={landingRef} className="landing-gsap-root">
      {/* ══ NAVBAR ══ */}
      <Navbar session={session} />

      {/* ══════════════════════════════════════════════════════════════════════
          SECTION 1 — HERO & TROUVER UN ESPACE (#search / #marketplace / #top)
      ══════════════════════════════════════════════════════════════════════ */}
      <section id="search" className="hero-wrap">
        <span id="marketplace" style={{ position: 'absolute', top: 0 }} />
        <span id="top" style={{ position: 'absolute', top: 0 }} />

        {/* Slideshow plein écran en arrière-plan */}
        <div className="hero-bg" onMouseEnter={() => setHovering(true)} onMouseLeave={() => setHovering(false)}>
          {HERO_SLIDES.map((s, i) => (
            <div key={s.src} className={`hero-bg-slide ${i === slide ? 'active' : ''}`} aria-hidden={i !== slide}>
              <img
                src={s.src}
                alt={''}
                loading={i === 0 ? 'eager' : 'lazy'}
                className={i % 2 === 0 ? 'kb-a' : 'kb-b'}
              />
            </div>
          ))}
        </div>
        <div className="hero-shade" />
        <div className="hero-vignette" />
        <div className="hero-orb-1" aria-hidden="true" />
        <div className="hero-orb-2" aria-hidden="true" />

        <div className="hero-content container hero-parallax-fg">
          <div className="row align-items-center g-4">
            <div className="col-lg-12">
              {/* Badge live temps réel */}
              <div className="hero-live-pill mb-3 gsap-hero-badge">
                <span className="live-pulse-dot" />
                <span className="live-pill-text">{t('landing.liveBadge')}</span>
              </div>

              {/* H1 avec SplitText + rotation de mot-clé fluide */}
              <h1 className="hero-title-h1 gsap-hero-title">
                <span className="hero-split-text">{t('landing.heroTitlePrefix')}</span>&nbsp;
                <span className="rotating-word-container">
                  <span ref={rotatingWordRef} key={currentWordIdx} className="rotating-word-active">
                    {rotatingWords[currentWordIdx]}
                  </span>
                </span>&nbsp;
                <span className="hero-split-text">{t('landing.heroTitleSuffix')}</span>
              </h1>

              {/* Sous-titre bénéfice */}
              <p className="hero-sub-text gsap-hero-sub mb-4">
                {t('landing.heroSubtext')}
              </p>

              {/* ── SYSTÈME D'ONGLETS D'INTENTION (Segmented Tabs) ── */}
              <div className="hero-tabs-wrapper mb-3 gsap-hero-tabs">
                <div className="hero-tabs-dock">
                  <button
                    type="button"
                    onClick={() => setActiveHeroTab('espaces')}
                    className={`hero-tab-btn ${activeHeroTab === 'espaces' ? 'active' : ''}`}
                  >
                    <span className="material-symbols-outlined" style={{ fontSize: 18 }}>meeting_room</span>
                    <span>{t('landing.tabSpaces')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveHeroTab('formations')}
                    className={`hero-tab-btn ${activeHeroTab === 'formations' ? 'active' : ''}`}
                  >
                    <span className="material-symbols-outlined" style={{ fontSize: 18 }}>school</span>
                    <span>{t('landing.tabWorkshops')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveHeroTab('b2b')}
                    className={`hero-tab-btn ${activeHeroTab === 'b2b' ? 'active' : ''}`}
                  >
                    <span className="material-symbols-outlined" style={{ fontSize: 18 }}>domain</span>
                    <span>{t('landing.tabB2B')}</span>
                    <span className="hero-tab-badge">PRO</span>
                  </button>
                </div>
              </div>

              {/* ── CONTENU DYNAMIQUE SELON L'ONGLET SÉLECTIONNÉ ── */}
              <div ref={heroDockRef} className="gsap-hero-dock">
              {activeHeroTab === 'espaces' && (
                <div style={{ maxWidth: 980, width: '100%' }}>
                  <div
                    className="hero-search-dock"
                    style={{
                      padding: '1.25rem 1.35rem',
                      borderRadius: 22,
                    }}
                  >
                    {/* Indicateur de progression 3 étapes */}
                    <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 pb-3 mb-3" style={{ borderBottom: `1px solid ${dark ? 'rgba(255,255,255,0.08)' : 'rgba(16,15,13,0.08)'}` }}>
                      <div className="d-flex flex-wrap align-items-center gap-2">
                        {[
                          { num: 1, label: 'Ville', done: Boolean(selectedCityKey) },
                          { num: 2, label: 'Coworking', done: Boolean(selectedBookingTenant) },
                          { num: 3, label: 'Réservation', done: Boolean(selectedBookingTenant) },
                        ].map((st, idx) => {
                          const isCurrent =
                            (st.num === 1 && !selectedCityKey) ||
                            (st.num === 2 && Boolean(selectedCityKey) && !selectedBookingTenant) ||
                            (st.num === 3 && Boolean(selectedBookingTenant));
                          return (
                            <React.Fragment key={st.num}>
                              {idx > 0 && (
                                <span className="material-symbols-outlined" style={{ fontSize: 16, color: dark ? '#6b6761' : '#cbd5e1' }}>
                                  chevron_right
                                </span>
                              )}
                              <button
                                type="button"
                                disabled={st.num === 2 && !selectedCityKey || st.num === 3 && !selectedBookingTenant}
                                onClick={() => {
                                  if (st.num === 1) {
                                    setSelectedCityKey('');
                                    setSelectedBookingTenant(null);
                                  } else if (st.num === 2 && selectedCityKey) {
                                    setSelectedBookingTenant(null);
                                  }
                                }}
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 6,
                                  padding: '5px 12px',
                                  borderRadius: 999,
                                  border: `1.5px solid ${isCurrent ? '#f95d00' : (st.done ? '#10b981' : (dark ? 'rgba(255,255,255,0.12)' : '#e2e8f0'))}`,
                                  background: isCurrent
                                    ? '#f95d00'
                                    : st.done
                                      ? (dark ? 'rgba(16,185,129,0.15)' : '#ecfdf5')
                                      : 'transparent',
                                  color: isCurrent
                                    ? '#ffffff'
                                    : st.done
                                      ? (dark ? '#6ee7b7' : '#047857')
                                      : (dark ? '#a8a29e' : '#64748b'),
                                  fontSize: '.76rem',
                                  fontWeight: 800,
                                  cursor: (st.num === 1 || (st.num === 2 && selectedCityKey)) ? 'pointer' : 'default',
                                }}
                              >
                                <span>{st.done && !isCurrent ? '✓' : st.num}.</span>
                                <span>{st.label}</span>
                              </button>
                            </React.Fragment>
                          );
                        })}
                      </div>

                      {selectedCityObj && (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedCityKey('');
                            setSelectedBookingTenant(null);
                          }}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                            background: 'transparent',
                            border: 'none',
                            color: '#f95d00',
                            fontSize: '.78rem',
                            fontWeight: 700,
                            cursor: 'pointer',
                            padding: '4px 6px',
                          }}
                        >
                          <span className="material-symbols-outlined" style={{ fontSize: 16 }}>arrow_back</span>
                          <span>Changer de ville ({selectedCityObj.label})</span>
                        </button>
                      )}
                    </div>

                    {/* ÉTAPE 1 : Sélection dynamique d'une ville disposant d'espaces actifs */}
                    {!selectedCityKey && (
                      <div>
                        <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3">
                          <div className="d-flex align-items-center gap-2">
                            <span className="material-symbols-outlined" style={{ fontSize: 20, color: '#f95d00' }}>location_on</span>
                            <span className="sora fw-bold" style={{ color: EC.navy, fontSize: '.95rem' }}>
                              Étape 1 — Choisissez une ville disponible
                            </span>
                          </div>
                          {activeCities.length > 6 && (
                            <input
                              type="text"
                              value={citySearchFilter}
                              onChange={(e) => setCitySearchFilter(e.target.value)}
                              placeholder="Filtrer une ville..."
                              style={{
                                padding: '6px 12px',
                                borderRadius: 10,
                                border: `1px solid ${EC.outline}`,
                                background: dark ? 'rgba(255,255,255,0.05)' : '#f8fafc',
                                color: EC.navy,
                                fontSize: '.8rem',
                                outline: 'none',
                              }}
                            />
                          )}
                        </div>

                        {filteredCityOptions.length === 0 ? (
                          <div className="text-center py-3" style={{ color: EC.muted, fontSize: '.86rem' }}>
                            Aucune ville avec des espaces actifs trouvée pour cette recherche.
                          </div>
                        ) : (
                          <div className="d-flex flex-wrap gap-2">
                            {filteredCityOptions.map((city) => (
                              <button
                                key={city.key}
                                type="button"
                                onClick={() => {
                                  setSelectedCityKey(city.key);
                                  setSelectedBookingTenant(null);
                                }}
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 8,
                                  padding: '10px 16px',
                                  borderRadius: 14,
                                  border: `1.5px solid ${EC.outline}`,
                                  background: dark ? 'rgba(255,255,255,0.04)' : '#ffffff',
                                  color: EC.navy,
                                  fontWeight: 700,
                                  fontSize: '.86rem',
                                  cursor: 'pointer',
                                  transition: 'all .18s ease',
                                }}
                                onMouseEnter={(e) => {
                                  e.currentTarget.style.borderColor = '#f95d00';
                                  e.currentTarget.style.color = '#f95d00';
                                }}
                                onMouseLeave={(e) => {
                                  e.currentTarget.style.borderColor = EC.outline;
                                  e.currentTarget.style.color = EC.navy;
                                }}
                              >
                                <span className="material-symbols-outlined" style={{ fontSize: 17, color: '#f95d00' }}>location_city</span>
                                <span>{city.label}</span>
                                <span
                                  style={{
                                    padding: '2px 8px',
                                    borderRadius: 999,
                                    fontSize: '.72rem',
                                    fontWeight: 800,
                                    background: EC.cobaltLight,
                                    color: '#f95d00',
                                  }}
                                >
                                  {city.coworkings.length} coworking{city.coworkings.length > 1 ? 's' : ''}
                                </span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {/* ÉTAPE 2 & 3 : Sélection d'un coworking dans la ville → Redirection réservation */}
                    {selectedCityObj && (
                      <div>
                        <div className="d-flex align-items-center gap-2 mb-3">
                          <span className="material-symbols-outlined" style={{ fontSize: 20, color: '#f95d00' }}>apartment</span>
                          <span className="sora fw-bold" style={{ color: EC.navy, fontSize: '.95rem' }}>
                            Étape 2 — Sélectionnez un coworking à {selectedCityObj.label} pour réserver
                          </span>
                        </div>

                        <div className="row g-3" style={{ maxHeight: 330, overflowY: 'auto', paddingRight: 2 }}>
                          {filteredCityCoworkings.map((cw) => {
                            const rateInfo = minSpaceByTenant.get(cw.id);
                            const minPrice = rateInfo ? rateInfo.amount : Number(cw.min_tarif_horaire || 0);
                            const minMode = rateInfo ? rateInfo.mode : (cw.min_tarif_horaire_tax_mode || 'TTC');
                            const thumb = cw.cover_url || cw.logo_url || '/images/coworking/space-1.jpg';
                            return (
                              <div key={cw.id} className="col-12 col-md-6">
                                <button
                                  type="button"
                                  onClick={() => handleReserveTenant(cw)}
                                  className="w-100 text-start p-2.5 rounded-4 d-flex align-items-center gap-3"
                                  style={{
                                    background: dark ? 'rgba(255,255,255,0.04)' : '#ffffff',
                                    border: `1.5px solid ${EC.outline}`,
                                    cursor: 'pointer',
                                    transition: 'all .18s ease',
                                  }}
                                  onMouseEnter={(e) => {
                                    e.currentTarget.style.borderColor = '#f95d00';
                                    e.currentTarget.style.boxShadow = '0 6px 18px rgba(249,93,0,0.14)';
                                  }}
                                  onMouseLeave={(e) => {
                                    e.currentTarget.style.borderColor = EC.outline;
                                    e.currentTarget.style.boxShadow = 'none';
                                  }}
                                >
                                  <img
                                    src={thumb}
                                    alt={cw.nom}
                                    style={{
                                      width: 68,
                                      height: 68,
                                      borderRadius: 12,
                                      objectFit: 'cover',
                                      flexShrink: 0,
                                    }}
                                  />
                                  <div style={{ flex: 1, minWidth: 0 }}>
                                    <div className="d-flex align-items-center gap-1.5 flex-wrap mb-0.5">
                                      <span className="sora fw-bold text-truncate" style={{ color: EC.navy, fontSize: '.9rem' }}>
                                        {cw.nom}
                                      </span>
                                      {cw.is_featured && (
                                        <span style={{
                                          fontSize: '.64rem', fontWeight: 800, padding: '2px 7px',
                                          borderRadius: 999, background: EC.cobaltLight, color: '#f95d00',
                                        }}>
                                          {cw.featured_badge || 'Recommandé'}
                                        </span>
                                      )}
                                    </div>
                                    <div className="text-truncate" style={{ color: EC.muted, fontSize: '.76rem' }}>
                                      {cw.adresse || cw.ville}
                                    </div>
                                    <div className="d-flex align-items-center justify-content-between gap-2 mt-1.5">
                                      <span style={{ color: EC.muted, fontSize: '.74rem', fontWeight: 600 }}>
                                        {cw.effective_space_count} espace{cw.effective_space_count > 1 ? 's' : ''} actif{cw.effective_space_count > 1 ? 's' : ''}
                                        {minPrice > 0 ? ` · Dès ${formatDT(minPrice)} ${minMode}/h` : ''}
                                      </span>
                                      <span
                                        className="d-inline-flex align-items-center gap-1"
                                        style={{ color: '#f95d00', fontSize: '.76rem', fontWeight: 800, flexShrink: 0 }}
                                      >
                                        Réserver
                                        <span className="material-symbols-outlined" style={{ fontSize: 15 }}>arrow_forward</span>
                                      </span>
                                    </div>
                                  </div>
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {activeHeroTab === 'formations' && (
                <div className="hero-search-dock" style={{ maxWidth: 980 }}>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const el = document.getElementById('formations');
                      if (el) scrollToSection(el, { offsetY: 85 });
                    }}
                    className="formations-dock-fields"
                  >
                    {/* 1. Mot-clé / Thématique */}
                    <div className="hero-dock-cell">
                      <div className="hero-cell-icon">
                        <span className="material-symbols-outlined" style={{ fontSize: 20 }}>search</span>
                      </div>
                      <div className="hero-cell-meta">
                        <label className="hero-cell-label">{t('landing.keywordLabel')}</label>
                        <input
                          type="text"
                          value={searchFormationKeyword}
                          onChange={(e) => { captureFormationsFlip(); setSearchFormationKeyword(e.target.value); }}
                          placeholder="React, Marketing, IA..."
                          className="hero-cell-input"
                        />
                      </div>
                    </div>

                    {/* 2. Ville */}
                    <div className="hero-dock-cell">
                      <div className="hero-cell-icon">
                        <span className="material-symbols-outlined" style={{ fontSize: 20 }}>location_on</span>
                      </div>
                      <div className="hero-cell-meta">
                        <label className="hero-cell-label">{t('landing.city')}</label>
                        <input
                          list="deskywork-villes"
                          value={searchFormationVille}
                          onChange={(e) => { captureFormationsFlip(); setSearchFormationVille(e.target.value); }}
                          placeholder="Tunis, Sousse..."
                          className="hero-cell-input"
                        />
                        <datalist id="deskywork-villes">
                          {villesDisponibles.map((v) => <option key={v} value={v} />)}
                        </datalist>
                      </div>
                    </div>

                    {/* 3. Date */}
                    <div className="hero-dock-cell no-divider">
                      <div className="hero-cell-icon">
                        <span className="material-symbols-outlined" style={{ fontSize: 20 }}>calendar_month</span>
                      </div>
                      <div className="hero-cell-meta">
                        <label className="hero-cell-label">{t('landing.date')}</label>
                        <input
                          type="date"
                          min={getTodayTunisYmd()}
                          value={searchFormationDate}
                          onChange={(e) => { captureFormationsFlip(); setSearchFormationDate(e.target.value); }}
                          className="hero-cell-input"
                        />
                      </div>
                    </div>

                    {/* 4. CTA Formations */}
                    <div style={{ padding: '4px' }}>
                      <button type="submit" className="btn-hero-cta gsap-magnetic-cta">
                        <span>{t('landing.ctaExploreWorkshops')}</span>
                        <span className="material-symbols-outlined cta-arrow" style={{ fontSize: 20 }}>arrow_forward</span>
                      </button>
                    </div>
                  </form>
                </div>
              )}

              {activeHeroTab === 'b2b' && (
                <div className="b2b-hero-card" style={{ maxWidth: 860 }}>
                  <div className="d-flex align-items-center gap-2 mb-2">
                    <span className="b2b-card-badge">
                      <span className="material-symbols-outlined" style={{ fontSize: 14 }}>domain</span>
                      B2B Coworking & Formation
                    </span>
                  </div>
                  <h3 className="sora fw-bold mb-2" style={{ fontSize: '1.28rem', color: dark ? '#ffffff' : '#0f172a' }}>
                    {t('landing.b2bHeadline')}
                  </h3>
                  <p style={{ fontSize: '.95rem', lineHeight: 1.6, color: dark ? '#cbd5e1' : '#475569', marginBottom: '1.25rem', maxWidth: 680 }}>
                    {t('landing.b2bSubtitle')}
                  </p>
                  <div className="d-flex flex-wrap align-items-center gap-3">
                    <Link to="/register?role=coworking" className="btn-primary-hero gsap-magnetic-cta">
                      <span>{t('landing.b2bCtaRegister')}</span>
                      <span className="material-symbols-outlined" style={{ fontSize: 18 }}>arrow_forward</span>
                    </Link>
                    <a
                      href="#tarifs"
                      onClick={(e) => {
                        e.preventDefault();
                        const el = document.getElementById('tarifs');
                        if (el) scrollToSection(el, { offsetY: 85 });
                      }}
                      className="btn-ghost-hero gsap-magnetic-cta"
                    >
                      <span className="material-symbols-outlined" style={{ fontSize: 18 }}>workspace_premium</span>
                      <span>{t('landing.b2bCtaPricing')}</span>
                    </a>
                  </div>
                </div>
              )}
              </div>

              {/* ── BARRE DE RÉASSURANCE DISCRÈTE (SOCIAL PROOF) ── */}
              <div className="hero-reassurance-bar gsap-hero-reassurance">
                <span className="reassurance-item">
                  <span className="material-symbols-outlined text-[#f95d00]" style={{ fontSize: 16 }}>verified</span>
                  {t('landing.reassurance1')}
                </span>
                <span className="reassurance-separator" />
                <span className="reassurance-item">
                  <span className="material-symbols-outlined text-[#f95d00]" style={{ fontSize: 16 }}>payments</span>
                  {t('landing.reassurance2')}
                </span>
                <span className="reassurance-separator" />
                <span className="reassurance-item">
                  <span className="material-symbols-outlined text-[#f95d00]" style={{ fontSize: 16 }}>receipt_long</span>
                  {t('landing.reassurance3')}
                </span>
                <span className="reassurance-separator" />
                <span className="reassurance-item">
                  <span className="material-symbols-outlined text-[#f95d00]" style={{ fontSize: 16 }}>account_circle</span>
                  {t('landing.reassurance4')}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Flèches ancrés sur les côtés du hero */}
        <button type="button" className="hero-arrow prev" onClick={() => goSlide(-1)} aria-label="Image précédente">
          <span className="material-symbols-outlined" style={{ fontSize: 20 }}>chevron_left</span>
        </button>
        <button type="button" className="hero-arrow next" onClick={() => goSlide(1)} aria-label="Image suivante">
          <span className="material-symbols-outlined" style={{ fontSize: 20 }}>chevron_right</span>
        </button>
      </section>

      {/* ══ RUBAN INFINI CINÉTIQUE (MARQUEE RÉACTIF AU SCROLL) ══ */}
      <div className="marquee-strip" aria-label="Expertises et partenaires DeskyWork">
        <div ref={marqueeTrackRef} className="marquee-track">
          {[0, 1].map((dupIdx) => (
            <div key={dupIdx} className="marquee-group" aria-hidden={dupIdx === 1}>
              <span className="marquee-item">COWORKING<span className="marquee-dot" /></span>
              <span className="marquee-item accent">SALLES DE FORMATION<span className="marquee-dot" /></span>
              <span className="marquee-item">DOMICILIATION<span className="marquee-dot" /></span>
              <span className="marquee-item accent">BUREAUX PRIVÉS<span className="marquee-dot" /></span>
              <span className="marquee-item">RÉSERVATION INSTANTANÉE<span className="marquee-dot" /></span>
              <span className="marquee-item accent">THIRTY THREE SPACE<span className="marquee-dot" /></span>
              <span className="marquee-item">NERO COWORKING<span className="marquee-dot" /></span>
              <span className="marquee-item accent">ZÉRO FRAIS ENTREPRISE<span className="marquee-dot" /></span>
            </div>
          ))}
        </div>
      </div>

      {/* ══ TRUST BAR (PARTENAIRES HISTORIQUES — 2 LOGOS EN CERCLE) ══ */}
      <section id="partenaires-logos" className="trust-bar py-5" style={{ scrollMarginTop: '100px' }}>
        <div className="container">
          <p className="text-center mb-4" style={{ color: EC.cobalt, fontSize: '.76rem', fontWeight: 800, letterSpacing: '.18em', textTransform: 'uppercase' }}>
            {t('landing.trustText')}
          </p>
          <div className="d-flex flex-wrap justify-content-center align-items-center gap-4 gap-sm-5">
            <Link
              to="/coworking/thirty-three-space"
              title="Thirty Three Space — Partenaire officiel"
              className="trust-circle-card light-card"
            >
              <img
                src={partnerThirtyThree}
                alt="Thirty Three Space"
                style={{ width: '64px', height: '64px', objectFit: 'contain', display: 'block' }}
              />
            </Link>

            <Link
              to="/coworking/nero-coworking"
              title="Néro Coworking Space — Partenaire officiel"
              className="trust-circle-card dark-card"
            >
              <img
                src={partnerNero}
                alt="Néro Coworking Space"
                style={{
                  width: '74px',
                  height: '34px',
                  objectFit: 'contain',
                  display: 'block',
                  filter: 'drop-shadow(0 2px 6px rgba(0,0,0,0.45))',
                }}
              />
            </Link>
          </div>
        </div>
      </section>

      {/* ══ KPI STRIP ══ */}
      <section className="kpi-strip py-5">
        <div className="container">
          <div className="row g-4 justify-content-center">
            {[
              { value: 200, suffix: '+', label: t('landing.kpiMembers') },
              { value: 12, suffix: '', label: t('landing.kpiSpaces') },
              { value: 98, suffix: '%', label: t('landing.kpiSatisfaction') },
              { value: 3, suffix: '+', label: t('landing.kpiExperience') },
            ].map((k, i) => (
              <div key={i} className="col-6 col-md-3">
                <KpiCounter {...k} dark={dark} />
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ══════════════════════════════════════════════════════════════════════
          SECTION 1.5 — STORYTELLING ÉPINGLÉ AU SCROLL (#storytelling-pin)
      ══════════════════════════════════════════════════════════════════════ */}
      <section
        id="storytelling-pin"
        className="py-5"
        style={{ backgroundColor: EC.bg, transition: 'background .3s ease', overflow: 'hidden' }}
      >
        <div className="container py-lg-4">
          <div className="row g-4 g-lg-5 align-items-center">
            <div className="col-lg-5 gsap-sec-head">
              <span className="sec-badge">Expérience DeskyWork · 01 — 04</span>
              <h2
                className="sora fw-bold mb-3 gsap-split-heading"
                style={{ color: EC.navy, fontSize: 'clamp(1.85rem,3vw,2.5rem)', lineHeight: 1.16, letterSpacing: '-.02em' }}
              >
                Votre espace idéal en <span style={{ color: '#f95d00' }}>4 temps</span> chronos.
              </h2>
              <p style={{ color: EC.muted, fontSize: '1.02rem', lineHeight: 1.75, marginBottom: '1.75rem' }}>
                De la recherche géo-filtrée jusqu&apos;à la facturation centralisée, chaque interaction est pensée pour vous faire gagner du temps.
              </p>

              <div className="d-flex align-items-center justify-content-between mb-2">
                <span className="sora fw-bold" style={{ fontSize: '1.5rem', color: '#f95d00', letterSpacing: '.04em' }}>
                  <span ref={storyStepRef}>01</span>{' '}
                  <span style={{ color: EC.muted, fontSize: '.95rem', fontWeight: 600 }}>/ 04</span>
                </span>
                <span style={{ color: EC.muted, fontSize: '.76rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.1em' }}>
                  Progression continue
                </span>
              </div>
              <div className="story-progress-shell">
                <div className="gsap-story-progress" />
              </div>
            </div>

            <div className="col-lg-7">
              <div className="story-deck">
                {[
                  {
                    num: '01',
                    tag: 'Explorer',
                    title: 'Trouver',
                    icon: 'travel_explore',
                    desc: 'Sélectionnez votre ville et comparez instantanément les coworkings, bureaux privés et salles de formation actifs avec disponibilités en direct.',
                    pill: 'Recherche multi-villes en Tunisie',
                  },
                  {
                    num: '02',
                    tag: 'Planifier',
                    title: 'Réserver',
                    icon: 'event_available',
                    desc: 'Choisissez votre créneau exact (à l\'heure, demi-journée ou journée) sur des calendriers sécurisés et recevez votre confirmation immédiate.',
                    pill: 'Zéro frais de plateforme B2B',
                  },
                  {
                    num: '03',
                    tag: 'Produire',
                    title: 'Travailler',
                    icon: 'laptop_mac',
                    desc: 'Arrivez dans des espaces équipés fibre haut débit, salles équipées et accueil dédié. Concentrez-vous à 100 % sur vos projets ou formations.',
                    pill: 'Standards qualité vérifiés',
                  },
                  {
                    num: '04',
                    tag: 'Piloter',
                    title: 'Gérer',
                    icon: 'monitoring',
                    desc: 'Retrouvez vos réservations, abonnements, reçus fiscaux PDF et indicateurs d\'occupation depuis votre tableau de bord unifié.',
                    pill: 'Portail Membre, Formateur & Entreprise',
                  },
                ].map((step) => (
                  <div key={step.num} className="gsap-stack-card">
                    <div className="d-flex align-items-center justify-content-between mb-3">
                      <span
                        className="sora fw-bold"
                        style={{
                          display: 'inline-flex', alignItems: 'center', gap: 8,
                          fontSize: '.78rem', letterSpacing: '.1em', textTransform: 'uppercase',
                          padding: '6px 14px', borderRadius: 999,
                          background: 'rgba(249,93,0,0.12)', color: '#f95d00',
                          border: '1px solid rgba(249,93,0,0.28)',
                        }}
                      >
                        <span>{step.num}</span>
                        <span>·</span>
                        <span>{step.tag}</span>
                      </span>
                      <span
                        style={{
                          width: 48, height: 48, borderRadius: 14,
                          background: 'linear-gradient(135deg,#f95d00,#ff8a3d)',
                          color: '#ffffff',
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                          boxShadow: '0 8px 22px rgba(249,93,0,0.34)',
                        }}
                      >
                        <span className="material-symbols-outlined" style={{ fontSize: 24 }}>{step.icon}</span>
                      </span>
                    </div>

                    <div>
                      <h3 className="sora fw-bold mb-2" style={{ color: EC.navy, fontSize: 'clamp(1.45rem,2.3vw,1.9rem)' }}>
                        {step.num} {step.title}
                      </h3>
                      <p style={{ color: EC.muted, fontSize: '.98rem', lineHeight: 1.72, marginBottom: '1.25rem' }}>
                        {step.desc}
                      </p>
                    </div>

                    <div className="d-flex align-items-center gap-2 pt-3" style={{ borderTop: `1px solid ${EC.outline}` }}>
                      <span className="material-symbols-outlined" style={{ fontSize: 17, color: '#f95d00' }}>verified</span>
                      <span style={{ color: EC.navy, fontSize: '.84rem', fontWeight: 700 }}>{step.pill}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ══════════════════════════════════════════════════════════════════════
          SECTION 2 — À PROPOS (#about / #avantages)
      ══════════════════════════════════════════════════════════════════════ */}
      <section id="about" className="py-5" style={{ backgroundColor: EC.bgLow, transition: 'background .3s ease' }}>
        <span id="avantages" style={{ position: 'absolute', top: 0 }} />
        <div className="container py-4">
          <div className="row mb-5 gsap-about-header gsap-sec-head">
            <div className="col-lg-9 col-xl-8">
              <span className="sec-badge">{t('landing.aboutBadge')}</span>
              <h2 className="sora fw-bold mb-3 gsap-split-heading" style={{ color: EC.navy, fontSize: 'clamp(1.8rem,3vw,2.4rem)', letterSpacing: '-.02em' }}>
                {t('landing.aboutTitle')}
              </h2>
              <p style={{ color: EC.muted, fontSize: '1.05rem', lineHeight: 1.8 }}>
                {t('landing.aboutSubtitle')}
              </p>
            </div>
          </div>
          <div className="row g-4 gsap-features-grid">
            {features.map((f, i) => <FeatureCard key={i} {...f} dark={dark} />)}
          </div>
        </div>
      </section>

      {/* ══════════════════════════════════════════════════════════════════════
          SECTION 3 — ÉTABLISSEMENTS MIS EN AVANT (#featured / #espaces)
      ══════════════════════════════════════════════════════════════════════ */}
      <section id="featured" className="py-5" style={{ backgroundColor: '#100f0d' }}>
        <span id="espaces" style={{ position: 'absolute', top: 0 }} />
        <div className="container py-4">
          <div className="text-center mb-5 gsap-sec-head">
            <span className="sec-badge inv">{t('landing.featuredBadge')}</span>
            <h2 className="sora fw-bold text-white mb-3 gsap-split-heading" style={{ fontSize: 'clamp(1.8rem,3vw,2.4rem)' }}>
              {t('landing.featuredTitle')}
            </h2>
            <p style={{ color: '#cfcac3', maxWidth: 600, margin: '0 auto', lineHeight: 1.8 }}>
              {t('landing.featuredSubtitle')}
            </p>
            {featuredCities.length > 1 && (
              <div className="d-flex flex-wrap justify-content-center gap-2 mt-4">
                {['all', ...featuredCities].map((city) => {
                  const active = featuredCityFilter === city;
                  return (
                    <button
                      key={city}
                      type="button"
                      onClick={() => {
                        captureFeaturedFlip();
                        setFeaturedCityFilter(city);
                      }}
                      style={{
                        borderRadius: 999,
                        padding: '6px 16px',
                        fontSize: '.78rem',
                        fontWeight: 700,
                        border: active ? '1px solid #f95d00' : '1px solid rgba(255,255,255,0.16)',
                        background: active ? '#f95d00' : 'rgba(255,255,255,0.06)',
                        color: active ? '#ffffff' : '#cfcac3',
                        cursor: 'pointer',
                        transition: 'background .2s, color .2s, border-color .2s',
                      }}
                    >
                      {city === 'all' ? 'Toutes les villes' : city}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
          {filteredFeaturedTenants.length === 0 ? (
            <div className="text-center py-5">
              <p style={{ color: '#cfcac3', fontSize: '1rem' }}>
                Aucun établissement mis en avant pour le moment. Utilisez la recherche ci-dessus pour explorer tous nos espaces partenaires.
              </p>
            </div>
          ) : (
            <div ref={featuredGridRef} className="row g-4">
              {filteredFeaturedTenants.map((tenant) => (
                <div key={tenant.id} data-flip-featured="true" className="col-lg-4 gsap-featured-card">
                  <div
                    className="space-card cursor-pointer group"
                    style={{
                      borderRadius: 24,
                      overflow: 'hidden',
                      background: '#161412',
                      border: '1.5px solid rgba(255,255,255,0.1)',
                      display: 'flex',
                      flexDirection: 'column',
                      boxShadow: '0 12px 36px rgba(0,0,0,0.4)',
                      height: '100%',
                    }}
                    onClick={() => navigate(`/coworking/${tenant.id}`)}
                  >
                    <div className="gsap-spotlight-glow" aria-hidden="true" />
                    {/* Conteneur Photo (hauteur 220px, badges au dessus, révélation clip-path) */}
                    <div className="gsap-clip-reveal" style={{ position: 'relative', height: 220, width: '100%', overflow: 'hidden' }}>
                      <img
                        src={tenant.cover_url || tenant.logo_url || 'https://images.unsplash.com/photo-1497366216548-37526070297c?w=800&h=600&fit=crop'}
                        alt={tenant.nom}
                        loading="lazy"
                        decoding="async"
                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                        className="gsap-featured-img"
                      />
                      <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, rgba(0,0,0,0.15) 0%, rgba(22,20,18,0.7) 100%)' }} />

                      {/* Badge discret RM-01 : « Recommandé » (Pack Pro) ou « Sponsorisé » (Brique Landing Page) */}
                      {tenant.is_featured && (
                        <div style={{
                          position: 'absolute', top: 14, left: 14,
                          background: 'rgba(16,15,13,0.92)', color: '#ffb599',
                          border: '1px solid rgba(249,93,0,0.7)',
                          borderRadius: 10, padding: '5px 12px',
                          fontSize: '.72rem', fontWeight: 800, letterSpacing: '.06em', textTransform: 'uppercase',
                          display: 'flex', alignItems: 'center', gap: 5, zIndex: 5,
                          boxShadow: '0 4px 12px rgba(0,0,0,0.5)',
                        }}>
                          <span className="material-symbols-outlined" style={{ fontSize: 15, color: '#f95d00' }}>
                            {tenant.featured_badge === 'Sponsorisé' ? 'campaign' : 'workspace_premium'}
                          </span>
                          {tenant.featured_badge || 'Recommandé'}
                        </div>
                      )}

                      {/* Badge PROMO */}
                      {tenant.has_promo && (
                        <div style={{
                          position: 'absolute', top: 14, right: 14,
                          background: 'linear-gradient(135deg,#f95d00,#ff8a3d)',
                          color: '#fff', borderRadius: 10, padding: '5px 12px',
                          fontSize: '.7rem', fontWeight: 800, letterSpacing: '.1em', textTransform: 'uppercase',
                          display: 'flex', alignItems: 'center', gap: 5,
                          boxShadow: '0 4px 14px rgba(249,93,0,.55)', zIndex: 5,
                          animation: 'promoPulse 2.4s ease-in-out infinite',
                        }}>
                          <span className="material-symbols-outlined" style={{ fontSize: 14 }}>local_offer</span>
                          {t('landing.promoTag')}
                          {tenant.promo_count > 1 && (
                            <span style={{ background: 'rgba(255,255,255,.3)', borderRadius: 6, padding: '1px 6px', fontSize: '.65rem', fontWeight: 700 }}>
                              ×{tenant.promo_count}
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Corps de la carte avec fond solide foncé et contraste élevé */}
                    <div style={{ padding: '20px 22px', flex: 1, display: 'flex', flexDirection: 'column', background: '#161412' }}>
                      <div className="d-flex align-items-center justify-content-between mb-2">
                        <span style={{ backgroundColor: '#f95d00', color: '#ffffff', borderRadius: 8, padding: '4px 12px', fontSize: '.72rem', fontWeight: 800, display: 'inline-block', letterSpacing: '.04em' }}>
                          {tenant.ville || tenant.pays || 'Tunisie'}
                        </span>
                      </div>

                      <h3 className="sora fw-bold mb-2" style={{ color: '#ffffff', fontSize: '1.25rem', lineHeight: 1.3 }}>
                        <Link to={`/coworking/${tenant.id}`} className="text-decoration-none hover-underline cursor-pointer" style={{ color: '#ffffff' }}>
                          {tenant.nom}
                        </Link>
                      </h3>

                      <div className="d-flex align-items-center gap-2 mb-2" style={{ color: '#cfcac3', fontSize: '.82rem' }}>
                        <span className="material-symbols-outlined" style={{ fontSize: 15, color: '#f95d00', flexShrink: 0 }}>location_on</span>
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {tenant.adresse || 'Tunis, Tunisie'}
                        </span>
                      </div>

                      <p className="mb-4" style={{ color: '#a8a29e', fontSize: '.86rem', lineHeight: 1.55, flex: 1, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                        {tenant.description || 'Établissement partenaire DeskyWork.'}
                      </p>

                      {/* Boutons d'action à fort contraste */}
                      <div className="d-flex flex-wrap gap-2 pt-2" style={{ marginTop: 'auto' }} onClick={(e) => e.stopPropagation()}>
                        <Link
                          to={`/coworking/${tenant.id}`}
                          className="btn d-inline-flex align-items-center justify-content-center gap-2"
                          style={{
                            backgroundColor: '#ffffff', color: '#100f0d',
                            borderRadius: 12, padding: '11px 16px', fontWeight: 800,
                            border: 'none', fontSize: '.86rem', transition: 'all .2s',
                            boxShadow: '0 4px 12px rgba(255,255,255,0.15)',
                          }}
                        >
                          <span className="material-symbols-outlined" style={{ fontSize: 18, color: '#f95d00' }}>visibility</span>
                          {t('landing.viewEstablishment')}
                        </Link>

                        {tenant.has_promo && (
                          <button
                            type="button"
                            onClick={() => setPromoTenant(tenant)}
                            className="btn d-inline-flex align-items-center justify-content-center gap-1.5"
                            style={{
                              background: 'rgba(249,93,0,0.16)',
                              color: '#ffb599',
                              border: '1px solid rgba(249,93,0,0.55)',
                              borderRadius: 12,
                              padding: '11px 14px',
                              fontWeight: 800,
                              fontSize: '.84rem',
                              cursor: 'pointer',
                            }}
                          >
                            <span className="material-symbols-outlined" style={{ fontSize: 17 }}>local_offer</span>
                            {t('landing.promotionsBtn')}
                          </button>
                        )}

                        <Link
                          to={getBookingUrlForTenant(tenant.id)}
                          onClick={() => trackTenantAction(tenant.id, 'booking')}
                          className="btn d-inline-flex align-items-center justify-content-center gap-2 flex-1 gsap-featured-cta gsap-magnetic-cta"
                          style={{
                            backgroundColor: '#f95d00', color: '#ffffff',
                            borderRadius: 12, padding: '11px 18px', fontWeight: 800,
                            fontSize: '.88rem', border: 'none',
                            boxShadow: '0 4px 14px rgba(249,93,0,0.35)',
                          }}
                        >
                          <span className="material-symbols-outlined" style={{ fontSize: 18 }}>event_available</span>
                          {t('landing.bookEstablishment')}
                        </Link>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* ══════════════════════════════════════════════════════════════════════
          SECTION 4 — TARIFS & OFFRES PARTENAIRES (#tarifs / #pricing)
      ══════════════════════════════════════════════════════════════════════ */}
      <section id="tarifs" className="py-5" style={{ backgroundColor: EC.bgLow, transition: 'background .3s ease' }}>
        <span id="pricing" style={{ position: 'absolute', top: 0 }} />
        <div className="container py-4">
          <div className="text-center mb-4 gsap-sec-head">
            <span className="sec-badge">Tarifs &amp; Offres Partenaires · VC LOW</span>
            <h2 className="sora fw-bold mb-3 gsap-split-heading" style={{ color: EC.navy, fontSize: 'clamp(1.8rem,3vw,2.4rem)' }}>
              Des offres transparentes, sans engagement et 0 DT d&apos;installation
            </h2>
            <p style={{ color: EC.muted, maxWidth: 640, margin: '0 auto 1.25rem', lineHeight: 1.75 }}>
              1er mois d&apos;essai gratuit sur les packs Essentiel &amp; Pro. Prix affichés en HT (TVA 19% en Tunisie).
            </p>
            <div className="d-inline-flex p-1 rounded-pill" style={{ background: dark ? '#242220' : '#ffffff', border: `1px solid ${EC.outline}` }}>
              <button
                type="button"
                onClick={() => setPricingCycle('monthly')}
                style={{
                  border: 'none',
                  borderRadius: 999,
                  padding: '8px 18px',
                  fontSize: '.82rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  backgroundColor: pricingCycle === 'monthly' ? '#f95d00' : 'transparent',
                  color: pricingCycle === 'monthly' ? '#ffffff' : EC.muted,
                }}
              >
                Mensuel
              </button>
              <button
                type="button"
                onClick={() => setPricingCycle('quarterly')}
                style={{
                  border: 'none',
                  borderRadius: 999,
                  padding: '8px 18px',
                  fontSize: '.82rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  backgroundColor: pricingCycle === 'quarterly' ? '#f95d00' : 'transparent',
                  color: pricingCycle === 'quarterly' ? '#ffffff' : EC.muted,
                }}
              >
                Trimestriel (Tarif préférentiel)
              </button>
            </div>
          </div>

          <div className="row g-4 align-items-stretch gsap-pricing-grid">
            {plans.map((p, i) => <PricingCard key={i} {...p} dark={dark} />)}
          </div>

          {inspectedLandingPack && (
            <div className="mt-4 pt-2">
              <PackDetailPanel
                planKey={inspectedLandingPack}
                billingCycle={pricingCycle}
                onBillingCycleChange={setPricingCycle}
                onPlanChange={setInspectedLandingPack}
                continueLabel={
                  inspectedLandingPack === 'premium_custom'
                    ? 'Configurer mon pack sur mesure →'
                    : `Démarrer avec le Pack ${PLANS[inspectedLandingPack]?.name} →`
                }
                onContinue={() => {
                  if (inspectedLandingPack === 'premium_custom') {
                    navigate('/espaces-partenaires?pack=premium_custom');
                  } else {
                    navigate(`/espaces-partenaires?pack=${inspectedLandingPack}&cycle=${pricingCycle}`);
                  }
                }}
                secondaryAction={
                  <button
                    type="button"
                    onClick={() => setInspectedLandingPack(null)}
                    className="px-4 py-2.5 rounded-xl border border-stone-200 text-xs font-bold text-stone-600 hover:bg-stone-50 cursor-pointer"
                  >
                    Fermer
                  </button>
                }
              />
            </div>
          )}
        </div>
      </section>

      {/* ══════════════════════════════════════════════════════════════════════
          SECTION 5 — PARTENAIRES EXCLUSIFS (#partenaires)
      ══════════════════════════════════════════════════════════════════════ */}
      <section id="partenaires" className="py-5" style={{ backgroundColor: EC.bg, transition: 'background .3s ease', scrollMarginTop: '90px' }}>
        <span id="entreprises" style={{ position: 'absolute', top: 0 }} />
        <div className="container py-4">
          <div className="text-center mb-5 gsap-sec-head">
            <span className="sec-badge">{t('landing.partnersBadge')}</span>
            <h2 className="sora fw-bold mb-3 gsap-split-heading" style={{ color: EC.navy, fontSize: 'clamp(1.7rem,2.8vw,2.3rem)' }}>
              {t('landing.partnersTitle')}
            </h2>
            <p style={{ color: EC.muted, maxWidth: 680, margin: '0 auto', lineHeight: 1.8, fontSize: '1.02rem' }}>
              {t('landing.partnersSubtitle')}
            </p>
          </div>

          <div className="row justify-content-center g-4">
            {/* 1. NERO COWORKING SPACE */}
            <div className="col-lg-5 col-md-6 col-12">
              <div className="partner-card">
                <div
                  className="partner-visual"
                  style={{
                    background: 'linear-gradient(135deg, #1e293b 0%, #334155 50%, #1e293b 100%)',
                    borderBottom: '1px solid rgba(255,255,255,0.08)',
                    padding: '24px 32px',
                  }}
                >
                  <img
                    src={partnerNero}
                    alt="Nero Coworking Space"
                    style={{
                      height: 115,
                      maxHeight: 120,
                      maxWidth: '88%',
                      width: 'auto',
                      objectFit: 'contain',
                      display: 'block',
                      filter: 'drop-shadow(0 8px 24px rgba(0,0,0,0.5))',
                    }}
                  />
                  <div
                    style={{
                      position: 'absolute',
                      top: 14,
                      right: 14,
                      background: 'rgba(15,23,42,0.85)',
                      border: '1px solid rgba(249,93,0,0.5)',
                      color: '#ffb599',
                      padding: '4px 10px',
                      borderRadius: 999,
                      fontSize: '.68rem',
                      fontWeight: 800,
                      letterSpacing: '.06em',
                      textTransform: 'uppercase',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 5,
                      backdropFilter: 'blur(6px)',
                    }}
                  >
                    <span className="material-symbols-outlined" style={{ fontSize: 13, color: '#f95d00' }}>verified</span>
                    {t('landing.officialPartnerBadge')}
                  </div>
                </div>

                <div style={{ padding: '1.8rem', display: 'flex', flexDirection: 'column', flex: 1 }}>
                  <div className="d-flex align-items-center gap-2 mb-2">
                    <span
                      style={{
                        background: EC.soft,
                        border: `1px solid ${EC.outline}`,
                        color: EC.cobalt,
                        fontSize: '.75rem',
                        fontWeight: 700,
                        borderRadius: 999,
                        padding: '3px 10px',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                      }}
                    >
                      <span className="material-symbols-outlined" style={{ fontSize: 14, color: EC.cobalt }}>location_on</span>
                      Tunis · Ennasr 2
                    </span>
                  </div>

                  <h3 className="sora fw-bold mb-2" style={{ color: EC.navy, fontSize: '1.35rem' }}>
                    {t('landing.neroTitle')}
                  </h3>

                  <p style={{ color: EC.muted, fontSize: '.92rem', lineHeight: 1.75, marginBottom: '1.25rem', flex: 1 }}>
                    {t('landing.neroDesc')}
                  </p>

                  <div className="d-flex flex-wrap gap-2 mb-4">
                    <span className="partner-tag">{t('landing.neroTag1')}</span>
                    <span className="partner-tag">{t('landing.neroTag2')}</span>
                    <span className="partner-tag">{t('landing.neroTag3')}</span>
                  </div>

                  <div className="d-flex flex-wrap gap-2">
                    <Link
                      to={getBookingUrlForTenant(
                        tenants.find((x) => x.slug === 'nero-coworking' || /nero/i.test(x.nom || ''))?.id || 'a1111111-1111-4111-8111-111111111111'
                      )}
                      className="btn-discover-partner flex-1"
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 8,
                        padding: '12px 18px',
                        borderRadius: 14,
                        background: 'linear-gradient(135deg, #f95d00 0%, #ea580c 100%)',
                        color: '#ffffff',
                        fontWeight: 700,
                        fontSize: '.92rem',
                        textDecoration: 'none',
                        boxShadow: '0 8px 20px rgba(249,93,0,0.22)',
                        transition: 'transform .2s ease, box-shadow .2s ease',
                      }}
                    >
                      <span className="material-symbols-outlined" style={{ fontSize: 18 }}>event_available</span>
                      <span>{t('landing.bookEstablishment')}</span>
                    </Link>
                    <Link
                      to="/coworking/nero-coworking"
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 6,
                        padding: '12px 16px',
                        borderRadius: 14,
                        border: `1.5px solid ${EC.outline}`,
                        color: EC.navy,
                        fontWeight: 700,
                        fontSize: '.86rem',
                        textDecoration: 'none',
                      }}
                    >
                      <span>{t('landing.discoverSpace')}</span>
                      <span className="material-symbols-outlined" style={{ fontSize: 17 }}>arrow_forward</span>
                    </Link>
                  </div>
                </div>
              </div>
            </div>

            {/* 2. THIRTY THREE SPACE */}
            <div className="col-lg-5 col-md-6 col-12">
              <div className="partner-card">
                <div
                  className="partner-visual"
                  style={{
                    background: '#ffffff',
                    borderBottom: '1px solid rgba(0,0,0,0.06)',
                    padding: '20px 32px',
                  }}
                >
                  <img
                    src={partnerThirtyThree}
                    alt="Thirty Three Space"
                    style={{
                      height: 145,
                      maxHeight: 150,
                      maxWidth: '85%',
                      width: 'auto',
                      objectFit: 'contain',
                      display: 'block',
                    }}
                  />
                  <div
                    style={{
                      position: 'absolute',
                      top: 14,
                      right: 14,
                      background: 'rgba(255,255,255,0.92)',
                      border: '1px solid rgba(249,93,0,0.4)',
                      color: '#f95d00',
                      padding: '4px 10px',
                      borderRadius: 999,
                      fontSize: '.68rem',
                      fontWeight: 800,
                      letterSpacing: '.06em',
                      textTransform: 'uppercase',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 5,
                      boxShadow: '0 4px 12px rgba(0,0,0,0.08)',
                    }}
                  >
                    <span className="material-symbols-outlined" style={{ fontSize: 13, color: '#f95d00' }}>verified</span>
                    {t('landing.officialPartnerBadge')}
                  </div>
                </div>

                <div style={{ padding: '1.8rem', display: 'flex', flexDirection: 'column', flex: 1 }}>
                  <div className="d-flex align-items-center gap-2 mb-2">
                    <span
                      style={{
                        background: EC.soft,
                        border: `1px solid ${EC.outline}`,
                        color: EC.cobalt,
                        fontSize: '.75rem',
                        fontWeight: 700,
                        borderRadius: 999,
                        padding: '3px 10px',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                      }}
                    >
                      <span className="material-symbols-outlined" style={{ fontSize: 14, color: EC.cobalt }}>location_on</span>
                      Tunis · Les Berges du Lac 2
                    </span>
                  </div>

                  <h3 className="sora fw-bold mb-2" style={{ color: EC.navy, fontSize: '1.35rem' }}>
                    {t('landing.thirtyTitle')}
                  </h3>

                  <p style={{ color: EC.muted, fontSize: '.92rem', lineHeight: 1.75, marginBottom: '1.25rem', flex: 1 }}>
                    {t('landing.thirtyDesc')}
                  </p>

                  <div className="d-flex flex-wrap gap-2 mb-4">
                    <span className="partner-tag">{t('landing.thirtyTag1')}</span>
                    <span className="partner-tag">{t('landing.thirtyTag2')}</span>
                    <span className="partner-tag">{t('landing.thirtyTag3')}</span>
                  </div>

                  <div className="d-flex flex-wrap gap-2">
                    <Link
                      to={getBookingUrlForTenant(
                        tenants.find((x) => x.slug === 'thirty-three-space' || /thirty\s*three/i.test(x.nom || ''))?.id || 'a3333333-3333-4333-8333-333333333333'
                      )}
                      className="btn-discover-partner flex-1"
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 8,
                        padding: '12px 18px',
                        borderRadius: 14,
                        background: 'linear-gradient(135deg, #f95d00 0%, #ea580c 100%)',
                        color: '#ffffff',
                        fontWeight: 700,
                        fontSize: '.92rem',
                        textDecoration: 'none',
                        boxShadow: '0 8px 20px rgba(249,93,0,0.22)',
                        transition: 'transform .2s ease, box-shadow .2s ease',
                      }}
                    >
                      <span className="material-symbols-outlined" style={{ fontSize: 18 }}>event_available</span>
                      <span>{t('landing.bookEstablishment')}</span>
                    </Link>
                    <Link
                      to="/coworking/thirty-three-space"
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 6,
                        padding: '12px 16px',
                        borderRadius: 14,
                        border: `1.5px solid ${EC.outline}`,
                        color: EC.navy,
                        fontWeight: 700,
                        fontSize: '.86rem',
                        textDecoration: 'none',
                      }}
                    >
                      <span>{t('landing.discoverSpace')}</span>
                      <span className="material-symbols-outlined" style={{ fontSize: 17 }}>arrow_forward</span>
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ══════════════════════════════════════════════════════════════════════
          SECTION 5.5 — POUR LES ENTREPRISES (#entreprises)
      ══════════════════════════════════════════════════════════════════════ */}
      <section id="entreprises" className="py-5" style={{ backgroundColor: EC.bgLow, transition: 'background .3s ease', scrollMarginTop: '90px' }}>
        <div className="container py-4">
          <div className="row align-items-center g-5">
            <div className="col-lg-6 gsap-b2b-block">
              <span className="sec-badge" style={{ backgroundColor: 'rgba(249,93,0,0.12)', color: '#f95d00', border: '1px solid rgba(249,93,0,0.3)' }}>
                B2B &amp; Sociétés
              </span>
              <h2 className="sora fw-bold mt-2 mb-3 gsap-split-heading" style={{ color: EC.navy, fontSize: 'clamp(1.8rem,3vw,2.4rem)', lineHeight: 1.2 }}>
                DeskyWork pour les Entreprises : Réservez <span style={{ color: '#f95d00' }}>sans aucun frais</span>.
              </h2>
              <p style={{ color: EC.muted, fontSize: '1.02rem', lineHeight: 1.7, marginBottom: '1.75rem' }}>
                Startups, PME et grands comptes : trouvez et réservez gratuitement vos postes nomades, bureaux privatifs et salles de réunion auprès de tous les coworkings partenaires DeskyWork en Tunisie, sans surcoût ni intermédiaire.
              </p>

              <div className="d-flex flex-column gap-3 mb-4">
                {[
                  {
                    icon: 'verified',
                    title: 'Réservation 100% sans surcoût pour l\'entreprise',
                    desc: 'Tarifs directs des établissements partenaires. Aucun frais d\'intermédiation sur vos réservations.',
                  },
                  {
                    icon: 'apartment',
                    title: 'Offres de domiciliation d\'entreprise avantageuses',
                    desc: 'Installez votre siège social auprès d\'adresses renommées (Nero à Ennasr 2, Thirty Three au Lac 2) avec contrat direct.',
                  },
                  {
                    icon: 'receipt_long',
                    title: 'Profil B2B enrichi & Reçus fiscaux PDF',
                    desc: 'Pré-remplissage automatique (Raison sociale, Matricule fiscal, interlocuteur) et téléchargement de vos factures et reçus.',
                  },
                ].map((item, idx) => (
                  <div key={idx} className="d-flex align-items-start gap-3">
                    <span
                      style={{
                        width: 36, height: 36, borderRadius: 10, flexShrink: 0,
                        backgroundColor: 'rgba(249,93,0,0.12)', color: '#f95d00',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                      }}
                    >
                      <span className="material-symbols-outlined" style={{ fontSize: 20 }}>{item.icon}</span>
                    </span>
                    <div>
                      <h5 className="sora fw-bold mb-1" style={{ fontSize: '.95rem', color: EC.navy }}>{item.title}</h5>
                      <p style={{ fontSize: '.85rem', color: EC.muted, margin: 0, lineHeight: 1.5 }}>{item.desc}</p>
                    </div>
                  </div>
                ))}
              </div>

              <div className="d-flex flex-wrap align-items-center gap-3">
                <Link
                  to="/register?role=entreprise"
                  className="btn gsap-magnetic-cta"
                  style={{
                    backgroundColor: '#f95d00', color: '#ffffff',
                    borderRadius: 14, padding: '12px 24px', fontWeight: 700, fontSize: '.95rem',
                    boxShadow: '0 6px 20px rgba(249,93,0,0.35)', border: 'none',
                  }}
                >
                  Créer un compte Entreprise →
                </Link>
                <a
                  href="#espaces"
                  onClick={(e) => {
                    e.preventDefault();
                    scrollToSection('#espaces', { offsetY: 85 });
                  }}
                  className="btn"
                  style={{
                    backgroundColor: 'transparent', color: EC.navy,
                    border: `1.5px solid ${EC.outline}`, borderRadius: 14,
                    padding: '12px 20px', fontWeight: 700, fontSize: '.95rem',
                  }}
                >
                  Découvrir les espaces
                </a>
              </div>
            </div>

            <div className="col-lg-6 gsap-b2b-block">
              <div
                style={{
                  background: dark ? 'linear-gradient(145deg, #181512 0%, #201b15 100%)' : '#ffffff',
                  borderRadius: 24, padding: '2rem',
                  border: `1.5px solid ${dark ? 'rgba(249,93,0,0.25)' : 'rgba(0,13,35,0.08)'}`,
                  boxShadow: '0 16px 40px rgba(0,0,0,0.08)',
                }}
              >
                <div className="d-flex align-items-center justify-content-between mb-3 pb-3 border-bottom" style={{ borderColor: EC.outline }}>
                  <div className="d-flex align-items-center gap-2">
                    <span className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 d-flex align-items-center justify-content-center">
                      <span className="material-symbols-outlined" style={{ fontSize: 18 }}>business</span>
                    </span>
                    <span className="sora fw-bold" style={{ fontSize: '.95rem', color: EC.navy }}>Espace Entreprise Dédié</span>
                  </div>
                  <span className="badge rounded-pill bg-emerald-50 text-emerald-700 border border-emerald-200 px-3 py-1 font-bold">
                    Accès B2B
                  </span>
                </div>

                <div className="space-y-3">
                  <div className="p-3 rounded-xl" style={{ backgroundColor: dark ? 'rgba(255,255,255,0.04)' : '#f8fafc', border: `1px solid ${EC.outline}` }}>
                    <div className="d-flex justify-content-between align-items-center mb-1">
                      <span className="fw-bold" style={{ fontSize: '.85rem', color: EC.navy }}>Tech Solutions SARL</span>
                      <span className="badge bg-orange-100 text-[#f95d00] font-bold text-[10px]">1234567/A/M/000</span>
                    </div>
                    <span className="text-xs text-muted">Interlocuteur : Direction Générale · Facturation centralisée B2B</span>
                  </div>

                  <div className="row g-2">
                    <div className="col-6">
                      <div className="p-3 rounded-xl text-center" style={{ backgroundColor: dark ? 'rgba(249,93,0,0.08)' : '#fff7ed', border: '1px solid rgba(249,93,0,0.2)' }}>
                        <div className="sora fw-bold" style={{ fontSize: '1.25rem', color: '#f95d00' }}>0 DT</div>
                        <div className="text-xs text-muted">Frais de plateforme</div>
                      </div>
                    </div>
                    <div className="col-6">
                      <div className="p-3 rounded-xl text-center" style={{ backgroundColor: dark ? 'rgba(99,102,241,0.08)' : '#eef2ff', border: '1px solid rgba(99,102,241,0.2)' }}>
                        <div className="sora fw-bold" style={{ fontSize: '1.25rem', color: '#6366f1' }}>PDF</div>
                        <div className="text-xs text-muted">Factures &amp; Reçus</div>
                      </div>
                    </div>
                  </div>

                  <div className="pt-2 text-center">
                    <span className="text-xs text-muted">
                      1 e-mail = 1 rôle Entreprise figé · Gestion de vos collaborateurs
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ══════════════════════════════════════════════════════════════════════
          SECTION 6 — FORMATIONS (#formations)
      ══════════════════════════════════════════════════════════════════════ */}
      <section id="formations" className="py-5" style={{ backgroundColor: EC.bgLow, transition: 'background .3s ease', scrollMarginTop: '80px' }}>
        <div className="container py-4">
          <div className="d-flex flex-wrap justify-content-between align-items-end gap-3 mb-4 gsap-sec-head">
            <div>
              <span className="sec-badge">{t('landing.formationsBadge')}</span>
              <h2 className="sora fw-bold mb-1 gsap-split-heading" style={{ color: EC.navy, fontSize: 'clamp(1.7rem,2.8vw,2.2rem)' }}>
                {t('landing.formationsTitle')}
              </h2>
              <p style={{ color: EC.muted, margin: 0, maxWidth: 560 }}>
                {t('landing.formationsSubtitle')}
              </p>
            </div>
            <div className="d-flex align-items-center gap-3">
              {(searchFormationKeyword || searchFormationVille || searchFormationDate) && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchFormationKeyword('');
                    setSearchFormationVille('');
                    setSearchFormationDate('');
                  }}
                  className="btn btn-sm"
                  style={{
                    backgroundColor: 'rgba(249,93,0,0.12)', color: '#f95d00',
                    border: '1px solid rgba(249,93,0,0.25)', borderRadius: 10,
                    fontWeight: 700, fontSize: '.78rem',
                  }}
                >
                  <span className="material-symbols-outlined align-middle" style={{ fontSize: 15 }}>restart_alt</span>
                  {' '}Réinitialiser les filtres
                </button>
              )}
              <Link to="/devenir-formateur" style={{ color: EC.cobalt, fontWeight: 700, textDecoration: 'none', fontSize: '.92rem' }}>
                {t('landing.proposeTraining')}
              </Link>
            </div>
          </div>

          {filteredPublicFormations.length === 0 ? (
            <div className="p-5 text-center" style={{ backgroundColor: EC.cardBg, borderRadius: 20, border: `1.5px solid ${EC.outline}` }}>
              <div className="w-12 h-12 rounded-2xl bg-orange-100 text-[#f95d00] d-inline-flex align-items-center justify-content-center mb-3">
                <span className="material-symbols-outlined" style={{ fontSize: 26 }}>school</span>
              </div>
              <h5 className="sora fw-bold mb-1" style={{ color: EC.navy }}>Aucune formation trouvée</h5>
              <p style={{ color: EC.muted, margin: 0, fontSize: '.9rem' }}>
                {searchFormationKeyword || searchFormationVille || searchFormationDate
                  ? 'Aucune session ne correspond à vos critères de recherche. Essayez d\'élargir vos filtres.'
                  : t('landing.noTrainings')}
              </p>
            </div>
          ) : (
            <div ref={formationsGridRef} className="d-flex gap-3 pb-3" style={{ overflowX: 'auto', scrollSnapType: 'x mandatory' }}>
              {filteredPublicFormations.map((f) => (
                <div
                  key={f.id}
                  data-flip-formation="true"
                  onClick={() => setSelectedFormationModal(f)}
                  style={{
                    minWidth: 300, maxWidth: 340, flex: '0 0 auto', scrollSnapAlign: 'start',
                    backgroundColor: EC.cardBg, borderRadius: 20, padding: '1.5rem',
                    border: `1.5px solid ${EC.outline}`, display: 'flex', flexDirection: 'column',
                    transition: 'transform .2s ease, box-shadow .2s ease',
                  }}
                  className="cursor-pointer group hover:shadow-lg hover:-translate-y-1 gsap-formation-card"
                >
                  <div className="d-flex justify-content-between align-items-center mb-2 gap-2">
                    <span style={{ fontSize: '.7rem', fontWeight: 800, padding: '4px 10px', borderRadius: 999, background: EC.cobaltLight, color: dark ? '#ffb599' : '#100f0d' }}>
                      {f.ville || 'Tunisie'}
                    </span>
                    <span className="sora fw-bold" style={{ color: EC.cobalt, fontSize: '.95rem' }}>
                      {f.prix_inscription > 0 ? formatDT(f.prix_inscription) : t('landing.free')}
                    </span>
                  </div>
                  <h4 className="sora fw-bold mb-2 group-hover:text-[#f95d00] transition-colors" style={{ color: EC.navy, fontSize: '1.05rem' }}>{f.titre}</h4>
                  <p style={{ color: EC.muted, fontSize: '.82rem', marginBottom: '0.75rem', flex: 1 }}>
                    {f.etablissement ? `Centre : ${f.etablissement}` : 'Session de formation ouverte au public'}
                  </p>
                  <div style={{ fontSize: '.78rem', color: EC.muted, marginBottom: '1rem' }}>
                    <div>{formatDateTunis(f.date_debut)} · {formatTimeTunis(f.date_debut)}</div>
                    {f.places_restantes !== null && (
                      <div style={{ color: f.liste_attente ? '#b45309' : '#15803d', fontWeight: 600, marginTop: 2 }}>
                        {f.liste_attente ? t('landing.waitingList') : t('landing.spotsRemaining', { count: f.places_restantes })}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedFormationModal(f);
                    }}
                    style={{
                      display: 'block', width: '100%', textAlign: 'center',
                      backgroundColor: EC.cobalt, color: '#fff', borderRadius: 12, padding: '10px 0',
                      fontWeight: 700, fontSize: '.86rem', border: 'none', cursor: 'pointer',
                    }}
                  >
                    {t('landing.discoverSession')}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* ── MODALE DÉDIÉE FORMATION AVEC INSCRIPTION ── */}
      {selectedFormationModal && (
        <div
          ref={formationOverlayRef}
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
          onClick={() => setSelectedFormationModal(null)}
          style={{ position: 'fixed', inset: 0, zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem', backgroundColor: 'rgba(0,0,0,0.65)', backdropFilter: 'blur(4px)' }}
        >
          <div
            ref={formationPanelRef}
            className="w-full max-w-xl rounded-3xl p-6 sm:p-8 space-y-5"
            style={{ backgroundColor: dark ? '#1a1612' : '#ffffff', color: dark ? '#fbffff' : '#100f0d', maxWidth: 620, width: '100%', borderRadius: 24, padding: '2rem', boxShadow: '0 24px 60px rgba(0,0,0,0.3)', border: `1px solid ${dark ? 'rgba(249,93,0,0.3)' : 'rgba(0,0,0,0.1)'}` }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* En-tête de la modale */}
            <div className="d-flex justify-content-between align-items-start gap-3">
              <div className="d-flex align-items-center gap-2">
                <span style={{ fontSize: '.75rem', fontWeight: 800, padding: '5px 12px', borderRadius: 999, background: 'rgba(249,93,0,0.14)', color: '#f95d00', border: '1px solid rgba(249,93,0,0.3)' }}>
                  {selectedFormationModal.ville || 'Tunisie'}
                </span>
                <span className="sora fw-bold" style={{ color: '#f95d00', fontSize: '1.1rem' }}>
                  {selectedFormationModal.prix_inscription > 0 ? formatDT(selectedFormationModal.prix_inscription) : 'Gratuit'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedFormationModal(null)}
                style={{ background: 'transparent', border: 'none', color: dark ? '#94a3b8' : '#64748b', cursor: 'pointer', padding: 4 }}
                aria-label="Fermer"
              >
                <span className="material-symbols-outlined" style={{ fontSize: 24 }}>close</span>
              </button>
            </div>

            {/* Titre & Établissement */}
            <div>
              <h3 className="sora fw-bold mb-2" style={{ fontSize: '1.45rem', color: dark ? '#ffffff' : '#100f0d' }}>
                {selectedFormationModal.titre}
              </h3>
              <div className="d-flex flex-wrap align-items-center gap-3 text-xs text-muted mb-1">
                {selectedFormationModal.etablissement && (
                  <span className="d-flex align-items-center gap-1 font-semibold" style={{ color: '#f95d00' }}>
                    <span className="material-symbols-outlined" style={{ fontSize: 16 }}>apartment</span>
                    {selectedFormationModal.etablissement}
                  </span>
                )}
                {selectedFormationModal.formateur_nom && (
                  <span className="d-flex align-items-center gap-1">
                    <span className="material-symbols-outlined" style={{ fontSize: 16 }}>person</span>
                    Formateur : {selectedFormationModal.formateur_nom}
                  </span>
                )}
              </div>
            </div>

            {/* Date & Horaires & Places */}
            <div className="p-3 rounded-2xl" style={{ backgroundColor: dark ? 'rgba(255,255,255,0.04)' : '#f8fafc', border: `1px solid ${EC.outline}` }}>
              <div className="row g-2">
                <div className="col-sm-6">
                  <div className="d-flex align-items-center gap-2">
                    <span className="material-symbols-outlined text-[#f95d00]" style={{ fontSize: 20 }}>calendar_month</span>
                    <div>
                      <div className="text-[10px] uppercase font-bold text-muted">Date &amp; Heure</div>
                      <div className="text-xs font-semibold">{formatDateTunis(selectedFormationModal.date_debut)} à {formatTimeTunis(selectedFormationModal.date_debut)}</div>
                    </div>
                  </div>
                </div>
                <div className="col-sm-6">
                  <div className="d-flex align-items-center gap-2">
                    <span className="material-symbols-outlined text-[#f95d00]" style={{ fontSize: 20 }}>group</span>
                    <div>
                      <div className="text-[10px] uppercase font-bold text-muted">Disponibilité</div>
                      <div className="text-xs font-semibold" style={{ color: selectedFormationModal.liste_attente ? '#b45309' : '#15803d' }}>
                        {selectedFormationModal.places_restantes !== null
                          ? `${selectedFormationModal.places_restantes} place${selectedFormationModal.places_restantes > 1 ? 's' : ''} disponible${selectedFormationModal.places_restantes > 1 ? 's' : ''}`
                          : 'Inscriptions ouvertes'}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Description & Programme */}
            <div className="space-y-3">
              {selectedFormationModal.description && (
                <div>
                  <h6 className="sora fw-bold text-xs uppercase tracking-wider text-muted mb-1">Présentation</h6>
                  <p style={{ fontSize: '.88rem', lineHeight: 1.6, color: dark ? '#cbd5e1' : '#475569', margin: 0 }}>
                    {selectedFormationModal.description}
                  </p>
                </div>
              )}
              {selectedFormationModal.programme && (
                <div>
                  <h6 className="sora fw-bold text-xs uppercase tracking-wider text-muted mb-1">Programme de la formation</h6>
                  <p style={{ fontSize: '.85rem', lineHeight: 1.5, color: dark ? '#cbd5e1' : '#475569', margin: 0, whiteSpace: 'pre-line' }}>
                    {selectedFormationModal.programme.replace(/\[SESSION_GRATUITE\]/g, '').trim()}
                  </p>
                </div>
              )}
            </div>

            {/* Actions d'inscription */}
            <div className="d-flex flex-wrap items-center justify-content-between gap-3 pt-3 border-top" style={{ borderColor: EC.outline }}>
              <button
                type="button"
                onClick={() => setSelectedFormationModal(null)}
                className="btn btn-sm"
                style={{
                  border: `1px solid ${EC.outline}`, color: dark ? '#cbd5e1' : '#475569',
                  borderRadius: 12, padding: '10px 18px', fontWeight: 600, fontSize: '.88rem',
                }}
              >
                Fermer
              </button>

              <Link
                to={session ? `/dashboard/formations?inscrire=${selectedFormationModal.id}` : `/register?formation=${selectedFormationModal.id}`}
                className="btn btn-sm d-inline-flex align-items-center gap-2"
                style={{
                  backgroundColor: '#f95d00', color: '#ffffff',
                  borderRadius: 12, padding: '10px 22px', fontWeight: 700, fontSize: '.9rem',
                  border: 'none', boxShadow: '0 4px 14px rgba(249,93,0,0.35)',
                }}
              >
                <span className="material-symbols-outlined" style={{ fontSize: 18 }}>how_to_reg</span>
                <span>{session ? 'Confirmer mon inscription' : 'S\'inscrire à cette formation'}</span>
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════════
          SECTION 7 — TÉMOIGNAGES (#temoignages)
      ══════════════════════════════════════════════════════════════════════ */}
      <section id="temoignages" className="py-5" style={{ backgroundColor: EC.bg, transition: 'background .3s ease' }}>
        <div className="container py-4">
          <div className="text-center mb-5 gsap-sec-head">
            <span className="sec-badge">{t('landing.testimonialsBadge')}</span>
            <h2 className="sora fw-bold mb-3 gsap-split-heading" style={{ color: EC.navy, fontSize: 'clamp(1.8rem,3vw,2.4rem)' }}>
              {t('landing.testimonialsTitle')}
            </h2>
            <p style={{ color: EC.muted, maxWidth: 540, margin: '0 auto', lineHeight: 1.8 }}>
              {t('landing.testimonialsSubtitle')}
            </p>
          </div>
          <div className="row g-4">
            {testimonials.map((tItem, i) => <TestiCard key={i} {...tItem} dark={dark} />)}
          </div>
        </div>
      </section>

      {/* ══════════════════════════════════════════════════════════════════════
          SECTION 8 — CONTACT & FOOTER (#contact)
      ══════════════════════════════════════════════════════════════════════ */}
      <section id="contact" className="py-5" style={{ backgroundColor: EC.bgLow, transition: 'background .3s ease' }}>
        <div className="container py-4">
          <div className="row g-5 align-items-start">
            <div className="col-lg-5 gsap-contact-block">
              <span className="sec-badge">{t('landing.contactBadge')}</span>
              <h2 className="sora fw-bold mb-4 gsap-split-heading" style={{ color: EC.navy, fontSize: 'clamp(1.8rem,3vw,2.2rem)' }}>
                {t('landing.contactTitle')}
              </h2>
              <p style={{ color: EC.muted, marginBottom: '2rem', lineHeight: 1.75 }}>
                {t('landing.contactSubtitle')}
              </p>
              <div className="d-flex flex-column gap-4">
                {[
                  { icon: 'location_on', label: 'Adresse', val: t('landing.contactAddress') },
                  { icon: 'phone', label: 'Téléphone', val: '+216 52 882 880' },
                  { icon: 'mail', label: 'Email', val: t('landing.contactEmail') },
                  { icon: 'schedule', label: 'Horaires', val: t('landing.contactHours') },
                ].map(({ icon, label, val }) => (
                  <div key={icon} className="d-flex gap-3 align-items-start">
                    <div style={{ width: 46, height: 46, borderRadius: 13, background: EC.cobaltLight, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      <span className="material-symbols-outlined" style={{ color: dark ? '#ff8a3d' : EC.cobalt, fontSize: 22 }}>{icon}</span>
                    </div>
                    <div>
                      <div style={{ fontSize: '.72rem', fontWeight: 700, color: EC.muted, textTransform: 'uppercase', letterSpacing: '.07em', marginBottom: 3 }}>{label}</div>
                      <div style={{ color: EC.navy, fontWeight: 500, whiteSpace: 'pre-line' }}>{val}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="col-lg-7 gsap-contact-block">
              <div style={{ backgroundColor: EC.cardBg, borderRadius: 24, padding: '2.5rem', boxShadow: dark ? '0 8px 32px rgba(0,0,0,.4)' : '0 8px 32px rgba(0,13,35,.08)', border: `1.5px solid ${EC.outline}` }}>
                <h4 className="sora fw-bold mb-4" style={{ color: EC.navy }}>{t('landing.contactTitle')}</h4>
                <form onSubmit={handleContactSubmit}>
                  <div className="row g-3">
                    <div className="col-md-6">
                      <label htmlFor="contact-nom" className="fw-semibold mb-2 d-block" style={{ color: EC.navy, fontSize: '.875rem' }}>{t('landing.contactName')}</label>
                      <input id="contact-nom" name="nom" type="text" required className="ec-input" placeholder={t('landing.contactName')} value={contactForm.nom} onChange={(e) => setContactForm((f) => ({ ...f, nom: e.target.value }))} />
                    </div>
                    <div className="col-md-6">
                      <label htmlFor="contact-email" className="fw-semibold mb-2 d-block" style={{ color: EC.navy, fontSize: '.875rem' }}>{t('landing.contactEmailInput')}</label>
                      <input id="contact-email" name="email" type="email" required className="ec-input" placeholder="votre@email.com" value={contactForm.email} onChange={(e) => setContactForm((f) => ({ ...f, email: e.target.value }))} />
                    </div>
                    <div className="col-12">
                      <label htmlFor="contact-sujet" className="fw-semibold mb-2 d-block" style={{ color: EC.navy, fontSize: '.875rem' }}>{t('landing.contactSubject')}</label>
                      <select id="contact-sujet" name="sujet" required className="ec-input" value={contactForm.sujet} onChange={(e) => setContactForm((f) => ({ ...f, sujet: e.target.value }))}>
                        <option value="">{t('landing.contactSubject')}</option>
                        <option value="general">{t('landing.contactSubjectGeneral')}</option>
                        <option value="partner">{t('landing.contactSubjectPartner')}</option>
                        <option value="trainer">{t('landing.contactSubjectTrainer')}</option>
                        <option value="support">{t('landing.contactSubjectSupport')}</option>
                      </select>
                    </div>
                    <div className="col-12">
                      <label htmlFor="contact-message" className="fw-semibold mb-2 d-block" style={{ color: EC.navy, fontSize: '.875rem' }}>{t('landing.contactMessage')}</label>
                      <textarea id="contact-message" name="message" required className="ec-input" rows={4} placeholder={t('landing.contactMessage')} style={{ resize: 'vertical' }} value={contactForm.message} onChange={(e) => setContactForm((f) => ({ ...f, message: e.target.value }))} />
                    </div>
                    <div className="col-12">
                      <button
                        type="submit"
                        disabled={contactLoading}
                        className="btn w-100 d-flex align-items-center justify-content-center gap-2 gsap-magnetic-cta"
                        style={{ backgroundColor: EC.cobalt, color: 'white', borderRadius: 12, padding: '14px', fontWeight: 700, border: 'none', fontSize: '1rem', transition: 'all .25s' }}
                      >
                        <span className="material-symbols-outlined" style={{ fontSize: 20 }}>send</span>
                        {contactLoading ? t('landing.contactSending') : t('landing.contactSubmit')}
                      </button>
                      {contactStatus.text && (
                        <div className="mt-3" role="status" style={{ color: contactStatus.type === 'success' ? '#15803d' : '#b91c1c', fontWeight: 600 }}>
                          {contactStatus.text}
                        </div>
                      )}
                    </div>
                  </div>
                </form>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ══ FOOTER (Mode Clair / Sombre dynamique & contrasté) ══ */}
      <footer className="ec-footer pt-5 pb-4">
        <div className="container">
          <div className="row g-4 mb-5 align-items-start">
            <div className="col-lg-4 col-md-6">
              <div style={{ marginBottom: '1.25rem' }}>
                <BrandLogo height={46} light={dark} />
              </div>
              <p className="footer-desc">
                {t('landing.footerDesc')}
              </p>
              <div className="mt-4 d-flex gap-3">
                <a href="#contact" aria-label="Contact" className="soc-btn" title="Site officiel">
                  <span className="material-symbols-outlined" style={{ fontSize: 18 }}>public</span>
                </a>
                <a href="mailto:contact@deskywork.com" aria-label="Email" className="soc-btn" title="Nous contacter par e-mail">
                  <span className="material-symbols-outlined" style={{ fontSize: 18 }}>alternate_email</span>
                </a>
                <a href="#contact" aria-label="Messagerie" className="soc-btn" title="Messagerie & support">
                  <span className="material-symbols-outlined" style={{ fontSize: 18 }}>chat</span>
                </a>
              </div>
            </div>

            <div className="col-lg-2 col-md-3 col-6">
              <h6 className="footer-col-title">
                {t('landing.footerNav')}
              </h6>
              <ul className="list-unstyled d-flex flex-column gap-2 mb-0">
                <li><a href="#search" className="footer-link">{t('navbar.findSpace')}</a></li>
                <li><a href="#about" className="footer-link">{t('navbar.about')}</a></li>
                <li><a href="#featured" className="footer-link">{t('navbar.featured')}</a></li>
                <li><a href="#tarifs" className="footer-link">{t('navbar.pricing')}</a></li>
              </ul>
            </div>

            <div className="col-lg-2 col-md-3 col-6">
              <h6 className="footer-col-title">
                {t('landing.footerPartners')}
              </h6>
              <ul className="list-unstyled d-flex flex-column gap-2 mb-0">
                <li><a href="#partenaires" className="footer-link">{t('navbar.partners')}</a></li>
                <li><a href="#formations" className="footer-link">{t('navbar.formations')}</a></li>
                <li><Link to="/devenir-formateur" className="footer-link">Devenir Formateur</Link></li>
                <li><a href="#contact" className="footer-link">{t('navbar.contact')}</a></li>
              </ul>
            </div>

            <div className="col-lg-2 col-md-3 col-6">
              <h6 className="footer-col-title">
                {t('landing.footerLegal')}
              </h6>
              <ul className="list-unstyled d-flex flex-column gap-2 mb-0">
                <li><Link to="/cgu" className="footer-link">{t('landing.footerCgu')}</Link></li>
                <li><Link to="/confidentialite" className="footer-link">{t('landing.footerPrivacy')}</Link></li>
                <li><a href="#top" className="footer-link">Haut de page ↑</a></li>
              </ul>
            </div>

            <div className="col-lg-2 col-md-3 col-6">
              <h6 className="footer-col-title">
                {t('navbar.contact')}
              </h6>
              <ul className="list-unstyled d-flex flex-column gap-2 mb-0">
                <li><a href="mailto:contact@deskywork.com" className="footer-link">contact@deskywork.com</a></li>
                <li><span className="footer-desc" style={{ fontSize: '.88rem' }}>Tunis, Tunisie</span></li>
              </ul>
            </div>
          </div>

          <hr className="footer-divider" />
          <div className="d-flex flex-column flex-md-row justify-content-between align-items-center pt-4 gap-2">
            <p className="mb-0 footer-bottom-text">
              © {new Date().getFullYear()} {t('landing.footerCopyright')}
            </p>
            <p className="mb-0 footer-bottom-text">
              Conçu avec <span style={{ color: '#f95d00' }}>♥</span> à Tunis
            </p>
          </div>
        </div>
      </footer>

      {/* Bouton retour en haut */}
      {/* Bouton retour en haut (visible uniquement après défilement) */}
      <button
        type="button"
        aria-label="Retour en haut"
        title="Retour en haut"
        onClick={() => scrollToSection('top', { duration: 0.8 })}
        className="back-to-top"
        style={{
          opacity: isAtTop ? 0 : 1,
          pointerEvents: isAtTop ? 'none' : 'auto',
          transform: isAtTop ? 'scale(0.8)' : 'scale(1)',
          transition: 'opacity 0.25s ease, transform 0.25s ease',
        }}
      >
        <span className="material-symbols-outlined" style={{ fontSize: 28 }}>
          keyboard_arrow_up
        </span>
      </button>

      {/* ══ MODALE PROMOS ══ */}
      {promoTenant && (
        <PromoModal
          tenant={promoTenant}
          bookingUrl={getBookingUrlForTenant(promoTenant.id)}
          onClose={() => setPromoTenant(null)}
          dark={dark}
        />
      )}
      </div>
    </>
  );
}
