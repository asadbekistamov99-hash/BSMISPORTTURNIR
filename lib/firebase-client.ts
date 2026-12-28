'use client';

import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);

export const firestoreDb = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

let connectionTested = false;

export async function testConnection(): Promise<void> {
  if (connectionTested || typeof window === 'undefined') return;
  connectionTested = true;
  try {
    await getDocFromServer(doc(firestoreDb, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

export type NotificationPreferences = {
  r24h: boolean;
  r12h: boolean;
  r1h: boolean;
  r5m: boolean;
  browserPush: boolean;
};

export const DEFAULT_NOTIFICATION_PREFS: NotificationPreferences = {
  r24h: true,
  r12h: true,
  r1h: true,
  r5m: true,
  browserPush: false,
};

export type FirestoreUserProfile = {
  uid: string;
  email: string;
  displayName: string;
  firstName: string;
  lastName: string;
  faculty?: string;
  course?: number | null;
  photoURL?: string;
  phone?: string;
  telegram?: string;
  primarySport?: string;
  playerRole?: string;
  jerseyNumber?: number | null;
  bio?: string;
  achievements?: string[];
  isPublicProfile?: boolean;
  athleteCode?: string;
  notificationPrefs?: NotificationPreferences;
};

export type PublicAthleteProfile = {
  uid: string;
  athleteCode: string;
  displayName: string;
  faculty: string;
  course: number | null;
  primarySport: string;
  playerRole: string;
  jerseyNumber: number | null;
  bio: string;
  achievements: string[];
  photoURL: string;
  isPublic: boolean;
};

export type FirestoreTeam = {
  id: string;
  name: string;
  sportSlug: string;
  faculty: string;
  description: string;
  captainUid: string;
  captainName: string;
  maxMembers: number;
  memberUids: string[];
  memberNames: string[];
  pendingEmails: string[];
};

export type FirestoreTeamInvite = {
  id: string;
  teamId: string;
  teamName: string;
  sportSlug: string;
  fromUid: string;
  fromName: string;
  toEmail: string;
  toName: string;
  toUid: string;
  status: 'PENDING' | 'ACCEPTED' | 'DECLINED';
};

export function buildAthleteCode(uid: string): string {
  const clean = uid.replace(/[^a-zA-Z0-9]/g, '').slice(0, 6).toUpperCase();
  return `BSMI-${clean || 'ATHLET'}`.slice(0, 32);
}

export function splitDisplayName(
  displayName: string | null | undefined,
  email?: string | null,
): {
  firstName: string;
  lastName: string;
} {
  const cleaned = (displayName || '').trim();
  if (cleaned) {
    const parts = cleaned.split(/\s+/);
    const firstName = parts[0].slice(0, 60);
    const lastName = (parts.slice(1).join(' ') || 'BSMI').slice(0, 60);
    return { firstName, lastName };
  }
  const emailPrefix = (email || 'Sportchi').split('@')[0] || 'Sportchi';
  return {
    firstName: emailPrefix.slice(0, 60),
    lastName: 'BSMI',
  };
}

export async function signInWithGoogle(): Promise<User> {
  const credential = await signInWithPopup(auth, googleProvider);
  return credential.user;
}

export async function logOutFirebase(): Promise<void> {
  await signOut(auth);
}

function normalizeNotifPrefs(raw: unknown): NotificationPreferences {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_NOTIFICATION_PREFS };
  const obj = raw as Record<string, unknown>;
  return {
    r24h: typeof obj.r24h === 'boolean' ? obj.r24h : true,
    r12h: typeof obj.r12h === 'boolean' ? obj.r12h : true,
    r1h: typeof obj.r1h === 'boolean' ? obj.r1h : true,
    r5m: typeof obj.r5m === 'boolean' ? obj.r5m : true,
    browserPush: typeof obj.browserPush === 'boolean' ? obj.browserPush : false,
  };
}

function sanitizeAchievements(list: unknown): string[] {
  if (!Array.isArray(list)) return [];
  return list
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim().slice(0, 100))
    .filter(Boolean)
    .slice(0, 8);
}

export async function getUserProfileDoc(uid: string): Promise<FirestoreUserProfile | null> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(firestoreDb, 'users', uid));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      uid: String(data.uid || uid),
      email: String(data.email || ''),
      displayName: String(data.displayName || ''),
      firstName: String(data.firstName || ''),
      lastName: String(data.lastName || ''),
      faculty: typeof data.faculty === 'string' ? data.faculty : '',
      course: typeof data.course === 'number' ? data.course : null,
      photoURL: typeof data.photoURL === 'string' ? data.photoURL : '',
      phone: typeof data.phone === 'string' ? data.phone : '',
      telegram: typeof data.telegram === 'string' ? data.telegram : '',
      primarySport: typeof data.primarySport === 'string' ? data.primarySport : '',
      playerRole: typeof data.playerRole === 'string' ? data.playerRole : '',
      jerseyNumber: typeof data.jerseyNumber === 'number' ? data.jerseyNumber : null,
      bio: typeof data.bio === 'string' ? data.bio : '',
      achievements: sanitizeAchievements(data.achievements),
      isPublicProfile: typeof data.isPublicProfile === 'boolean' ? data.isPublicProfile : false,
      athleteCode: typeof data.athleteCode === 'string' && data.athleteCode ? data.athleteCode : buildAthleteCode(uid),
      notificationPrefs: normalizeNotifPrefs(data.notificationPrefs),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export type ProfileUpdateOverrides = {
  firstName?: string;
  lastName?: string;
  faculty?: string;
  course?: number | null;
  phone?: string;
  telegram?: string;
  primarySport?: string;
  playerRole?: string;
  jerseyNumber?: number | null;
  bio?: string;
  achievements?: string[];
  isPublicProfile?: boolean;
  notificationPrefs?: NotificationPreferences;
};

async function syncPublicProfileDoc(profile: FirestoreUserProfile): Promise<void> {
  const publicPath = `publicProfiles/${profile.uid}`;
  const publicRef = doc(firestoreDb, 'publicProfiles', profile.uid);

  if (!profile.isPublicProfile) {
    try {
      const snap = await getDoc(publicRef);
      if (snap.exists()) {
        await deleteDoc(publicRef);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, publicPath);
    }
    return;
  }

  let publicExists = false;
  try {
    const snap = await getDoc(publicRef);
    publicExists = snap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, publicPath);
  }

  const basePublic: Record<string, unknown> = {
    uid: profile.uid,
    athleteCode: (profile.athleteCode || buildAthleteCode(profile.uid)).slice(0, 32),
    displayName: profile.displayName.slice(0, 120),
    faculty: (profile.faculty || '').slice(0, 120),
    course: profile.course ?? null,
    primarySport: (profile.primarySport || '').slice(0, 40),
    playerRole: (profile.playerRole || '').slice(0, 60),
    jerseyNumber: profile.jerseyNumber ?? null,
    bio: (profile.bio || '').slice(0, 400),
    achievements: sanitizeAchievements(profile.achievements),
    photoURL: (profile.photoURL || '').slice(0, 500),
    isPublic: true,
    updatedAt: serverTimestamp(),
  };

  if (!publicExists) {
    try {
      await setDoc(publicRef, { ...basePublic, createdAt: serverTimestamp() });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, publicPath);
    }
  } else {
    const updatePayload = { ...basePublic };
    delete updatePayload.uid;
    try {
      await updateDoc(publicRef, updatePayload);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, publicPath);
    }
  }
}

