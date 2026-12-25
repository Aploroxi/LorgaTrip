import type { jsPDF as JsPDFType } from 'jspdf';
import type { LatLngPoint, TransportMode, Trip, TripStep } from '../types';
import { formatDateFr, formatDurationFr, formatShortDateFr, getTripStats } from './format';

const MAP_W = 640;
const MAP_H = 420;
const TILE_SIZE = 256;

const MODE_STYLES: Record<
  TransportMode,
  { label: string; color: string; width: number; dash?: number[] }
> = {
  driving: { label: 'Voiture / Camping-car', color: '#c85a32', width: 6 },
  walking: { label: 'À pied', color: '#1d6fa5', width: 4.5, dash: [10, 10] },
  cycling: { label: 'À vélo', color: '#1e8e5a', width: 5 },
  transit: { label: 'Train / Bus / Ferry', color: '#7b3fa0', width: 5 },
  other: { label: 'Autre trajet', color: '#235347', width: 5 },
};

function sanitizePdfText(raw: string): string {
  return (raw || '')
    .replace(/\u202f|\u00a0/g, ' ')
    .replace(/→/g, '->')
    .replace(/←/g, '<-')
    .replace(/•/g, '-')
    .replace(/…/g, '...')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/—/g, '-')
    .replace(/–/g, '-')
    // Retire les caractères hors Latin-1 / WinAnsi (emojis, etc.)
    .replace(/[^\x09\x0A\x0D\x20-\x7E\xA0-\xFF€œŒŸ]/g, '')
    .trimEnd();
}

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
  return first.length > maxLen ? `${first.slice(0, maxLen - 1)}...` : first;
}

function chooseZoom(points: LatLngPoint[]): number {
  const padFrac = 0.14;
  const availW = MAP_W * (1 - padFrac * 2);
  const availH = MAP_H * (1 - padFrac * 2);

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
    if (Math.abs(se.x - nw.x) <= availW && Math.abs(se.y - nw.y) <= availH) {
      return z;
    }
  }
  return 5;
}

async function loadImageWithTimeout(src: string, timeoutMs = 4000): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    let settled = false;
    const done = (val: HTMLImageElement | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(val);
    };
    const timer = window.setTimeout(() => done(null), timeoutMs);
    img.onload = () => done(img);
    img.onerror = () => done(null);
    img.src = src;
  });
}

function drawOutlinedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  fillStyle: string,
  font: string,
  strokeWidth = 5
): void {
  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = strokeWidth;
  ctx.strokeStyle = '#ffffff';
  ctx.strokeText(text, x, y);
  ctx.fillStyle = fillStyle;
  ctx.fillText(text, x, y);
}

