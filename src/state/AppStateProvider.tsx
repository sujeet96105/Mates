import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useAuth } from './AuthProvider';
import { db } from '../services/firebase';  // Import Firestore
import {
  arrayUnion,
  collection,
  doc,
  setDoc,
  getDocsFromServer,
  query,
  where,
  onSnapshot,
  writeBatch,
  DocumentData,
  FirestoreError,
  QuerySnapshot,
} from 'firebase/firestore';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAppMessage } from '../ui/AppMessage';
import { DEFAULT_CATEGORIES, POOL_NAME, SOLO_ID, SOLO_NAME } from '../domain/types';
import type { Expense, ExpenseSession, SettlementItem, SummaryData } from '../domain/types';
import { readPayments } from '../data/payments';
import type { Payment } from '../domain/types';
import { computeBalances, directSettlements } from '../domain/balances';
import { useMonthSpent } from './useMonthSpent';
import { cleanExpense, cleanMembers, cleanNames } from '../data/clean';
import { findInviteIds, forgetGroup, groupRef, rememberGroupOwners, removeFriend, type Members } from '../data/sharing';
import { enqueueExpense } from '../data/outbox';
import { useOutbox } from './useOutbox';
import { buildExpense, changeExpense, type NewExpenseInput } from '../data/expenseRepository';

export type AddExpenseResult = { ok: true; pendingSync: boolean } | { ok: false; error: string };

// Context value type
interface AppStateContextType {
  activeTab: string;
  setActiveTab: React.Dispatch<React.SetStateAction<string>>;
  handleTabChange: (tab: string) => void;
  expenses: Expense[];
  expensesSynced: boolean;
  outbox: ReturnType<typeof useOutbox>;
  setExpenses: React.Dispatch<React.SetStateAction<Expense[]>>;
  friends: string[];
  setFriends: React.Dispatch<React.SetStateAction<string[]>>;
  /** Adds a friend to the active group. Returns an error message, or null when added. */
  addFriend: (name: string) => string | null;
  handleRemoveFriend: (mate: string) => void;

  summaryData: SummaryData;
  settlements: SettlementItem[];
  paymentHistory: Payment[];
  categories: string[];
  setCategories: React.Dispatch<React.SetStateAction<string[]>>;
  isLoading: boolean;
  /** Adds a category for this user. Returns its (trimmed) name, or null when the name is empty. */
  addCategory: (name: string) => string | null;
  /** Validates and saves an expense in the active group. */
  addExpense: (input: NewExpenseInput, editing?: Expense) => Promise<AddExpenseResult>;
  handleRemoveExpense: (id?: string) => void;
  // Sessions
  sessions: ExpenseSession[];
  activeSessionId: string | null;
  setActiveSessionId: React.Dispatch<React.SetStateAction<string | null>>;
  /** Owner of the open group; null until it is loaded. */
  activeOwnerId: string | null;
  isGroupOwner: boolean;
  /** "Just me" mode: the private space for own expenses is open, nothing is split. */
  solo: boolean;
  /** Switches between the private space and the group that was open last. */
  setSolo: (on: boolean) => void;
  /** The open group, or in "Just me" mode the one `setSolo(false)` goes back to. */
  groupName: string;
  /** Spent this month in both places; null until known. */
  monthTotals: { solo: number | null; group: number | null };
  /** People who joined the open group through an invite. */
  members: Members;
  /** Opens a group that was just created or joined, even before it appears in `sessions`. */
  openGroup: (sessionId: string) => void;
  insertSession: (sessionName: string, sessionType: string) => Promise<string | null>;
  getAllSessions: () => ExpenseSession[];
  getExpensesBySession: (sessionId: string) => Expense[];
  deleteSession: (sessionId: string) => Promise<boolean>;
}

interface GroupList { list: ExpenseSession[]; synced: boolean }
const NO_GROUPS: GroupList = { list: [], synced: false };

const AppStateContext = createContext<AppStateContextType | undefined>(undefined);

