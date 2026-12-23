import type { Trip } from '../types';
import { createId } from './format';

export function createSampleTrip(): Trip {
  const now = new Date().toISOString();
  return {
    id: createId(),
    title: 'Échappée en Bretagne en camping-car',
    createdAt: now,
    updatedAt: now,
    steps: [
      {
        id: createId(),
        date: '2025-06-14',
        departureCity: 'Rennes',
        arrivalAddress: 'Aire de camping-cars, Saint-Malo',
        departureCoords: { lat: 48.1173, lng: -1.6778 },
        arrivalCoords: { lat: 48.6493, lng: -2.0257 },
        distanceKm: 72,
        durationMinutes: 65,
        routePoints: [
          { lat: 48.1173, lng: -1.6778 },
          { lat: 48.2032, lng: -1.7511 },
          { lat: 48.2952, lng: -1.8027 },
          { lat: 48.3782, lng: -1.9255 },
          { lat: 48.4536, lng: -2.0499 },
          { lat: 48.5515, lng: -2.0378 },
          { lat: 48.6493, lng: -2.0257 },
        ],
        routeSegments: [
          {
            mode: 'driving',
            points: [
              { lat: 48.1173, lng: -1.6778 },
              { lat: 48.2032, lng: -1.7511 },
              { lat: 48.2952, lng: -1.8027 },
              { lat: 48.3782, lng: -1.9255 },
              { lat: 48.4536, lng: -2.0499 },
              { lat: 48.5515, lng: -2.0378 },
              { lat: 48.6493, lng: -2.0257 },
            ],
          },
          {
            mode: 'walking',
            points: [
              { lat: 48.6493, lng: -2.0257 },
              { lat: 48.6512, lng: -2.0285 },
              { lat: 48.6475, lng: -2.0315 },
              { lat: 48.6448, lng: -2.0265 },
            ],
          },
        ],
        viaCities: [
          { name: 'Hédé-Bazouges', lat: 48.2952, lng: -1.8027 },
          { name: 'Dinan', lat: 48.4536, lng: -2.0499 },
        ],
        routeSource: 'google-maps',
        photoDataUrl: null,
        description:
          'Départ tranquille le matin après le café. Route très agréable jusqu’à Saint-Malo avec une pause gourmande pour acheter du kouign-amann en chemin.\n\nArrivée sur l’aire vers 15 h, promenade sur les remparts à marée basse et dîner face à la mer.',
      },
      {
        id: createId(),
        date: '2025-06-15',
        departureCity: 'Saint-Malo',
        arrivalAddress: 'Port du Légué, Saint-Brieuc',
        departureCoords: { lat: 48.6493, lng: -2.0257 },
        arrivalCoords: { lat: 48.5262, lng: -2.7235 },
        distanceKm: 78,
        durationMinutes: 85,
        routePoints: [
          { lat: 48.6493, lng: -2.0257 },
          { lat: 48.6341, lng: -2.0558 },
          { lat: 48.6185, lng: -2.1892 },
          { lat: 48.6092, lng: -2.3685 },
          { lat: 48.5906, lng: -2.5484 },
          { lat: 48.5584, lng: -2.6359 },
          { lat: 48.5262, lng: -2.7235 },
        ],
        viaCities: [
          { name: 'Dinard', lat: 48.6341, lng: -2.0558 },
          { name: 'Pléneuf-Val-André', lat: 48.5906, lng: -2.5484 },
        ],
        routeSource: 'osrm',
        photoDataUrl: null,
        description:
          'Belle journée ensoleillée le long de la côte d’Émeraude. Arrêt pique-nique près du Cap Fréhel où la vue sur les falaises était magnifique.\n\nSoirée calme près du port du Légué.',
      },
    ],
  };
}
