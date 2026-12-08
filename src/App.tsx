import { useCallback, useEffect, useMemo, useState } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  collection,
  getDocs,
  limit,
  query,
  where,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  signInWithGoogle,
  signOutUser,
  testFirestoreConnection,
} from './firebase';
import {
  ARCHITECTURAL_TOURS,
  PANORAMA_ASSETS,
  SHOWCASE_EVENTS,
} from './data/tourPresets';
import {
  AppSection,
  NearbyPlaceItem,
  ReservationRecord,
  TourScene,
  TourVenueRecord,
  VenueCategory,
  VenueEventRecord,
} from './types/venue';
import { TourViewport3D } from './components/TourViewport3D';
import { NearbyVenuesMap } from './components/NearbyVenuesMap';
import { BarcodeTourStudio } from './components/BarcodeTourStudio';
import { EventsDirectory } from './components/EventsDirectory';
import {
  ReservationModal,
  ReservationTarget,
} from './components/ReservationModal';
import { MyBookingsDrawer } from './components/MyBookingsDrawer';
import { ErrorBoundary } from './components/ErrorBoundary';
import { sanitizeMediaUrl } from './utils/tourSecurity';

const MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string) || '';

function buildScenesFromTourRecord(tour: TourVenueRecord): TourScene[] {
  return tour.scenes.map((s, idx) => {
    const nextScene = tour.scenes[(idx + 1) % tour.scenes.length];
    const safeStoredUrl = sanitizeMediaUrl(s.mediaUrl, { allowBlob: false });
    const presetFallback =
      PANORAMA_ASSETS[s.presetKey as keyof typeof PANORAMA_ASSETS] ||
      PANORAMA_ASSETS.speakeasy_bar;
    const resolvedUrl = safeStoredUrl || presetFallback;

    return {
      id: s.id,
      title: s.title,
      subtitle: `${tour.name} · Barcode ${tour.barcodeCode}`,
      mediaType: s.mediaType,
      presetKey: s.presetKey,
      mediaUrl: resolvedUrl,
      initialYawDeg: s.yawDeg || 0,
      initialPitchDeg: s.pitchDeg || 0,
      hotspots: [
        ...(tour.scenes.length > 1
          ? [
              {
                id: `portal-${s.id}`,
                label: `Move to ${nextScene.title}`,
                type: 'portal' as const,
                yawDeg: 34,
                pitchDeg: 0,
                targetSceneId: nextScene.id,
              },
            ]
          : []),
        {
          id: `reserve-${s.id}`,
          label: `Reserve ${s.title}`,
          type: 'reserve' as const,
          yawDeg: -22,
          pitchDeg: -6,
          seatingArea: s.title,
        },
      ],
    };
  });
}

