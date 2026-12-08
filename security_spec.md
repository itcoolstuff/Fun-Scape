# Security Specification & Payload-First TDD

## 1. Data Invariants
1. **TourVenue (`tour_venues/{venueId}`)**:
   - `venueId` must match `^[a-zA-Z0-9_\-]+$` (max 128 chars).
   - `ownerId` must equal `request.auth.uid` on create and remain immutable on update.
   - `scenes` is bounded to `1..8` items with `sceneCount == scenes.size()`; every element `scenes[0..7]` is validated for keys, types, yaw/pitch bounds, and safe `mediaUrl` protocol (`https://` or `/src/assets/images/`).
   - `createdAt` and `updatedAt` must equal `request.time`.
   - Non-owners may only read (`get`/`list`) documents where `isPublished == true`.
2. **VenueEvent (`venue_events/{eventId}`)**:
   - `eventId` and `venueId` must match `^[a-zA-Z0-9_\-]+$`.
   - `ownerId` must equal `request.auth.uid` on create and remain immutable on update.
   - `capacity >= 1 && capacity <= 2000`, `spotsRemaining >= 0 && spotsRemaining <= capacity`.
   - Non-owners may only read (`get`/`list`) documents where `isPublished == true`.
3. **Reservation (`reservations/{reservationId}`)**:
   - Contains guest PII (`guestName`, `guestEmail`). Reads (`get`/`list`) are strictly restricted to `userId == request.auth.uid || venueOwnerId == request.auth.uid`.
   - `userId` must equal `request.auth.uid` on create; `venueOwnerId` and `venueId` must be valid IDs; `guestEmail` must match email pattern; initial `status` must be `'confirmed'`.
   - Terminal statuses (`'cancelled'`, `'completed'`) lock the reservation against further state changes.
4. **Storage (`tour_media/{userId}/{tourId}/{fileName}`)**:
   - Only verified authenticated owners (`request.auth.uid == userId && email_verified`) can upload JPEG/PNG/WebP images (<=15 MB) or MP4/WebM/MOV videos (<=100 MB).

## 2. Dirty Dozen Adversarial Payloads
1. Unauthenticated create in `tour_venues` -> `PERMISSION_DENIED`
2. Spoofed `ownerId` (`ownerId != request.auth.uid`) in `tour_venues` -> `PERMISSION_DENIED`
3. Shadow ghost field (`isVerified: true`) injected into `tour_venues` create -> `PERMISSION_DENIED`
4. Oversized document ID (>128 chars or invalid chars) on `reservations` -> `PERMISSION_DENIED`
5. Unverified email (`email_verified: false`) attempting to write `venue_events` -> `PERMISSION_DENIED`
6. Reading another user's reservation PII (`reservations` get/list as non-owner) -> `PERMISSION_DENIED`
7. Blanket list query on `tour_venues` including unpublished drafts (`isPublished == false`) -> `PERMISSION_DENIED`
8. Unbounded array (`scenes.size() > 8`) in `tour_venues` -> `PERMISSION_DENIED`
9. Client-forged `createdAt` != `request.time` -> `PERMISSION_DENIED`
10. Updating `reservations` after terminal `status == 'cancelled'` -> `PERMISSION_DENIED`
11. Guest attempting to mutate `tableAssignment` or `partySize` during cancel update -> `PERMISSION_DENIED`
12. Value poisoning (`category: 12345` or 1MB `description` or `javascript:`/`blob:` URL inside `scenes[1].mediaUrl`) -> `PERMISSION_DENIED`