async function renderStepMapDataUrl(step: TripStep): Promise<string | null> {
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
  if (allPoints.length === 0) return null;

  const canvas = document.createElement('canvas');
  canvas.width = MAP_W;
  canvas.height = MAP_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Fond carte warm gray en cas de tuile manquante
  ctx.fillStyle = '#e9e6de';
  ctx.fillRect(0, 0, MAP_W, MAP_H);

  const zoom = allPoints.length === 1 ? 11 : chooseZoom(allPoints);
  const maxTileIdx = 2 ** zoom - 1;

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
  const viewLeft = centerWorldX - MAP_W / 2;
  const viewTop = centerWorldY - MAP_H / 2;

  const project = (p: LatLngPoint) => {
    const wp = latLngToWorldPx(p.lat, p.lng, zoom);
    return { x: wp.x - viewLeft, y: wp.y - viewTop };
  };

  const startTileX = Math.max(0, Math.floor(viewLeft / TILE_SIZE));
  const endTileX = Math.min(maxTileIdx, Math.floor((viewLeft + MAP_W) / TILE_SIZE));
  const startTileY = Math.max(0, Math.floor(viewTop / TILE_SIZE));
  const endTileY = Math.min(maxTileIdx, Math.floor((viewTop + MAP_H) / TILE_SIZE));

  const tileTasks: Array<{ pxLeft: number; pxTop: number; promise: Promise<HTMLImageElement | null> }> = [];
  for (let ty = startTileY; ty <= endTileY; ty++) {
    for (let tx = startTileX; tx <= endTileX; tx++) {
      tileTasks.push({
        pxLeft: tx * TILE_SIZE - viewLeft,
        pxTop: ty * TILE_SIZE - viewTop,
        promise: loadImageWithTimeout(`/api/map-tile/${zoom}/${tx}/${ty}.png`, 4000),
      });
    }
  }

  const tileResults = await Promise.allSettled(tileTasks.map((t) => t.promise));
  for (let i = 0; i < tileTasks.length; i++) {
    const res = tileResults[i];
    if (res.status === 'fulfilled' && res.value) {
      ctx.drawImage(res.value, tileTasks[i].pxLeft, tileTasks[i].pxTop, TILE_SIZE, TILE_SIZE);
    }
  }

  const segments =
    step.routeSegments && step.routeSegments.length > 0
      ? step.routeSegments
      : step.routePoints.length >= 2
        ? [{ mode: (step.routeSource === 'google-maps' || step.routeSource === 'owntracks' ? 'driving' : 'other') as TransportMode, points: step.routePoints }]
        : step.departureCoords && step.arrivalCoords
          ? [{ mode: 'other' as TransportMode, points: [step.departureCoords, step.arrivalCoords] }]
          : [];

  // Tracés avec contour blanc
  for (const seg of segments) {
    if (seg.points.length < 2) continue;
    const style = MODE_STYLES[seg.mode] ?? MODE_STYLES.other;

    const buildPath = () => {
      ctx.beginPath();
      seg.points.forEach((p, idx) => {
        const pt = project(p);
        if (idx === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      });
    };

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.setLineDash([]);
    ctx.strokeStyle = 'rgba(255,255,255,0.92)';
    ctx.lineWidth = style.width + 5;
    buildPath();
    ctx.stroke();

    ctx.strokeStyle = style.color;
    ctx.lineWidth = style.width;
    ctx.setLineDash(style.dash ?? []);
    buildPath();
    ctx.stroke();
  }
  ctx.setLineDash([]);

  // Villes traversées
  step.viaCities.forEach((city, idx) => {
    const pt = project({ lat: city.lat, lng: city.lng });
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, 6, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#334155';
    ctx.stroke();

    const labelY = Math.max(20, Math.min(MAP_H - 18, idx % 2 === 0 ? pt.y - 16 : pt.y + 18));
    drawOutlinedText(
      ctx,
      shortLabel(city.name, city.name, 18),
      pt.x,
      labelY,
      '#1a2024',
      'bold 16px sans-serif',
      5
    );
  });

  // Marqueurs départ / arrivée
  const startCoord = step.departureCoords ?? step.routePoints[0] ?? allPoints[0];
  const endCoord =
    step.arrivalCoords ??
    (step.routePoints.length >= 2 ? step.routePoints[step.routePoints.length - 1] : null);

  if (startCoord) {
    const pt = project(startCoord);
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, 9, 0, Math.PI * 2);
    ctx.fillStyle = '#235347';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
    drawOutlinedText(
      ctx,
      shortLabel(step.departureCity, 'Départ', 20),
      pt.x,
      pt.y < 38 ? pt.y + 24 : pt.y - 22,
      '#193d34',
      'bold 18px sans-serif',
      6
    );
  }

  if (endCoord) {
    const pt = project(endCoord);
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, 9, 0, Math.PI * 2);
    ctx.fillStyle = '#c85a32';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
    drawOutlinedText(
      ctx,
      shortLabel(step.arrivalAddress, 'Arrivée', 20),
      pt.x,
      pt.y > MAP_H - 38 ? pt.y - 22 : pt.y + 24,
      '#a64624',
      'bold 18px sans-serif',
      6
    );
  }

  // Attribution OpenStreetMap discrète
  const attr = '© OpenStreetMap';
  ctx.font = 'bold 11px sans-serif';
  const tw = ctx.measureText(attr).width + 10;
  ctx.fillStyle = 'rgba(255,255,255,0.82)';
  ctx.fillRect(MAP_W - tw - 6, MAP_H - 20, tw, 15);
  ctx.fillStyle = '#47525c';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillText(attr, MAP_W - 11, MAP_H - 12);

  try {
    return canvas.toDataURL('image/jpeg', 0.9);
  } catch {
    return null;
  }
}

