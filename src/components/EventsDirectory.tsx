import React, { useMemo, useState } from 'react';
import { Calendar, Clock, Compass, Plus, Users, X } from 'lucide-react';
import { User } from 'firebase/auth';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  EventType,
  TourVenueRecord,
  VenueCategory,
  VenueEventRecord,
} from '../types/venue';

interface EventsDirectoryProps {
  user: User | null;
  onRequestSignIn: () => Promise<void>;
  events: VenueEventRecord[];
  tourVenues: TourVenueRecord[];
  initialVenueFilter?: string;
  onOpen3DTourForCategory: (category: VenueCategory, venueName: string) => void;
  onReserveForEvent: (event: VenueEventRecord) => void;
  onEventCreated: (evt: VenueEventRecord) => void;
}

const EVENT_TYPES: EventType[] = [
  'Live Music',
  'Chef Tasting',
  'Rooftop DJ',
  'Mixology Night',
  'Wine Pairing',
  'Private Gala',
];

export const EventsDirectory: React.FC<EventsDirectoryProps> = ({
  user,
  onRequestSignIn,
  events,
  tourVenues,
  initialVenueFilter = '',
  onOpen3DTourForCategory,
  onReserveForEvent,
  onEventCreated,
}) => {
  const [categoryFilter, setCategoryFilter] = useState<'all' | VenueCategory>('all');
  const [happeningOnly, setHappeningOnly] = useState(false);
  const [searchQuery, setSearchQuery] = useState(initialVenueFilter);
  const [curatorOpen, setCuratorOpen] = useState(false);

  // Owner Event Curator Form State
  const [title, setTitle] = useState('');
  const [venueName, setVenueName] = useState('');
  const [venueCategory, setVenueCategory] = useState<VenueCategory>('bar');
  const [eventType, setEventType] = useState<EventType>('Mixology Night');
  const [startTime, setStartTime] = useState('20:00');
  const [endTime, setEndTime] = useState('23:30');
  const [capacity, setCapacity] = useState(40);
  const [dressCode, setDressCode] = useState('Evening Smart');
  const [isHappeningNow, setIsHappeningNow] = useState(true);
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const filteredEvents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return events.filter((evt) => {
      if (categoryFilter !== 'all' && evt.venueCategory !== categoryFilter) return false;
      if (happeningOnly && !evt.isHappeningNow) return false;
      if (
        q &&
        !evt.title.toLowerCase().includes(q) &&
        !evt.venueName.toLowerCase().includes(q) &&
        !evt.eventType.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [events, categoryFilter, happeningOnly, searchQuery]);

  const handlePublishEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      await onRequestSignIn();
      return;
    }

    setSubmitting(true);
    const cleanId = `evt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const matchedTour = tourVenues.find(
      (t) => t.name.toLowerCase() === venueName.trim().toLowerCase()
    );

    const payload = {
      ownerId: user.uid,
      venueId: (matchedTour?.id || `venue_${venueCategory}`).slice(0, 128),
      venueName: venueName.trim().slice(0, 120),
      venueCategory,
      title: title.trim().slice(0, 120),
      description: description.trim().slice(0, 500),
      eventType,
      startTime: startTime.trim().slice(0, 64),
      endTime: endTime.trim().slice(0, 64),
      isHappeningNow,
      isPublished: true,
      capacity: Number(capacity),
      spotsRemaining: Number(capacity),
      dressCode: dressCode.trim().slice(0, 60),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    setFormError(null);
    try {
      await setDoc(doc(db, 'venue_events', cleanId), payload);
      onEventCreated({ id: cleanId, ...payload });
      setCuratorOpen(false);
      setTitle('');
      setDescription('');
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.CREATE, `venue_events/${cleanId}`);
      } catch {
        setFormError('Unable to publish event. Confirm you are signed in with a verified email and valid event details.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="max-w-[1440px] mx-auto px-4 sm:px-6 py-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-white/10">
        <div>
          <p className="text-xs text-[#D4AF63] tracking-wide">
            Owner-Curated Programming
          </p>
          <h2 className="font-display text-3xl sm:text-4xl font-semibold text-[#F4F3EE] mt-1 text-balance">
            Live & Tonight&apos;s Curated Venue Events
          </h2>
        </div>

        <button
          type="button"
          onClick={() => setCuratorOpen((v) => !v)}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#D4AF63] hover:bg-[#E2BE74] text-xs font-semibold text-[#0B0D11] whitespace-nowrap shrink-0"
        >
          {curatorOpen ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
          <span>{curatorOpen ? 'Close Curator' : 'Curate Owner Event'}</span>
        </button>
      </div>

      {/* Owner Event Curator Form */}
      {curatorOpen && (
        <form
          onSubmit={(e) => void handlePublishEvent(e)}
          className="mt-6 p-6 rounded-xl bg-[#13161D] border border-[#D4AF63]/40 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-[#F4F3EE]">
              Publish an Owner-Curated Event
            </h3>
            <label className="inline-flex items-center gap-2 text-xs text-[#EAE6DC] cursor-pointer">
              <input
                type="checkbox"
                checked={isHappeningNow}
                onChange={(e) => setIsHappeningNow(e.target.checked)}
                className="accent-[#D4AF63]"
              />
              <span>Mark as Happening Now</span>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <label className="block space-y-1">
              <span className="text-xs text-[#B5BCC9]">Event Title</span>
              <input
                type="text"
                required
                minLength={2}
                maxLength={120}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Midnight Jazz & Champagne Flight"
                className="w-full px-3 py-2 rounded-lg bg-[#181C26] border border-white/12 text-sm text-[#F4F3EE] focus:outline-none focus:border-[#D4AF63]"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs text-[#B5BCC9]">Venue Name</span>
              <input
                type="text"
                required
                minLength={2}
                maxLength={120}
                value={venueName}
                onChange={(e) => setVenueName(e.target.value)}
                placeholder="Enter establishment name"
                className="w-full px-3 py-2 rounded-lg bg-[#181C26] border border-white/12 text-sm text-[#F4F3EE] focus:outline-none focus:border-[#D4AF63]"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs text-[#B5BCC9]">Venue Category</span>
              <select
                value={venueCategory}
                onChange={(e) => setVenueCategory(e.target.value as VenueCategory)}
                className="w-full px-3 py-2 rounded-lg bg-[#181C26] border border-white/12 text-sm text-[#F4F3EE] focus:outline-none focus:border-[#D4AF63]"
              >
                <option value="bar">Bar & Lounge</option>
                <option value="hotel">Hotel</option>
                <option value="restaurant">Restaurant</option>
              </select>
            </label>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
            <label className="block space-y-1">
              <span className="text-xs text-[#B5BCC9]">Program Type</span>
              <select
                value={eventType}
                onChange={(e) => setEventType(e.target.value as EventType)}
                className="w-full px-3 py-2 rounded-lg bg-[#181C26] border border-white/12 text-sm text-[#F4F3EE]"
              >
                {EVENT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-xs text-[#B5BCC9]">Start Time</span>
              <input
                type="text"
                required
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#181C26] border border-white/12 text-sm text-[#F4F3EE] font-mono-tabular"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs text-[#B5BCC9]">End Time</span>
              <input
                type="text"
                required
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#181C26] border border-white/12 text-sm text-[#F4F3EE] font-mono-tabular"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs text-[#B5BCC9]">Capacity</span>
              <input
                type="number"
                min={1}
                max={2000}
                value={capacity}
                onChange={(e) => setCapacity(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg bg-[#181C26] border border-white/12 text-sm text-[#F4F3EE] font-mono-tabular"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs text-[#B5BCC9]">Dress Code</span>
              <input
                type="text"
                maxLength={60}
                value={dressCode}
                onChange={(e) => setDressCode(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#181C26] border border-white/12 text-sm text-[#F4F3EE]"
              />
            </label>
          </div>

          <label className="block space-y-1">
            <span className="text-xs text-[#B5BCC9]">Event Details</span>
            <textarea
              rows={2}
              required
              maxLength={500}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe featured performers, chef pairings, or exclusive room access..."
              className="w-full px-3 py-2 rounded-lg bg-[#181C26] border border-white/12 text-sm text-[#F4F3EE] focus:outline-none focus:border-[#D4AF63]"
            />
          </label>

          {formError && (
            <div className="p-3 rounded-lg bg-red-950/50 border border-red-500/40 text-xs text-red-200">
              {formError}
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 rounded-lg bg-[#D4AF63] hover:bg-[#E2BE74] text-xs font-semibold text-[#0B0D11]"
            >
              {submitting
                ? 'Publishing...'
                : user
                ? 'Publish Event Live'
                : 'Sign In & Publish Event'}
            </button>
          </div>
        </form>
      )}

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3 py-5">
        <div className="flex items-center gap-1.5 p-1 rounded-lg bg-[#141821] border border-white/10">
          {(
            [
              { id: 'all', label: 'All Programs' },
              { id: 'bar', label: 'Bars' },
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
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter by venue or event..."
            className="w-56 px-3 py-1.5 rounded-lg bg-[#141821] border border-white/12 text-xs text-[#F4F3EE] placeholder:text-[#7B8291] focus:outline-none focus:border-[#D4AF63]"
          />

          <button
            type="button"
            onClick={() => setHappeningOnly((v) => !v)}
            className={`px-3 py-1.5 rounded-md text-xs font-medium border whitespace-nowrap shrink-0 ${
              happeningOnly
                ? 'bg-[#D4AF63]/15 border-[#D4AF63] text-[#D4AF63]'
                : 'bg-[#141821] border-white/12 text-[#B5BCC9] hover:text-[#F4F3EE]'
            }`}
          >
            Happening Now Only
          </button>
        </div>
      </div>

      {/* Events Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {filteredEvents.map((evt) => (
          <article
            key={evt.id}
            className="p-5 rounded-xl bg-[#13161D] border border-white/10 flex flex-col justify-between gap-4"
          >
            <div>
              <div className="flex items-center gap-2 text-xs text-[#9DA4B2]">
                <span className="text-[#D4AF63] font-medium">
                  {evt.isHappeningNow ? 'Happening Now' : 'Upcoming Tonight'}
                </span>
                <span aria-hidden="true">·</span>
                <span>{evt.eventType}</span>
                <span aria-hidden="true">·</span>
                <span className="capitalize">{evt.venueCategory}</span>
              </div>

              <h3 className="font-display text-2xl font-semibold text-[#F4F3EE] mt-2 leading-snug text-balance">
                {evt.title}
              </h3>
              <p className="text-xs font-medium text-[#D4AF63] mt-1">{evt.venueName}</p>
              <p className="text-sm text-[#B5BCC9] mt-2.5 leading-relaxed">
                {evt.description}
              </p>
            </div>

            <div className="space-y-3 pt-3 border-t border-white/8">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#9DA4B2]">
                <span className="inline-flex items-center gap-1.5 font-mono-tabular">
                  <Clock className="w-3.5 h-3.5 text-[#D4AF63]" />
                  {evt.startTime} – {evt.endTime}
                </span>
                <span className="inline-flex items-center gap-1.5 tabular-nums">
                  <Users className="w-3.5 h-3.5 text-[#D4AF63]" />
                  {evt.spotsRemaining} / {evt.capacity} spots
                </span>
                <span className="inline-flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5 text-[#D4AF63]" />
                  {evt.dressCode}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onOpen3DTourForCategory(evt.venueCategory, evt.venueName)}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#1B202C] hover:bg-[#242B3B] text-xs font-medium text-[#F4F3EE] whitespace-nowrap"
                >
                  <Compass className="w-3.5 h-3.5 text-[#D4AF63]" />
                  <span>Tour Space</span>
                </button>
                <button
                  type="button"
                  onClick={() => onReserveForEvent(evt)}
                  className="flex-1 px-3 py-2 rounded-lg bg-[#D4AF63] hover:bg-[#E2BE74] text-xs font-semibold text-[#0B0D11] whitespace-nowrap"
                >
                  Reserve Spot
                </button>
              </div>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
};
