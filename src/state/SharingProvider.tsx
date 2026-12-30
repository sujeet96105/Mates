import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Linking, Share } from 'react-native';
import { collection, onSnapshot, query, where, type QuerySnapshot } from 'firebase/firestore';
import { db } from '../services/firebase';
import { useAuth } from './AuthProvider';
import { useAppState } from './AppStateProvider';
import { useAppMessage } from '../ui/AppMessage';
import { cleanInvite } from '../data/clean';
import {
  deleteInvites, forgetGroup, inviteId, inviteMail, isValidEmail, joinGroup, leaveGroup, normalizeEmail, sendInvite,
  type Invite,
} from '../data/sharing';

interface SharingValue {
  /** Invitations waiting for the signed-in user. */
  received: Invite[];
  /** Invitations sent for the open group that nobody has accepted yet (owner only). */
  sent: Invite[];
  /** Saves the invitation and opens the mail app. Returns an error message, or null when saved. */
  invite: (friendName: string, email: string) => Promise<string | null>;
  openMail: (invite: Pick<Invite, 'email' | 'groupName' | 'friendName' | 'ownerName'>) => void;
  cancelInvite: (invite: Invite) => Promise<string | null>;
  accept: (invite: Invite) => Promise<void>;
  decline: (invite: Invite) => Promise<void>;
  leave: (groupId: string) => Promise<void>;
}

const nothing = () => Promise.resolve();
const SharingContext = createContext<SharingValue>({
  received: [], sent: [], invite: () => Promise.resolve(null), openMail: () => {},
  cancelInvite: () => Promise.resolve(null), accept: nothing, decline: nothing, leave: nothing,
});

const toInvites = (snap: QuerySnapshot): Invite[] =>
  snap.docs.map(d => cleanInvite(d.id, d.data())).filter((i): i is Invite => i !== null).sort((a, b) => b.createdAt - a.createdAt);

const problem = (e: any) => {
  console.warn('[Sharing] failed:', e);
  return e?.code === 'permission-denied'
    ? 'This is not allowed right now. The invitation may have been cancelled.'
    : 'Check your internet connection and try again.';
};

/** Inviting people to a group by email, and joining or leaving groups. */
export const SharingProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const { sessions, activeSessionId, isGroupOwner, openGroup } = useAppState();
  const { showMessage, confirm } = useAppMessage();
  const [received, setReceived] = useState<Invite[]>([]);
  const [sent, setSent] = useState<Invite[]>([]);
  const uid = user?.uid;
  const myEmail = normalizeEmail(user?.email ?? '');
  const myName = user?.displayName || myEmail;
  const group = sessions.find(g => g.sessionId === activeSessionId);

  useEffect(() => {
    setReceived([]);
    if (!uid || !myEmail) return;
    return onSnapshot(query(collection(db!, 'invites'), where('email', '==', myEmail)),
      snap => setReceived(toInvites(snap)),
      err => console.warn('[Firestore] Invites listener error:', err));
  }, [uid, myEmail]);

  useEffect(() => {
    setSent([]);
    if (!uid || !activeSessionId || !isGroupOwner) return;
    return onSnapshot(query(collection(db!, 'invites'), where('ownerUid', '==', uid), where('groupId', '==', activeSessionId)),
      snap => setSent(toInvites(snap)),
      err => console.warn('[Firestore] Sent invites listener error:', err));
  }, [uid, activeSessionId, isGroupOwner]);

  const openMail = useCallback<SharingValue['openMail']>(data => {
    const { url, body } = inviteMail(data);
    // No mail app: let the user send the same text with any other app.
    Linking.openURL(url).catch(() => Share.share({ message: body })).catch(() => {});
  }, []);

  const invite = useCallback(async (friendName: string, rawEmail: string) => {
    const email = normalizeEmail(rawEmail);
    if (!isValidEmail(email)) return 'Enter a valid email address.';
    if (email === myEmail) return 'This is your own email. Enter your friend\'s email.';
    if (!uid || !group || !isGroupOwner) return 'Your group is still loading. Try again in a moment.';
    const other = sent.find(i => i.email === email && i.friendName !== friendName);
    if (other) return `This email is already invited as ${other.friendName}.`;
    const data = { groupId: group.sessionId, groupName: group.sessionName, ownerUid: uid, ownerName: myName, friendName, email, createdAt: Date.now() };
    try {
      await sendInvite(db!, data);
      // One invitation per friend: a corrected address replaces the old one.
      const old = sent.filter(i => i.friendName === friendName && i.id !== inviteId(group.sessionId, email));
      if (old.length) await deleteInvites(db!, old.map(i => i.id));
    } catch (e) {
      return problem(e);
    }
    openMail(data);
    return null;
  }, [group, isGroupOwner, myEmail, myName, openMail, sent, uid]);

  const cancelInvite = useCallback(async (item: Invite) => {
    try {
      await deleteInvites(db!, [item.id]);
      return null;
    } catch (e) {
      return problem(e);
    }
  }, []);

  const accept = useCallback(async (item: Invite) => {
    if (!uid) return;
    try {
      await joinGroup(db!, uid, item);
      openGroup(item.groupId);
      showMessage({ title: `You joined ${item.groupName}`, message: 'You can now see and add expenses in this group.', variant: 'success' });
    } catch (e) {
      showMessage({ title: 'Could not join', message: problem(e), variant: 'error' });
    }
  }, [openGroup, showMessage, uid]);

  const decline = useCallback(async (item: Invite) => {
    if (!(await confirm({ title: 'Decline invitation?', message: `You will not join ${item.groupName}.`, confirmLabel: 'Decline', destructive: true }))) return;
    const error = await cancelInvite(item);
    if (error) showMessage({ title: 'Not declined', message: error, variant: 'error' });
  }, [cancelInvite, confirm, showMessage]);

  const leave = useCallback(async (groupId: string) => {
    const target = sessions.find(g => g.sessionId === groupId);
    if (!uid || !target) return;
    if (!(await confirm({
      title: `Leave ${target.sessionName}?`,
      message: 'You will no longer see this group. Its expenses stay for the others. To come back, you need a new invitation.',
      confirmLabel: 'Leave', destructive: true,
    }))) return;
    try {
      await leaveGroup(db!, uid, target.userId, groupId);
    } catch (e: any) {
      // Already removed, or the group was deleted: only this user's own link to it is left.
      if (e?.code === 'permission-denied' || e?.code === 'not-found') {
        return forgetGroup(db!, uid, groupId).catch(problem) as Promise<void>;
      }
      showMessage({ title: 'Could not leave', message: problem(e), variant: 'error' });
    }
  }, [confirm, sessions, showMessage, uid]);

  const value = useMemo<SharingValue>(() => ({ received, sent, invite, openMail, cancelInvite, accept, decline, leave }),
    [received, sent, invite, openMail, cancelInvite, accept, decline, leave]);
  return <SharingContext.Provider value={value}>{children}</SharingContext.Provider>;
};

export const useSharing = () => useContext(SharingContext);
