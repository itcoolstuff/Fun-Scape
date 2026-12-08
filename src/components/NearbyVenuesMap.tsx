import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  Calendar,
  Compass,
  ExternalLink,
  LocateFixed,
  MapPin,
  QrCode,
  Search,
  Star,
} from 'lucide-react';
import { NearbyPlaceItem, TourVenueRecord, VenueCategory } from '../types/venue';
import { checkQuotaError, useAutocompleteSuggestions } from '../hooks/useAutocompleteSuggestions';
import { sanitizeExternalHttpsUrl } from '../utils/tourSecurity';

interface NearbyVenuesMapProps {
  barcodeTours: TourVenueRecord[];
  onLaunch3DTour: (place: NearbyPlaceItem, linkedTour?: TourVenueRecord) => void;
  onBookVenue: (place: NearbyPlaceItem) => void;
  onViewVenueEvents: (place: NearbyPlaceItem) => void;
}

const DEFAULT_CENTER = { lat: 37.7897, lng: -122.4014 };

function mapPrimaryTypeToCategory(primaryType?: string): VenueCategory {
  if (!primaryType) return 'restaurant';
  if (primaryType.includes('bar') || primaryType.includes('night_club') || primaryType.includes('pub')) {
    return 'bar';
  }
  if (primaryType.includes('hotel') || primaryType.includes('lodging') || primaryType.includes('resort')) {
    return 'hotel';
  }
  return 'restaurant';
}

