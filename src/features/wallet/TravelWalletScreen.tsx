import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, Share, Text, TextInput, View, useWindowDimensions } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../navigation/types';
import { useAppSelector } from '../../app/hooks';
import { useTheme } from '../../theme/ThemeProvider';
import { BrandHeader, ScreenIntro } from '../../shared/components/ExpeditionUI';
import { getLayout } from '../../theme/tokens';
import { deleteExpense, listExpenses, listTrips, saveExpense, updateExpense, type Expense, type Trip } from '../../services/travelStorage';

const categories: Expense['category'][] = ['food', 'accommodation', 'transport', 'shopping', 'entertainment', 'other'];

export function TravelWalletScreen({ navigation }: NativeStackScreenProps<RootStackParamList, 'TravelWallet'>) {
  const { colors, spacing, radii, typography } = useTheme();
  const { width } = useWindowDimensions();
  const layout = getLayout(width);
  const ownerId = useAppSelector(state => state.auth.user?.id ?? 'guest');
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [trips, setTrips] = useState<Trip[]>([]);
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState('USD');
  const [category, setCategory] = useState<Expense['category']>('food');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [editingExpenseId, setEditingExpenseId] = useState<string | null>(null);

  useEffect(() => {
    void listExpenses(ownerId).then(setExpenses);
    void listTrips(ownerId).then(setTrips);
  }, [ownerId]);

  const total = useMemo(() => expenses.reduce((sum, expense) => sum + expense.amount, 0), [expenses]);
  const budget = useMemo(() => trips.reduce((sum, trip) => sum + trip.budget, 0), [trips]);
  const categoryTotals = useMemo(() => Object.fromEntries(categories.map(item => [
    item,
    expenses.filter(expense => expense.category === item).reduce((sum, expense) => sum + expense.amount, 0),
  ])) as Record<Expense['category'], number>, [expenses]);

  async function createExpense() {
    const numericAmount = Number(amount);
    if (!numericAmount || numericAmount < 0 || !description.trim()) {
      setError('Enter an amount and description.');
      return;
    }
    if (!/^[A-Z]{3}$/.test(currency)) {
      setError('Use a three-letter currency code.');
      return;
    }
    const existing = expenses.find(expense => expense.id === editingExpenseId);
    const updated = existing
      ? await updateExpense(ownerId, {
        ...existing,
        category,
        amount: numericAmount,
        currency,
        description: description.trim(),
        spentAt: existing.spentAt,
      })
      : await saveExpense(ownerId, {
        category,
        amount: numericAmount,
        currency,
        description: description.trim(),
        spentAt: new Date().toISOString(),
      });
    setExpenses(updated);
    setAmount('');
    setDescription('');
    setError(null);
    setEditingExpenseId(null);
  }

  function startEditing(expense: Expense) {
    setEditingExpenseId(expense.id);
    setAmount(String(expense.amount));
    setCurrency(expense.currency);
    setCategory(expense.category);
    setDescription(expense.description);
  }

  async function exportCsv() {
    const csv = [
      'date,category,currency,amount,description',
      ...expenses.map(expense =>
        [expense.spentAt, expense.category, expense.currency, expense.amount, `"${expense.description.replace(/"/g, '""')}"`].join(','),
      ),
    ].join('\n');
    await Share.share({ title: 'TerraQuest expense export', message: csv });
  }

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.background }} contentContainerStyle={{ width: '100%', maxWidth: layout.contentMaxWidth, alignSelf: 'center', padding: layout.gutter, gap: spacing[16], paddingBottom: 128 }}>
      <BrandHeader compact showBack />
      <ScreenIntro eyebrow="Smart travel wallet" title="Trip spending" description="Record expenses offline and export a complete CSV." />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        {[
          ['TOTAL SPENT', total.toFixed(2)],
          ['TRIP BUDGET', budget.toFixed(2)],
          ['REMAINING', (budget - total).toFixed(2)],
        ].map(([label, value]) => (
          <View key={label} style={{ flexBasis: layout.isDesktop ? '31%' : '47%', flexGrow: 1, minHeight: 110, borderRadius: radii[16], backgroundColor: colors.elevated, borderWidth: 1, borderColor: colors.border, padding: spacing[16], justifyContent: 'center' }}>
            <Text style={{ color: colors.secondary, fontFamily: typography.mono, fontSize: 10 }}>{label}</Text>
            <Text style={{ color: label === 'REMAINING' && budget - total < 0 ? colors.error : colors.text, fontFamily: typography.heading, fontSize: 24, fontWeight: '800' }}>{value}</Text>
          </View>
        ))}
      </View>
      <View style={{ borderRadius: radii[20], backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, padding: spacing[16], gap: spacing[12] }}>
        <Text style={{ color: colors.text, fontFamily: typography.heading, fontSize: 18 }}>{editingExpenseId ? 'Edit expense' : 'Add expense'}</Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <TextInput value={amount} onChangeText={setAmount} placeholder="Amount" placeholderTextColor={colors.secondary} keyboardType="decimal-pad" style={{ flex: 1, height: 48, borderRadius: radii[12], borderWidth: 1, borderColor: colors.border, color: colors.text, paddingHorizontal: 14 }} />
          <TextInput value={currency} onChangeText={value => setCurrency(value.toUpperCase())} placeholder="USD" placeholderTextColor={colors.secondary} autoCapitalize="characters" style={{ width: 84, height: 48, borderRadius: radii[12], borderWidth: 1, borderColor: colors.border, color: colors.text, textAlign: 'center' }} />
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {categories.map(item => (
            <Pressable key={item} accessibilityRole="button" accessibilityState={{ selected: category === item }} onPress={() => setCategory(item)} style={{ minHeight: 40, borderRadius: radii.pill, borderWidth: 1, borderColor: category === item ? colors.accent : colors.border, backgroundColor: category === item ? colors.accent : colors.surface, paddingHorizontal: 12, justifyContent: 'center' }}>
              <Text style={{ color: category === item ? colors.onAccent : colors.text, textTransform: 'capitalize', fontSize: 12 }}>{item}</Text>
            </Pressable>
          ))}
        </ScrollView>
        <TextInput value={description} onChangeText={setDescription} placeholder="Description" placeholderTextColor={colors.secondary} style={{ height: 48, borderRadius: radii[12], borderWidth: 1, borderColor: colors.border, color: colors.text, paddingHorizontal: 14 }} />
        {error ? <Text accessibilityRole="alert" style={{ color: colors.error }}>{error}</Text> : null}
        <Pressable accessibilityRole="button" onPress={() => void createExpense()} style={{ minHeight: 48, borderRadius: radii[14], backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: colors.onAccent, fontWeight: '800' }}>{editingExpenseId ? 'Save changes' : 'Save expense'}</Text>
        </Pressable>
      </View>
      <View style={{ borderRadius: radii[16], backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, padding: spacing[16], gap: 8 }}>
        <Text style={{ color: colors.text, fontWeight: '700' }}>Category spending</Text>
        {categories.map(item => (
          <View key={item} style={{ gap: 4 }}>
            <Text style={{ color: colors.secondary, textTransform: 'capitalize', fontSize: 12 }}>{item} · {categoryTotals[item].toFixed(2)}</Text>
            <View style={{ height: 8, borderRadius: 4, backgroundColor: colors.elevated, overflow: 'hidden' }}>
              <View style={{ height: 8, width: `${total ? Math.min(100, (categoryTotals[item] / total) * 100) : 0}%`, backgroundColor: colors.accent }} />
            </View>
          </View>
        ))}
      </View>
      <View style={{ gap: spacing[12] }}>
        {expenses.map(expense => (
          <View key={expense.id} style={{ borderRadius: radii[16], backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, padding: spacing[16], flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.text, fontWeight: '700' }}>{expense.description}</Text>
              <Text style={{ color: colors.secondary, fontSize: 12 }}>{expense.category} · {new Date(expense.spentAt).toLocaleDateString()}</Text>
            </View>
            <Text style={{ color: colors.accent, fontWeight: '800' }}>{expense.amount.toFixed(2)} {expense.currency}</Text>
            <View style={{ alignItems: 'flex-end', gap: 4 }}>
              <Pressable accessibilityRole="button" onPress={() => startEditing(expense)}>
                <Text style={{ color: colors.accent }}>Edit</Text>
              </Pressable>
              <Pressable accessibilityRole="button" onPress={async () => setExpenses(await deleteExpense(ownerId, expense.id))}>
                <Text style={{ color: colors.error }}>Delete</Text>
              </Pressable>
            </View>
          </View>
        ))}
      </View>
      <Pressable accessibilityRole="button" onPress={() => void exportCsv()} disabled={expenses.length === 0} style={{ minHeight: 48, borderRadius: radii[14], borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', opacity: expenses.length ? 1 : 0.5 }}>
        <Text style={{ color: colors.text, fontWeight: '700' }}>Export CSV</Text>
      </Pressable>
    </ScrollView>
  );
}
