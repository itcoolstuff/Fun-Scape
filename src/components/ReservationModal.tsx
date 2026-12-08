import React, { useMemo, useState } from 'react';
import { Calendar, CheckCircle2, Clock, Users, X } from 'lucide-react';
import { User } from 'firebase/auth';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { ReservationRecord, VenueCategory } from '../types/venue';

export interface ReservationTarget {
  venueId: string;
  venueOwnerId: string;
  venueName: string;
  venueCategory: VenueCategory;
  defaultSeatingArea?: string;
  eventTitle?: string;
}

interface ReservationModalProps {
  target: ReservationTarget | null;
  user: User | null;
  onRequestSignIn: () => Promise<void>;
  onClose: () => void;
  onReservationCreated: (res: ReservationRecord) => void;
}

const SEATING_OPTIONS: Record<VenueCategory, string[]> = {
  bar: ['Onyx Bar Counter', 'Emerald Velvet Banquette', 'Rooftop Firepit Lounge'],
  hotel: ['Skyline Penthouse Suite', 'Atrium King Room', 'Private Concierge Club'],
  restaurant: ['Vaulted Main Dining', 'Hinoki Omakase Counter', 'Wine Cellar Table'],
};

const TIME_SLOTS: Record<VenueCategory, string[]> = {
  bar: ['18:30', '20:00', '21:30', '23:00'],
  hotel: ['15:00 Check-In', '18:00 Early Arrival', '20:00 Evening'],
  restaurant: ['17:30', '19:00', '20:30', '21:45'],
};

