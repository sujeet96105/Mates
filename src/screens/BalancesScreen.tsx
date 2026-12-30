import React from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { useAppState } from '../state/AppStateProvider';
import NativeAdCard from '../ui/NativeAdCard';
import { ANDROID_NATIVE_AD_UNIT_ID_SETTLEMENTS, IOS_NATIVE_AD_UNIT_ID_SETTLEMENTS } from '../config/ads';
import { useGroupMoney } from '../state/GroupMoneyProvider';
import { formatMoney } from '../domain/money';
import { Avatar, Card, Empty, Row, Screen, Segments, Txt } from '../ui/kit';
import { computeSettlements } from '../domain/balances';
import { useNav } from './nav';

const BalancesScreen: React.FC = () => {
  const { summaryData, settlements, friends } = useAppState();
  const { poolEnabled } = useGroupMoney();
  const { openGroup } = useNav();
  const [mode, setMode] = React.useState('direct');
  const rows = mode === 'direct' ? settlements : computeSettlements(summaryData);
  const payments = rows.filter(x => 'from' in x) as { key: string; from: string; to: string; amount: number }[];

  if (friends.length === 0 && Object.keys(summaryData).length === 0) {
    return <Screen><Empty icon="scale" title="Nothing to settle yet" text="Add friends and expenses to see who pays whom." action="Add friends" onAction={openGroup} /></Screen>;
  }

  return (
    <Screen>
      <Card>
        <Txt bold size={16}>Who pays whom</Txt>
        <View style={s.top}>
          <Segments items={[{ id: 'direct', label: 'By payer' }, { id: 'net', label: 'Simplified' }]} value={mode} onChange={setMode} />
        </View>
        <Txt size={13} tone="soft" style={s.top}>
          {mode === 'direct' ? 'Only amounts between the same two people are offset.' : 'Payments are adjusted across the whole group.'} Use one list only.
        </Txt>
        {payments.length === 0 ? <Txt tone="success" bold style={s.top}>Everyone is settled ✓</Txt> : payments.map(p => (
          <Row key={p.key} divider>
            <Avatar name={p.from} />
            <Txt style={s.flex}><Txt bold>{p.from}</Txt> pays <Txt bold>{p.to}</Txt></Txt>
            <Txt bold size={17}>{formatMoney(p.amount)}</Txt>
          </Row>
        ))}
        {poolEnabled && <Txt size={13} tone="soft" style={s.top}>Only expenses someone paid from their own pocket are counted here. Pool expenses are already paid.</Txt>}
      </Card>

      <Card>
        <Txt bold size={16}>Each person</Txt>
        <Txt size={13} tone="soft">Net balance after all payments and shares</Txt>
        {Object.entries(summaryData).map(([name, b]) => (
          <Row key={name} divider>
            <Avatar name={name} />
            <View style={s.flex}>
              <Txt bold lines={1}>{name}</Txt>
              <Txt size={13} tone="soft">Paid {formatMoney(b.paid)} · Share {formatMoney(b.owes)}</Txt>
            </View>
            <View style={s.end}>
              <Txt size={12} tone="soft">{b.balance > 0 ? 'Gets' : b.balance < 0 ? 'Has to pay' : 'Settled'}</Txt>
              <Txt bold tone={b.balance > 0 ? 'success' : b.balance < 0 ? 'error' : 'soft'}>{formatMoney(Math.abs(b.balance))}</Txt>
            </View>
          </Row>
        ))}
      </Card>
      <NativeAdCard adUnitId={Platform.OS === 'ios' ? IOS_NATIVE_AD_UNIT_ID_SETTLEMENTS : ANDROID_NATIVE_AD_UNIT_ID_SETTLEMENTS} visible />
    </Screen>
  );
};

const s = StyleSheet.create({ flex: { flex: 1 }, top: { marginTop: 12 }, end: { alignItems: 'flex-end' } });

export default BalancesScreen;
