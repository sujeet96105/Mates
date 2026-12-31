// Shared groups: a group stays in its owner's account (users/{owner}/sessions/{id}) and lists the
// people who joined in `members`. Access is enforced by firestore.rules; keep both in step.
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  arrayRemove, collection, deleteField, doc, getDocs, query, runTransaction, where, type Firestore,
} from 'firebase/firestore';

export interface Invite {
  /** `${groupId}_${email}`: the rules look an invite up by this id. */
  id: string;
  groupId: string;
  groupName: string;
  ownerUid: string;
  ownerName: string;
  /** Which friend in the group the invited person is. */
  friendName: string;
  email: string;
  createdAt: number;
}

/** People who joined a group, by user id. */
export type Members = Record<string, { name: string }>;

export const PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=com.billbuddy.app';

export const normalizeEmail = (email: string) => email.trim().toLowerCase();
export const isValidEmail = (email: string) => /^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/.test(email);
export const inviteId = (groupId: string, email: string) => `${groupId}_${email}`;

export const groupRef = (db: Firestore, ownerUid: string, groupId: string) =>
  doc(db, 'users', ownerUid, 'sessions', groupId);
const pointerRef = (db: Firestore, uid: string, groupId: string) => doc(db, 'users', uid, 'joined', groupId);

export function inviteMail(invite: Pick<Invite, 'email' | 'groupName' | 'friendName' | 'ownerName'>) {
  const subject = `Join "${invite.groupName}" on Bill Buddy`;
  const body = [
    `Hi ${invite.friendName},`,
    '',
    `I added you to "${invite.groupName}" on Bill Buddy, where we keep track of shared expenses.`,
    '',
    `1. Install the app: ${PLAY_STORE_URL}`,
    `2. Create an account or sign in with this email: ${invite.email}`,
    `3. Tap Join on the Home screen.`,
    '',
    invite.ownerName,
  ].join('\n');
  return {
    body,
    url: `mailto:${encodeURIComponent(invite.email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`,
  };
}

// These use transactions because a transaction fails at once when offline. A normal write would be
// shown as done and could still be refused by the server later.

export const sendInvite = (db: Firestore, invite: Omit<Invite, 'id'>) =>
  runTransaction(db, async tx => {
    tx.set(doc(db, 'invites', inviteId(invite.groupId, invite.email)), invite);
  });

export const deleteInvites = (db: Firestore, ids: string[]) =>
  runTransaction(db, async tx => {
    ids.forEach(id => tx.delete(doc(db, 'invites', id)));
  });

export const joinGroup = (db: Firestore, uid: string, invite: Invite) =>
  runTransaction(db, async tx => {
    tx.update(groupRef(db, invite.ownerUid, invite.groupId), { [`members.${uid}`]: { name: invite.friendName } });
    tx.set(pointerRef(db, uid, invite.groupId), {
      ownerUid: invite.ownerUid, groupName: invite.groupName, name: invite.friendName, joinedAt: Date.now(),
    });
    tx.delete(doc(db, 'invites', invite.id));
  });

export const leaveGroup = (db: Firestore, uid: string, ownerUid: string, groupId: string) =>
  runTransaction(db, async tx => {
    tx.update(groupRef(db, ownerUid, groupId), { [`members.${uid}`]: deleteField() });
    tx.delete(pointerRef(db, uid, groupId));
  });

/** Forgets a group that was deleted, or that this user was removed from. */
export const forgetGroup = (db: Firestore, uid: string, groupId: string) =>
  runTransaction(db, async tx => {
    tx.delete(pointerRef(db, uid, groupId));
  });

/** Owner only: removes the friend, their access (if they joined) and their pending invites. */
export async function removeFriend(db: Firestore, ownerUid: string, groupId: string, name: string, members: Members, keepName = false) {
  const pending = await findInviteIds(db, ownerUid, groupId, name);
  await runTransaction(db, async tx => {
    const changes: Record<string, any> = { updatedAt: new Date() };
    if (!keepName) changes.roommates = arrayRemove(name);
    Object.keys(members).filter(uid => members[uid]?.name === name)
      .forEach(uid => { changes[`members.${uid}`] = deleteField(); });
    tx.update(groupRef(db, ownerUid, groupId), changes);
    pending.forEach(id => tx.delete(doc(db, 'invites', id)));
  });
}

/** Ids of the invites sent for a group (optionally for one friend). */
export async function findInviteIds(db: Firestore, ownerUid: string, groupId: string, friendName?: string): Promise<string[]> {
  const snap = await getDocs(query(
    collection(db, 'invites'), where('ownerUid', '==', ownerUid), where('groupId', '==', groupId),
  ));
  return snap.docs.filter(d => !friendName || d.data().friendName === friendName).map(d => d.id);
}

// Who owns each joined group. The bubble can save an expense before the groups are loaded (or while
// the app is closed), so this is kept on the phone. Entries stay after leaving: an expense still
// waiting for that group is then refused by the server instead of landing in this user's own data.
const ownersKey = (uid: string) => `mates:user:${uid}:groupOwners`;

export async function loadGroupOwners(uid: string): Promise<Record<string, string>> {
  try {
    return JSON.parse((await AsyncStorage.getItem(ownersKey(uid))) ?? '{}') ?? {};
  } catch {
    return {};
  }
}

export async function rememberGroupOwners(uid: string, owners: Record<string, string>) {
  await AsyncStorage.setItem(ownersKey(uid), JSON.stringify({ ...(await loadGroupOwners(uid)), ...owners }));
}