export const NearbyVenuesMap: React.FC<NearbyVenuesMapProps> = ({
  barcodeTours,
  onLaunch3DTour,
  onBookVenue,
  onViewVenueEvents,
}) => {
  const map = useMap();
  const placesLib = useMapsLibrary('places');

  const [center, setCenter] = useState<{ lat: number; lng: number }>(DEFAULT_CENTER);
  const [categoryFilter, setCategoryFilter] = useState<'all' | VenueCategory>('all');
  const [radiusMeters, setRadiusMeters] = useState<number>(3500);
  const [onlyBarcodeTours, setOnlyBarcodeTours] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [placesResults, setPlacesResults] = useState<NearbyPlaceItem[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [selectedPlace, setSelectedPlace] = useState<NearbyPlaceItem | null>(null);
  const [locating, setLocating] = useState(false);

  const markerMapRef = useRef<Record<string, google.maps.marker.AdvancedMarkerElement | null>>({});
  const lastFetchedKeyRef = useRef<string | null>(null);
  const requestSeqRef = useRef(0);

  const {
    suggestions,
    isLoading: autocompleteLoading,
    resetSession,
  } = useAutocompleteSuggestions(searchText);

  // Build lookup dictionary for published Firestore barcode tours by placeId or id
  const tourByPlaceId = useMemo(() => {
    const dict: Record<string, TourVenueRecord> = {};
    barcodeTours.forEach((t) => {
      if (t.placeId) dict[t.placeId] = t;
      dict[t.id] = t;
    });
    return dict;
  }, [barcodeTours]);

  const latKey = center.lat.toFixed(4);
  const lngKey = center.lng.toFixed(4);

  // Fetch nearby venues via modern Places API (New) Place.searchNearby
  const runNearbySearch = useCallback(
    async (forceRetry = false) => {
      if (!placesLib) return;
      const requestKey = `${latKey},${lngKey}::${categoryFilter}::${radiusMeters}`;
      if (!forceRetry && lastFetchedKeyRef.current === requestKey) return;
      lastFetchedKeyRef.current = requestKey;
      const seq = ++requestSeqRef.current;

      setIsSearching(true);
      setSearchError(null);

      const includedPrimaryTypes =
        categoryFilter === 'all'
          ? ['bar', 'hotel', 'restaurant']
          : categoryFilter === 'bar'
          ? ['bar', 'cocktail_bar', 'wine_bar']
          : categoryFilter === 'hotel'
          ? ['hotel', 'resort_hotel']
          : ['restaurant', 'fine_dining_restaurant'];

      try {
        const { Place, SearchNearbyRankPreference } = placesLib;
        const { places } = await Place.searchNearby({
          fields: [
            'id',
            'displayName',
            'formattedAddress',
            'location',
            'rating',
            'userRatingCount',
            'primaryType',
            'googleMapsURI',
          ],
          locationRestriction: {
            center: { lat: Number(latKey), lng: Number(lngKey) },
            radius: Math.min(radiusMeters, 50000),
          },
          includedPrimaryTypes,
          maxResultCount: 15,
          rankPreference: SearchNearbyRankPreference.POPULARITY,
        });

        if (seq !== requestSeqRef.current) return;

        const mapped: NearbyPlaceItem[] = (places ?? [])
          .filter((p) => Boolean(p.location))
          .map((p) => {
            const loc = p.location!;
            const lat = typeof loc.lat === 'function' ? loc.lat() : Number(loc.lat);
            const lng = typeof loc.lng === 'function' ? loc.lng() : Number(loc.lng);
            return {
              id: p.id || `${lat}-${lng}`,
              displayName: p.displayName || 'Unnamed Establishment',
              formattedAddress: p.formattedAddress || 'Address available on Google Maps',
              location: { lat, lng },
              rating: typeof p.rating === 'number' ? p.rating : undefined,
              userRatingCount:
                typeof p.userRatingCount === 'number' ? p.userRatingCount : undefined,
              primaryType: p.primaryType || undefined,
              category: mapPrimaryTypeToCategory(p.primaryType || undefined),
              googleMapsURI: p.googleMapsURI || undefined,
              source: 'google-places',
            };
          });

        setPlacesResults(mapped);
      } catch (err: unknown) {
        if (seq !== requestSeqRef.current) return;
        checkQuotaError(err);
        setSearchError(
          'Unable to load nearby Google Places right now. You can still browse barcode-created 3D tours.'
        );
      } finally {
        if (seq === requestSeqRef.current) {
          setIsSearching(false);
        }
      }
    },
    [placesLib, latKey, lngKey, categoryFilter, radiusMeters]
  );

  useEffect(() => {
    void runNearbySearch(false);
  }, [runNearbySearch]);

  const handleSelectAutocomplete = async (
    suggestion: google.maps.places.AutocompleteSuggestion
  ) => {
    if (!placesLib || !suggestion.placePrediction) return;
    const place = suggestion.placePrediction.toPlace();
    try {
      await place.fetchFields({
        fields: ['displayName', 'location', 'viewport'],
      });
      if (place.location) {
        const nextLat = place.location.lat();
        const nextLng = place.location.lng();
        setCenter({ lat: nextLat, lng: nextLng });
        if (map) {
          map.panTo({ lat: nextLat, lng: nextLng });
          map.setZoom(14);
        }
      }
      setSearchText('');
      resetSession();
    } catch (err: unknown) {
      checkQuotaError(err);
      console.error('Place fetchFields halted:', err);
    }
  };

  const handleUseMyLocation = () => {
    if (!navigator.geolocation) return;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        };
        setCenter(coords);
        if (map) {
          map.panTo(coords);
          map.setZoom(14);
        }
        setLocating(false);
      },
      () => {
        setLocating(false);
      },
      { enableHighAccuracy: false, timeout: 6000 }
    );
  };

  // Combine Google Places results with published Barcode Tours
  const combinedVenues = useMemo(() => {
    const barcodeItems: NearbyPlaceItem[] = barcodeTours
      .filter((t) => categoryFilter === 'all' || t.category === categoryFilter)
      .map((t) => ({
        id: t.placeId || t.id,
        displayName: t.name,
        formattedAddress: t.address || 'Barcode Virtual Tour Location',
        location: { lat: t.lat, lng: t.lng },
        category: t.category,
        source: 'barcode-tour',
        barcodeTourId: t.id,
      }));

    if (onlyBarcodeTours) {
      return barcodeItems;
    }

    const seen: Record<string, boolean> = {};
    const merged: NearbyPlaceItem[] = [];

    barcodeItems.forEach((item) => {
      seen[item.id] = true;
      merged.push(item);
    });

    placesResults.forEach((p) => {
      if (!seen[p.id]) {
        merged.push(p);
      }
    });

    return merged;
  }, [barcodeTours, placesResults, categoryFilter, onlyBarcodeTours]);

  const handleCardSelect = (item: NearbyPlaceItem) => {
    setSelectedPlace(item);
    if (map) {
      map.panTo(item.location);
      map.setZoom(15);
    }
  };

  return (
    <section className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6">
      {/* Section Header & Search Filters */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-white/10">
        <div>
          <p className="text-xs text-[#D4AF63] tracking-wide">
            Google Maps Nearby Discovery
          </p>
          <h2 className="font-display text-3xl sm:text-4xl font-semibold text-[#F4F3EE] mt-1 text-balance">
            Explore Nearby Bars, Hotels & Restaurants
          </h2>
        </div>

        {/* Location Autocomplete + Geolocation */}
        <div className="flex flex-wrap items-center gap-2.5 relative">
          <div className="relative w-72 sm:w-80">
            <Search className="w-4 h-4 text-[#9DA4B2] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Search neighborhood or city..."
              className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#141821] border border-white/12 text-sm text-[#F4F3EE] placeholder:text-[#7B8291] focus:outline-none focus:border-[#D4AF63]"
            />

            {(suggestions.length > 0 || autocompleteLoading) && (
              <div className="absolute left-0 right-0 top-full mt-1.5 bg-[#141821] border border-white/15 rounded-lg shadow-2xl z-30 max-h-60 overflow-y-auto">
                {autocompleteLoading && (
                  <div className="px-3 py-2 text-xs text-[#9DA4B2]">Searching locations...</div>
                )}
                {suggestions.map((s) => {
                  const pred = s.placePrediction;
                  if (!pred) return null;
                  return (
                    <button
                      key={pred.placeId || pred.text.text}
                      type="button"
                      onClick={() => void handleSelectAutocomplete(s)}
                      className="w-full text-left px-3 py-2 text-xs text-[#EAE6DC] hover:bg-[#1E2432] border-b border-white/5 last:border-b-0"
                    >
                      {pred.text.text}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={handleUseMyLocation}
            disabled={locating}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#141821] border border-white/12 text-xs font-medium text-[#EAE6DC] hover:border-[#D4AF63] whitespace-nowrap shrink-0"
          >
            <LocateFixed className="w-3.5 h-3.5 text-[#D4AF63]" />
            <span>{locating ? 'Locating...' : 'Near Me'}</span>
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 py-4">
        <div className="flex items-center gap-1.5 p-1 rounded-lg bg-[#141821] border border-white/10">
          {(
            [
              { id: 'all', label: 'All Venues' },
              { id: 'bar', label: 'Bars & Lounges' },
              { id: 'hotel', label: 'Hotels' },
              { id: 'restaurant', label: 'Restaurants' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setCategoryFilter(tab.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                categoryFilter === tab.id
                  ? 'bg-[#D4AF63] text-[#0B0D11]'
                  : 'text-[#B5BCC9] hover:text-[#F4F3EE]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <label className="inline-flex items-center gap-2 text-xs text-[#B5BCC9]">
            <span>Radius</span>
            <select
              value={radiusMeters}
              onChange={(e) => setRadiusMeters(Number(e.target.value))}
              className="px-2.5 py-1.5 rounded-md bg-[#141821] border border-white/12 text-xs text-[#F4F3EE] focus:outline-none focus:border-[#D4AF63]"
            >
              <option value={1500}>1.5 km</option>
              <option value={3500}>3.5 km</option>
              <option value={8000}>8 km</option>
              <option value={20000}>20 km</option>
            </select>
          </label>

          <button
            type="button"
            onClick={() => setOnlyBarcodeTours((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium border whitespace-nowrap shrink-0 ${
              onlyBarcodeTours
                ? 'bg-[#D4AF63]/15 border-[#D4AF63] text-[#D4AF63]'
                : 'bg-[#141821] border-white/12 text-[#B5BCC9] hover:text-[#F4F3EE]'
            }`}
          >
            <QrCode className="w-3.5 h-3.5" />
            <span>Barcode 3D Tours Only</span>
          </button>
        </div>
      </div>

      {/* Main Split: Venue List + Interactive Google Map */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left List */}
        <div className="lg:col-span-5 flex flex-col gap-3 max-h-[600px] overflow-y-auto pr-1">
          {isSearching && (
            <div className="p-5 rounded-xl bg-[#13161D] border border-white/10 text-sm text-[#9DA4B2]">
              Searching nearby bars, hotels, and restaurants...
            </div>
          )}

          {searchError && (
            <div className="p-4 rounded-xl bg-[#1C1814] border border-[#D4AF63]/30 text-xs text-[#E7C882] flex items-center justify-between gap-3">
              <span>{searchError}</span>
              <button
                type="button"
                onClick={() => void runNearbySearch(true)}
                className="px-2.5 py-1 rounded bg-[#D4AF63] text-[#0B0D11] font-medium whitespace-nowrap shrink-0"
              >
                Retry
              </button>
            </div>
          )}

          {!isSearching && combinedVenues.length === 0 && (
            <div className="p-6 rounded-xl bg-[#13161D] border border-white/10 text-sm text-[#9DA4B2]">
              No matching venues found in this radius. Try expanding the search radius or switching categories.
            </div>
          )}

          {combinedVenues.map((venue) => {
            const linkedTour =
              tourByPlaceId[venue.id] ||
              (venue.barcodeTourId ? tourByPlaceId[venue.barcodeTourId] : undefined);
            const isSelected = selectedPlace?.id === venue.id;

            return (
              <div
                key={venue.id}
                onClick={() => handleCardSelect(venue)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') handleCardSelect(venue);
                }}
                className={`p-4 rounded-xl border transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-[#191D27] border-[#D4AF63]'
                    : 'bg-[#13161D] border-white/10 hover:border-white/25'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 text-xs text-[#9DA4B2]">
                      <span className="capitalize text-[#D4AF63]">{venue.category}</span>
                      {linkedTour && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>Barcode 3D Tour Ready</span>
                        </>
                      )}
                      {typeof venue.rating === 'number' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 tabular-nums text-[#F4F3EE]">
                            <Star className="w-3 h-3 fill-[#D4AF63] text-[#D4AF63]" />
                            {venue.rating.toFixed(1)}
                            {venue.userRatingCount ? ` (${venue.userRatingCount})` : ''}
                          </span>
                        </>
                      )}
                    </div>
                    <h3 className="font-display text-xl font-semibold text-[#F4F3EE] mt-1">
                      {venue.displayName}
                    </h3>
                    <p className="text-xs text-[#9DA4B2] mt-0.5 line-clamp-1">
                      {venue.formattedAddress}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 mt-3 pt-3 border-t border-white/8">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onLaunch3DTour(venue, linkedTour);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#D4AF63] hover:bg-[#E2BE74] text-xs font-semibold text-[#0B0D11] whitespace-nowrap shrink-0"
                  >
                    <Compass className="w-3.5 h-3.5" />
                    <span>Enter 3D Tour</span>
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onBookVenue(venue);
                    }}
                    className="px-3 py-1.5 rounded-md bg-[#1D222F] hover:bg-[#262D3E] text-xs font-medium text-[#F4F3EE] whitespace-nowrap shrink-0"
                  >
                    Reserve
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onViewVenueEvents(venue);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[#181C26] hover:bg-[#222836] text-xs text-[#B5BCC9] whitespace-nowrap shrink-0"
                  >
                    <Calendar className="w-3 h-3" />
                    <span>Events</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Right Interactive Google Map */}
        <div className="lg:col-span-7 rounded-xl overflow-hidden border border-white/12 bg-[#13161D] min-h-[480px] h-[600px] relative">
          <GoogleMap
            mapId="DEMO_MAP_ID"
            defaultCenter={DEFAULT_CENTER}
            defaultZoom={14}
            gestureHandling="greedy"
            colorScheme="DARK"
            disableDefaultUI={false}
            streetViewControl={false}
            mapTypeControl={false}
            internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
            style={{ width: '100%', height: '100%' }}
          >
            {combinedVenues.map((venue) => {
              const linkedTour =
                tourByPlaceId[venue.id] ||
                (venue.barcodeTourId ? tourByPlaceId[venue.barcodeTourId] : undefined);
              const pinBg = linkedTour
                ? '#D4AF63'
                : venue.category === 'bar'
                ? '#F59E0B'
                : venue.category === 'hotel'
                ? '#38BDF8'
                : '#34D399';

              return (
                <AdvancedMarker
                  key={venue.id}
                  ref={(m) => {
                    markerMapRef.current[venue.id] = m;
                  }}
                  position={venue.location}
                  title={venue.displayName}
                  onClick={() => setSelectedPlace(venue)}
                >
                  <Pin
                    background={pinBg}
                    borderColor="#0B0D11"
                    glyphColor="#0B0D11"
                    scale={selectedPlace?.id === venue.id ? 1.25 : 1}
                  />
                </AdvancedMarker>
              );
            })}

            {selectedPlace && markerMapRef.current[selectedPlace.id] && (
              <InfoWindow
                anchor={markerMapRef.current[selectedPlace.id]}
                onCloseClick={() => setSelectedPlace(null)}
                maxWidth={280}
              >
                <div className="p-1 text-[#0B0D11]">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-[#7A5E22]">
                    {selectedPlace.category}
                  </div>
                  <div className="font-semibold text-sm mt-0.5">{selectedPlace.displayName}</div>
                  <div className="text-xs text-slate-600 mt-1 flex items-start gap-1">
                    <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{selectedPlace.formattedAddress}</span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 mt-3">
                    <button
                      type="button"
                      onClick={() =>
                        onLaunch3DTour(
                          selectedPlace,
                          tourByPlaceId[selectedPlace.id] ||
                            (selectedPlace.barcodeTourId
                              ? tourByPlaceId[selectedPlace.barcodeTourId]
                              : undefined)
                        )
                      }
                      className="px-2.5 py-1 rounded bg-[#0B0D11] text-[#F4F3EE] text-xs font-medium"
                    >
                      3D Tour
                    </button>
                    <button
                      type="button"
                      onClick={() => onBookVenue(selectedPlace)}
                      className="px-2.5 py-1 rounded bg-[#D4AF63] text-[#0B0D11] text-xs font-semibold"
                    >
                      Reserve
                    </button>
                    {(() => {
                      const safeMapHref = sanitizeExternalHttpsUrl(selectedPlace.googleMapsURI);
                      if (!safeMapHref) return null;
                      return (
                        <a
                          href={safeMapHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 text-xs text-slate-700"
                        >
                          <span>Maps</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      );
                    })()}
                  </div>
                </div>
              </InfoWindow>
            )}
          </GoogleMap>
        </div>
      </div>
    </section>
  );
};
