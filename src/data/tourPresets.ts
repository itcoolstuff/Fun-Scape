import { TourScene, VenueCategory, VenueEventRecord } from '../types/venue';

export const PANORAMA_ASSETS = {
  speakeasy_bar: '/src/assets/images/pano_speakeasy_bar_1796708255064.jpg',
  rooftop_lounge: '/src/assets/images/pano_rooftop_lounge_1796708256902.jpg',
  hotel_lobby: '/src/assets/images/pano_boutique_hotel_lobby_1796708256942.jpg',
  hotel_suite: '/src/assets/images/pano_hotel_penthouse_suite_1796708257024.jpg',
  fine_dining: '/src/assets/images/pano_fine_dining_main_1796708257804.jpg',
  omakase_counter: '/src/assets/images/pano_omakase_counter_1796708258957.jpg',
} as const;

export interface ArchitecturalTourTemplate {
  id: string;
  label: string;
  category: VenueCategory;
  summary: string;
  seatingAreas: string[];
  scenes: TourScene[];
}

export const ARCHITECTURAL_TOURS: Record<VenueCategory, ArchitecturalTourTemplate> = {
  bar: {
    id: 'showcase-bar-tour',
    label: 'Cocktail Lounge & Rooftop',
    category: 'bar',
    summary:
      'Backlit amber onyx bar room connected to an open-air twilight skyline terrace with sunken firepit seating.',
    seatingAreas: ['Onyx Bar Counter', 'Emerald Velvet Banquette', 'Rooftop Firepit Lounge'],
    scenes: [
      {
        id: 'bar-main',
        title: 'Amber Onyx Lounge',
        subtitle: 'Main Spirits Gallery & Velvet Banquettes',
        mediaType: 'photo',
        presetKey: 'speakeasy_bar',
        mediaUrl: PANORAMA_ASSETS.speakeasy_bar,
        initialYawDeg: 8,
        initialPitchDeg: -2,
        hotspots: [
          {
            id: 'hs-bar-to-rooftop',
            label: 'Ascend to Rooftop Terrace',
            type: 'portal',
            yawDeg: 42,
            pitchDeg: 4,
            targetSceneId: 'bar-rooftop',
          },
          {
            id: 'hs-bar-onyx',
            label: 'Reserve Onyx Counter Seats',
            type: 'reserve',
            yawDeg: -14,
            pitchDeg: -6,
            seatingArea: 'Onyx Bar Counter',
          },
          {
            id: 'hs-bar-banquette',
            label: 'Emerald Banquette VIP',
            type: 'event',
            yawDeg: -68,
            pitchDeg: -8,
            seatingArea: 'Emerald Velvet Banquette',
          },
        ],
      },
      {
        id: 'bar-rooftop',
        title: 'Twilight Skyline Terrace',
        subtitle: 'Sunken Limestone Firepit & Pergola Bar',
        mediaType: 'photo',
        presetKey: 'rooftop_lounge',
        mediaUrl: PANORAMA_ASSETS.rooftop_lounge,
        initialYawDeg: -10,
        initialPitchDeg: -4,
        hotspots: [
          {
            id: 'hs-rooftop-to-bar',
            label: 'Return to Onyx Lounge',
            type: 'portal',
            yawDeg: 112,
            pitchDeg: -2,
            targetSceneId: 'bar-main',
          },
          {
            id: 'hs-rooftop-firepit',
            label: 'Book Firepit Ring',
            type: 'reserve',
            yawDeg: -4,
            pitchDeg: -12,
            seatingArea: 'Rooftop Firepit Lounge',
          },
        ],
      },
    ],
  },
  hotel: {
    id: 'showcase-hotel-tour',
    label: 'Atrium Hotel & Penthouse',
    category: 'hotel',
    summary:
      'Double-height oak-louvered atrium lobby leading directly into a private twilight skyline penthouse suite.',
    seatingAreas: ['Skyline Penthouse Suite', 'Atrium Olive Lounge', 'Private Concierge Club'],
    scenes: [
      {
        id: 'hotel-lobby',
        title: 'Grand Atrium Lobby',
        subtitle: 'Travertine Reception & Olive Tree Lounge',
        mediaType: 'photo',
        presetKey: 'hotel_lobby',
        mediaUrl: PANORAMA_ASSETS.hotel_lobby,
        initialYawDeg: 4,
        initialPitchDeg: 0,
        hotspots: [
          {
            id: 'hs-lobby-to-suite',
            label: 'Enter Penthouse Suite',
            type: 'portal',
            yawDeg: 28,
            pitchDeg: 6,
            targetSceneId: 'hotel-suite',
          },
          {
            id: 'hs-lobby-lounge',
            label: 'Reserve Atrium Lounge Table',
            type: 'reserve',
            yawDeg: -48,
            pitchDeg: -10,
            seatingArea: 'Atrium Olive Lounge',
          },
        ],
      },
      {
        id: 'hotel-suite',
        title: 'Skyline Penthouse Suite',
        subtitle: 'Panoramic Glass Bedroom & Private Salon',
        mediaType: 'photo',
        presetKey: 'hotel_suite',
        mediaUrl: PANORAMA_ASSETS.hotel_suite,
        initialYawDeg: 0,
        initialPitchDeg: -3,
        hotspots: [
          {
            id: 'hs-suite-to-lobby',
            label: 'Return to Atrium Lobby',
            type: 'portal',
            yawDeg: -120,
            pitchDeg: 0,
            targetSceneId: 'hotel-lobby',
          },
          {
            id: 'hs-suite-book',
            label: 'Book Penthouse Stay',
            type: 'reserve',
            yawDeg: -8,
            pitchDeg: -8,
            seatingArea: 'Skyline Penthouse Suite',
          },
        ],
      },
    ],
  },
  restaurant: {
    id: 'showcase-restaurant-tour',
    label: 'Vaulted Dining & Omakase',
    category: 'restaurant',
    summary:
      'Limewash plaster arch dining room and glass wine cellar paired with an intimate hinoki cypress omakase bar.',
    seatingAreas: ['Vaulted Main Dining', 'Hinoki Omakase Counter', 'Wine Cellar Table'],
    scenes: [
      {
        id: 'rest-main',
        title: 'Vaulted Plaster Dining Room',
        subtitle: 'Glass Wine Cellar & Open Chef Pass',
        mediaType: 'photo',
        presetKey: 'fine_dining',
        mediaUrl: PANORAMA_ASSETS.fine_dining,
        initialYawDeg: 6,
        initialPitchDeg: -2,
        hotspots: [
          {
            id: 'hs-rest-to-omakase',
            label: 'Step into Hinoki Omakase Room',
            type: 'portal',
            yawDeg: 52,
            pitchDeg: 2,
            targetSceneId: 'rest-omakase',
          },
          {
            id: 'hs-rest-cellar',
            label: 'Reserve Wine Cellar Table',
            type: 'reserve',
            yawDeg: -58,
            pitchDeg: -4,
            seatingArea: 'Wine Cellar Table',
          },
          {
            id: 'hs-rest-main-table',
            label: 'Book Main Archway Table',
            type: 'event',
            yawDeg: 10,
            pitchDeg: -10,
            seatingArea: 'Vaulted Main Dining',
          },
        ],
      },
      {
        id: 'rest-omakase',
        title: 'Hinoki Omakase Counter',
        subtitle: '12-Seat Cypress Tasting Bar & Sake Alcove',
        mediaType: 'photo',
        presetKey: 'omakase_counter',
        mediaUrl: PANORAMA_ASSETS.omakase_counter,
        initialYawDeg: 0,
        initialPitchDeg: -4,
        hotspots: [
          {
            id: 'hs-omakase-to-main',
            label: 'Return to Main Dining Room',
            type: 'portal',
            yawDeg: -95,
            pitchDeg: 0,
            targetSceneId: 'rest-main',
          },
          {
            id: 'hs-omakase-seat',
            label: 'Reserve Chef Counter Seat',
            type: 'reserve',
            yawDeg: 8,
            pitchDeg: -10,
            seatingArea: 'Hinoki Omakase Counter',
          },
        ],
      },
    ],
  },
};

