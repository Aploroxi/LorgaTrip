import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { Crosshair, Hand, Lock, MapPin } from 'lucide-react';
import type { TransportMode, TripStep } from '../types';

interface RouteMapProps {
  step: TripStep;
}

const MODE_STYLES: Record<
  TransportMode,
  { label: string; color: string; weight: number; dashArray?: string }
> = {
  driving: {
    label: 'Voiture / Camping-car',
    color: '#c85a32',
    weight: 5,
  },
  walking: {
    label: 'À pied',
    color: '#1d6fa5',
    weight: 4,
    dashArray: '6, 8',
  },
  cycling: {
    label: 'À vélo',
    color: '#1e8e5a',
    weight: 4.5,
  },
  transit: {
    label: 'Train / Bus / Ferry',
    color: '#7b3fa0',
    weight: 4.5,
  },
  other: {
    label: 'Autre trajet',
    color: '#235347',
    weight: 4.5,
  },
};

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function shortPlaceName(name: string, fallback: string): string {
  const first = (name || '').split(',')[0].trim();
  if (!first) return fallback;
  return first.length > 22 ? `${first.slice(0, 21)}…` : first;
}

export function RouteMap({ step }: RouteMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const [interactive, setInteractive] = useState(false);

  const hasRoute =
    step.routePoints.length >= 2 || Boolean(step.departureCoords && step.arrivalCoords);

  // Initialisation de la carte Leaflet
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [46.603354, 1.888334], // France par défaut
      zoom: 6,
      scrollWheelZoom: false,
      dragging: false,
      doubleClickZoom: false,
      boxZoom: false,
      touchZoom: false,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 18,
    }).addTo(map);

    layerGroupRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  // Activer / verrouiller les gestes pour ne jamais gêner le défilement sur iPhone
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (interactive) {
      map.dragging.enable();
      map.touchZoom.enable();
      map.doubleClickZoom.enable();
      map.scrollWheelZoom.enable();
    } else {
      map.dragging.disable();
      map.touchZoom.disable();
      map.doubleClickZoom.disable();
      map.scrollWheelZoom.disable();
    }
  }, [interactive]);

  // Mise à jour du tracé, des marqueurs et des villes traversées
  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();

    const lineCoords: L.LatLngExpression[] =
      step.routePoints.length >= 2
        ? step.routePoints.map((p) => [p.lat, p.lng])
        : step.departureCoords && step.arrivalCoords
          ? [
              [step.departureCoords.lat, step.departureCoords.lng],
              [step.arrivalCoords.lat, step.arrivalCoords.lng],
            ]
          : [];

    const segments = step.routeSegments && step.routeSegments.length > 0 ? step.routeSegments : null;

    if (segments) {
      for (const seg of segments) {
        if (seg.points.length < 2) continue;
        const segCoords: L.LatLngExpression[] = seg.points.map((p) => [p.lat, p.lng]);
        const style = MODE_STYLES[seg.mode] ?? MODE_STYLES.other;

        L.polyline(segCoords, {
          color: '#ffffff',
          weight: style.weight + 4,
          opacity: 0.9,
          lineJoin: 'round',
          lineCap: 'round',
        }).addTo(group);

        L.polyline(segCoords, {
          color: style.color,
          weight: style.weight,
          opacity: 0.95,
          dashArray: style.dashArray,
          lineJoin: 'round',
          lineCap: 'round',
        }).addTo(group);
      }
    } else if (lineCoords.length >= 2) {
      // Bordure blanche sous la ligne pour un fort contraste
      L.polyline(lineCoords, {
        color: '#ffffff',
        weight: 9,
        opacity: 0.9,
        lineJoin: 'round',
        lineCap: 'round',
      }).addTo(group);

      L.polyline(lineCoords, {
        color: step.routeSource === 'google-maps' ? '#c85a32' : '#235347',
        weight: 5,
        opacity: 0.95,
        lineJoin: 'round',
        lineCap: 'round',
      }).addTo(group);
    }

    // Villes traversées
    for (const city of step.viaCities) {
      const icon = L.divIcon({
        className: '',
        html: `<div class="lt-marker-via"><span class="lt-dot-via"></span><span>${escapeHtml(
          shortPlaceName(city.name, city.name)
        )}</span></div>`,
        iconSize: [0, 0],
        iconAnchor: [0, 0],
      });
      L.marker([city.lat, city.lng], { icon, interactive: false }).addTo(group);
    }

    // Marqueur Départ
    const startPt = step.departureCoords ?? step.routePoints[0] ?? null;
    if (startPt) {
      const startLabel = escapeHtml(shortPlaceName(step.departureCity, 'Départ'));
      const icon = L.divIcon({
        className: '',
        html: `<div class="lt-marker-label lt-marker-start"><span class="lt-dot"></span><span>${startLabel}</span></div>`,
        iconSize: [0, 0],
        iconAnchor: [0, 0],
      });
      L.marker([startPt.lat, startPt.lng], { icon, zIndexOffset: 200 }).addTo(group);
    }

    // Marqueur Arrivée
    const endPt =
      step.arrivalCoords ??
      (step.routePoints.length >= 2 ? step.routePoints[step.routePoints.length - 1] : null);
    if (endPt) {
      const endLabel = escapeHtml(shortPlaceName(step.arrivalAddress, 'Arrivée'));
      const icon = L.divIcon({
        className: '',
        html: `<div class="lt-marker-label lt-marker-end"><span class="lt-dot"></span><span>${endLabel}</span></div>`,
        iconSize: [0, 0],
        iconAnchor: [0, 0],
      });
      L.marker([endPt.lat, endPt.lng], { icon, zIndexOffset: 210 }).addTo(group);
    }

    // Recentrer sur le trajet
    const boundsPoints: L.LatLngExpression[] = [...lineCoords];
    if (startPt) boundsPoints.push([startPt.lat, startPt.lng]);
    if (endPt) boundsPoints.push([endPt.lat, endPt.lng]);

    if (boundsPoints.length >= 2) {
      const bounds = L.latLngBounds(boundsPoints);
      map.fitBounds(bounds, { padding: [38, 38], maxZoom: 14 });
    } else if (boundsPoints.length === 1) {
      map.setView(boundsPoints[0], 11);
    }

    // Recalcul de la taille après montage
    setTimeout(() => map.invalidateSize(), 120);
  }, [step.routePoints, step.routeSegments, step.departureCoords, step.arrivalCoords, step.viaCities, step.departureCity, step.arrivalAddress, step.routeSource]);

  // Recentrer la carte automatiquement avant/après impression A4
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const fitRoute = () => {
      map.invalidateSize(false);
      const pts: L.LatLngExpression[] =
        step.routePoints.length >= 2
          ? step.routePoints.map((p) => [p.lat, p.lng])
          : step.departureCoords && step.arrivalCoords
            ? [
                [step.departureCoords.lat, step.departureCoords.lng],
                [step.arrivalCoords.lat, step.arrivalCoords.lng],
              ]
            : [];
      if (pts.length >= 2) {
        map.fitBounds(L.latLngBounds(pts), { padding: [30, 30], maxZoom: 14, animate: false });
      } else if (pts.length === 1) {
        map.setView(pts[0], 11, { animate: false });
      }
    };

    const handleBeforePrint = () => {
      fitRoute();
    };
    const handleAfterPrint = () => {
      setTimeout(fitRoute, 80);
    };
    const mediaQuery = window.matchMedia('print');
    const handleMediaChange = () => {
      setTimeout(fitRoute, 50);
    };

    window.addEventListener('beforeprint', handleBeforePrint);
    window.addEventListener('afterprint', handleAfterPrint);
    mediaQuery.addEventListener('change', handleMediaChange);

    return () => {
      window.removeEventListener('beforeprint', handleBeforePrint);
      window.removeEventListener('afterprint', handleAfterPrint);
      mediaQuery.removeEventListener('change', handleMediaChange);
    };
  }, [step.routePoints, step.departureCoords, step.arrivalCoords]);

  const handleRecenter = () => {
    const map = mapRef.current;
    if (!map) return;
    const pts: L.LatLngExpression[] = step.routePoints.map((p) => [p.lat, p.lng]);
    if (pts.length >= 2) {
      map.fitBounds(L.latLngBounds(pts), { padding: [38, 38], maxZoom: 14 });
    } else if (step.departureCoords && step.arrivalCoords) {
      map.fitBounds(
        L.latLngBounds([
          [step.departureCoords.lat, step.departureCoords.lng],
          [step.arrivalCoords.lat, step.arrivalCoords.lng],
        ]),
        { padding: [38, 38], maxZoom: 14 }
      );
    }
  };

  const activeModes: TransportMode[] = step.routeSegments?.length
    ? Array.from(new Set(step.routeSegments.map((s) => s.mode)))
    : [];

  return (
    <div className="print:hidden isolate overflow-hidden rounded-xl border-2 border-border-warm bg-sand">
      <div className="relative">
        <div
          ref={containerRef}
          className="z-0 h-[260px] w-full sm:h-[300px]"
          aria-label="Carte interactive du trajet"
        />

        {!hasRoute && (
          <div className="pointer-events-none absolute inset-0 z-[450] flex items-center justify-center bg-cream/80 p-4 text-center backdrop-blur-[1px]">
            <div className="max-w-sm rounded-xl border-2 border-dashed border-border-warm bg-white/95 px-5 py-4 shadow-sm">
              <MapPin className="mx-auto mb-2 h-8 w-8 text-forest" />
              <p className="font-semibold text-ink">
                Indiquez une ville de départ et une adresse d’arrivée pour afficher la carte du trajet.
              </p>
            </div>
          </div>
        )}
      </div>

      {activeModes.length > 0 && (
        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-t border-border-warm bg-white px-2.5 py-1.5 text-xs font-bold text-ink print:py-1 print:text-[10px]">
          {activeModes.map((mode) => {
            const st = MODE_STYLES[mode] ?? MODE_STYLES.other;
            return (
              <span key={mode} className="inline-flex items-center gap-1.5">
                <span
                  className="inline-block h-1.5 w-5 rounded-full"
                  style={{
                    backgroundColor: st.dashArray ? 'transparent' : st.color,
                    borderTop: st.dashArray ? `3px dashed ${st.color}` : 'none',
                    height: st.dashArray ? 0 : 4,
                  }}
                />
                <span>{st.label}</span>
              </span>
            );
          })}
        </div>
      )}

      {hasRoute && (
        <div className="print:hidden flex flex-wrap items-center justify-between gap-2 border-t border-border-warm bg-cream px-3 py-2">
          <button
            type="button"
            onClick={() => setInteractive((v) => !v)}
            className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border-2 px-3 py-1.5 text-sm font-bold shadow-xs transition ${
              interactive
                ? 'border-terra bg-terra text-white'
                : 'border-forest bg-white text-forest hover:bg-sand'
            }`}
          >
            {interactive ? (
              <>
                <Lock className="h-4 w-4" />
                <span>Verrouiller la carte</span>
              </>
            ) : (
              <>
                <Hand className="h-4 w-4" />
                <span>Bouger la carte</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleRecenter}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border-2 border-border-warm bg-white px-3 py-1.5 text-sm font-bold text-ink shadow-xs transition hover:bg-sand"
            title="Recentrer sur le trajet"
          >
            <Crosshair className="h-4 w-4" />
            <span>Recentrer</span>
          </button>
        </div>
      )}
    </div>
  );
}
