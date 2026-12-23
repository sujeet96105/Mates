import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSharing } from '../state/SharingProvider';
import type { Invite } from '../data/sharing';
import { Btn, Card, Row, Txt } from '../ui/kit';

/** Invitations waiting for this user, with Join and Decline. Shows nothing when there are none. */
export const InviteCards: React.FC = () => {
  const { received, accept, decline } = useSharing();
  const [busy, setBusy] = useState<string | null>(null);

  const join = async (invite: Invite) => {
    setBusy(invite.id);
    await accept(invite);
    setBusy(null);
  };

  return <>
    {received.map(i => (
      <Card key={i.id}>
        <Txt bold size={17}>Join {i.groupName}?</Txt>
        <Txt tone="soft" size={14}>{i.ownerName} invited you as {i.friendName}. You will share its expenses, pool and borrowed money.</Txt>
        <Row style={s.buttons}>
          <View style={s.flex}><Btn small kind="outline" title="Decline" disabled={!!busy} onPress={() => decline(i)} /></View>
          <View style={s.flex}><Btn small title="Join" busy={busy === i.id} onPress={() => join(i)} /></View>
        </Row>
      </Card>
    ))}
  </>;
};

const s = StyleSheet.create({ flex: { flex: 1 }, buttons: { marginTop: 12 } });
