# Security Summary

**Reviewed Files**: 23  
**Issues Resolved**: 5  

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Array & URL Validation | `firestore.rules` | 30 | Only the first scene item in `tour_venues.scenes` was checked to be a map, leaving additional scene entries and `mediaUrl` strings unvalidated for protocol or size. | High | Fixed | Added `isValidTourScene(scene)` enforcing strict keys, bounds, and `https://` or `/src/assets/images/` URLs across all 8 possible scene slots (`scenes[0..7]`) and matching `sceneCount`. |
| Reservation Field & Email Checks | `firestore.rules` | 115 | `venueOwnerId`, `venueId`, and `guestEmail` accepted loose strings without ID character restrictions or email formatting checks. | Medium | Fixed | Added `isValidId()` checks for `venueOwnerId` and `venueId`, plus email pattern matching for `guestEmail`. |
| Cloud Storage Access Control | `storage.rules` | 1 | No Firebase Storage rules file existed to govern persistent uploads under `tour_media/`. | High | Needs Follow-Up | Added hardened `storage.rules` restricting uploads to verified owners with JPEG/PNG/WebP (<=15 MB) and MP4/WebM/MOV (<=100 MB) limits; requires owner activation and deployment in Firebase Storage. |
| Unsafe URL Sinks & Barcode Input | `src/components/TourViewport3D.tsx`, `src/components/NearbyVenuesMap.tsx`, `src/App.tsx`, `src/components/BarcodeTourStudio.tsx` | 238 | Scene `mediaUrl` strings, external Google Maps URIs, decoded QR payloads, and uploaded files lacked protocol allowlisting, MIME/size checks, and control-character stripping. | Medium | Fixed | Added `src/utils/tourSecurity.ts` (`sanitizeMediaUrl`, `sanitizeExternalHttpsUrl`, `sanitizeBarcodeText`, `validateTourMediaFile`, `validateBarcodeImageFile`) across all media, link, and upload entry points. |
| Reservation & Event Error Handling | `src/components/EventsDirectory.tsx`, `src/components/ReservationModal.tsx`, `src/components/MyBookingsDrawer.tsx` | 115 | Failed database writes threw inside async event handlers without inline user feedback, causing unhandled promise rejections. | Low | Fixed | Wrapped structured error logging so failed mutations display clear inline error messages without crashing handlers. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Secrets & Environment Separation | `.gitignore`, `.env.example` | Environment files (`.env*`) remain excluded from version control and `.env.example` holds placeholder tokens only; Firebase web config contains only public client identifiers. |
| Private PII Isolation | `firestore.rules` | Guest reservation records containing names and emails require authentication and restrict `get`/`list` strictly to the booking user or venue owner. |
| Verified Owner Mutations | `firestore.rules` | Creating, updating, or deleting tours, events, and reservations requires signed-in users with `email_verified == true`, immutable `ownerId`/`createdAt`, and server timestamps (`request.time`). |

## PoC Verification

### Unvalidated Scene URL Injection in `tour_venues`

#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Array Element Schema & URL Protocol Validation |
| Impact | High |
| Affected File | `firestore.rules:30-88` & `src/App.tsx:50` |
| Test Scenario | Submitting a `tour_venues` create payload containing `scenes[1].mediaUrl = "javascript:alert(1)"` or `"blob:https://local/123"`, or launching a tour with an injected `javascript:` URL. |

#### How It Was Fixed
`firestore.rules` now validates every scene element (`scenes[0..7]`) with `isValidTourScene`, requiring `mediaUrl` to be `<= 1024` characters matching `^https://.*` or `^/src/assets/images/.*`. On the client, `sanitizeMediaUrl` in `src/utils/tourSecurity.ts` rejects `javascript:`, `data:text/html`, and persisted `blob:` URLs before any texture or `<video>`/`<img>` element receives them.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Malicious `scenes[1].mediaUrl = "javascript:alert(1)"` is sent in a Firestore write | Enters `match /tour_venues/{venueId}` `allow create` |
| 2 | `isValidTourVenue(incoming())` evaluates `(data.scenes.size() < 2 || isValidTourScene(data.scenes[1]))` | `mediaUrl.matches('^https://.*')` fails -> **Rejected (`PERMISSION_DENIED`)** |
| 3 | If an unsafe URL ever reached the client (`src/App.tsx:50` or `TourViewport3D.tsx:246`), `sanitizeMediaUrl(..., { allowBlob: false })` runs | Returns `null` -> falls back safely or shows invalid-media state (**Handled Safely**) |

#### Conclusion
**Fix Verified** - Neither persisted Firestore records nor the 3D WebGL viewer can execute or store `javascript:`, `data:`, or non-persistent `blob:` URLs.
