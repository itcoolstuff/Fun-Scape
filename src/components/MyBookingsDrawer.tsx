import React, { useState } from 'react';
import { Calendar, Clock, LogIn, LogOut, Users, X } from 'lucide-react';
import { User } from 'firebase/auth';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { ReservationRecord } from '../types/venue';

interface MyBookingsDrawerProps {
  open: boolean;
  onClose: () => void;
  user: User | null;
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  reservations: ReservationRecord[];
  onReservationUpdated: (id: string, status: 'cancelled') => void;
}

export const MyBookingsDrawer: React.FC<MyBookingsDrawerProps> = ({
  open,
  onClose,
  user,
  onSignIn,
  onSignOut,
  reservations,
  onReservationUpdated,
}) => {
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [cancelError, setCancelError] = useState<string | null>(null);

  if (!open) return null;

  const handleCancel = async (res: ReservationRecord) => {
    setCancellingId(res.id);
    setCancelError(null);
    try {
      await updateDoc(doc(db, 'reservations', res.id), {
        status: 'cancelled',
        updatedAt: serverTimestamp(),
      });
      onReservationUpdated(res.id, 'cancelled');
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.UPDATE, `reservations/${res.id}`);
      } catch {
        setCancelError('Unable to cancel this reservation right now. Please try again.');
      }
    } finally {
      setCancellingId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/70">
      <div className="w-full max-w-md h-full bg-[#11151E] border-l border-white/12 flex flex-col">
        <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between">
          <div>
            <h3 className="font-display text-2xl font-semibold text-[#F4F3EE]">
              My Reservations
            </h3>
            {user && (
              <p className="text-xs text-[#9DA4B2] mt-0.5 truncate max-w-[260px]">
                {user.displayName || user.email}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#9DA4B2] hover:text-[#F4F3EE] hover:bg-white/5"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {cancelError && (
            <div className="p-3 rounded-lg bg-red-950/50 border border-red-500/40 text-xs text-red-200">
              {cancelError}
            </div>
          )}
          {!user ? (
            <div className="p-6 rounded-xl bg-[#161A24] border border-white/10 text-center space-y-3">
              <p className="text-sm text-[#B5BCC9]">
                Sign in with Google to view your confirmed hospitality bookings, manage cancellations, or publish 3D barcode tours.
              </p>
              <button
                type="button"
                onClick={() => void onSignIn()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#D4AF63] text-[#0B0D11] text-xs font-semibold"
              >
                <LogIn className="w-4 h-4" />
                <span>Sign In with Google</span>
              </button>
            </div>
          ) : reservations.length === 0 ? (
            <div className="p-6 rounded-xl bg-[#161A24] border border-white/10 text-center text-sm text-[#9DA4B2]">
              You have no reservations yet. Explore a 3D tour or nearby venue on the map to reserve a table or suite.
            </div>
          ) : (
            reservations.map((res) => (
              <div
                key={res.id}
                className="p-4 rounded-xl bg-[#161A24] border border-white/10 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-xs text-[#D4AF63] capitalize">
                      {res.venueCategory} · {res.status}
                    </div>
                    <h4 className="font-display text-xl font-semibold text-[#F4F3EE]">
                      {res.venueName}
                    </h4>
                    <div className="text-xs text-[#B5BCC9] mt-0.5">{res.seatingArea}</div>
                  </div>
                  <span className="font-mono-tabular text-xs text-[#D4AF63]">
                    {res.confirmationCode}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-3 text-xs text-[#9DA4B2] pt-2 border-t border-white/8">
                  <span className="inline-flex items-center gap-1 font-mono-tabular">
                    <Calendar className="w-3.5 h-3.5 text-[#D4AF63]" /> {res.date}
                  </span>
                  <span className="inline-flex items-center gap-1 font-mono-tabular">
                    <Clock className="w-3.5 h-3.5 text-[#D4AF63]" /> {res.timeSlot}
                  </span>
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    <Users className="w-3.5 h-3.5 text-[#D4AF63]" /> {res.partySize} guests
                  </span>
                </div>

                {res.status === 'confirmed' && (
                  <div className="pt-2">
                    <button
                      type="button"
                      disabled={cancellingId === res.id}
                      onClick={() => void handleCancel(res)}
                      className="px-3 py-1.5 rounded-md bg-[#222836] hover:bg-red-950/60 hover:text-red-200 text-xs text-[#EAE6DC] transition-colors"
                    >
                      {cancellingId === res.id ? 'Cancelling...' : 'Cancel Reservation'}
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>

        {user && (
          <div className="px-6 py-4 border-t border-white/10 flex items-center justify-between">
            <span className="text-xs text-[#8E96A5]">Signed in</span>
            <button
              type="button"
              onClick={() => void onSignOut()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#1B202C] text-xs text-[#EAE6DC] hover:bg-[#252C3C]"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
