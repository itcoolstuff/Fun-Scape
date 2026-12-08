export type VenueCategory = 'bar' | 'hotel' | 'restaurant';

export type MediaType = 'photo' | 'video';

export interface TourHotspot {
  id: string;
  label: string;
  type: 'portal' | 'event' | 'reserve';
  yawDeg: number;
  pitchDeg: number;
  targetSceneId?: string;
  seatingArea?: string;
}

export interface TourScene {
  id: string;
  title: string;
  subtitle: string;
  mediaType: MediaType;
  presetKey: string;
  mediaUrl: string;
  initialYawDeg: number;
  initialPitchDeg: number;
  hotspots: TourHotspot[];
}

export interface TourVenueRecord {
  id: string;
  ownerId: string;
  ownerName: string;
  name: string;
  category: VenueCategory;
  barcodeCode: string;
  placeId: string;
  address: string;
  lat: number;
  lng: number;
  description: string;
  mediaType: MediaType;
  sceneCount: number;
  scenes: Array<{
    id: string;
    title: string;
    mediaType: MediaType;
    presetKey: string;
    mediaUrl: string;
    yawDeg: number;
    pitchDeg: number;
  }>;
  isPublished: boolean;
  isShowcase?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type EventType =
  | 'Live Music'
  | 'Chef Tasting'
  | 'Rooftop DJ'
  | 'Mixology Night'
  | 'Wine Pairing'
  | 'Private Gala';

export interface VenueEventRecord {
  id: string;
  ownerId: string;
  venueId: string;
  venueName: string;
  venueCategory: VenueCategory;
  title: string;
  description: string;
  eventType: EventType;
  startTime: string;
  endTime: string;
  isHappeningNow: boolean;
  isPublished: boolean;
  capacity: number;
  spotsRemaining: number;
  dressCode: string;
  isShowcase?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type ReservationStatus = 'confirmed' | 'cancelled' | 'completed';

export interface ReservationRecord {
  id: string;
  userId: string;
  venueOwnerId: string;
  venueId: string;
  venueName: string;
  venueCategory: VenueCategory;
  guestName: string;
  guestEmail: string;
  partySize: number;
  date: string;
  timeSlot: string;
  seatingArea: string;
  specialRequests: string;
  tableAssignment: string;
  status: ReservationStatus;
  confirmationCode: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface NearbyPlaceItem {
  id: string;
  displayName: string;
  formattedAddress: string;
  location: { lat: number; lng: number };
  rating?: number;
  userRatingCount?: number;
  primaryType?: string;
  category: VenueCategory;
  googleMapsURI?: string;
  isOpenNow?: boolean;
  source: 'google-places' | 'barcode-tour';
  barcodeTourId?: string;
}

export type AppSection = 'tour' | 'map' | 'events' | 'studio';