async function preparePhotoForPdf(
  dataUrl: string
): Promise<{ dataUrl: string; width: number; height: number } | null> {
  const img = await loadImageWithTimeout(dataUrl, 4000);
  if (!img || !img.naturalWidth || !img.naturalHeight) return null;

  // Normalise en JPEG pour fiabilité maximale avec jsPDF (supporte WebP/PNG/JPEG)
  const maxSide = 1200;
  let w = img.naturalWidth;
  let h = img.naturalHeight;
  if (w > maxSide || h > maxSide) {
    if (w >= h) {
      h = Math.round((h / w) * maxSide);
      w = maxSide;
    } else {
      w = Math.round((w / h) * maxSide);
      h = maxSide;
    }
  }
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  try {
    return { dataUrl: canvas.toDataURL('image/jpeg', 0.88), width: w, height: h };
  } catch {
    return null;
  }
}

function drawCoverHeader(doc: JsPDFType, trip: Trip): void {
  const stats = getTripStats(trip);
  const dateRangeLabel =
    stats.startDate && stats.endDate
      ? stats.startDate === stats.endDate
        ? formatShortDateFr(stats.startDate)
        : `Du ${formatShortDateFr(stats.startDate)} au ${formatShortDateFr(stats.endDate)}`
      : '';

  doc.setFillColor(247, 245, 240);
  doc.setDrawColor(35, 83, 71);
  doc.setLineWidth(0.5);
  doc.roundedRect(8, 8, 281, 15, 2.5, 2.5, 'FD');

  doc.setTextColor(35, 83, 71);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.text('LORGATRIP - JOURNAL DE BORD', 13, 13.2);

  doc.setTextColor(26, 32, 36);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  const titleText = sanitizePdfText(trip.title || 'Mon voyage');
  doc.text(doc.splitTextToSize(titleText, 155)[0] || 'Mon voyage', 13, 19.6);

  const summaryParts: string[] = [];
  if (dateRangeLabel) summaryParts.push(sanitizePdfText(dateRangeLabel));
  summaryParts.push(`${stats.stepCount} étape${stats.stepCount > 1 ? 's' : ''}`);
  summaryParts.push(`${stats.totalKm} km`);
  if (stats.totalMinutes > 0) summaryParts.push(sanitizePdfText(formatDurationFr(stats.totalMinutes)));

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(26, 32, 36);
  doc.text(summaryParts.join('   |   '), 284, 16.8, { align: 'right' });
}

function drawAdaptiveTextBox(
  doc: JsPDFType,
  text: string,
  x: number,
  y: number,
  w: number,
  h: number
): void {
  doc.setFillColor(250, 249, 246);
  doc.setDrawColor(181, 174, 160);
  doc.setLineWidth(0.3);
  doc.roundedRect(x, y, w, h, 2, 2, 'FD');

  const cleaned = sanitizePdfText(text);
  if (!cleaned) return;

  const pad = 2.6;
  const innerW = w - pad * 2;
  const innerH = h - pad * 2;
  const sizes = [10.5, 9.5, 8.8, 8.0, 7.3, 6.5];

  let chosenSize = 6.5;
  let chosenLines: string[] = [];
  let lineHeightMm = chosenSize * 0.48;

  for (const size of sizes) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(size);
    const lines = doc.splitTextToSize(cleaned, innerW) as string[];
    const lh = size * 0.48;
    if (lines.length * lh <= innerH) {
      chosenSize = size;
      chosenLines = lines;
      lineHeightMm = lh;
      break;
    }
    if (size === 6.5) {
      const maxLines = Math.max(1, Math.floor(innerH / lh));
      chosenSize = size;
      chosenLines = lines.slice(0, maxLines);
      lineHeightMm = lh;
    }
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(chosenSize);
  doc.setTextColor(26, 32, 36);
  doc.text(chosenLines, x + pad, y + pad + chosenSize * 0.32, {
    lineHeightFactor: lineHeightMm / (chosenSize * 0.352778),
  });
}

