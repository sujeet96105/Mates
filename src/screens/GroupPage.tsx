import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useAuth } from '../state/AuthProvider';
import { useAppState } from '../state/AppStateProvider';
import { useAppMessage } from '../ui/AppMessage';
import { useTheme } from '../theme/useTheme';
import { SOLO_ID } from '../domain/types';
import { useSharing } from '../state/SharingProvider';
import { InviteCards } from './InviteCards';
import { Avatar, Btn, Card, Chip, Chips, ErrorText, Field, FullPage, IconBtn, Label, Row, Screen, Sheet, Txt } from '../ui/kit';

/** Friends of the current group, switching between groups, and creating a new one. */
export const GroupPage: React.FC<{ visible: boolean; onClose: () => void }> = ({ visible, onClose }) => {
  const { colors } = useTheme();
  const { confirm } = useAppMessage();
  const { user } = useAuth();
  const { friends, addFriend, handleRemoveFriend, sessions, activeSessionId, setActiveSessionId, insertSession, deleteSession, isGroupOwner, members } = useAppState();
  const { sent, invite, openMail, cancelInvite, leave } = useSharing();
  const [inviting, setInviting] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [friend, setFriend] = useState('');
  const [friendError, setFriendError] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [type, setType] = useState('Personal');
  const [groupError, setGroupError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    if (visible) { setFriend(''); setFriendError(null); setGroupError(null); setCreating(false); setInviting(null); }
  }, [visible]);

  const current = sessions.find(x => x.sessionId === activeSessionId);
  const ordered = sessions.filter(x => x.sessionId !== SOLO_ID).sort((a, b) => b.createdDate - a.createdDate);

  const add = () => {
    const error = addFriend(friend);
    setFriendError(error);
    if (!error) setFriend('');
  };

  const joinedNames = new Set(Object.values(members).map(m => m.name));
  const myName = user?.displayName?.trim().toLowerCase() ?? '';
  // Members were invited under a name. The owner is only known by the profile name.
  const isMe = (f: string) => (isGroupOwner
    ? !!myName && !joinedNames.has(f) && [myName, myName.split(' ')[0]].includes(f.toLowerCase())
    : members[user?.uid ?? '']?.name === f);
  const pending = sent.find(i => i.friendName === inviting);

  const openInvite = (f: string) => { setInviting(f); setEmail(''); setInviteError(null); };
  const send = async () => {
    setBusy('invite');
    const error = await invite(inviting!, email);
    setBusy(null);
    setInviteError(error);
    if (!error) setInviting(null);
  };
  const cancel = async () => {
    setBusy('cancel');
    const error = await cancelInvite(pending!);
    setBusy(null);
    setInviteError(error);
    if (!error) setInviting(null);
  };

  const create = async () => {
    if (!name.trim()) return setGroupError('Enter a group name.');
    setGroupError(null);
    setBusy('new');
    const id = await insertSession(name.trim(), type);
    setBusy(null);
    if (id) setCreating(false); // the page now shows the new group, ready for friends
    else setGroupError('Could not create the group. Please try again.');
  };

  const remove = async (id: string, title: string) => {
    if (!(await confirm({
      title: `Delete ${title}?`, message: 'All its expenses, pool money and borrowed money records will be deleted, also for friends who joined. You cannot undo this.',
      confirmLabel: 'Delete', destructive: true,
    }))) return;
    setBusy(id);
    const ok = await deleteSession(id);
    setBusy(null);
    if (!ok) setGroupError('Could not delete the group. Please try again.');
  };

  return (
    <FullPage visible={visible} title={current?.sessionName ?? 'Group'} onClose={onClose}>
      <Screen>
        <InviteCards />
        <Card>
          <Txt bold size={17}>Friends in this group</Txt>
          <Txt tone="soft" size={14}>{isGroupOwner
            ? 'Add everyone who shares the bills, you too. Tap Invite so a friend can use this group on their own phone.'
            : 'You joined this group. You can add expenses and friends. Only the owner can remove friends.'}</Txt>
          <Row style={s.top}>
            <View style={s.flex}>
              <Field placeholder="Friend's name" value={friend} onChangeText={t => { setFriend(t); setFriendError(null); }}
                onSubmitEditing={add} blurOnSubmit={false} returnKeyType="done" maxLength={40} autoCapitalize="words" />
            </View>
            <Btn title="Add" onPress={add} />
          </Row>
          {friendError && <View style={s.top}><ErrorText text={friendError} /></View>}
          {friends.map(f => (
            <Row key={f} divider>
              <Avatar name={f} />
              <Txt bold style={s.flex} lines={1}>{f}</Txt>
              {isMe(f) ? <Txt tone="soft" size={14}>You</Txt>
                : joinedNames.has(f) ? <Txt bold tone="success" size={14}>Joined</Txt>
                : isGroupOwner && <Btn small kind="outline" title={sent.some(i => i.friendName === f) ? 'Invited' : 'Invite'} onPress={() => openInvite(f)} />}
              {isGroupOwner && <IconBtn icon="trash" label={`Remove ${f}`} color={colors.error} onPress={() => handleRemoveFriend(f)} />}
            </Row>
          ))}
        </Card>

        <Card>
          <Txt bold size={17}>Your groups</Txt>
          <Txt tone="soft" size={14}>Each group has its own friends, expenses and pool.</Txt>
          {ordered.map(g => {
            const on = g.sessionId === activeSessionId;
            return (
              <Row key={g.sessionId} divider>
                <View style={s.flex}><Txt bold lines={1}>{g.sessionName}</Txt><Txt size={13} tone="soft">{g.sessionType}</Txt></View>
                {on ? <Txt bold tone="success" size={14}>Open now</Txt>
                  : <Btn small kind="outline" title="Open" onPress={() => { setActiveSessionId(g.sessionId); onClose(); }} />}
                {g.userId !== user?.uid
                  ? <Btn small kind="danger" title="Leave" disabled={!!busy} onPress={() => leave(g.sessionId)} />
                  : <IconBtn icon="trash" label={`Delete ${g.sessionName}`} color={colors.error} disabled={!!busy} onPress={() => remove(g.sessionId, g.sessionName)} />}
              </Row>
            );
          })}
        </Card>

        <ErrorText text={creating ? null : groupError} />
        <Btn icon="plus" title="Create new group" onPress={() => { setName(''); setGroupError(null); setCreating(true); }} />
      </Screen>

      <Sheet visible={creating} title="Create new group" onClose={() => setCreating(false)}
        footer={<><ErrorText text={groupError} /><Btn title="Create group" busy={busy === 'new'} onPress={create} /></>}>
        <Field label="Group name" placeholder="Flat 302, Goa trip" value={name} maxLength={40} autoFocus
          onChangeText={t => { setName(t); setGroupError(null); }} />
        <Label>Type</Label>
        <Chips>{['Personal', 'Trip'].map(t => <Chip key={t} label={t} selected={type === t} onPress={() => setType(t)} />)}</Chips>
      </Sheet>

      <Sheet visible={!!inviting} title={pending ? `${inviting} is invited` : `Invite ${inviting ?? ''}`} onClose={() => setInviting(null)}
        footer={<>
          <ErrorText text={inviteError} />
          {pending ? <>
            <Btn title="Send email again" onPress={() => openMail(pending)} />
            <Btn kind="danger" title="Cancel invitation" busy={busy === 'cancel'} onPress={cancel} />
          </> : <Btn title="Write invitation email" busy={busy === 'invite'} onPress={send} />}
        </>}>
        {pending
          ? <Txt tone="soft">Waiting for {pending.email} to join. They must sign in to Bill Buddy with this email and tap Join.</Txt>
          : <>
            <Field label="Friend's Gmail" placeholder="name@gmail.com" value={email} autoFocus maxLength={120}
              keyboardType="email-address" autoCapitalize="none" autoCorrect={false}
              onChangeText={t => { setEmail(t); setInviteError(null); }} onSubmitEditing={send} />
            <Txt tone="soft" size={14}>Your mail app opens with the message ready. You only tap Send. Your friend will see all expenses, pool money and borrowed money of this group.</Txt>
          </>}
      </Sheet>
    </FullPage>
  );
};

const s = StyleSheet.create({ flex: { flex: 1 }, top: { marginTop: 12 } });
