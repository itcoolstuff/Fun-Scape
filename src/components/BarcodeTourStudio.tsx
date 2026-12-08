import React, { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import QRCode from 'qrcode';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Compass,
  ImagePlus,
  Plus,
  QrCode,
  ScanLine,
  Trash2,
  Upload,
  Video,
} from 'lucide-react';
import { User } from 'firebase/auth';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { getDownloadURL, ref as storageRef, uploadBytesResumable } from 'firebase/storage';
import { db, handleFirestoreError, OperationType, storage } from '../firebase';
import { PANORAMA_ASSETS, SAMPLE_BARCODE_PRESETS } from '../data/tourPresets';
import { MediaType, TourScene, TourVenueRecord, VenueCategory } from '../types/venue';
import { useAutocompleteSuggestions } from '../hooks/useAutocompleteSuggestions';
import { useMapsLibrary } from '@vis.gl/react-google-maps';
import {
  sanitizeBarcodeText,
  sanitizeMediaUrl,
  validateBarcodeImageFile,
  validateTourMediaFile,
} from '../utils/tourSecurity';

interface BarcodeTourStudioProps {
  user: User | null;
  onRequestSignIn: () => Promise<void>;
  savedTours: TourVenueRecord[];
  onPreviewTour: (tour: TourVenueRecord, localScenesOverride?: TourScene[]) => void;
  onTourPublished: (tour: TourVenueRecord) => void;
}

interface DraftScene {
  id: string;
  title: string;
  mediaType: MediaType;
  presetKey: keyof typeof PANORAMA_ASSETS;
  localPreviewUrl: string;
  file?: File;
  uploadedUrl?: string;
  uploadProgress?: number;
  yawDeg: number;
  pitchDeg: number;
}