async function drawStepCard(
  doc: JsPDFType,
  step: TripStep,
  stepIndex: number,
  x: number,
  y: number,
  cardW: number,
  cardH: number
): Promise<void> {
  // Cadre carte
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(158, 150, 137);
  doc.setLineWidth(0.4);
  doc.roundedRect(x, y, cardW, cardH, 2.5, 2.5, 'FD');

  const pad = 4;
  const innerW = cardW - pad * 2;
  const contentX = x + pad;

  // En-tête : Étape + date centrée
  doc.setTextColor(35, 83, 71);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.text(`ÉTAPE ${stepIndex + 1}`, x + cardW / 2, y + 6.5, { align: 'center' });

  doc.setTextColor(26, 32, 36);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  doc.text(sanitizePdfText(formatDateFr(step.date)), x + cardW / 2, y + 12.2, { align: 'center' });

  const headerLineY = y + 15.2;
  doc.setDrawColor(207, 200, 186);
  doc.setLineWidth(0.3);
  doc.line(contentX, headerLineY, x + cardW - pad, headerLineY);

  // Colonnes gauche / droite
  const bodyTop = headerLineY + 3.2;
  const bodyBottom = y + cardH - pad;
  const colGap = 3.5;
  const leftW = 72;
  const rightW = innerW - leftW - colGap;
  const leftX = contentX;
  const rightX = leftX + leftW + colGap;

  // --- COLONNE GAUCHE ---
  // Départ | Arrivée
  const routeBoxH = 14.5;
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(158, 150, 137);
  doc.setLineWidth(0.3);
  doc.roundedRect(leftX, bodyTop, leftW, routeBoxH, 1.8, 1.8, 'FD');

  const midLineX = leftX + leftW / 2;
  doc.setDrawColor(207, 200, 186);
  doc.line(midLineX, bodyTop + 2.5, midLineX, bodyTop + routeBoxH - 2.5);

  doc.setTextColor(71, 82, 92);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6);
  doc.text('VILLE DE DÉPART', leftX + 2.4, bodyTop + 4);
  doc.text("ADRESSE D'ARRIVÉE", midLineX + 2.4, bodyTop + 4);

  doc.setTextColor(26, 32, 36);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  const depLines = doc.splitTextToSize(sanitizePdfText(step.departureCity || '-'), leftW / 2 - 4.5) as string[];
  const arrLines = doc.splitTextToSize(sanitizePdfText(step.arrivalAddress || '-'), leftW / 2 - 4.5) as string[];
  doc.text(depLines.slice(0, 2), leftX + 2.4, bodyTop + 8);
  doc.text(arrLines.slice(0, 2), midLineX + 2.4, bodyTop + 8);

  // Distance centrée (pilule)
  const distLabelY = bodyTop + routeBoxH + 4.3;
  doc.setTextColor(71, 82, 92);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6);
  doc.text('DISTANCE', leftX + leftW / 2, distLabelY, { align: 'center' });

  const pillW = 28;
  const pillH = 6.8;
  const pillX = leftX + (leftW - pillW) / 2;
  const pillY = distLabelY + 1.4;
  doc.setFillColor(247, 245, 240);
  doc.setDrawColor(158, 150, 137);
  doc.roundedRect(pillX, pillY, pillW, pillH, 3.4, 3.4, 'FD');

  doc.setTextColor(26, 32, 36);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text(step.distanceKm !== null ? `${step.distanceKm} km` : '- km', leftX + leftW / 2, pillY + 4.7, {
    align: 'center',
  });

  // Carte OpenStreetMap
  const mapY = pillY + pillH + 3.2;
  const mapH = 47;
  const mapDataUrl = await renderStepMapDataUrl(step);

  doc.setFillColor(233, 230, 222);
  doc.setDrawColor(158, 150, 137);
  doc.setLineWidth(0.3);
  if (mapDataUrl) {
    doc.addImage(mapDataUrl, 'JPEG', leftX, mapY, leftW, mapH);
    doc.rect(leftX, mapY, leftW, mapH, 'S');
  } else {
    doc.roundedRect(leftX, mapY, leftW, mapH, 1.8, 1.8, 'FD');
    doc.setTextColor(71, 82, 92);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.text('Carte du trajet non renseignée', leftX + leftW / 2, mapY + mapH / 2, {
      align: 'center',
    });
  }

  let cursorY = mapY + mapH + 2.5;

  // Légende compacte des modes de transport
  const activeModes = step.routeSegments?.length
    ? Array.from(new Set(step.routeSegments.map((s) => s.mode)))
    : [];
  if (activeModes.length > 0) {
    const legendText = activeModes.map((m) => (MODE_STYLES[m] ?? MODE_STYLES.other).label).join('  -  ');
    doc.setTextColor(71, 82, 92);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.text(sanitizePdfText(legendText), leftX + leftW / 2, cursorY + 2, { align: 'center' });
    cursorY += 4.5;
  }

  // Villes traversées
  if (step.viaCities.length > 0) {
    const viaText = `Via : ${step.viaCities.map((c) => sanitizePdfText(c.name)).join(' - ')}`;
    doc.setTextColor(71, 82, 92);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    const viaLines = doc.splitTextToSize(viaText, leftW) as string[];
    const shownVia = viaLines.slice(0, 2);
    doc.text(shownVia, leftX + leftW / 2, cursorY + 2, { align: 'center' });
    cursorY += shownVia.length * 3.1 + 1.5;
  }

  // Photo du jour (contain dans l'espace restant)
  if (step.photoDataUrl && bodyBottom - cursorY > 18) {
    const photoBoxH = bodyBottom - cursorY;
    const prepared = await preparePhotoForPdf(step.photoDataUrl);
    if (prepared) {
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(158, 150, 137);
      doc.setLineWidth(0.3);
      doc.roundedRect(leftX, cursorY, leftW, photoBoxH, 1.8, 1.8, 'FD');

      const availW = leftW - 2;
      const availH = photoBoxH - 2;
      const ratio = Math.min(availW / prepared.width, availH / prepared.height);
      const drawW = prepared.width * ratio;
      const drawH = prepared.height * ratio;
      const drawX = leftX + (leftW - drawW) / 2;
      const drawY = cursorY + (photoBoxH - drawH) / 2;

      doc.addImage(prepared.dataUrl, 'JPEG', drawX, drawY, drawW, drawH);
    }
  }

  // --- COLONNE DROITE ---
  // Durée
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(158, 150, 137);
  doc.setLineWidth(0.3);
  doc.roundedRect(rightX, bodyTop, rightW, routeBoxH, 1.8, 1.8, 'FD');

  doc.setTextColor(71, 82, 92);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6);
  doc.text('DURÉE', rightX + rightW / 2, bodyTop + 4.3, { align: 'center' });

  doc.setTextColor(26, 32, 36);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text(sanitizePdfText(formatDurationFr(step.durationMinutes) || '-'), rightX + rightW / 2, bodyTop + 10.6, {
    align: 'center',
  });

  // Récit de la journée
  const storyLabelY = bodyTop + routeBoxH + 4.6;
  doc.setTextColor(71, 82, 92);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  doc.text('RÉCIT DE LA JOURNÉE', rightX, storyLabelY);

  const storyBoxY = storyLabelY + 1.8;
  const storyBoxH = Math.max(20, bodyBottom - storyBoxY);
  drawAdaptiveTextBox(doc, step.description, rightX, storyBoxY, rightW, storyBoxH);
}

