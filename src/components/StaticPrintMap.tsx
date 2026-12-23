import type { LatLngPoint, TransportMode, TripStep } from '../types';

interface StaticPrintMapProps {
  step: TripStep;
}

const W = 640;
const H = 400;
const TILE_SIZE = 256;

const MODE_STYLES: Record<
  TransportMode,
  { label: string; color: string; width: number; dash?: string }
> = {
  driving: { label: 'Voiture / Camping-car', color: '#c85a32', width: 6 },
  walking: { label: 'À pied', color: '#1d6fa5', width: 4.5, dash: '8 10' },
  cycling: { label: 'À vélo', color: '#1e8e5a', width: 5 },
  transit: { label: 'Train / Bus / Ferry', color: '#7b3fa0', width: 5 },
  other: { label: 'Autre trajet', color: '#235347', width: 5 },
};

function latLngToWorldPx(lat: number, lng: number, zoom: number): { x: number; y: number } {
  const clampedLat = Math.max(-85.0511, Math.min(85.0511, lat));
  const sin = Math.sin((clampedLat * Math.PI) / 180);
  const scale = TILE_SIZE * 2 ** zoom;
  const x = ((lng + 180) / 360) * scale;
  const y = (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * scale;
  return { x, y };
}

function shortLabel(text: string, fallback: string, maxLen = 20): string {
  const first = (text || '').split(',')[0].trim();
  if (!first) return fallback;
  return first.length > maxLen ? `${first.slice(0, maxLen - 1)}…` : first;
}

function chooseZoom(points: LatLngPoint[]): number {
  const padFrac = 0.14;
  const availW = W * (1 - padFrac * 2);
  const availH = H * (1 - padFrac * 2);

  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLng = Infinity;
  let maxLng = -Infinity;
  for (const p of points) {
    if (p.lat < minLat) minLat = p.lat;
    if (p.lat > maxLat) maxLat = p.lat;
    if (p.lng < minLng) minLng = p.lng;
    if (p.lng > maxLng) maxLng = p.lng;
  }

  for (let z = 15; z >= 5; z--) {
    const nw = latLngToWorldPx(maxLat, minLng, z);
    const se = latLngToWorldPx(minLat, maxLng, z);
    const spanX = Math.abs(se.x - nw.x);
    const spanY = Math.abs(se.y - nw.y);
    if (spanX <= availW && spanY <= availH) {
      return z;
    }
  }
  return 5;
}

export function StaticPrintMap({ step }: StaticPrintMapProps) {
  const allPoints: LatLngPoint[] = [...step.routePoints];
  if (step.routeSegments) {
    for (const seg of step.routeSegments) {
      allPoints.push(...seg.points);
    }
  }
  if (step.departureCoords) allPoints.push(step.departureCoords);
  if (step.arrivalCoords) allPoints.push(step.arrivalCoords);
  for (const via of step.viaCities) {
    allPoints.push({ lat: via.lat, lng: via.lng });
  }

  if (allPoints.length === 0) {
    return (
      <div className="hidden print:flex static-print-map print:shrink-0 print:grow-0 items-center justify-center rounded-lg border border-[#9E9689] bg-[#F5F2EA] text-sm font-semibold text-ink-muted">
        Carte du trajet non renseignée
      </div>
    );
  }

  const zoom = allPoints.length === 1 ? 11 : chooseZoom(allPoints);
  const maxTileIdx = 2 ** zoom - 1;

  // Calcule la boîte englobante exacte en pixels monde à ce zoom
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of allPoints) {
    const wp = latLngToWorldPx(p.lat, p.lng, zoom);
    if (wp.x < minX) minX = wp.x;
    if (wp.x > maxX) maxX = wp.x;
    if (wp.y < minY) minY = wp.y;
    if (wp.y > maxY) maxY = wp.y;
  }

  const centerWorldX = (minX + maxX) / 2;
  const centerWorldY = (minY + maxY) / 2;
  const viewLeft = centerWorldX - W / 2;
  const viewTop = centerWorldY - H / 2;

  const project = (p: LatLngPoint) => {
    const wp = latLngToWorldPx(p.lat, p.lng, zoom);
    return { x: wp.x - viewLeft, y: wp.y - viewTop };
  };

  // Liste exacte des tuiles OpenStreetMap couvrant le cadre 640x400
  const startTileX = Math.max(0, Math.floor(viewLeft / TILE_SIZE));
  const endTileX = Math.min(maxTileIdx, Math.floor((viewLeft + W) / TILE_SIZE));
  const startTileY = Math.max(0, Math.floor(viewTop / TILE_SIZE));
  const endTileY = Math.min(maxTileIdx, Math.floor((viewTop + H) / TILE_SIZE));

  const tiles: Array<{ key: string; url: string; leftPct: number; topPct: number; widthPct: number; heightPct: number }> = [];
  for (let ty = startTileY; ty <= endTileY; ty++) {
    for (let tx = startTileX; tx <= endTileX; tx++) {
      const pxLeft = tx * TILE_SIZE - viewLeft;
      const pxTop = ty * TILE_SIZE - viewTop;
      tiles.push({
        key: `${zoom}-${tx}-${ty}`,
        url: `https://tile.openstreetmap.org/${zoom}/${tx}/${ty}.png`,
        leftPct: (pxLeft / W) * 100,
        topPct: (pxTop / H) * 100,
        widthPct: (TILE_SIZE / W) * 100,
        heightPct: (TILE_SIZE / H) * 100,
      });
    }
  }

  const segments =
    step.routeSegments && step.routeSegments.length > 0
      ? step.routeSegments
      : step.routePoints.length >= 2
        ? [{ mode: (step.routeSource === 'google-maps' ? 'driving' : 'other') as TransportMode, points: step.routePoints }]
        : step.departureCoords && step.arrivalCoords
          ? [{ mode: 'other' as TransportMode, points: [step.departureCoords, step.arrivalCoords] }]
          : [];

  const activeModes = step.routeSegments?.length
    ? Array.from(new Set(step.routeSegments.map((s) => s.mode)))
    : [];

  const startCoord = step.departureCoords ?? step.routePoints[0] ?? allPoints[0];
  const endCoord =
    step.arrivalCoords ??
    (step.routePoints.length >= 2 ? step.routePoints[step.routePoints.length - 1] : null);
  const startPx = startCoord ? project(startCoord) : null;
  const endPx = endCoord ? project(endCoord) : null;

  return (
    <div className="hidden print:flex static-print-map print:shrink-0 print:grow-0 flex-col overflow-hidden rounded-lg border border-[#9E9689] bg-[#E9E6DE]">
      <div className="relative flex-1 min-h-0 w-full overflow-hidden bg-[#E9E6DE]">
        {/* Vraies tuiles OpenStreetMap positionnées en % exacts */}
        {tiles.map((t) => (
          <img
            key={t.key}
            src={t.url}
            alt=""
            className="pointer-events-none absolute max-w-none select-none"
            style={{
              left: `${t.leftPct}%`,
              top: `${t.topPct}%`,
              width: `${t.widthPct}%`,
              height: `${t.heightPct}%`,
            }}
          />
        ))}

        {/* Surcouche SVG vectorielle parfaitement alignée sur la projection Web Mercator */}
        <svg
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="xMidYMid slice"
          className="absolute inset-0 h-full w-full"
          aria-label="Carte du trajet imprimable"
        >
          {/* Tracés par mode de transport */}
          {segments.map((seg, idx) => {
            if (seg.points.length < 2) return null;
            const style = MODE_STYLES[seg.mode] ?? MODE_STYLES.other;
            const d = seg.points
              .map((p, i) => {
                const pt = project(p);
                return `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`;
              })
              .join(' ');
            return (
              <g key={`seg-${idx}`}>
                <path
                  d={d}
                  fill="none"
                  stroke="#FFFFFF"
                  strokeWidth={style.width + 5}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  opacity="0.92"
                />
                <path
                  d={d}
                  fill="none"
                  stroke={style.color}
                  strokeWidth={style.width}
                  strokeDasharray={style.dash}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </g>
            );
          })}

          {/* Villes traversées */}
          {step.viaCities.map((city, idx) => {
            const pt = project({ lat: city.lat, lng: city.lng });
            const labelY = idx % 2 === 0 ? pt.y - 13 : pt.y + 20;
            return (
              <g key={`via-${city.name}-${idx}`}>
                <circle cx={pt.x} cy={pt.y} r="6" fill="#FFFFFF" stroke="#334155" strokeWidth="2.5" />
                <text
                  x={pt.x}
                  y={Math.max(22, Math.min(H - 12, labelY))}
                  textAnchor="middle"
                  fontSize="16"
                  fontWeight="800"
                  fill="#1A2024"
                  stroke="#FFFFFF"
                  strokeWidth="5"
                  paintOrder="stroke"
                >
                  {shortLabel(city.name, city.name, 18)}
                </text>
              </g>
            );
          })}

          {/* Départ */}
          {startPx && (
            <g>
              <circle cx={startPx.x} cy={startPx.y} r="9" fill="#235347" stroke="#FFFFFF" strokeWidth="3" />
              <text
                x={startPx.x}
                y={startPx.y < 42 ? startPx.y + 28 : startPx.y - 16}
                textAnchor="middle"
                fontSize="18"
                fontWeight="900"
                fill="#193D34"
                stroke="#FFFFFF"
                strokeWidth="6"
                paintOrder="stroke"
              >
                {shortLabel(step.departureCity, 'Départ', 20)}
              </text>
            </g>
          )}

          {/* Arrivée */}
          {endPx && (
            <g>
              <circle cx={endPx.x} cy={endPx.y} r="9" fill="#C85A32" stroke="#FFFFFF" strokeWidth="3" />
              <text
                x={endPx.x}
                y={endPx.y > H - 42 ? endPx.y - 16 : endPx.y + 28}
                textAnchor="middle"
                fontSize="18"
                fontWeight="900"
                fill="#A64624"
                stroke="#FFFFFF"
                strokeWidth="6"
                paintOrder="stroke"
              >
                {shortLabel(step.arrivalAddress, 'Arrivée', 20)}
              </text>
            </g>
          )}
        </svg>

        <div className="pointer-events-none absolute bottom-1 right-1.5 rounded bg-white/80 px-1.5 py-0.5 text-[8px] font-semibold text-ink-muted">
          © OpenStreetMap
        </div>
      </div>

      {/* Légende compacte des modes de transport */}
      {activeModes.length > 0 && (
        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-0.5 border-t border-[#9E9689] bg-white px-2 py-1 text-[11px] font-bold text-ink">
          {activeModes.map((mode) => {
            const st = MODE_STYLES[mode] ?? MODE_STYLES.other;
            return (
              <span key={mode} className="inline-flex items-center gap-1.5">
                <span
                  className="inline-block w-5 rounded-full"
                  style={{
                    backgroundColor: st.dash ? 'transparent' : st.color,
                    borderTop: st.dash ? `3px dashed ${st.color}` : 'none',
                    height: st.dash ? 0 : 4,
                  }}
                />
                <span>{st.label}</span>
              </span>
            );
          })}
        </div>
      )}
    </div>
  );
}