function SphereHouseApp() {
  const [section, setSection] = useState<AppSection>('tour');
  const [quotaExceeded, setQuotaExceeded] = useState(false);

  // Auth state
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  // Active 3D Tour state
  const [activeCategory, setActiveCategory] = useState<VenueCategory>('bar');
  const [activeVenueName, setActiveVenueName] = useState(
    ARCHITECTURAL_TOURS.bar.label
  );
  const [activeVenueSubtitle, setActiveVenueSubtitle] = useState(
    ARCHITECTURAL_TOURS.bar.summary
  );
  const [activeVenueId, setActiveVenueId] = useState(ARCHITECTURAL_TOURS.bar.id);
  const [activeVenueOwnerId, setActiveVenueOwnerId] = useState('showcase-owner');
  const [activeScenes, setActiveScenes] = useState<TourScene[]>(
    ARCHITECTURAL_TOURS.bar.scenes
  );
  const [activeSceneId, setActiveSceneId] = useState(
    ARCHITECTURAL_TOURS.bar.scenes[0].id
  );

  // Cloud Firestore Data
  const [barcodeTours, setBarcodeTours] = useState<TourVenueRecord[]>([]);
  const [cloudEvents, setCloudEvents] = useState<VenueEventRecord[]>([]);
  const [reservations, setReservations] = useState<ReservationRecord[]>([]);

  // Overlays
  const [reservationTarget, setReservationTarget] =
    useState<ReservationTarget | null>(null);
  const [bookingsOpen, setBookingsOpen] = useState(false);
  const [eventVenueFilter, setEventVenueFilter] = useState('');

  // Listen to Google Maps Quota Exceeded event (Case A Demo Key)
  useEffect(() => {
    const onQuota = () => setQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuota);
  }, []);

  // Firebase Auth listener + startup Firestore connection test
  useEffect(() => {
    void testFirestoreConnection();
    const unsub = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // Load published barcode 3D tours & owner events (one-time bounded queries)
  useEffect(() => {
    let active = true;
    const loadPublicCatalog = async () => {
      try {
        const toursSnap = await getDocs(
          query(
            collection(db, 'tour_venues'),
            where('isPublished', '==', true),
            limit(30)
          )
        );
        if (active) {
          const items: TourVenueRecord[] = toursSnap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<TourVenueRecord, 'id'>),
          }));
          setBarcodeTours(items);
        }
      } catch (err) {
        console.warn('Tour catalog fetch skipped or denied:', err);
      }

      try {
        const eventsSnap = await getDocs(
          query(
            collection(db, 'venue_events'),
            where('isPublished', '==', true),
            limit(30)
          )
        );
        if (active) {
          const items: VenueEventRecord[] = eventsSnap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<VenueEventRecord, 'id'>),
          }));
          setCloudEvents(items);
        }
      } catch (err) {
        console.warn('Events catalog fetch skipped or denied:', err);
      }
    };
    void loadPublicCatalog();
    return () => {
      active = false;
    };
  }, []);

  // Load user's private reservations once authenticated
  useEffect(() => {
    if (!authReady || !user) {
      setReservations([]);
      return;
    }
    let active = true;
    const loadMyReservations = async () => {
      try {
        const snap = await getDocs(
          query(
            collection(db, 'reservations'),
            where('userId', '==', user.uid),
            limit(40)
          )
        );
        if (active) {
          const list: ReservationRecord[] = snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<ReservationRecord, 'id'>),
          }));
          setReservations(list);
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, 'reservations');
      }
    };
    void loadMyReservations();
    return () => {
      active = false;
    };
  }, [authReady, user]);

  const handleSignIn = useCallback(async () => {
    try {
      await signInWithGoogle();
    } catch (err) {
      console.error('Google Sign-In failed:', err);
    }
  }, []);

  const handleSignOut = useCallback(async () => {
    await signOutUser();
  }, []);

  const combinedEvents = useMemo(
    () => [...cloudEvents, ...SHOWCASE_EVENTS],
    [cloudEvents]
  );

  const selectShowcaseCategory = (cat: VenueCategory, customTitle?: string) => {
    const template = ARCHITECTURAL_TOURS[cat];
    setActiveCategory(cat);
    setActiveVenueName(customTitle || template.label);
    setActiveVenueSubtitle(template.summary);
    setActiveVenueId(template.id);
    setActiveVenueOwnerId('showcase-owner');
    setActiveScenes(template.scenes);
    setActiveSceneId(template.scenes[0].id);
    setSection('tour');
  };

  const handleLaunchMapVenueTour = (
    place: NearbyPlaceItem,
    linkedTour?: TourVenueRecord
  ) => {
    if (linkedTour) {
      const built = buildScenesFromTourRecord(linkedTour);
      setActiveCategory(linkedTour.category);
      setActiveVenueName(linkedTour.name);
      setActiveVenueSubtitle(linkedTour.address || linkedTour.description);
      setActiveVenueId(linkedTour.id);
      setActiveVenueOwnerId(linkedTour.ownerId);
      setActiveScenes(built);
      setActiveSceneId(built[0].id);
    } else {
      const template = ARCHITECTURAL_TOURS[place.category];
      setActiveCategory(place.category);
      setActiveVenueName(place.displayName);
      setActiveVenueSubtitle(place.formattedAddress);
      setActiveVenueId(place.id);
      setActiveVenueOwnerId('showcase-owner');
      setActiveScenes(template.scenes);
      setActiveSceneId(template.scenes[0].id);
    }
    setSection('tour');
  };

  const handlePreviewBarcodeTour = (
    tour: TourVenueRecord,
    localScenesOverride?: TourScene[]
  ) => {
    const scenes = localScenesOverride || buildScenesFromTourRecord(tour);
    setActiveCategory(tour.category);
    setActiveVenueName(tour.name);
    setActiveVenueSubtitle(tour.address || `Barcode ${tour.barcodeCode}`);
    setActiveVenueId(tour.id);
    setActiveVenueOwnerId(tour.ownerId);
    setActiveScenes(scenes);
    setActiveSceneId(scenes[0].id);
    setSection('tour');
  };

  return (
    <div className="min-h-screen bg-[#0B0D11] text-[#F4F3EE] flex flex-col">
      {/* Demo Key Specialization Quota Banner */}
      {quotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      {/* Strict 3-Zone Top Bar Contract */}
      <header className="h-16 px-4 sm:px-8 border-b border-white/10 bg-[#0B0D11] flex items-center justify-between gap-8 sticky top-0 z-40">
        {/* Zone 1: Single text element wordmark */}
        <button
          type="button"
          onClick={() => setSection('tour')}
          className="font-display text-2xl font-semibold tracking-tight text-[#F4F3EE] whitespace-nowrap shrink-0 text-left"
        >
          SphereHouse
        </button>

        {/* Zone 2: 4 concise single-line text nav links */}
        <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
          {(
            [
              { id: 'tour', label: '3D Tour' },
              { id: 'map', label: 'Nearby Map' },
              { id: 'events', label: 'Live Events' },
              { id: 'studio', label: 'Barcode Studio' },
            ] as const
          ).map((navItem) => {
            const active = section === navItem.id;
            return (
              <button
                key={navItem.id}
                type="button"
                onClick={() => {
                  if (navItem.id === 'events') setEventVenueFilter('');
                  setSection(navItem.id);
                }}
                className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'border-[#D4AF63] text-[#F4F3EE]'
                    : 'border-transparent text-[#9DA4B2] hover:text-[#F4F3EE]'
                }`}
              >
                {navItem.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: 1 primary action */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setBookingsOpen(true)}
            className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#D4AF63] hover:bg-[#E2BE74] text-[#0B0D11] transition-colors whitespace-nowrap shrink-0"
          >
            {user ? `Reservations (${reservations.length})` : 'Reservations'}
          </button>
        </div>
      </header>

      {/* Mobile Nav Strip */}
      <div className="md:hidden flex items-center justify-around border-b border-white/10 bg-[#0E1118] px-2 py-2 text-xs">
        {(
          [
            { id: 'tour', label: '3D Tour' },
            { id: 'map', label: 'Nearby Map' },
            { id: 'events', label: 'Live Events' },
            { id: 'studio', label: 'Barcode' },
          ] as const
        ).map((navItem) => (
          <button
            key={navItem.id}
            type="button"
            onClick={() => setSection(navItem.id)}
            className={`px-2.5 py-1 rounded whitespace-nowrap shrink-0 ${
              section === navItem.id
                ? 'bg-[#D4AF63] text-[#0B0D11] font-semibold'
                : 'text-[#9DA4B2]'
            }`}
          >
            {navItem.label}
          </button>
        ))}
      </div>

      {/* Main Content */}
      <main className="flex-1">
        {section === 'tour' && (
          <div>
            <TourViewport3D
              venueName={activeVenueName}
              venueCategory={activeCategory}
              venueSubtitle={activeVenueSubtitle}
              scenes={activeScenes}
              activeSceneId={activeSceneId}
              onSelectScene={setActiveSceneId}
              onHotspotReserve={(seatingArea) =>
                setReservationTarget({
                  venueId: activeVenueId,
                  venueOwnerId: activeVenueOwnerId,
                  venueName: activeVenueName,
                  venueCategory: activeCategory,
                  defaultSeatingArea: seatingArea,
                })
              }
              onHotspotEvent={() => {
                setEventVenueFilter('');
                setSection('events');
              }}
              onSwitchToMap={() => setSection('map')}
            />

            {/* Below-the-fold Architectural Showcase & Barcode Tour Selector */}
            <section className="max-w-[1440px] mx-auto px-4 sm:px-6 py-10">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-white/10">
                <div>
                  <p className="text-xs text-[#D4AF63] tracking-wide">
                    Spherical Hospitality Spaces
                  </p>
                  <h2 className="font-display text-3xl font-semibold text-[#F4F3EE] mt-1">
                    Switch Establishment Environments
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setSection('studio')}
                  className="px-4 py-2 rounded-lg bg-[#161A24] border border-white/12 hover:border-[#D4AF63] text-xs font-medium text-[#EAE6DC] whitespace-nowrap shrink-0"
                >
                  Create from Barcode Media
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-5 mt-6">
                {(['bar', 'hotel', 'restaurant'] as const).map((cat) => {
                  const tmpl = ARCHITECTURAL_TOURS[cat];
                  const isCurrent = activeVenueId === tmpl.id;
                  return (
                    <div
                      key={tmpl.id}
                      className={`rounded-xl overflow-hidden border transition-colors bg-[#13161D] flex flex-col justify-between ${
                        isCurrent ? 'border-[#D4AF63]' : 'border-white/10'
                      }`}
                    >
                      <div>
                        <div className="aspect-[16/9] overflow-hidden bg-[#0E1118]">
                          <img
                            src={tmpl.scenes[0].mediaUrl}
                            alt={tmpl.label}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="p-5">
                          <div className="text-xs text-[#D4AF63] capitalize">
                            {cat} · {tmpl.scenes.length} Spherical Rooms
                          </div>
                          <h3 className="font-display text-2xl font-semibold text-[#F4F3EE] mt-1">
                            {tmpl.label}
                          </h3>
                          <p className="text-xs text-[#9DA4B2] mt-1.5 leading-relaxed">
                            {tmpl.summary}
                          </p>
                        </div>
                      </div>
                      <div className="px-5 pb-5 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => selectShowcaseCategory(cat)}
                          className="flex-1 py-2 rounded-lg bg-[#D4AF63] hover:bg-[#E2BE74] text-xs font-semibold text-[#0B0D11]"
                        >
                          Enter 3D Tour
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setReservationTarget({
                              venueId: tmpl.id,
                              venueOwnerId: 'showcase-owner',
                              venueName: tmpl.label,
                              venueCategory: cat,
                            })
                          }
                          className="px-3.5 py-2 rounded-lg bg-[#1D222F] hover:bg-[#262D3E] text-xs font-medium text-[#F4F3EE]"
                        >
                          Reserve
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {barcodeTours.length > 0 && (
                <div className="mt-10 pt-8 border-t border-white/10">
                  <h3 className="font-display text-2xl font-semibold text-[#F4F3EE] mb-4">
                    Community Barcode-Captured 3D Tours
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {barcodeTours.map((tour) => (
                      <div
                        key={tour.id}
                        className="p-4 rounded-xl bg-[#13161D] border border-white/10 flex flex-col justify-between gap-3"
                      >
                        <div>
                          <div className="text-xs text-[#D4AF63] capitalize">
                            {tour.category} · {tour.barcodeCode}
                          </div>
                          <h4 className="font-display text-xl font-semibold text-[#F4F3EE] mt-1">
                            {tour.name}
                          </h4>
                          <p className="text-xs text-[#9DA4B2] mt-1 line-clamp-2">
                            {tour.address || tour.description}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 pt-2">
                          <button
                            type="button"
                            onClick={() => handlePreviewBarcodeTour(tour)}
                            className="flex-1 py-1.5 rounded-md bg-[#D4AF63] text-[#0B0D11] text-xs font-semibold"
                          >
                            Launch 3D Tour
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setReservationTarget({
                                venueId: tour.id,
                                venueOwnerId: tour.ownerId,
                                venueName: tour.name,
                                venueCategory: tour.category,
                              })
                            }
                            className="px-3 py-1.5 rounded-md bg-[#1D222F] text-xs text-[#EAE6DC]"
                          >
                            Reserve
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          </div>
        )}

        {section === 'map' && (
          <NearbyVenuesMap
            barcodeTours={barcodeTours}
            onLaunch3DTour={handleLaunchMapVenueTour}
            onBookVenue={(place) =>
              setReservationTarget({
                venueId: place.id,
                venueOwnerId: 'showcase-owner',
                venueName: place.displayName,
                venueCategory: place.category,
              })
            }
            onViewVenueEvents={(place) => {
              setEventVenueFilter(place.displayName);
              setSection('events');
            }}
          />
        )}

        {section === 'events' && (
          <EventsDirectory
            user={user}
            onRequestSignIn={handleSignIn}
            events={combinedEvents}
            tourVenues={barcodeTours}
            initialVenueFilter={eventVenueFilter}
            onOpen3DTourForCategory={(cat, name) =>
              selectShowcaseCategory(cat, name)
            }
            onReserveForEvent={(evt) =>
              setReservationTarget({
                venueId: evt.venueId,
                venueOwnerId: evt.ownerId,
                venueName: evt.venueName,
                venueCategory: evt.venueCategory,
                eventTitle: evt.title,
              })
            }
            onEventCreated={(newEvt) =>
              setCloudEvents((prev) => [newEvt, ...prev])
            }
          />
        )}

        {section === 'studio' && (
          <BarcodeTourStudio
            user={user}
            onRequestSignIn={handleSignIn}
            savedTours={barcodeTours}
            onPreviewTour={handlePreviewBarcodeTour}
            onTourPublished={(newTour) =>
              setBarcodeTours((prev) => [newTour, ...prev])
            }
          />
        )}
      </main>

      {/* Modals & Drawers */}
      <ReservationModal
        key={reservationTarget?.venueId || 'closed'}
        target={reservationTarget}
        user={user}
        onRequestSignIn={handleSignIn}
        onClose={() => setReservationTarget(null)}
        onReservationCreated={(newRes) =>
          setReservations((prev) => [newRes, ...prev])
        }
      />

      <MyBookingsDrawer
        open={bookingsOpen}
        onClose={() => setBookingsOpen(false)}
        user={user}
        onSignIn={handleSignIn}
        onSignOut={handleSignOut}
        reservations={reservations}
        onReservationUpdated={(id, status) =>
          setReservations((prev) =>
            prev.map((r) => (r.id === id ? { ...r, status } : r))
          )
        }
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <APIProvider
        apiKey={MAPS_API_KEY}
        libraries={['places', 'marker']}
        language="en"
        region="US"
      >
        <SphereHouseApp />
      </APIProvider>
    </ErrorBoundary>
  );
}