export async function generateTripPdfFile(trip: Trip): Promise<File> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  if (trip.steps.length === 0) {
    drawCoverHeader(doc, trip);
  } else {
    for (let i = 0; i < trip.steps.length; i += 2) {
      if (i > 0) doc.addPage('a4', 'landscape');
      const isFirstPage = i === 0;
      const cardY = isFirstPage ? 27 : 8;
      const cardH = isFirstPage ? 175 : 194;
      const cardW = 138;

      if (isFirstPage) {
        drawCoverHeader(doc, trip);
      }

      await drawStepCard(doc, trip.steps[i], i, 8, cardY, cardW, cardH);
      if (i + 1 < trip.steps.length) {
        await drawStepCard(doc, trip.steps[i + 1], i + 1, 151, cardY, cardW, cardH);
      }
    }
  }

  // Rotation vectorielle +90° sur page A4 portrait (210×297 mm) :
  // garantit que iPhone AirPrint imprime plein format à l'horizontale sans rétrécir ni couper.
  const landscapeBytes = doc.output('arraybuffer');
  const { PDFDocument, degrees } = await import('pdf-lib');
  const srcDoc = await PDFDocument.load(landscapeBytes);
  const outDoc = await PDFDocument.create();
  const embeddedPages = await outDoc.embedPages(srcDoc.getPages());

  for (const embedded of embeddedPages) {
    const w = embedded.width;
    const h = embedded.height;
    const page = outDoc.addPage([h, w]);
    page.drawPage(embedded, {
      x: h,
      y: 0,
      width: w,
      height: h,
      rotate: degrees(90),
    });
  }

  const outBytes = await outDoc.save();
  const blob = new Blob([outBytes.buffer as ArrayBuffer], { type: 'application/pdf' });
  const safeSlug = (trip.title || 'mon-voyage')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .toLowerCase()
    .replace(/^-+|-+$/g, '') || 'mon-voyage';
  const fileName = `lorgatrip-${safeSlug}.pdf`;
  return new File([blob], fileName, { type: 'application/pdf' });
}
