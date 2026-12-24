import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut as firebaseSignOut,
  User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../lib/firebase';
import { CustomStylePreset, DrawingProject, StudioPreferences } from '../types/studio';

export type CloudSyncStatus = 'signed-out' | 'idle' | 'syncing' | 'synced' | 'error';

interface CloudSyncContextValue {
  user: User | null;
  authReady: boolean;
  syncStatus: CloudSyncStatus;
  lastSyncedAt: number | null;
  lastError: string | null;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
  syncProject: (project: DrawingProject) => Promise<void>;
  removeCloudProject: (projectId: string) => Promise<void>;
  fetchCloudProjects: () => Promise<Partial<DrawingProject>[]>;
  syncPreset: (preset: CustomStylePreset) => Promise<void>;
  removeCloudPreset: (presetId: string) => Promise<void>;
  fetchCloudPresets: () => Promise<CustomStylePreset[]>;
  syncPreferences: (prefs: StudioPreferences) => Promise<void>;
}

const CloudSyncContext = createContext<CloudSyncContextValue | null>(null);

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned || `item_${Date.now().toString(36)}`;
}

/**
 * Compresses large data-URL images down to fit comfortably under Firestore's 1MB doc cap
 * while keeping full-resolution originals locally in browser state / memory.
 */
async function compressImageForCloud(imageUrl: string, maxDim = 760, maxChars = 220_000): Promise<string> {
  if (!imageUrl) return '';
  if (!imageUrl.startsWith('data:image/')) {
    return imageUrl.slice(0, 2000);
  }
  if (imageUrl.length <= maxChars) return imageUrl;

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
        const w = Math.max(64, Math.round((img.naturalWidth || 640) * scale));
        const h = Math.max(64, Math.round((img.naturalHeight || 640) * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve('');
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);

        let quality = 0.74;
        let out = canvas.toDataURL('image/jpeg', quality);
        while (out.length > maxChars && quality > 0.36) {
          quality -= 0.12;
          out = canvas.toDataURL('image/jpeg', quality);
        }
        resolve(out.length <= maxChars ? out : '');
      } catch {
        resolve('');
      }
    };
    img.onerror = () => resolve('');
    img.src = imageUrl;
  });
}

function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