export const ReservationModal: React.FC<ReservationModalProps> = ({
  target,
  user,
  onRequestSignIn,
  onClose,
  onReservationCreated,
}) => {
  const todayStr = useMemo(() => new Date().toISOString().split('T')[0], []);

  const [guestName, setGuestName] = useState(user?.displayName || '');
  const [guestEmail, setGuestEmail] = useState(user?.email || '');
  const [partySize, setPartySize] = useState(2);
  const [date, setDate] = useState(todayStr);
  const [timeSlot, setTimeSlot] = useState(
    target ? TIME_SLOTS[target.venueCategory][1] : '19:00'
  );
  const [seatingArea, setSeatingArea] = useState(
    target?.defaultSeatingArea ||
      (target ? SEATING_OPTIONS[target.venueCategory][0] : 'Main Room')
  );
  const [specialRequests, setSpecialRequests] = useState(
    target?.eventTitle ? `Attending: ${target.eventTitle}` : ''
  );
  const [submitting, setSubmitting] = useState(false);
  const [confirmedCode, setConfirmedCode] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  if (!target) return null;

  const seatingChoices = SEATING_OPTIONS[target.venueCategory];
  const slotChoices = TIME_SLOTS[target.venueCategory];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      await onRequestSignIn();
      return;
    }

    setSubmitting(true);
    const resId = `res_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const code = `SH-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

    const payload = {
      userId: user.uid,
      venueOwnerId: (target.venueOwnerId || user.uid).slice(0, 128),
      venueId: target.venueId.slice(0, 128),
      venueName: target.venueName.slice(0, 120),
      venueCategory: target.venueCategory,
      guestName: (guestName.trim() || user.displayName || 'Guest').slice(0, 80),
      guestEmail: (guestEmail.trim() || user.email || 'guest@spherehouse.app').slice(0, 120),
      partySize: Number(partySize),
      date,
      timeSlot,
      seatingArea: seatingArea.slice(0, 80),
      specialRequests: specialRequests.trim().slice(0, 300),
      tableAssignment: 'Assigned on arrival',
      status: 'confirmed' as const,
      confirmationCode: code,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    setSubmitError(null);
    try {
      await setDoc(doc(db, 'reservations', resId), payload);
      setConfirmedCode(code);
      onReservationCreated({
        id: resId,
        ...payload,
      });
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.CREATE, `reservations/${resId}`);
      } catch {
        setSubmitError('Unable to save reservation. Please verify your email and form details.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75">
      <div className="w-full max-w-lg rounded-xl bg-[#13161D] border border-white/15 shadow-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between gap-4">
          <div>
            <div className="text-xs text-[#D4AF63] capitalize">
              {target.venueCategory} Reservation
            </div>
            <h3 className="font-display text-2xl font-semibold text-[#F4F3EE]">
              {target.venueName}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#9DA4B2] hover:text-[#F4F3EE] hover:bg-white/5"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {confirmedCode ? (
          <div className="p-6 text-center space-y-4">
            <CheckCircle2 className="w-12 h-12 text-emerald-400 mx-auto" />
            <div>
              <h4 className="font-display text-2xl font-semibold text-[#F4F3EE]">
                Reservation Confirmed
              </h4>
              <p className="text-sm text-[#B5BCC9] mt-1">
                Your space at {target.venueName} ({seatingArea}) is reserved for {date} at{' '}
                {timeSlot}.
              </p>
            </div>
            <div className="inline-block px-4 py-2 rounded-lg bg-[#181C26] border border-[#D4AF63]/40 font-mono-tabular text-sm text-[#D4AF63]">
              Confirmation Code: {confirmedCode}
            </div>
            <div>
              <button
                type="button"
                onClick={onClose}
                className="px-5 py-2 rounded-lg bg-[#D4AF63] text-[#0B0D11] text-xs font-semibold"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} className="p-6 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <label className="block space-y-1">
                <span className="text-xs text-[#B5BCC9]">Guest Full Name</span>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={80}
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                  placeholder="Alex Mercer"
                  className="w-full px-3 py-2 rounded-lg bg-[#181C26] border border-white/12 text-sm text-[#F4F3EE] focus:outline-none focus:border-[#D4AF63]"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs text-[#B5BCC9]">Email Address</span>
                <input
                  type="email"
                  required
                  maxLength={120}
                  value={guestEmail}
                  onChange={(e) => setGuestEmail(e.target.value)}
                  placeholder="guest@example.com"
                  className="w-full px-3 py-2 rounded-lg bg-[#181C26] border border-white/12 text-sm text-[#F4F3EE] focus:outline-none focus:border-[#D4AF63]"
                />
              </label>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <label className="block space-y-1">
                <span className="text-xs text-[#B5BCC9] inline-flex items-center gap-1">
                  <Calendar className="w-3 h-3 text-[#D4AF63]" /> Date
                </span>
                <input
                  type="date"
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-lg bg-[#181C26] border border-white/12 text-xs text-[#F4F3EE] font-mono-tabular"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs text-[#B5BCC9] inline-flex items-center gap-1">
                  <Clock className="w-3 h-3 text-[#D4AF63]" /> Time
                </span>
                <select
                  value={timeSlot}
                  onChange={(e) => setTimeSlot(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-lg bg-[#181C26] border border-white/12 text-xs text-[#F4F3EE]"
                >
                  {slotChoices.map((slot) => (
                    <option key={slot} value={slot}>
                      {slot}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-xs text-[#B5BCC9] inline-flex items-center gap-1">
                  <Users className="w-3 h-3 text-[#D4AF63]" /> Guests
                </span>
                <input
                  type="number"
                  min={1}
                  max={24}
                  value={partySize}
                  onChange={(e) => setPartySize(Number(e.target.value))}
                  className="w-full px-2.5 py-2 rounded-lg bg-[#181C26] border border-white/12 text-xs text-[#F4F3EE] font-mono-tabular"
                />
              </label>
            </div>

            <label className="block space-y-1">
              <span className="text-xs text-[#B5BCC9]">
                {target.venueCategory === 'hotel' ? 'Room / Access Tier' : '3D Seating Zone'}
              </span>
              <select
                value={seatingArea}
                onChange={(e) => setSeatingArea(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#181C26] border border-white/12 text-sm text-[#F4F3EE]"
              >
                {seatingChoices.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
                {!seatingChoices.includes(seatingArea) && (
                  <option value={seatingArea}>{seatingArea}</option>
                )}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-xs text-[#B5BCC9]">Special Requests / Dietary Notes</span>
              <textarea
                rows={2}
                maxLength={300}
                value={specialRequests}
                onChange={(e) => setSpecialRequests(e.target.value)}
                placeholder="Window seating, celebration, allergies..."
                className="w-full px-3 py-2 rounded-lg bg-[#181C26] border border-white/12 text-sm text-[#F4F3EE]"
              />
            </label>

            {submitError && (
              <div className="p-3 rounded-lg bg-red-950/50 border border-red-500/40 text-xs text-red-200">
                {submitError}
              </div>
            )}

            <div className="flex items-center justify-between gap-3 pt-2">
              <span className="text-[11px] text-[#8E96A5]">
                {user
                  ? 'Instant cloud confirmation'
                  : 'Google sign-in required to confirm booking'}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-lg bg-[#1D222F] text-xs font-medium text-[#EAE6DC]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 rounded-lg bg-[#D4AF63] hover:bg-[#E2BE74] text-xs font-semibold text-[#0B0D11]"
                >
                  {submitting
                    ? 'Confirming...'
                    : user
                    ? 'Confirm Reservation'
                    : 'Sign In & Reserve'}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