export const AppStateProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // Get the current user from AuthProvider
  const { user } = useAuth();
  const { confirm, showMessage } = useAppMessage();
  
  // All state and handlers from App.tsx go here
  const [activeTab, setActiveTab] = useState('home');
  const handleTabChange = useCallback((tab: string) => setActiveTab(tab), []);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [expensesSynced, setExpensesSynced] = useState(false);
  const [friends, setFriends] = useState<string[]>([]);
  const [categories, setCategories] = useState<string[]>(DEFAULT_CATEGORIES);
  // The user whose groups have arrived (or failed to). Compared with the signed-in user, so the
  // screens are never shown empty for a moment right after sign-in.
  const [loadedUser, setLoadedUser] = useState<string | null>(null);
  // Sessions state
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);

  const uid = user?.uid;
  // Own groups and groups joined through an invite. `synced` means the server answered (not only
  // the offline cache), so a missing group is really gone.
  const [own, setOwn] = useState<GroupList>(NO_GROUPS);
  const [joined, setJoined] = useState<GroupList>(NO_GROUPS);
  const [paymentHistory, setPaymentHistory] = useState<Payment[]>([]);
  const [members, setMembers] = useState<Members>({});
  // Which group's friends and expenses have arrived. Compared with the open group, so there is no
  // moment where a new group is shown empty before its data.
  const [loadedGroup, setLoadedGroup] = useState<string | null>(null);
  const sessions = useMemo(() => [...own.list, ...joined.list], [own.list, joined.list]);
  const activeSession = sessions.find(x => x.sessionId === activeSessionId);
  const activeOwnerId = activeSession?.userId ?? null;
  const isGroupOwner = !!uid && activeOwnerId === uid;
  const solo = activeSessionId === SOLO_ID;
  const lastGroup = useRef<string | null>(null); // where leaving "Just me" goes back to
  const shared = sessions.filter(x => x.sessionId !== SOLO_ID);
  const group = solo ? shared.find(x => x.sessionId === lastGroup.current) ?? shared[0] : activeSession;
  const groupName = group?.sessionName ?? 'With friends';
  const ready = !!uid && loadedUser === uid && loadedGroup === activeSessionId;
  const outbox = useOutbox(uid, activeOwnerId, activeSessionId, ready && expensesSynced, expenses);
  const soloSpent = useMonthSpent(uid, SOLO_ID, ready && solo ? expenses : null);
  const groupSpent = useMonthSpent(group?.userId, group?.sessionId, ready && !solo ? expenses : null);
  const monthTotals = useMemo(() => ({ solo: soloSpent, group: groupSpent }), [soloSpent, groupSpent]);

  // Groups just created or joined here that the listeners may not have delivered yet.
  const expectedGroups = useRef(new Set<string>());
  const creatingSessionRef = useRef(false);

  const openGroup = useCallback((id: string) => {
    expectedGroups.current.add(id);
    setActiveSessionId(id);
  }, []);

  const insertSessionInternal = useCallback(async (sessionName: string, sessionType: string, ownerUid: string): Promise<string | null> => {
    try {
      const sessionsCol = collection(db!, 'users', ownerUid, 'sessions');
      const newDocRef = doc(sessionsCol);
      const payload: ExpenseSession = {
        sessionId: newDocRef.id,
        sessionName,
        sessionType,
        createdDate: Date.now(),
        userId: ownerUid,
      };
      await setDoc(newDocRef, payload);
      return newDocRef.id;
    } catch (e) {
      console.error('Failed creating session', e);
      return null;
    }
  }, []);

  // Persist active session when it changes
  useEffect(() => {
    if (uid && activeSessionId) {
      AsyncStorage.setItem(`mates:user:${uid}:activeSessionId`, activeSessionId).catch(() => {});
      if (activeSessionId !== SOLO_ID) {
        lastGroup.current = activeSessionId;
        AsyncStorage.setItem(`mates:user:${uid}:lastGroupId`, activeSessionId).catch(() => {});
      }
    }
  }, [activeSessionId, uid]);

  // ── The user's own document and list of groups ──
  useEffect(() => {
    if (!uid) return;
    let isMounted = true;
    const unsubscribers: (() => void)[] = [];
    const cacheKey = `mates:user:${uid}:profile`;

    const loadData = async () => {
      try {
        try {
          const cached = JSON.parse((await AsyncStorage.getItem(cacheKey)) ?? 'null');
          if (isMounted && Array.isArray(cached?.categories)) setCategories(cached.categories);
          const savedActive = await AsyncStorage.getItem(`mates:user:${uid}:activeSessionId`);
          const savedGroup = await AsyncStorage.getItem(`mates:user:${uid}:lastGroupId`);
          if (isMounted) {
            lastGroup.current = savedGroup;
            if (savedActive) setActiveSessionId(savedActive);
          }
        } catch (e) {
          console.warn('[Cache] Failed to load from AsyncStorage', e);
        }
        if (!isMounted) return;

        const userDocRef = doc(db!, 'users', uid);
        unsubscribers.push(onSnapshot(userDocRef, snap => {
          if (!snap.exists() && !snap.metadata.fromCache) {
            setDoc(userDocRef, { roommates: [], categories: DEFAULT_CATEGORIES, createdAt: new Date() })
              .catch(e => console.warn('[Firestore] Could not create user doc:', e));
          }
          const next = snap.data()?.categories;
          if (!Array.isArray(next)) return;
          setCategories(prev => (prev.join('\n') === next.join('\n') ? prev : next));
          AsyncStorage.setItem(cacheKey, JSON.stringify({ categories: next })).catch(() => {});
        }, err => console.warn('[Firestore] User doc listener error:', err)));

        unsubscribers.push(onSnapshot(query(collection(db!, 'users', uid, 'sessions')), { includeMetadataChanges: true }, snapshot => {
          setOwn({
            synced: !snapshot.metadata.fromCache,
            list: snapshot.docs.map(d => {
              const data = d.data() as any;
              return {
                sessionId: d.id,
                sessionName: String(data.sessionName || 'Session'),
                sessionType: String(data.sessionType || 'Personal'),
                createdDate: typeof data.createdDate === 'number' ? data.createdDate : 0,
                userId: uid,
              };
            }),
          });
          // An empty answer from the cache only means "offline": never show it as an empty account.
          if (snapshot.docs.length || !snapshot.metadata.fromCache) setLoadedUser(uid);
          else showMessage({ title: 'No internet connection', message: 'Your groups will appear when you are online.', variant: 'warning', durationMs: 5000 });
        }, err => {
          console.warn('[Firestore] Sessions listener error:', err);
          setLoadedUser(uid);
        }));

        unsubscribers.push(onSnapshot(query(collection(db!, 'users', uid, 'joined')), { includeMetadataChanges: true }, snapshot => {
          // Never a group of someone else in place of the private "Just me" space.
          const list = snapshot.docs.filter(d => d.id !== SOLO_ID).map(d => {
            const data = d.data() as any;
            return {
              sessionId: d.id,
              sessionName: String(data.groupName || 'Shared group'),
              sessionType: 'Shared',
              createdDate: typeof data.joinedAt === 'number' ? data.joinedAt : 0,
              userId: String(data.ownerUid),
            };
          });
          if (list.length) {
            rememberGroupOwners(uid, Object.fromEntries(list.map(g => [g.sessionId, g.userId])))
              .catch(e => console.warn('[Cache] Could not save group owners', e));
          }
          setJoined({ synced: !snapshot.metadata.fromCache, list });
        }, err => {
          console.warn('[Firestore] Joined groups listener error:', err);
          setJoined({ synced: true, list: [] }); // own groups must keep working
        }));
      } catch (error) {
        console.error('Failed to load data:', error);
        if (!isMounted) return;
        setLoadedUser(uid);
        showMessage({ title: 'Could not load data', message: 'Please try again in a moment.', variant: 'error' });
      }
    };
    loadData();
    return () => {
      isMounted = false;
      unsubscribers.forEach(stop => stop());
      // Never carry one account's groups over to the next.
      setOwn(NO_GROUPS);
      setJoined(NO_GROUPS);
      setActiveSessionId(null);
      lastGroup.current = null;
      setLoadedUser(null);
      expectedGroups.current.clear();
    };
  }, [uid, showMessage]);

  // ── There is always an open group: the saved one, else the first, else a new default one ──
  useEffect(() => {
    if (!uid || creatingSessionRef.current) return;
    if (activeSessionId) {
      if (sessions.some(x => x.sessionId === activeSessionId)) {
        expectedGroups.current.delete(activeSessionId);
        return;
      }
      if (expectedGroups.current.has(activeSessionId)) return;
      if (!own.synced || !joined.synced) return; // may still arrive
    }
    const next = sessions.find(x => x.sessionId !== SOLO_ID) ?? sessions[0];
    if (next) {
      setActiveSessionId(next.sessionId);
    } else if (own.synced && joined.synced) {
      creatingSessionRef.current = true;
      insertSessionInternal('Personal Daily Expenses', 'Personal', uid)
        .then(id => {
          if (!id) return;
          expectedGroups.current.add(id);
          setActiveSessionId(prev => (prev === SOLO_ID ? prev : id)); // "Just me" may have been tapped meanwhile
        })
        .finally(() => { creatingSessionRef.current = false; });
    }
  }, [uid, activeSessionId, sessions, own.synced, joined.synced, insertSessionInternal]);

  // ── Friends, members and expenses of the open group ──
  const activeName = useRef('');
  activeName.current = activeSession?.sessionName ?? '';
  useEffect(() => {
    setExpensesSynced(false);
    setPaymentHistory([]);
    setExpenses([]);
    setFriends([]);
    setMembers({});
    if (!uid || !activeSessionId || !activeOwnerId) return;
    let isMounted = true;
    const waiting = new Set(['group', 'expenses']);
    const arrived = (part: string) => {
      waiting.delete(part);
      if (isMounted && waiting.size === 0) setLoadedGroup(activeSessionId);
    };

    // A joined group can be deleted, or this user removed from it, at any time.
    const lostAccess = () => {
      if (!isMounted || activeOwnerId === uid) return;
      isMounted = false;
      const name = activeName.current;
      forgetGroup(db!, uid, activeSessionId).catch(e => console.warn('Could not forget group', e));
      setJoined(prev => ({ ...prev, list: prev.list.filter(g => g.sessionId !== activeSessionId) }));
      showMessage({ title: `${name} is no longer shared with you`, message: 'The owner removed you or deleted the group.', variant: 'info' });
    };

    const stopGroup = onSnapshot(groupRef(db!, activeOwnerId, activeSessionId), snap => {
      if (!isMounted) return;
      const data = snap.data();
      if (!data) {
        if (!snap.metadata.fromCache) lostAccess();
        arrived('group');
        return;
      }
      setFriends(cleanNames(data.roommates));
      setMembers(cleanMembers(data.members));
      setPaymentHistory(activeSessionId === SOLO_ID ? [] : readPayments(data.payments));
      arrived('group');
    }, (err: FirestoreError) => {
      console.warn('[Firestore] Active group listener error:', err);
      if (err.code === 'permission-denied') lostAccess();
      arrived('group');
    });

    const stopExpenses = onSnapshot(query(
      collection(db!, 'expenses'),
      where('userId', '==', activeOwnerId),
      where('sessionId', '==', activeSessionId),
    ), { includeMetadataChanges: true }, (snapshot: QuerySnapshot<DocumentData>) => {
      if (!isMounted) return;
      setExpensesSynced(!snapshot.metadata.fromCache && !snapshot.metadata.hasPendingWrites);
      if (snapshot.docChanges().length || snapshot.empty) {
        setExpenses(snapshot.docs.map(d => cleanExpense(d.id, d.data())));
      }
      arrived('expenses');
    }, (err: FirestoreError) => {
      if (!isMounted) return;
      setExpensesSynced(false);
      console.warn('[Firestore] Expenses listener error:', err);
      arrived('expenses');
    });

    return () => {
      isMounted = false;
      stopGroup();
      stopExpenses();
      setLoadedGroup(null);
    };
  }, [uid, activeSessionId, activeOwnerId, showMessage]);

  // Removed auto-save effect to avoid feedback loops with onSnapshot updates.
  // Saving to Firestore is handled explicitly in action handlers (e.g., handleAddRoommate, confirmAddCategory).


  const summaryData = useMemo<SummaryData>(() => computeBalances(expenses, friends, paymentHistory), [expenses, friends, paymentHistory]);

  const settlements = useMemo<SettlementItem[]>(() => directSettlements(expenses, friends, paymentHistory), [expenses, friends, paymentHistory]);

  const addExpense = useCallback(async (input: NewExpenseInput, editing?: Expense): Promise<AddExpenseResult> => {
    if (!user) return { ok: false, error: 'Please sign in first.' };
    if (!activeSessionId || !activeOwnerId) return { ok: false, error: 'Your group is still loading. Try again in a moment.' };
    // Validate up front (same rules the floating bubble uses) so the user gets a specific message.
    const precheck = buildExpense(input, { friends, userId: user.uid, ownerId: activeOwnerId, sessionId: activeSessionId });
    if (!precheck.ok) return precheck;
    try {
      if (editing) {
        if (!expensesSynced || editing.userId !== activeOwnerId || editing.sessionId !== activeSessionId) {
          return { ok: false, error: 'Wait for sync and reopen the expense.' };
        }
        await changeExpense(db, editing, precheck.expense, user.uid);
        return { ok: true, pendingSync: false };
      }
      const pendingSync = await enqueueExpense(db!, user.uid, precheck.expense);
      return { ok: true, pendingSync };
    } catch (error) {
      console.error('Error adding expense:', error);
      return { ok: false, error: editing ? 'Check your connection and reopen the latest expense.' : 'Could not save on this device. Please try again.' };
    }
  }, [activeOwnerId, activeSessionId, expensesSynced, friends, user]);

  const insertSession = useCallback(async (sessionName: string, sessionType: string): Promise<string | null> => {
    if (!user) return null;
    const id = await insertSessionInternal(sessionName, sessionType, user.uid);
    if (id) {
      openGroup(id);
    }
    return id;
  }, [insertSessionInternal, openGroup, user]);

  const setSolo = useCallback((on: boolean) => {
    if (!uid || on === solo) return;
    if (on) {
      if (!own.list.some(x => x.sessionId === SOLO_ID)) {
        // Not awaited, so it also works offline. Merge: it may exist but not have loaded yet.
        setDoc(groupRef(db!, uid, SOLO_ID), {
          sessionId: SOLO_ID, sessionName: 'My expenses', sessionType: 'Solo', userId: uid, createdDate: Date.now(), roommates: [SOLO_NAME],
        }, { merge: true }).catch(e => {
          console.warn('Could not create the private space', e);
          expectedGroups.current.delete(SOLO_ID);
          setActiveSessionId(prev => (prev === SOLO_ID ? lastGroup.current : prev));
          showMessage({ title: 'Could not switch', message: 'Please try again in a moment.', variant: 'error' });
        });
      }
      openGroup(SOLO_ID);
      return;
    }
    if (group) setActiveSessionId(group.sessionId);
    else if (!own.synced || !joined.synced) showMessage({ title: 'Your groups are still loading', message: 'Check your internet connection and try again.', variant: 'info' });
    else if (!creatingSessionRef.current) {
      creatingSessionRef.current = true;
      insertSession('My group', 'Personal').finally(() => { creatingSessionRef.current = false; });
    }
  }, [group, insertSession, joined.synced, openGroup, own.list, own.synced, showMessage, solo, uid]);

  // Nothing is shared in "Just me" mode, so these two screens do not exist there.
  useEffect(() => {
    if (solo && (activeTab === 'pool' || activeTab === 'balances')) setActiveTab('home');
  }, [activeTab, solo]);

  const getAllSessions = useCallback(() => sessions, [sessions]);
  const getExpensesBySession = useCallback((sessionId: string) => expenses.filter(e => e.sessionId === sessionId), [expenses]);

  const deleteSession = useCallback(async (sessionId: string): Promise<boolean> => {
    if (!user) return false;
    try {
      // Read from the server first, so being offline stops this before anything is deleted.
      const [found, pending] = await Promise.all([
        getDocsFromServer(query(collection(db!, 'expenses'), where('userId', '==', user.uid), where('sessionId', '==', sessionId))),
        findInviteIds(db!, user.uid, sessionId),
      ]);
      // The group goes last: if a step fails it is still there and can be deleted again.
      const refs = [...found.docs.map(d => d.ref), ...pending.map(id => doc(db!, 'invites', id)), groupRef(db!, user.uid, sessionId)];
      for (let i = 0; i < refs.length; i += 400) {
        const batch = writeBatch(db!);
        refs.slice(i, i + 400).forEach(r => batch.delete(r));
        await batch.commit();
      }

      // If deleting the active session, switch to another one when listener updates
      if (activeSessionId === sessionId) {
        const fallback = sessions.find(s => s.sessionId !== sessionId && s.sessionId !== SOLO_ID)?.sessionId || null;
        setActiveSessionId(fallback);
        if (fallback) {
          await AsyncStorage.setItem(`mates:user:${user.uid}:activeSessionId`, fallback);
        } else {
          await AsyncStorage.removeItem(`mates:user:${user.uid}:activeSessionId`);
        }
      }
      return true;
    } catch (e) {
      console.warn('Failed to delete session', e);
      return false;
    }
  }, [activeSessionId, sessions, user]);

  const addCategory = useCallback((name: string): string | null => {
    const trimmed = name.trim();
    if (!trimmed) return null;
    const existing = categories.find(c => c.toLowerCase() === trimmed.toLowerCase());
    if (existing) return existing;
    const next = [...categories, trimmed];
    setCategories(next);
    if (user) {
      setDoc(doc(db!, 'users', user.uid), { categories: next, updatedAt: new Date() }, { merge: true })
        .catch(e => console.warn('Failed to save category:', e));
    }
    return trimmed;
  }, [categories, user]);

  const addFriend = useCallback((name: string): string | null => {
    const trimmed = name.trim();
    if (!trimmed) return 'Enter a name.';
    if (trimmed.toLowerCase() === POOL_NAME.toLowerCase()) return 'This name is used by the app. Try another.';
    if (friends.length >= 100) return 'A group can have up to 100 people.';
    if (friends.some(f => f.toLowerCase() === trimmed.toLowerCase())) return `${trimmed} is already in this group.`;
    if (!activeOwnerId || !activeSessionId) return 'Your group is still loading. Try again in a moment.';
    setFriends([...friends, trimmed]);
    // Not awaited: Firestore queues the write when offline.
    setDoc(
      groupRef(db!, activeOwnerId, activeSessionId),
      { roommates: arrayUnion(trimmed), updatedAt: new Date() }, // arrayUnion: others may be adding too
      { merge: true },
    ).catch(error => console.warn('Failed to persist friend add:', error));
    return null;
  }, [activeOwnerId, activeSessionId, friends]);

  const handleRemoveExpense = useCallback((id?: string) => {
    if (!id || !user) return;
    
    // Find the expense in our local state first
    const expenseToDelete = expenses.find(expense => expense.firestoreId === id && !expense.archived);
    if (!expenseToDelete) {
      showMessage({
        title: 'Expense not found',
        message: 'Could not find the expense to delete.',
        variant: 'error',
      });
      return;
    }
    
    confirm({
      title: 'Delete expense?',
      message: 'This expense will be removed from your history.',
      confirmLabel: 'Delete',
      destructive: true,
    }).then(async (shouldDelete) => {
      if (!shouldDelete) return;

        try {
          const saved = await changeExpense(db, expenseToDelete, null, user.uid);
          let restored = false;
          showMessage({
            title: 'Expense deleted', message: expenseToDelete.description, durationMs: 8000,
            actionLabel: 'Undo', onAction: async () => {
              if (restored) return;
              restored = true;
              try {
                await setDoc(doc(db, 'expenses', id), saved);
              } catch {
                showMessage({ title: 'Could not restore expense', message: 'Check your connection.', variant: 'error' });
              }
            },
          });
        } catch (error) {
          console.error('Error removing expense:', error);
          showMessage({
            title: 'Delete failed',
            message: 'Failed to remove expense. Please try again.',
            variant: 'error',
          });
        }
    });
  }, [confirm, expenses, showMessage, user]);

  const handleRemoveFriend = useCallback((mate: string) => {
    const hasJoined = Object.values(members).some(m => m.name === mate);
    const keepName = settlements.some(p => p.from === mate || p.to === mate);
    if (keepName && !hasJoined) {
      showMessage({ title: 'Outstanding payments', message: 'Settle all payments involving this person first.', variant: 'warning' });
      return;
    }
    confirm({
      title: keepName ? 'Revoke group access?' : 'Remove friend?',
      message: keepName
        ? `${mate} will lose access. Their name and pending payments will stay in the group.`
        : hasJoined
        ? `${mate} will no longer be able to open this group. This will affect expense calculations.`
        : 'This will affect expense calculations.',
      confirmLabel: keepName ? 'Revoke access' : 'Remove',
      destructive: true,
    }).then(async (shouldRemove) => {
      if (!shouldRemove || !uid || !activeSessionId || activeOwnerId !== uid) return;
      try {
        // The listener updates `friends` once the server has accepted it.
        await removeFriend(db!, uid, activeSessionId, mate, members, keepName);
      } catch (error) {
        console.warn('Failed to remove friend:', error);
        showMessage({ title: 'Not removed', message: 'Check your internet connection and try again.', variant: 'error' });
      }
    });
  }, [activeOwnerId, activeSessionId, confirm, members, settlements, showMessage, uid]);

  const loading = !!uid && (loadedUser !== uid || (activeSessionId ? loadedGroup !== activeSessionId : sessions.length > 0));
  const contextValue = useMemo<AppStateContextType>(() => ({
    activeTab,
    setActiveTab,
    handleTabChange,
    expenses,
    expensesSynced: expensesSynced && !outbox.pending.length,
    outbox,
    setExpenses,
    friends,
    setFriends,
    addFriend,
    handleRemoveFriend,
    summaryData,
    settlements,
    paymentHistory,
    categories,
    setCategories,
    isLoading: loading,
    addCategory,
    addExpense,
    handleRemoveExpense,
    sessions,
    activeSessionId,
    setActiveSessionId,
    activeOwnerId,
    isGroupOwner,
    solo,
    setSolo,
    groupName,
    monthTotals,
    members,
    openGroup,
    insertSession,
    getAllSessions,
    getExpensesBySession,
    deleteSession,
  }), [
    activeTab,
    handleTabChange,
    expenses,
    expensesSynced,
    outbox,
    friends,
    addFriend,
    handleRemoveFriend,
    summaryData,
    settlements,
    paymentHistory,
    categories,
    loading,
    addCategory,
    addExpense,
    handleRemoveExpense,
    sessions,
    activeSessionId,
    activeOwnerId,
    isGroupOwner,
    solo,
    setSolo,
    groupName,
    monthTotals,
    members,
    openGroup,
    insertSession,
    getAllSessions,
    getExpensesBySession,
    deleteSession,
  ]);

  return (
    <AppStateContext.Provider
      value={contextValue}
    >
      {children}
    </AppStateContext.Provider>
  );
};

export const useAppState = () => {
  const context = useContext(AppStateContext);
  if (!context) {
    throw new Error('useAppState must be used within an AppStateProvider');
  }
  return context;
};
