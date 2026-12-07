// components/floorplan/FloorPlanBookingView.jsx — Réservation interactive sur plan 2D & synchronisation temps réel
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { floorPlansApi } from '../../services/api';
import { supabase } from '../../supabaseClient';
import { useTheme } from '../../context/ThemeContext';
import { gsap, useGSAP, prefersReducedMotion } from '../../lib/gsap';
import FloorPlanCanvas from './FloorPlanCanvas';
import {
  getDefaultTunisSlot,
  getTodayTunisDate,
  getItemTypeMeta,
  getFloorPlanPalette,
} from './floorPlanConstants';
import { formatPriceOrFree, getTodayTunisYmd, isTunisDateTimeInPast } from '../../utils/format';
import Money from '../common/Money';

const START_HOURS = Array.from({ length: 14 }, (_, i) => `${String(7 + i).padStart(2, '0')}:00`);
const END_HOURS = Array.from({ length: 15 }, (_, i) => `${String(8 + i).padStart(2, '0')}:00`);

export default function FloorPlanBookingView({
  tenantId,
  initialPlans = null,
  externalPlans = null,
  controlledDate = null,
  controlledStart = null,
  controlledEnd = null,
  onSlotChange = null,
  hideSlotBar = false,
  highlightSpaceId = null,
  onReserve = null,
}) {
  const { dark } = useTheme();
  const palette = getFloorPlanPalette(dark);
  const defSlot = useMemo(() => getDefaultTunisSlot(), []);
  const minDate = useMemo(() => getTodayTunisDate(), []);

  const [internalDate, setInternalDate] = useState(defSlot.date);
  const [internalStartTime, setInternalStartTime] = useState(defSlot.start);
  const [internalEndTime, setInternalEndTime] = useState(defSlot.end);

  const isControlledSlot = Boolean(controlledDate && controlledStart && controlledEnd);
  const date = isControlledSlot ? controlledDate : internalDate;
  const startTime = isControlledSlot ? controlledStart : internalStartTime;
  const endTime = isControlledSlot ? controlledEnd : internalEndTime;

  const setDate = (val) => {
    if (isControlledSlot && onSlotChange) onSlotChange({ date: val, start: startTime, end: endTime });
    else setInternalDate(val);
  };
  const setStartTime = (val) => {
    if (isControlledSlot && onSlotChange) onSlotChange({ date, start: val, end: endTime });
    else setInternalStartTime(val);
  };
  const setEndTime = (val) => {
    if (isControlledSlot && onSlotChange) onSlotChange({ date, start: startTime, end: val });
    else setInternalEndTime(val);
  };

  const hasExternalPlans = Array.isArray(externalPlans);
  const todayTunis = getTodayTunisYmd();
  const isTodaySelected = date === todayTunis;
  const availableStartHours = useMemo(() => {
    if (!isTodaySelected) return START_HOURS;
    const future = START_HOURS.filter((h) => !isTunisDateTimeInPast(date, h));
    return future.length > 0 ? future : START_HOURS;
  }, [isTodaySelected, date]);
  const availableEndHours = useMemo(() => {
    if (!isTodaySelected) return END_HOURS;
    return END_HOURS.filter((h) => h > startTime && !isTunisDateTimeInPast(date, h));
  }, [isTodaySelected, date, startTime]);

  useEffect(() => {
    if (isControlledSlot) return;
    if (date && date < todayTunis) {
      setDate(todayTunis);
      return;
    }
    if (isTodaySelected && isTunisDateTimeInPast(date, startTime)) {
      const nextH = availableStartHours.find((h) => !isTunisDateTimeInPast(date, h));
      if (nextH) {
        setStartTime(nextH);
        const hNum = parseInt(nextH.split(':')[0], 10) || 8;
        const nextEnd = `${String(Math.min(22, hNum + 2)).padStart(2, '0')}:00`;
        setEndTime(nextEnd);
      }
    }
  }, [isControlledSlot, date, startTime, todayTunis, isTodaySelected, availableStartHours]);
  const [plans, setPlans] = useState(externalPlans || initialPlans || []);
  const [activePlanId, setActivePlanId] = useState((externalPlans || initialPlans)?.[0]?.id || null);
  const [selectedItemId, setSelectedItemId] = useState(null);
  const [loading, setLoading] = useState(!initialPlans && !hasExternalPlans);
  const [error, setError] = useState('');
  const selectionPanelRef = useRef(null);

  useGSAP(
    () => {
      if (!selectedItemId || prefersReducedMotion() || !selectionPanelRef.current) return;
      gsap.fromTo(
        selectionPanelRef.current,
        { opacity: 0.72, y: 8, scale: 0.99 },
        { opacity: 1, y: 0, scale: 1, duration: 0.28, ease: 'power3.out', clearProps: 'transform,opacity' }
      );
    },
    { scope: selectionPanelRef, dependencies: [selectedItemId] }
  );

  useEffect(() => {
    if (Array.isArray(externalPlans)) {
      setPlans(externalPlans);
      setActivePlanId((prev) =>
        prev && externalPlans.some((p) => p.id === prev) ? prev : externalPlans[0]?.id || null
      );
      setLoading(false);
    }
  }, [externalPlans]);

  const slotInPast = isTunisDateTimeInPast(date, startTime);
  const slotInvalid = startTime >= endTime || slotInPast;

  const refreshAvailability = useCallback(async ({ silent = false } = {}) => {
    if (!tenantId || slotInvalid || hasExternalPlans) return;
    try {
      if (!silent) setLoading(true);
      setError('');
      const res = await floorPlansApi.getPublic(tenantId, {
        date,
        start: startTime,
        end: endTime,
      });
      const list = res.floor_plans || [];
      setPlans(list);
      setActivePlanId((prev) => (prev && list.some((p) => p.id === prev) ? prev : list[0]?.id || null));
    } catch (e) {
      if (!silent) setError(e.message || 'Impossible de vérifier les disponibilités sur le plan.');
    } finally {
      if (!silent) setLoading(false);
    }
  }, [tenantId, date, startTime, endTime, slotInvalid, hasExternalPlans]);

  useEffect(() => {
    if (!hasExternalPlans) {
      refreshAvailability();
    }
  }, [refreshAvailability, hasExternalPlans]);

  // Abonnement temps réel Supabase + rafraîchissement 15s (si non piloté par le parent)
  useEffect(() => {
    if (!tenantId || hasExternalPlans) return undefined;
    const channel = supabase
      .channel(`fp-booking-live-${tenantId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'reservations', filter: `tenant_id=eq.${tenantId}` },
        () => refreshAvailability({ silent: true })
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'sessions', filter: `tenant_id=eq.${tenantId}` },
        () => refreshAvailability({ silent: true })
      )
      .subscribe();

    const timer = setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        refreshAvailability({ silent: true });
      }
    }, 15000);

    return () => {
      clearInterval(timer);
      supabase.removeChannel(channel);
    };
  }, [tenantId, hasExternalPlans, refreshAvailability]);

  const activePlan = useMemo(
    () => plans.find((p) => p.id === activePlanId) || plans[0] || null,
    [plans, activePlanId]
  );

  const selectedItem = useMemo(() => {
    if (!activePlan || !selectedItemId) return null;
    const item = (activePlan.items || []).find((i) => i.id === selectedItemId) || null;
    if (!item || item.live_status !== 'free' || !item.bookable) return null;
    return item;
  }, [activePlan, selectedItemId]);

  // Désélectionner si le créneau change et rend l'élément occupé
  useEffect(() => {
    if (selectedItemId && !selectedItem) {
      setSelectedItemId(null);
    }
  }, [selectedItemId, selectedItem]);

  const durationHours = useMemo(() => {
    if (slotInvalid) return 0;
    const s = new Date(`${date}T${startTime}:00+01:00`).getTime();
    const e = new Date(`${date}T${endTime}:00+01:00`).getTime();
    return Math.max(1, (e - s) / 3600000);
  }, [date, startTime, endTime, slotInvalid]);

  const freeCount = (activePlan?.items || []).filter((i) => i.live_status === 'free' && i.bookable).length;

  const boxStyle = {
    backgroundColor: dark ? '#1b1a18' : '#ffffff',
    borderColor: dark ? 'rgba(255,255,255,0.1)' : '#e2e8f0',
    color: dark ? '#fbffff' : '#100f0d',
  };

  const inputStyle = {
    backgroundColor: dark ? '#141311' : '#f8fafc',
    borderColor: dark ? 'rgba(255,255,255,0.14)' : '#cbd5e1',
    color: dark ? '#fbffff' : '#0f172a',
  };

  return (
    <div className="space-y-4">
      {/* Barre de sélection Date + Créneau horaire (Africa/Tunis) */}
      {!hideSlotBar ? (
        <div className="rounded-2xl border p-4 shadow-sm" style={boxStyle}>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider opacity-70 mb-1">
                Date (Africa/Tunis)
              </label>
              <input
                type="date"
                min={minDate}
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border text-sm font-semibold outline-none"
                style={inputStyle}
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider opacity-70 mb-1">
                Heure de début
              </label>
              <select
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border text-sm font-semibold outline-none"
                style={inputStyle}
              >
                {availableStartHours.map((h) => (
                  <option key={h} value={h} disabled={isTodaySelected && isTunisDateTimeInPast(date, h)}>{h}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider opacity-70 mb-1">
                Heure de fin
              </label>
              <select
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border text-sm font-semibold outline-none"
                style={inputStyle}
              >
                {availableEndHours.map((h) => (
                  <option key={h} value={h} disabled={isTodaySelected && isTunisDateTimeInPast(date, h)}>{h}</option>
                ))}
              </select>
            </div>

            <div className="flex items-center justify-between gap-2">
              {plans.length > 1 && (
                <select
                  value={activePlan?.id || ''}
                  onChange={(e) => {
                    setActivePlanId(e.target.value);
                    setSelectedItemId(null);
                  }}
                  className="w-full px-3 py-2 rounded-xl border text-sm font-bold outline-none"
                  style={inputStyle}
                >
                  {plans.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
              )}
              <div className="text-xs font-bold whitespace-nowrap px-3 py-2 rounded-xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-300">
                {loading ? 'Mise à jour…' : `${freeCount} disponible${freeCount > 1 ? 's' : ''}`}
              </div>
            </div>
          </div>

          {slotInvalid && (
            <p className="mt-2.5 text-xs font-semibold text-red-500">
              L&apos;heure de fin doit être postérieure à l&apos;heure de début.
            </p>
          )}
          {error && (
            <p className="mt-2.5 text-xs font-semibold text-red-500">{error}</p>
          )}

          {/* Légende */}
          <div className="flex flex-wrap items-center gap-4 mt-3 pt-3 border-t text-xs" style={{ borderColor: boxStyle.borderColor }}>
            <span className="inline-flex items-center gap-1.5 font-medium">
              <span className="w-3 h-3 rounded-sm" style={{ backgroundColor: palette.statuses.free.dot }} />
              Libre (cliquer pour choisir)
            </span>
            <span className="inline-flex items-center gap-1.5 font-medium">
              <span className="w-3 h-3 rounded-sm" style={{ backgroundColor: palette.statuses.occupied.dot }} />
              Occupé sur ce créneau
            </span>
            <span className="inline-flex items-center gap-1.5 font-medium">
              <span className="w-3 h-3 rounded-sm" style={{ backgroundColor: palette.statuses.maintenance.dot }} />
              Maintenance
            </span>
          </div>
        </div>
      ) : (
        <div className="rounded-2xl border px-4 py-3 flex flex-wrap items-center justify-between gap-3" style={boxStyle}>
          <div className="flex flex-wrap items-center gap-4 text-xs">
            <span className="inline-flex items-center gap-1.5 font-semibold">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
              Temps réel ({freeCount} libre{freeCount > 1 ? 's' : ''})
            </span>
            <span className="inline-flex items-center gap-1.5 font-medium">
              <span className="w-3 h-3 rounded-sm" style={{ backgroundColor: palette.statuses.free.dot }} />
              Libre
            </span>
            <span className="inline-flex items-center gap-1.5 font-medium">
              <span className="w-3 h-3 rounded-sm" style={{ backgroundColor: palette.statuses.occupied.dot }} />
              Occupé
            </span>
            <span className="inline-flex items-center gap-1.5 font-medium">
              <span className="w-3 h-3 rounded-sm" style={{ backgroundColor: palette.statuses.maintenance.dot }} />
              Maintenance
            </span>
          </div>
          {plans.length > 1 && (
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold opacity-70">Niveau :</span>
              <select
                value={activePlan?.id || ''}
                onChange={(e) => {
                  setActivePlanId(e.target.value);
                  setSelectedItemId(null);
                }}
                className="px-3 py-1.5 rounded-xl border text-xs font-bold outline-none"
                style={inputStyle}
              >
                {plans.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            </div>
          )}
        </div>
      )}

      {/* Canvas Plan 2D */}
      {activePlan && (
        <FloorPlanCanvas
          plan={activePlan}
          mode="booking"
          selectedTarget={selectedItemId}
          onSelectTarget={(target) => {
            if (!target || target.kind !== 'item') return;
            const clicked = target.data;
            if (clicked?.live_status === 'free' && clicked?.bookable) {
              setSelectedItemId(clicked.id);
            }
          }}
          renderTooltipContent={(item) => {
            const typeMeta = getItemTypeMeta(item.item_type);
            const isFree = item.live_status === 'free' && item.bookable;
            const isMaint = item.live_status === 'maintenance';
            return (
              <div className="space-y-1">
                <p className="font-bold">
                  {typeMeta.shortLabel}, {item.label} ·{' '}
                  <span style={{ color: isFree ? '#10b981' : isMaint ? '#64748b' : '#ef4444' }}>
                    {isFree ? 'Libre' : isMaint ? 'En maintenance' : 'Occupé'}
                  </span>
                </p>
                {item.space_name && <p className="text-xs opacity-75">{item.space_name}</p>}
                {isFree && (
                  <p className="text-xs font-bold text-[#f95d00]">
                    {formatPriceOrFree(item.tarif_horaire, { zeroLabel: 'Gratuit', unit: '/ h' })}
                  </p>
                )}
                {!isFree && item.conflict_reason && (
                  <p className="text-xs opacity-80">{item.conflict_reason}</p>
                )}
              </div>
            );
          }}
        />
      )}

      {/* Panneau de confirmation de sélection */}
      <div
        ref={selectionPanelRef}
        className="rounded-2xl border p-4 sm:p-5 shadow-sm transition-colors"
        style={boxStyle}
      >
        {!selectedItem ? (
          <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
            <div className="flex items-center gap-2.5 opacity-80">
              <span className="material-symbols-outlined text-[#f95d00]" style={{ fontSize: 22 }}>touch_app</span>
              <span>Sélectionnez un poste ou une salle libre (vert) directement sur le plan ci-dessus pour voir le tarif et réserver.</span>
            </div>
            <span className="text-xs font-semibold opacity-65">Règlement 100 % sur place</span>
          </div>
        ) : (
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-full text-xs font-bold uppercase bg-[#f95d00]/15 text-[#f95d00]">
                  {getItemTypeMeta(selectedItem.item_type).shortLabel}
                </span>
                <h4 className="font-sora font-bold text-lg">
                  {selectedItem.label} — {selectedItem.space_name}
                </h4>
              </div>
              <p className="text-xs opacity-80">
                Créneau : <strong>{date}</strong> de <strong>{startTime}</strong> à <strong>{endTime}</strong> ({durationHours} h)
                {selectedItem.capacite ? ` · Capacité ${selectedItem.capacite} pers.` : ''}
                {' · '}Paiement sur place uniquement
              </p>
              {Array.isArray(selectedItem.equipements) && selectedItem.equipements.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {selectedItem.equipements.slice(0, 4).map((eq, idx) => (
                    <span
                      key={idx}
                      className="px-2 py-0.5 rounded-full text-xs font-semibold border"
                      style={{ borderColor: boxStyle.borderColor }}
                    >
                      ✓ {eq}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-4">
              <div className="text-right">
                <p className="text-xs opacity-70 font-semibold">Estimation créneau</p>
                <p className="font-sora font-extrabold text-xl text-[#f95d00]">
                  <Money amount={(selectedItem.tarif_horaire || 0) * durationHours} zeroLabel="Gratuit" />
                </p>
              </div>
              <button
                type="button"
                disabled={slotInvalid}
                onClick={() =>
                  onReserve?.({
                    espaceId: selectedItem.space_id,
                    uniteId: selectedItem.unite_id || '',
                    itemId: selectedItem.id,
                    itemLabel: selectedItem.unite_code || selectedItem.label,
                    date,
                    start: startTime,
                    end: endTime,
                    space: selectedItem,
                  })
                }
                style={{
                  background: 'linear-gradient(135deg, #f95d00 0%, #ff8a3d 100%)',
                  color: '#ffffff',
                  padding: '12px 22px',
                  borderRadius: 12,
                  fontWeight: 800,
                  border: 'none',
                  cursor: 'pointer',
                  boxShadow: '0 10px 22px rgba(249,93,0,0.28)',
                }}
              >
                Réserver cet espace →
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

