import type { TripStep } from '../types';
import { haversineKm } from '../utils/geo';

interface RoutePrintMapProps {
  step: TripStep;
}

const SVG_W = 560;
const SVG_H = 260;
const PAD_X = 52;
const PAD_Y = 38;

function shortLabel(text: string, maxLen = 22): string {
  const first = (text || '').split(',')[0].trim();
  if (first.length <= maxLen) return first;
  return `${first.slice(0, maxLen - 1)}…`;
}

export function RoutePrintMap({ step }: RoutePrintMapProps) {
  const allPoints = [...step.routePoints];
  if (step.departureCoords) allPoints.push(step.departureCoords);
  if (step.arrivalCoords) allPoints.push(step.arrivalCoords);

  if (allPoints.length < 2) {
    return (
      <div className="hidden print:flex h-[200px] items-center justify-center rounded-lg border border-border-warm bg-cream text-sm text-ink-muted">
        Tracé du trajet non renseigné
      </div>
    );
  }

  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLng = Infinity;
  let maxLng = -Infinity;
  for (const p of allPoints) {
    if (p.lat < minLat) minLat = p.lat;
    if (p.lat > maxLat) maxLat = p.lat;
    if (p.lng < minLng) minLng = p.lng;
    if (p.lng > maxLng) maxLng = p.lng;
  }

  const avgLat = (minLat + maxLat) / 2;
  const cosLat = Math.max(0.2, Math.cos((avgLat * Math.PI) / 180));

  const spanX = Math.max((maxLng - minLng) * cosLat, 0.01);
  const spanY = Math.max(maxLat - minLat, 0.01);

  const availW = SVG_W - PAD_X * 2;
  const availH = SVG_H - PAD_Y * 2;
  const scale = Math.min(availW / spanX, availH / spanY);

  const drawnW = spanX * scale;
  const drawnH = spanY * scale;
  const offsetX = PAD_X + (availW - drawnW) / 2;
  const offsetY = PAD_Y + (availH - drawnH) / 2;

  const project = (lat: number, lng: number) => ({
    x: offsetX + (lng - minLng) * cosLat * scale,
    y: offsetY + (maxLat - lat) * scale,
  });

  const linePoints =
    step.routePoints.length >= 2
      ? step.routePoints
      : [step.departureCoords!, step.arrivalCoords!];

  const pathD = linePoints
    .map((p, idx) => {
      const { x, y } = project(p.lat, p.lng);
      return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(' ');

  const startCoord = step.departureCoords ?? linePoints[0];
  const endCoord = step.arrivalCoords ?? linePoints[linePoints.length - 1];
  const startPx = project(startCoord.lat, startCoord.lng);
  const endPx = project(endCoord.lat, endCoord.lng);

  // Barre d'échelle en km
  const fullWidthKm = haversineKm(
    { lat: avgLat, lng: minLng },
    { lat: avgLat, lng: minLng + spanX / cosLat }
  );
  const niceSteps = [1, 2, 5, 10, 20, 25, 50, 100, 200, 500];
  const targetScaleKm = fullWidthKm * 0.28;
  const scaleKm =
    niceSteps.find((s) => s >= targetScaleKm) ?? niceSteps[niceSteps.length - 1];
  const scaleBarPx = Math.max(36, Math.min(130, (scaleKm / Math.max(fullWidthKm, 0.1)) * drawnW));

  return (
    <div className="hidden print:block overflow-hidden rounded-lg border border-[#9E9689] bg-[#F5F2EA]">
      <svg
        viewBox={`0 0 ${SVG_W} ${SVG_H}`}
        className="w-full h-auto block"
        role="img"
        aria-label="Carte vectorielle du trajet"
      >
        <defs>
          <pattern id={`grid-${step.id}`} width="40" height="40" patternUnits="userSpaceOnUse">
            <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#E2DCD0" strokeWidth="1" />
          </pattern>
        </defs>

        <rect width={SVG_W} height={SVG_H} fill="#F5F2EA" />
        <rect width={SVG_W} height={SVG_H} fill={`url(#grid-${step.id})`} />

        {/* Tracé avec halo blanc pour une grande netteté à l'impression */}
        <path
          d={pathD}
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d={pathD}
          fill="none"
          stroke="#235347"
          strokeWidth="4.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Villes traversées */}
        {step.viaCities.map((city, idx) => {
          const pos = project(city.lat, city.lng);
          const dy = idx % 2 === 0 ? -12 : 16;
          return (
            <g key={`${city.name}-${idx}`}>
              <circle cx={pos.x} cy={pos.y} r="4.5" fill="#FFFFFF" stroke="#47525C" strokeWidth="2" />
              <text
                x={pos.x}
                y={pos.y + dy}
                textAnchor="middle"
                fontSize="11.5"
                fontWeight="700"
                fill="#2C353C"
                stroke="#F5F2EA"
                strokeWidth="3.5"
                paintOrder="stroke"
              >
                {shortLabel(city.name, 20)}
              </text>
            </g>
          );
        })}

        {/* Départ */}
        <g>
          <circle cx={startPx.x} cy={startPx.y} r="7.5" fill="#235347" stroke="#FFFFFF" strokeWidth="2.5" />
          <text
            x={startPx.x}
            y={startPx.y < 34 ? startPx.y + 21 : startPx.y - 12}
            textAnchor="middle"
            fontSize="13"
            fontWeight="800"
            fill="#193D34"
            stroke="#FFFFFF"
            strokeWidth="4"
            paintOrder="stroke"
          >
            {shortLabel(step.departureCity || 'Départ', 22)}
          </text>
        </g>

        {/* Arrivée */}
        <g>
          <circle cx={endPx.x} cy={endPx.y} r="7.5" fill="#C85A32" stroke="#FFFFFF" strokeWidth="2.5" />
          <text
            x={endPx.x}
            y={endPx.y > SVG_H - 34 ? endPx.y - 12 : endPx.y + 22}
            textAnchor="middle"
            fontSize="13"
            fontWeight="800"
            fill="#A64624"
            stroke="#FFFFFF"
            strokeWidth="4"
            paintOrder="stroke"
          >
            {shortLabel(step.arrivalAddress || 'Arrivée', 22)}
          </text>
        </g>

        {/* Flèche Nord */}
        <g transform={`translate(${SVG_W - 28}, 26)`}>
          <circle r="14" fill="#FFFFFF" fillOpacity="0.9" stroke="#9E9689" strokeWidth="1" />
          <path d="M 0 -9 L 4.5 3 L 0 0.5 L -4.5 3 Z" fill="#235347" />
          <text y="11" textAnchor="middle" fontSize="7.5" fontWeight="800" fill="#1A2024">
            N
          </text>
        </g>

        {/* Barre d'échelle */}
        <g transform={`translate(14, ${SVG_H - 18})`}>
          <rect x="-4" y="-12" width={scaleBarPx + 18} height="20" rx="4" fill="#FFFFFF" fillOpacity="0.85" />
          <path d={`M 0 2 L 0 5 L ${scaleBarPx} 5 L ${scaleBarPx} 2`} fill="none" stroke="#1A2024" strokeWidth="1.5" />
          <text x={scaleBarPx / 2} y="-1" textAnchor="middle" fontSize="9.5" fontWeight="700" fill="#1A2024">
            {scaleKm} km
          </text>
        </g>
      </svg>
    </div>
  );
}