export const BarcodeTourStudio: React.FC<BarcodeTourStudioProps> = ({
  user,
  onRequestSignIn,
  savedTours,
  onPreviewTour,
  onTourPublished,
}) => {
  const placesLib = useMapsLibrary('places');

  const [barcodeCode, setBarcodeCode] = useState(SAMPLE_BARCODE_PRESETS[0].code);
  const [venueName, setVenueName] = useState(SAMPLE_BARCODE_PRESETS[0].defaultTitle);
  const [category, setCategory] = useState<VenueCategory>('bar');
  const [description, setDescription] = useState(SAMPLE_BARCODE_PRESETS[0].description);
  const [address, setAddress] = useState('Downtown Hospitality District');
  const [placeId, setPlaceId] = useState('');
  const [coords, setCoords] = useState({ lat: 37.7897, lng: -122.4014 });

  const [placeQuery, setPlaceQuery] = useState('');
  const { suggestions, resetSession } = useAutocompleteSuggestions(placeQuery);

  const [scenes, setScenes] = useState<DraftScene[]>([
    {
      id: 'scene-1',
      title: 'Main Lounge Panorama',
      mediaType: 'photo',
      presetKey: 'speakeasy_bar',
      localPreviewUrl: PANORAMA_ASSETS.speakeasy_bar,
      yawDeg: 0,
      pitchDeg: 0,
    },
    {
      id: 'scene-2',
      title: 'Rooftop Terrace',
      mediaType: 'photo',
      presetKey: 'rooftop_lounge',
      localPreviewUrl: PANORAMA_ASSETS.rooftop_lounge,
      yawDeg: 25,
      pitchDeg: -2,
    },
  ]);

  const [scannerOpen, setScannerOpen] = useState(false);
  const [scanStatus, setScanStatus] = useState<string | null>(null);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [publishMessage, setPublishMessage] = useState<string | null>(null);
  const [publishError, setPublishError] = useState<string | null>(null);
  const [qrPreviewDataUrl, setQrPreviewDataUrl] = useState<string>('');

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanLoopRef = useRef<number>(0);
  const blobUrlsRef = useRef<Set<string>>(new Set());

  const revokeBlobUrl = (url: string | undefined) => {
    if (url && url.startsWith('blob:')) {
      URL.revokeObjectURL(url);
      blobUrlsRef.current.delete(url);
    }
  };

  // Generate scannable QR code image for the active barcode payload
  useEffect(() => {
    let active = true;
    QRCode.toDataURL(barcodeCode || 'SH-VENUE-001', {
      width: 180,
      margin: 2,
      color: { dark: '#0B0D11', light: '#F4F3EE' },
    })
      .then((url) => {
        if (active) setQrPreviewDataUrl(url);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [barcodeCode]);

  const stopCamera = () => {
    if (scanLoopRef.current) {
      cancelAnimationFrame(scanLoopRef.current);
      scanLoopRef.current = 0;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setScannerOpen(false);
  };

  useEffect(() => {
    return () => {
      stopCamera();
      blobUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
      blobUrlsRef.current.clear();
    };
  }, []);

  const applyDecodedBarcode = (rawCode: string) => {
    const clean = sanitizeBarcodeText(rawCode);
    if (!clean) {
      setScanStatus('Decoded barcode payload was empty or contained invalid characters.');
      stopCamera();
      return;
    }
    setBarcodeCode(clean);
    const matchedPreset = SAMPLE_BARCODE_PRESETS.find((p) => p.code === clean);
    if (matchedPreset) {
      setVenueName(matchedPreset.defaultTitle);
      setCategory(matchedPreset.category);
      setDescription(matchedPreset.description);
      setScenes((prev) => {
        prev.forEach((s) => revokeBlobUrl(s.localPreviewUrl));
        return [
          {
            id: 'scene-1',
            title: 'Primary Interior Panorama',
            mediaType: 'photo',
            presetKey: matchedPreset.presetKey as keyof typeof PANORAMA_ASSETS,
            localPreviewUrl: matchedPreset.mediaUrl,
            yawDeg: 0,
            pitchDeg: 0,
          },
          {
            id: 'scene-2',
            title: 'Connected Venue Wing',
            mediaType: 'photo',
            presetKey: matchedPreset.presetKey as keyof typeof PANORAMA_ASSETS,
            localPreviewUrl: matchedPreset.secondaryMediaUrl,
            yawDeg: 30,
            pitchDeg: 0,
          },
        ];
      });
    }
    setScanStatus(`Decoded barcode: ${clean}`);
    stopCamera();
  };

  const startCameraScan = async () => {
    setScanStatus(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setScanStatus(
        'Camera access is not available in this browser. Upload a barcode image or select a preset.'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      setScannerOpen(true);

      window.setTimeout(() => {
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        video.play().catch(() => {});

        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d', { willReadFrequently: true });

        const tickScan = () => {
          if (!streamRef.current || !videoRef.current) return;
          if (video.readyState === video.HAVE_ENOUGH_DATA && ctx) {
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const qr = jsQR(imgData.data, imgData.width, imgData.height);
            if (qr?.data) {
              applyDecodedBarcode(qr.data);
              return;
            }
          }
          scanLoopRef.current = requestAnimationFrame(tickScan);
        };
        scanLoopRef.current = requestAnimationFrame(tickScan);
      }, 100);
    } catch {
      setScanStatus('Camera permission declined. You can upload a QR/barcode image instead.');
    }
  };

  const handleBarcodeImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const validation = validateBarcodeImageFile(file);
    if (!validation.valid) {
      setScanStatus(validation.error || 'Invalid barcode image.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const qr = jsQR(imageData.data, imageData.width, imageData.height);
        if (qr?.data) {
          applyDecodedBarcode(qr.data);
        } else {
          const fallbackCode = `SH-SCAN-${file.name.replace(/[^a-zA-Z0-9]/g, '').slice(0, 12).toUpperCase() || '01'}`;
          applyDecodedBarcode(fallbackCode);
        }
      };
      img.onerror = () => {
        setScanStatus('Could not decode the uploaded barcode image.');
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleMediaFileUpload = (
    sceneIdx: number,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setMediaError(null);
    setPublishError(null);

    const validation = validateTourMediaFile(file);
    if (!validation.valid || !validation.mediaType) {
      setMediaError(validation.error || 'Invalid media file.');
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    blobUrlsRef.current.add(objectUrl);

    setScenes((prev) =>
      prev.map((s, idx) => {
        if (idx !== sceneIdx) return s;
        revokeBlobUrl(s.localPreviewUrl);
        return {
          ...s,
          mediaType: validation.mediaType!,
          localPreviewUrl: objectUrl,
          file,
          uploadedUrl: undefined,
          uploadProgress: undefined,
          title: s.title || file.name.replace(/\.[^.]+$/, ''),
        };
      })
    );
  };

  const handleAddScene = () => {
    if (scenes.length >= 8) return;
    const fallbackAsset =
      category === 'bar'
        ? 'rooftop_lounge'
        : category === 'hotel'
        ? 'hotel_suite'
        : 'omakase_counter';
    setScenes((prev) => [
      ...prev,
      {
        id: `scene-${Date.now()}`,
        title: `Room ${prev.length + 1}`,
        mediaType: 'photo',
        presetKey: fallbackAsset,
        localPreviewUrl: PANORAMA_ASSETS[fallbackAsset],
        yawDeg: 15 * prev.length,
        pitchDeg: 0,
      },
    ]);
  };

  const handleLinkPlace = async (suggestion: google.maps.places.AutocompleteSuggestion) => {
    if (!placesLib || !suggestion.placePrediction) return;
    const place = suggestion.placePrediction.toPlace();
    try {
      await place.fetchFields({
        fields: ['id', 'displayName', 'formattedAddress', 'location'],
      });
      if (place.displayName) setVenueName(place.displayName);
      if (place.formattedAddress) setAddress(place.formattedAddress);
      if (place.id) setPlaceId(place.id);
      if (place.location) {
        setCoords({ lat: place.location.lat(), lng: place.location.lng() });
      }
      setPlaceQuery('');
      resetSession();
    } catch (err) {
      console.error('Failed linking Google Place:', err);
    }
  };

  const buildLocalPreviewScenes = (): TourScene[] => {
    return scenes.map((s, idx) => {
      const nextScene = scenes[(idx + 1) % scenes.length];
      return {
        id: s.id,
        title: s.title,
        subtitle: `Barcode ${barcodeCode}`,
        mediaType: s.mediaType,
        presetKey: s.presetKey,
        mediaUrl: s.uploadedUrl || s.localPreviewUrl,
        initialYawDeg: s.yawDeg,
        initialPitchDeg: s.pitchDeg,
        hotspots: [
          ...(scenes.length > 1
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
  };

  const handlePreviewIn3D = () => {
    const previewTour: TourVenueRecord = {
      id: `preview-${Date.now()}`,
      ownerId: user?.uid || 'local-preview',
      ownerName: user?.displayName || 'Venue Owner',
      name: venueName || 'Untitled Venue Tour',
      category,
      barcodeCode,
      placeId: placeId || `barcode-${barcodeCode}`,
      address,
      lat: coords.lat,
      lng: coords.lng,
      description,
      mediaType: scenes.some((s) => s.mediaType === 'video') ? 'video' : 'photo',
      sceneCount: scenes.length,
      scenes: scenes.map((s) => ({
        id: s.id,
        title: s.title,
        mediaType: s.mediaType,
        presetKey: s.presetKey,
        mediaUrl: s.uploadedUrl || s.localPreviewUrl,
        yawDeg: s.yawDeg,
        pitchDeg: s.pitchDeg,
      })),
      isPublished: true,
    };
    onPreviewTour(previewTour, buildLocalPreviewScenes());
  };

  const uploadSceneFileToStorage = (
    sceneItem: DraftScene,
    sceneIdx: number,
    ownerUid: string,
    tourId: string
  ): Promise<string> => {
    return new Promise((resolve, reject) => {
      if (!sceneItem.file) {
        reject(new Error('Missing file reference for upload.'));
        return;
      }
      const safeName = sceneItem.file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80);
      const path = `tour_media/${ownerUid}/${tourId}/${sceneItem.id}_${safeName}`;
      const fileRef = storageRef(storage, path);
      const task = uploadBytesResumable(fileRef, sceneItem.file, {
        contentType: sceneItem.file.type || (sceneItem.mediaType === 'video' ? 'video/mp4' : 'image/jpeg'),
      });

      task.on(
        'state_changed',
        (snap) => {
          const pct = Math.round((snap.bytesTransferred / Math.max(snap.totalBytes, 1)) * 100);
          setScenes((prev) =>
            prev.map((item, i) => (i === sceneIdx ? { ...item, uploadProgress: pct } : item))
          );
        },
        (err) => {
          reject(err);
        },
        async () => {
          try {
            const downloadUrl = await getDownloadURL(task.snapshot.ref);
            resolve(downloadUrl);
          } catch (err) {
            reject(err);
          }
        }
      );
    });
  };

  const handlePublishToCloud = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      await onRequestSignIn();
      return;
    }

    setPublishing(true);
    setPublishMessage(null);
    setPublishError(null);
    const cleanId = `tour_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    try {
      const resolvedScenes: TourVenueRecord['scenes'] = [];

      for (let i = 0; i < scenes.length; i++) {
        const s = scenes[i];
        let finalUrl = s.uploadedUrl;

        if (!finalUrl && s.file) {
          finalUrl = await uploadSceneFileToStorage(s, i, user.uid, cleanId);
          setScenes((prev) =>
            prev.map((item, idx) =>
              idx === i ? { ...item, uploadedUrl: finalUrl, uploadProgress: 100 } : item
            )
          );
        } else if (!finalUrl) {
          finalUrl = s.localPreviewUrl;
        }

        const safePersistedUrl = sanitizeMediaUrl(finalUrl, { allowBlob: false });
        if (!safePersistedUrl) {
          throw new Error(
            `Room "${s.title}" does not have a persistent cloud media URL. Please re-upload or choose a preset.`
          );
        }

        resolvedScenes.push({
          id: s.id,
          title: s.title.trim().slice(0, 80),
          mediaType: s.mediaType,
          presetKey: s.presetKey,
          mediaUrl: safePersistedUrl,
          yawDeg: s.yawDeg,
          pitchDeg: s.pitchDeg,
        });
      }

      const payload = {
        ownerId: user.uid,
        ownerName: (user.displayName || user.email || 'Owner').slice(0, 80),
        name: venueName.trim().slice(0, 120),
        category,
        barcodeCode: sanitizeBarcodeText(barcodeCode),
        placeId: (placeId || cleanId).slice(0, 128),
        address: address.trim().slice(0, 200),
        lat: coords.lat,
        lng: coords.lng,
        description: description.trim().slice(0, 600),
        mediaType: (resolvedScenes.some((s) => s.mediaType === 'video') ? 'video' : 'photo') as MediaType,
        sceneCount: resolvedScenes.length,
        scenes: resolvedScenes,
        isPublished: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      try {
        await setDoc(doc(db, 'tour_venues', cleanId), payload);
      } catch (firestoreErr) {
        try {
          handleFirestoreError(firestoreErr, OperationType.CREATE, `tour_venues/${cleanId}`);
        } catch {
          throw new Error(
            'Database rejected publishing this tour. Verify your Google account has a verified email and valid fields.'
          );
        }
      }

      const publishedRecord: TourVenueRecord = {
        id: cleanId,
        ...payload,
      };
      onTourPublished(publishedRecord);
      setPublishMessage('3D virtual tour published with persistent media to SphereHouse directory.');
    } catch (err: unknown) {
      const rawMsg = err instanceof Error ? err.message : String(err);
      if (rawMsg.includes('storage/')) {
        setPublishError(
          `Cloud media upload failed (${rawMsg}). Ensure Firebase Storage is enabled and storage.rules are deployed for this project.`
        );
      } else {
        setPublishError(rawMsg || 'Unable to publish 3D tour. Please check your media files and try again.');
      }
    } finally {
      setPublishing(false);
    }
  };

  return (
    <section className="max-w-[1440px] mx-auto px-4 sm:px-6 py-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-white/10">
        <div>
          <p className="text-xs text-[#D4AF63] tracking-wide">
            Barcode & QR Spatial Ingestion
          </p>
          <h2 className="font-display text-3xl sm:text-4xl font-semibold text-[#F4F3EE] mt-1 text-balance">
            Create a 3D Virtual Tour from Barcode Media
          </h2>
        </div>
        <button
          type="button"
          onClick={handlePreviewIn3D}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#1A1E29] border border-[#D4AF63]/50 text-xs font-semibold text-[#D4AF63] hover:bg-[#232938] whitespace-nowrap shrink-0"
        >
          <Compass className="w-4 h-4" />
          <span>Preview Live in 3D Engine</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 mt-6">
        {/* Left: Barcode Scanner & Presets */}
        <div className="lg:col-span-5 space-y-5">
          <div className="p-5 rounded-xl bg-[#13161D] border border-white/10 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-[#F4F3EE]">
                  01. Scan or Load Establishment Barcode
                </h3>
                <p className="text-xs text-[#9DA4B2] mt-0.5">
                  Decode a QR/barcode from camera or photo to bind media nodes to an establishment.
                </p>
              </div>
              {qrPreviewDataUrl && (
                <img
                  src={qrPreviewDataUrl}
                  alt="Generated establishment QR code"
                  className="w-16 h-16 rounded-md border border-white/15 shrink-0"
                />
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={scannerOpen ? stopCamera : () => void startCameraScan()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#D4AF63] text-[#0B0D11] text-xs font-semibold hover:bg-[#E2BE74] whitespace-nowrap shrink-0"
              >
                <Camera className="w-3.5 h-3.5" />
                <span>{scannerOpen ? 'Stop Camera' : 'Scan via Camera'}</span>
              </button>

              <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#1C212E] border border-white/12 text-xs font-medium text-[#EAE6DC] hover:border-[#D4AF63] cursor-pointer whitespace-nowrap shrink-0">
                <Upload className="w-3.5 h-3.5 text-[#D4AF63]" />
                <span>Upload Barcode Photo</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleBarcodeImageUpload}
                  className="hidden"
                />
              </label>
            </div>

            {scannerOpen && (
              <div className="relative rounded-lg overflow-hidden border border-[#D4AF63]/50 bg-black aspect-video">
                <video
                  ref={videoRef}
                  muted
                  playsInline
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                  <div className="w-40 h-40 border-2 border-[#D4AF63] rounded-lg" />
                </div>
              </div>
            )}

            {scanStatus && (
              <div className="px-3 py-2 rounded-md bg-[#181D28] border border-[#D4AF63]/35 text-xs text-[#E7C882] flex items-center gap-2">
                <ScanLine className="w-4 h-4 shrink-0" />
                <span>{scanStatus}</span>
              </div>
            )}

            {/* Quick Test Barcode Presets */}
            <div className="pt-2 border-t border-white/8">
              <p className="text-xs text-[#9DA4B2] mb-2">Sample Scannable Establishment Barcodes</p>
              <div className="grid grid-cols-1 gap-2">
                {SAMPLE_BARCODE_PRESETS.map((preset) => (
                  <button
                    key={preset.code}
                    type="button"
                    onClick={() => applyDecodedBarcode(preset.code)}
                    className={`flex items-center justify-between px-3 py-2 rounded-lg border text-left transition-colors ${
                      barcodeCode === preset.code
                        ? 'bg-[#1D222F] border-[#D4AF63] text-[#F4F3EE]'
                        : 'bg-[#171B24] border-white/10 text-[#B5BCC9] hover:border-white/25'
                    }`}
                  >
                    <div>
                      <div className="text-xs font-medium text-[#F4F3EE]">{preset.label}</div>
                      <div className="text-[11px] text-[#8E96A5]">{preset.defaultTitle}</div>
                    </div>
                    <span className="font-mono-tabular text-[11px] text-[#D4AF63]">
                      {preset.code}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Published Barcode Tours List */}
          <div className="p-5 rounded-xl bg-[#13161D] border border-white/10 space-y-3">
            <h3 className="text-base font-semibold text-[#F4F3EE]">
              Published Barcode Tours ({savedTours.length})
            </h3>
            {savedTours.length === 0 ? (
              <p className="text-xs text-[#9DA4B2]">
                No custom barcode tours published yet. Create one on the right to see it live on the map and in 3D.
              </p>
            ) : (
              <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                {savedTours.map((tour) => (
                  <div
                    key={tour.id}
                    className="p-3 rounded-lg bg-[#181C26] border border-white/10 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-[#F4F3EE] truncate">
                        {tour.name}
                      </div>
                      <div className="text-[11px] text-[#9DA4B2] flex items-center gap-1.5">
                        <span className="capitalize">{tour.category}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular">{tour.barcodeCode}</span>
                        <span aria-hidden="true">·</span>
                        <span>{tour.sceneCount} rooms</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onPreviewTour(tour)}
                      className="px-3 py-1.5 rounded-md bg-[#D4AF63] text-[#0B0D11] text-xs font-semibold whitespace-nowrap shrink-0"
                    >
                      Open 3D
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right: Venue Details + Spherical Photo/Video Media Builder */}
        <form
          onSubmit={(e) => void handlePublishToCloud(e)}
          className="lg:col-span-7 p-6 rounded-xl bg-[#13161D] border border-white/10 space-y-5"
        >
          <h3 className="text-base font-semibold text-[#F4F3EE]">
            02. Attach Spherical Photos or Videos & Link Location
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block space-y-1.5">
              <span className="text-xs text-[#B5BCC9]">Barcode / QR Identifier</span>
              <div className="relative">
                <QrCode className="w-4 h-4 text-[#D4AF63] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  minLength={3}
                  maxLength={128}
                  value={barcodeCode}
                  onChange={(e) => setBarcodeCode(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#181C26] border border-white/12 text-sm text-[#F4F3EE] font-mono-tabular focus:outline-none focus:border-[#D4AF63]"
                />
              </div>
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs text-[#B5BCC9]">Establishment Category</span>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as VenueCategory)}
                className="w-full px-3 py-2 rounded-lg bg-[#181C26] border border-white/12 text-sm text-[#F4F3EE] focus:outline-none focus:border-[#D4AF63]"
              >
                <option value="bar">Bar & Cocktail Lounge</option>
                <option value="hotel">Boutique Hotel</option>
                <option value="restaurant">Fine Dining & Restaurant</option>
              </select>
            </label>
          </div>

          {/* Link to Google Place via Autocomplete */}
          <div className="relative space-y-1.5">
            <span className="text-xs text-[#B5BCC9]">
              Link Real Venue Location (Google Maps Autocomplete)
            </span>
            <input
              type="text"
              value={placeQuery}
              onChange={(e) => setPlaceQuery(e.target.value)}
              placeholder="Search bar, hotel, or restaurant to auto-fill address & coordinates..."
              className="w-full px-3 py-2 rounded-lg bg-[#181C26] border border-white/12 text-sm text-[#F4F3EE] placeholder:text-[#7B8291] focus:outline-none focus:border-[#D4AF63]"
            />
            {suggestions.length > 0 && (
              <div className="absolute left-0 right-0 top-full mt-1 bg-[#181C26] border border-white/15 rounded-lg shadow-2xl z-30 max-h-48 overflow-y-auto">
                {suggestions.map((s) => {
                  const pred = s.placePrediction;
                  if (!pred) return null;
                  return (
                    <button
                      key={pred.placeId || pred.text.text}
                      type="button"
                      onClick={() => void handleLinkPlace(s)}
                      className="w-full text-left px-3 py-2 text-xs text-[#EAE6DC] hover:bg-[#232938] border-b border-white/5 last:border-b-0"
                    >
                      {pred.text.text}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block space-y-1.5">
              <span className="text-xs text-[#B5BCC9]">Venue Name</span>
              <input
                type="text"
                required
                minLength={2}
                maxLength={120}
                value={venueName}
                onChange={(e) => setVenueName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#181C26] border border-white/12 text-sm text-[#F4F3EE] focus:outline-none focus:border-[#D4AF63]"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs text-[#B5BCC9]">Street Address</span>
              <input
                type="text"
                required
                maxLength={200}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#181C26] border border-white/12 text-sm text-[#F4F3EE] focus:outline-none focus:border-[#D4AF63]"
              />
            </label>
          </div>

          <label className="block space-y-1.5">
            <span className="text-xs text-[#B5BCC9]">Spatial Experience Summary</span>
            <textarea
              rows={2}
              maxLength={600}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[#181C26] border border-white/12 text-sm text-[#F4F3EE] focus:outline-none focus:border-[#D4AF63]"
            />
          </label>

          {/* Interior 360 Nodes */}
          <div className="space-y-3 pt-2 border-t border-white/10">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#EAE6DC]">
                Interior 3D Nodes ({scenes.length}/8)
              </span>
              <button
                type="button"
                onClick={handleAddScene}
                disabled={scenes.length >= 8}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#1D222F] text-xs text-[#D4AF63] hover:bg-[#262D3E] disabled:opacity-40"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Room Node</span>
              </button>
            </div>

            {mediaError && (
              <div className="p-3 rounded-lg bg-red-950/50 border border-red-500/40 text-xs text-red-200 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
                <span>{mediaError}</span>
              </div>
            )}

            <div className="space-y-3">
              {scenes.map((scene, idx) => (
                <div
                  key={scene.id}
                  className="p-3.5 rounded-lg bg-[#181C26] border border-white/10 space-y-2"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                    <div className="w-24 h-16 rounded-md overflow-hidden bg-[#0E1118] shrink-0 border border-white/10 flex items-center justify-center">
                      {scene.mediaType === 'video' ? (
                        <Video className="w-6 h-6 text-[#D4AF63]" />
                      ) : (
                        <img
                          src={scene.localPreviewUrl}
                          alt={scene.title}
                          className="w-full h-full object-cover"
                        />
                      )}
                    </div>

                    <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <input
                        type="text"
                        required
                        maxLength={80}
                        value={scene.title}
                        onChange={(e) =>
                          setScenes((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, title: e.target.value } : item
                            )
                          )
                        }
                        placeholder="Room title"
                        className="px-2.5 py-1.5 rounded bg-[#11151E] border border-white/12 text-xs text-[#F4F3EE]"
                      />
                      <select
                        value={scene.presetKey}
                        onChange={(e) => {
                          const key = e.target.value as keyof typeof PANORAMA_ASSETS;
                          setScenes((prev) =>
                            prev.map((item, i) => {
                              if (i !== idx) return item;
                              revokeBlobUrl(item.localPreviewUrl);
                              return {
                                ...item,
                                presetKey: key,
                                mediaType: 'photo',
                                localPreviewUrl: PANORAMA_ASSETS[key],
                                file: undefined,
                                uploadedUrl: undefined,
                                uploadProgress: undefined,
                              };
                            })
                          );
                        }}
                        className="px-2.5 py-1.5 rounded bg-[#11151E] border border-white/12 text-xs text-[#F4F3EE]"
                      >
                        <option value="speakeasy_bar">Preset: Onyx Cocktail Bar</option>
                        <option value="rooftop_lounge">Preset: Rooftop Terrace</option>
                        <option value="hotel_lobby">Preset: Boutique Hotel Lobby</option>
                        <option value="hotel_suite">Preset: Skyline Penthouse Suite</option>
                        <option value="fine_dining">Preset: Vaulted Dining Room</option>
                        <option value="omakase_counter">Preset: Hinoki Omakase Counter</option>
                      </select>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <label className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-[#222836] hover:bg-[#2C3345] text-xs text-[#EAE6DC] cursor-pointer whitespace-nowrap">
                        <ImagePlus className="w-3.5 h-3.5 text-[#D4AF63]" />
                        <span>Photo/Video</span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime"
                          onChange={(e) => handleMediaFileUpload(idx, e)}
                          className="hidden"
                        />
                      </label>

                      {scenes.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setScenes((prev) => {
                              const target = prev[idx];
                              revokeBlobUrl(target?.localPreviewUrl);
                              return prev.filter((_, i) => i !== idx);
                            })
                          }
                          className="p-1.5 rounded bg-[#222836] text-[#9DA4B2] hover:text-red-400"
                          title="Remove Room"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {scene.file && (
                    <div className="flex items-center justify-between text-[11px] text-[#9DA4B2] pt-1">
                      <span className="truncate max-w-[280px]">
                        Attached {scene.mediaType}: {scene.file.name} (
                        {(scene.file.size / (1024 * 1024)).toFixed(2)} MB)
                      </span>
                      {typeof scene.uploadProgress === 'number' && (
                        <span className="font-mono-tabular text-[#D4AF63]">
                          {scene.uploadProgress === 100
                            ? 'Uploaded'
                            : `Uploading ${scene.uploadProgress}%`}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          {publishMessage && (
            <div className="p-3 rounded-lg bg-emerald-950/50 border border-emerald-500/35 text-xs text-emerald-200 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>{publishMessage}</span>
            </div>
          )}

          {publishError && (
            <div className="p-3 rounded-lg bg-red-950/50 border border-red-500/40 text-xs text-red-200 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
              <span>{publishError}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <span className="text-xs text-[#8E96A5]">
              {user
                ? `Signed in as ${user.displayName || user.email}`
                : 'Sign in with Google when ready to upload & save to cloud directory.'}
            </span>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={handlePreviewIn3D}
                className="px-4 py-2 rounded-lg bg-[#1D222F] hover:bg-[#262D3E] text-xs font-medium text-[#F4F3EE] whitespace-nowrap shrink-0"
              >
                Test in 3D Viewer
              </button>
              <button
                type="submit"
                disabled={publishing}
                className="px-5 py-2 rounded-lg bg-[#D4AF63] hover:bg-[#E2BE74] text-xs font-semibold text-[#0B0D11] disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {publishing
                  ? 'Uploading & Publishing...'
                  : user
                  ? 'Publish 3D Venue Tour'
                  : 'Sign In & Publish Tour'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </section>
  );
};