export async function upsertUserProfileDoc(
  user: User,
  overrides?: ProfileUpdateOverrides,
): Promise<FirestoreUserProfile> {
  const path = `users/${user.uid}`;
  const ref = doc(firestoreDb, 'users', user.uid);
  const parsed = splitDisplayName(user.displayName, user.email);

  let existingSnapData: Record<string, any> | null = null;
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      existingSnapData = snap.data();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  const firstName =
    (overrides?.firstName ?? existingSnapData?.firstName ?? parsed.firstName).trim().slice(0, 60) || 'Sportchi';
  const lastName =
    (overrides?.lastName ?? existingSnapData?.lastName ?? parsed.lastName).trim().slice(0, 60) || 'BSMI';
  const displayName = `${firstName} ${lastName}`.trim().slice(0, 120);
  const email = (user.email || '').trim().slice(0, 160);
  const faculty =
    overrides?.faculty !== undefined
      ? overrides.faculty.trim().slice(0, 120)
      : typeof existingSnapData?.faculty === 'string'
        ? existingSnapData.faculty
        : '';

  let course: number | null =
    typeof existingSnapData?.course === 'number' ? existingSnapData.course : null;
  if (overrides?.course !== undefined) {
    course =
      typeof overrides.course === 'number' &&
      Number.isInteger(overrides.course) &&
      overrides.course >= 1 &&
      overrides.course <= 7
        ? overrides.course
        : null;
  }

  const photoURL = (user.photoURL || existingSnapData?.photoURL || '').slice(0, 500);
  const phone =
    overrides?.phone !== undefined
      ? overrides.phone.trim().slice(0, 32)
      : typeof existingSnapData?.phone === 'string'
        ? existingSnapData.phone
        : '';
  const telegram =
    overrides?.telegram !== undefined
      ? overrides.telegram.trim().slice(0, 64)
      : typeof existingSnapData?.telegram === 'string'
        ? existingSnapData.telegram
        : '';
  const primarySport =
    overrides?.primarySport !== undefined
      ? overrides.primarySport.trim().slice(0, 40)
      : typeof existingSnapData?.primarySport === 'string'
        ? existingSnapData.primarySport
        : '';
  const playerRole =
    overrides?.playerRole !== undefined
      ? overrides.playerRole.trim().slice(0, 60)
      : typeof existingSnapData?.playerRole === 'string'
        ? existingSnapData.playerRole
        : '';

  let jerseyNumber: number | null =
    typeof existingSnapData?.jerseyNumber === 'number' ? existingSnapData.jerseyNumber : null;
  if (overrides?.jerseyNumber !== undefined) {
    jerseyNumber =
      typeof overrides.jerseyNumber === 'number' &&
      Number.isInteger(overrides.jerseyNumber) &&
      overrides.jerseyNumber >= 1 &&
      overrides.jerseyNumber <= 99
        ? overrides.jerseyNumber
        : null;
  }

  const bio =
    overrides?.bio !== undefined
      ? overrides.bio.trim().slice(0, 400)
      : typeof existingSnapData?.bio === 'string'
        ? existingSnapData.bio
        : '';
  const achievements =
    overrides?.achievements !== undefined
      ? sanitizeAchievements(overrides.achievements)
      : sanitizeAchievements(existingSnapData?.achievements);
  const isPublicProfile =
    overrides?.isPublicProfile !== undefined
      ? Boolean(overrides.isPublicProfile)
      : typeof existingSnapData?.isPublicProfile === 'boolean'
        ? existingSnapData.isPublicProfile
        : false;
  const athleteCode =
    typeof existingSnapData?.athleteCode === 'string' && existingSnapData.athleteCode
      ? existingSnapData.athleteCode.slice(0, 32)
      : buildAthleteCode(user.uid);
  const notificationPrefs =
    overrides?.notificationPrefs !== undefined
      ? normalizeNotifPrefs(overrides.notificationPrefs)
      : normalizeNotifPrefs(existingSnapData?.notificationPrefs);

  if (!existingSnapData) {
    const createPayload: Record<string, unknown> = {
      uid: user.uid,
      email,
      displayName,
      firstName,
      lastName,
      faculty,
      course,
      phone,
      telegram,
      primarySport,
      playerRole,
      jerseyNumber,
      bio,
      achievements,
      isPublicProfile,
      athleteCode,
      notificationPrefs,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (photoURL) createPayload.photoURL = photoURL;

    try {
      await setDoc(ref, createPayload);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  } else {
    const updatePayload: Record<string, unknown> = {
      displayName,
      firstName,
      lastName,
      faculty,
      course,
      phone,
      telegram,
      primarySport,
      playerRole,
      jerseyNumber,
      bio,
      achievements,
      isPublicProfile,
      athleteCode,
      notificationPrefs,
      updatedAt: serverTimestamp(),
    };
    if (photoURL) updatePayload.photoURL = photoURL;

    try {
      await updateDoc(ref, updatePayload);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  const result: FirestoreUserProfile = {
    uid: user.uid,
    email,
    displayName,
    firstName,
    lastName,
    faculty,
    course,
    photoURL,
    phone,
    telegram,
    primarySport,
    playerRole,
    jerseyNumber,
    bio,
    achievements,
    isPublicProfile,
    athleteCode,
    notificationPrefs,
  };

  if (overrides?.isPublicProfile !== undefined || isPublicProfile) {
    await syncPublicProfileDoc(result).catch(() => {});
  }

  return result;
}

export async function getPublicProfileByUid(uid: string): Promise<PublicAthleteProfile | null> {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(uid)) return null;
  const path = `publicProfiles/${uid}`;
  try {
    const snap = await getDoc(doc(firestoreDb, 'publicProfiles', uid));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      uid: String(d.uid || uid),
      athleteCode: String(d.athleteCode || buildAthleteCode(uid)),
      displayName: String(d.displayName || ''),
      faculty: typeof d.faculty === 'string' ? d.faculty : '',
      course: typeof d.course === 'number' ? d.course : null,
      primarySport: typeof d.primarySport === 'string' ? d.primarySport : '',
      playerRole: typeof d.playerRole === 'string' ? d.playerRole : '',
      jerseyNumber: typeof d.jerseyNumber === 'number' ? d.jerseyNumber : null,
      bio: typeof d.bio === 'string' ? d.bio : '',
      achievements: sanitizeAchievements(d.achievements),
      photoURL: typeof d.photoURL === 'string' ? d.photoURL : '',
      isPublic: Boolean(d.isPublic),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function listPublicProfiles(maxResults = 36): Promise<PublicAthleteProfile[]> {
  const path = 'publicProfiles';
  try {
    const q = query(
      collection(firestoreDb, path),
      where('isPublic', '==', true),
      limit(Math.min(50, Math.max(1, maxResults))),
    );
    const snap = await getDocs(q);
    return snap.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        uid: String(d.uid || docSnap.id),
        athleteCode: String(d.athleteCode || buildAthleteCode(docSnap.id)),
        displayName: String(d.displayName || ''),
        faculty: typeof d.faculty === 'string' ? d.faculty : '',
        course: typeof d.course === 'number' ? d.course : null,
        primarySport: typeof d.primarySport === 'string' ? d.primarySport : '',
        playerRole: typeof d.playerRole === 'string' ? d.playerRole : '',
        jerseyNumber: typeof d.jerseyNumber === 'number' ? d.jerseyNumber : null,
        bio: typeof d.bio === 'string' ? d.bio : '',
        achievements: sanitizeAchievements(d.achievements),
        photoURL: typeof d.photoURL === 'string' ? d.photoURL : '',
        isPublic: Boolean(d.isPublic),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function listUserTeams(uid: string): Promise<FirestoreTeam[]> {
  const path = 'teams';
  try {
    const q = query(collection(firestoreDb, path), where('memberUids', 'array-contains', uid), limit(25));
    const snap = await getDocs(q);
    return snap.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        id: String(d.id || docSnap.id),
        name: String(d.name || ''),
        sportSlug: String(d.sportSlug || ''),
        faculty: typeof d.faculty === 'string' ? d.faculty : '',
        description: typeof d.description === 'string' ? d.description : '',
        captainUid: String(d.captainUid || ''),
        captainName: String(d.captainName || ''),
        maxMembers: typeof d.maxMembers === 'number' ? d.maxMembers : 11,
        memberUids: Array.isArray(d.memberUids) ? d.memberUids.map(String) : [],
        memberNames: Array.isArray(d.memberNames) ? d.memberNames.map(String) : [],
        pendingEmails: Array.isArray(d.pendingEmails) ? d.pendingEmails.map(String) : [],
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createTeamDoc(input: {
  name: string;
  sportSlug: string;
  faculty?: string;
  description?: string;
  maxMembers: number;
  captainUid: string;
  captainName: string;
}): Promise<FirestoreTeam> {
  const id = `team_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
  const path = `teams/${id}`;
  const cleanMax = Math.min(20, Math.max(2, Math.round(input.maxMembers)));
  const cleanName = input.name.trim().slice(0, 80);
  const cleanSport = input.sportSlug.trim().slice(0, 40);
  const cleanFaculty = (input.faculty || '').trim().slice(0, 120);
  const cleanDesc = (input.description || '').trim().slice(0, 240);
  const cleanCaptainName = input.captainName.trim().slice(0, 120) || 'Sardor';

  const payload = {
    id,
    name: cleanName,
    sportSlug: cleanSport,
    faculty: cleanFaculty,
    description: cleanDesc,
    captainUid: input.captainUid,
    captainName: cleanCaptainName,
    maxMembers: cleanMax,
    memberUids: [input.captainUid],
    memberNames: [cleanCaptainName],
    pendingEmails: [] as string[],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(firestoreDb, 'teams', id), payload);
    return {
      id,
      name: cleanName,
      sportSlug: cleanSport,
      faculty: cleanFaculty,
      description: cleanDesc,
      captainUid: input.captainUid,
      captainName: cleanCaptainName,
      maxMembers: cleanMax,
      memberUids: [input.captainUid],
      memberNames: [cleanCaptainName],
      pendingEmails: [],
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function listUserTeamInvites(uid: string, email: string): Promise<{
  incoming: FirestoreTeamInvite[];
  outgoing: FirestoreTeamInvite[];
}> {
  const path = 'teamInvites';
  const cleanEmail = email.trim().toLowerCase();
  try {
    const [inSnap, outSnap] = await Promise.all([
      cleanEmail
        ? getDocs(query(collection(firestoreDb, path), where('toEmail', '==', cleanEmail), limit(25)))
        : Promise.resolve({ docs: [] }),
      getDocs(query(collection(firestoreDb, path), where('fromUid', '==', uid), limit(25))),
    ]);

    const mapDoc = (docSnap: any): FirestoreTeamInvite => {
      const d = docSnap.data();
      return {
        id: String(d.id || docSnap.id),
        teamId: String(d.teamId || ''),
        teamName: String(d.teamName || ''),
        sportSlug: String(d.sportSlug || ''),
        fromUid: String(d.fromUid || ''),
        fromName: String(d.fromName || ''),
        toEmail: String(d.toEmail || ''),
        toName: typeof d.toName === 'string' ? d.toName : '',
        toUid: typeof d.toUid === 'string' ? d.toUid : '',
        status: d.status === 'ACCEPTED' || d.status === 'DECLINED' ? d.status : 'PENDING',
      };
    };

    return {
      incoming: inSnap.docs.map(mapDoc),
      outgoing: outSnap.docs.map(mapDoc),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function sendTeamInviteDoc(input: {
  team: FirestoreTeam;
  fromUid: string;
  fromName: string;
  toEmail: string;
  toName?: string;
}): Promise<FirestoreTeamInvite> {
  const inviteId = `inv_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
  const cleanEmail = input.toEmail.trim().toLowerCase().slice(0, 160);
  const cleanToName = (input.toName || '').trim().slice(0, 120);
  const nextPending = Array.from(new Set([...input.team.pendingEmails, cleanEmail])).slice(0, 20);

  const path = `teamInvites/${inviteId}`;
  const batch = writeBatch(firestoreDb);

  batch.update(doc(firestoreDb, 'teams', input.team.id), {
    pendingEmails: nextPending,
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(firestoreDb, 'teamInvites', inviteId), {
    id: inviteId,
    teamId: input.team.id,
    teamName: input.team.name.slice(0, 80),
    sportSlug: input.team.sportSlug.slice(0, 40),
    fromUid: input.fromUid,
    fromName: input.fromName.trim().slice(0, 120) || 'Sardor',
    toEmail: cleanEmail,
    toName: cleanToName,
    toUid: '',
    status: 'PENDING',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return {
      id: inviteId,
      teamId: input.team.id,
      teamName: input.team.name,
      sportSlug: input.team.sportSlug,
      fromUid: input.fromUid,
      fromName: input.fromName,
      toEmail: cleanEmail,
      toName: cleanToName,
      toUid: '',
      status: 'PENDING',
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function respondToTeamInviteDoc(input: {
  invite: FirestoreTeamInvite;
  userUid: string;
  userEmail: string;
  userDisplayName: string;
  accept: boolean;
}): Promise<void> {
  const invitePath = `teamInvites/${input.invite.id}`;
  const inviteRef = doc(firestoreDb, 'teamInvites', input.invite.id);

  if (!input.accept) {
    try {
      await updateDoc(inviteRef, {
        status: 'DECLINED',
        toUid: input.userUid,
        updatedAt: serverTimestamp(),
      });
      return;
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, invitePath);
    }
  }

  const teamRef = doc(firestoreDb, 'teams', input.invite.teamId);
  const cleanEmail = input.userEmail.trim().toLowerCase();

  try {
    const teamSnap = await getDoc(teamRef);
    const batch = writeBatch(firestoreDb);

    batch.update(inviteRef, {
      status: 'ACCEPTED',
      toUid: input.userUid,
      updatedAt: serverTimestamp(),
    });

    if (teamSnap.exists()) {
      const td = teamSnap.data();
      const memberUids = Array.isArray(td.memberUids) ? td.memberUids.map(String) : [];
      const memberNames = Array.isArray(td.memberNames) ? td.memberNames.map(String) : [];
      const pendingEmails = Array.isArray(td.pendingEmails) ? td.pendingEmails.map(String) : [];
      const maxMembers = typeof td.maxMembers === 'number' ? td.maxMembers : 20;

      if (!memberUids.includes(input.userUid)) {
        // Keep the invite pending; accepting it without joining would use it up.
        if (memberUids.length >= maxMembers) throw new Error('Team is full');
        batch.update(teamRef, {
          memberUids: [...memberUids, input.userUid],
          memberNames: [...memberNames, input.userDisplayName.trim().slice(0, 120) || 'Sportchi'],
          pendingEmails: pendingEmails.filter((e) => e.toLowerCase() !== cleanEmail),
          updatedAt: serverTimestamp(),
        });
      }
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, invitePath);
  }
}

export async function leaveTeamDoc(team: FirestoreTeam, userUid: string): Promise<void> {
  const path = `teams/${team.id}`;
  const idx = team.memberUids.indexOf(userUid);
  if (idx === -1 || team.captainUid === userUid) return;

  const nextUids = team.memberUids.filter((_, i) => i !== idx);
  const nextNames = team.memberNames.filter((_, i) => i !== idx);
  try {
    await updateDoc(doc(firestoreDb, 'teams', team.id), {
      memberUids: nextUids,
      memberNames: nextNames,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteTeamDoc(teamId: string): Promise<void> {
  const path = `teams/${teamId}`;
  try {
    await deleteDoc(doc(firestoreDb, 'teams', teamId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