export const SAMPLE_BARCODE_PRESETS = [
  {
    code: 'SH-BAR-8841-ONYX',
    label: 'Lounge Barcode #8841',
    category: 'bar' as VenueCategory,
    defaultTitle: 'Velvet Onyx Speakeasy',
    description: '2-node 360° spherical tour captured from bar counter and rooftop terrace.',
    presetKey: 'speakeasy_bar',
    mediaUrl: PANORAMA_ASSETS.speakeasy_bar,
    secondaryMediaUrl: PANORAMA_ASSETS.rooftop_lounge,
  },
  {
    code: 'SH-HTL-3092-ATRIUM',
    label: 'Hotel Barcode #3092',
    category: 'hotel' as VenueCategory,
    defaultTitle: 'The Atrium Residences',
    description: 'Multi-room spherical architectural walkthrough of lobby & skyline suite.',
    presetKey: 'hotel_lobby',
    mediaUrl: PANORAMA_ASSETS.hotel_lobby,
    secondaryMediaUrl: PANORAMA_ASSETS.hotel_suite,
  },
  {
    code: 'SH-RST-5120-HINOKI',
    label: 'Dining Barcode #5120',
    category: 'restaurant' as VenueCategory,
    defaultTitle: 'Maison Plaster & Hinoki',
    description: 'Interactive vaulted dining room & omakase counter spatial tour.',
    presetKey: 'fine_dining',
    mediaUrl: PANORAMA_ASSETS.fine_dining,
    secondaryMediaUrl: PANORAMA_ASSETS.omakase_counter,
  },
];