export const CloudSyncProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [syncStatus, setSyncStatus] = useState<CloudSyncStatus>('signed-out');
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [lastError, setLastError] = useState<string | null>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthReady(true);
      if (u) {
        setSyncStatus('idle');
        setLastError(null);
      } else {
        setSyncStatus('signed-out');
      }
    });
    return () => unsub();
  }, []);

  const signInWithGoogle = useCallback(async () => {
    setLastError(null);
    try {
      await signInWithPopup(auth, googleProvider);
      setSyncStatus('idle');
    } catch (err) {
      setSyncStatus('error');
      setLastError(err instanceof Error ? err.message : 'Sign-in cancelled.');
      throw err;
    }
  }, []);

  const signOut = useCallback(async () => {
    await firebaseSignOut(auth);
    setUser(null);
    setSyncStatus('signed-out');
    setLastSyncedAt(null);
    setLastError(null);
  }, []);

  const syncPreferences = useCallback(
    async (prefs: StudioPreferences) => {
      if (!user) return;
      const path = `users/${user.uid}`;
      try {
        setSyncStatus('syncing');
        await setDoc(
          doc(db, 'users', user.uid),
          stripUndefinedDeep({
            ownerId: user.uid,
            displayName: (user.displayName || '').slice(0, 120),
            email: (user.email || '').slice(0, 200),
            preferences: prefs,
            updatedAt: serverTimestamp(),
          }),
          { merge: true }
        );
        setSyncStatus('synced');
        setLastSyncedAt(Date.now());
      } catch (err) {
        setSyncStatus('error');
        setLastError('Could not sync preferences.');
        handleFirestoreError(err, OperationType.WRITE, path);
      }
    },
    [user]
  );

  const syncProject = useCallback(
    async (project: DrawingProject) => {
      if (!user) return;
      const safeId = sanitizeId(project.id);
      const path = `users/${user.uid}/projects/${safeId}`;
      try {
        setSyncStatus('syncing');
        const cloudImage = await compressImageForCloud(project.imageUrl);
        // Strip heavy inline base64 scene images so document stays compact; reuse main cloud image if matching
        const compactScenes = Array.isArray(project.scenes)
          ? project.scenes.slice(0, 18).map((s) => ({
              id: sanitizeId(s.id),
              title: s.title.slice(0, 100),
              imageUrl: s.imageUrl === project.imageUrl ? '__PROJECT_IMAGE__' : s.imageUrl.startsWith('data:') ? '' : s.imageUrl.slice(0, 1000),
              durationSec: Math.max(2, Math.min(60, Number(s.durationSec) || 6)),
              style: s.style,
              captionText: (s.captionText || '').slice(0, 400),
              transition: s.transition,
              sourceProjectId: s.sourceProjectId,
              voiceoverAudioId: s.voiceoverAudioId,
              voiceoverDurationSec: s.voiceoverDurationSec,
              voiceoverName: s.voiceoverName,
              voiceoverVoice: s.voiceoverVoice,
            }))
          : undefined;

        const docRef = doc(db, 'users', user.uid, 'projects', safeId);
        const existingSnap = await getDoc(docRef);
        const mutableFields = stripUndefinedDeep({
          title: (project.title || 'Untitled Drawing').slice(0, 160),
          imageUrl: cloudImage,
          sourceWidth: Math.max(1, Math.min(16384, Number(project.sourceWidth) || 1080)),
          sourceHeight: Math.max(1, Math.min(16384, Number(project.sourceHeight) || 1920)),
          payloadJson: {
            settings: project.settings,
            playback: project.playback,
            layerVisibility: project.layerVisibility,
            script: project.script,
            engagement: project.engagement,
            bookmarks: (project.bookmarks || []).slice(0, 40),
            scenes: compactScenes,
            storyTemplateId: project.storyTemplateId,
            folderId: project.folderId,
          },
        });

        if (existingSnap.exists()) {
          await updateDoc(docRef, {
            ...mutableFields,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(docRef, {
            id: safeId,
            ownerId: user.uid,
            ...mutableFields,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        setSyncStatus('synced');
        setLastSyncedAt(Date.now());
      } catch (err) {
        setSyncStatus('error');
        setLastError('Cloud project sync failed.');
        handleFirestoreError(err, OperationType.WRITE, path);
      }
    },
    [user]
  );

  const removeCloudProject = useCallback(
    async (projectId: string) => {
      if (!user) return;
      const safeId = sanitizeId(projectId);
      const path = `users/${user.uid}/projects/${safeId}`;
      try {
        await deleteDoc(doc(db, 'users', user.uid, 'projects', safeId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [user]
  );

  const fetchCloudProjects = useCallback(async (): Promise<Partial<DrawingProject>[]> => {
    if (!user) return [];
    const path = `users/${user.uid}/projects`;
    try {
      const q = query(
        collection(db, 'users', user.uid, 'projects'),
        where('ownerId', '==', user.uid),
        limit(40)
      );
      const snap = await getDocs(q);
      const out: Partial<DrawingProject>[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data() as Record<string, unknown>;
        const payload = (d.payloadJson || {}) as Record<string, unknown>;
        const imgUrl = typeof d.imageUrl === 'string' ? d.imageUrl : '';
        const rawScenes = Array.isArray(payload.scenes) ? payload.scenes : undefined;
        const restoredScenes = rawScenes
          ? rawScenes
              .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
              .map((s) => ({
                ...(s as Record<string, unknown>),
                imageUrl:
                  s.imageUrl === '__PROJECT_IMAGE__' || !s.imageUrl
                    ? imgUrl
                    : String(s.imageUrl),
              }))
          : undefined;
        if (!imgUrl) return;
        out.push({
          id: String(d.id || docSnap.id),
          title: String(d.title || 'Cloud Drawing'),
          imageUrl: imgUrl,
          sourceWidth: Number(d.sourceWidth) || 1080,
          sourceHeight: Number(d.sourceHeight) || 1920,
          updatedAt: Date.now(),
          settings: payload.settings as DrawingProject['settings'],
          playback: payload.playback as DrawingProject['playback'],
          layerVisibility: payload.layerVisibility as DrawingProject['layerVisibility'],
          script: payload.script as DrawingProject['script'],
          engagement: payload.engagement as DrawingProject['engagement'],
          bookmarks: payload.bookmarks as DrawingProject['bookmarks'],
          scenes: restoredScenes as DrawingProject['scenes'],
          storyTemplateId: payload.storyTemplateId as string | undefined,
          folderId: payload.folderId as string | undefined,
        });
      });
      setSyncStatus('synced');
      setLastSyncedAt(Date.now());
      return out;
    } catch (err) {
      setSyncStatus('error');
      handleFirestoreError(err, OperationType.LIST, path);
    }
  }, [user]);

  const syncPreset = useCallback(
    async (preset: CustomStylePreset) => {
      if (!user) return;
      const safeId = sanitizeId(preset.id);
      const path = `users/${user.uid}/presets/${safeId}`;
      try {
        const presetRef = doc(db, 'users', user.uid, 'presets', safeId);
        const existingSnap = await getDoc(presetRef);
        const mutableFields = stripUndefinedDeep({
          name: (preset.name || 'Saved Template').slice(0, 120),
          category: (preset.category || 'General').slice(0, 64),
          autoSaved: Boolean(preset.autoSaved),
          presetData: preset,
        });
        if (existingSnap.exists()) {
          await updateDoc(presetRef, {
            ...mutableFields,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(presetRef, {
            id: safeId,
            ownerId: user.uid,
            ...mutableFields,
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, path);
      }
    },
    [user]
  );

  const removeCloudPreset = useCallback(
    async (presetId: string) => {
      if (!user) return;
      const safeId = sanitizeId(presetId);
      const path = `users/${user.uid}/presets/${safeId}`;
      try {
        await deleteDoc(doc(db, 'users', user.uid, 'presets', safeId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [user]
  );

  const fetchCloudPresets = useCallback(async (): Promise<CustomStylePreset[]> => {
    if (!user) return [];
    const path = `users/${user.uid}/presets`;
    try {
      const q = query(
        collection(db, 'users', user.uid, 'presets'),
        where('ownerId', '==', user.uid),
        limit(40)
      );
      const snap = await getDocs(q);
      const list: CustomStylePreset[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data() as Record<string, unknown>;
        if (d.presetData && typeof d.presetData === 'object') {
          list.push(d.presetData as CustomStylePreset);
        }
      });
      return list;
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, path);
    }
  }, [user]);

  return (
    <CloudSyncContext.Provider
      value={{
        user,
        authReady,
        syncStatus,
        lastSyncedAt,
        lastError,
        signInWithGoogle,
        signOut,
        syncProject,
        removeCloudProject,
        fetchCloudProjects,
        syncPreset,
        removeCloudPreset,
        fetchCloudPresets,
        syncPreferences,
      }}
    >
      {children}
    </CloudSyncContext.Provider>
  );
};

export function useCloudSync(): CloudSyncContextValue {
  const ctx = useContext(CloudSyncContext);
  if (!ctx) {
    throw new Error('useCloudSync must be used within a CloudSyncProvider.');
  }
  return ctx;
}