export const SHOWCASE_EVENTS: VenueEventRecord[] = [
  {
    id: 'showcase-evt-1',
    ownerId: 'showcase-owner',
    venueId: 'showcase-bar-tour',
    venueName: 'Cocktail Lounge & Rooftop Showcase',
    venueCategory: 'bar',
    title: 'Late-Night Vinyl & Smoked Mezcal Tasting',
    description:
      'Owner-hosted tasting flight of small-batch artisanal agave spirits accompanied by an analog jazz vinyl set at the onyx bar.',
    eventType: 'Mixology Night',
    startTime: '20:30',
    endTime: '00:30',
    isHappeningNow: true,
    isPublished: true,
    capacity: 36,
    spotsRemaining: 9,
    dressCode: 'Evening Smart',
    isShowcase: true,
  },
  {
    id: 'showcase-evt-2',
    ownerId: 'showcase-owner',
    venueId: 'showcase-restaurant-tour',
    venueName: 'Vaulted Dining & Omakase Showcase',
    venueCategory: 'restaurant',
    title: 'Winter Truffle & Aged Sake Pairing',
    description:
      'Eight-course seasonal counter progression led by the executive chef with rare vintage sake pours from our cedar cellar.',
    eventType: 'Chef Tasting',
    startTime: '19:00',
    endTime: '22:30',
    isHappeningNow: true,
    isPublished: true,
    capacity: 12,
    spotsRemaining: 3,
    dressCode: 'Cocktail Attire',
    isShowcase: true,
  },
  {
    id: 'showcase-evt-3',
    ownerId: 'showcase-owner',
    venueId: 'showcase-hotel-tour',
    venueName: 'Atrium Hotel & Penthouse Showcase',
    venueCategory: 'hotel',
    title: 'Twilight Acoustic Trio in the Olive Atrium',
    description:
      'Intimate acoustic string trio beneath the brass chandelier with tableside champagne service for hotel guests and reserved visitors.',
    eventType: 'Live Music',
    startTime: '21:00',
    endTime: '23:30',
    isHappeningNow: false,
    isPublished: true,
    capacity: 48,
    spotsRemaining: 14,
    dressCode: 'Smart Casual',
    isShowcase: true,
  },
];
