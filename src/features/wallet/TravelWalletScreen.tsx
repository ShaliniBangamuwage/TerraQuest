import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, Share, Text, TextInput, View, useWindowDimensions } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../navigation/types';
import { useAppSelector } from '../../app/hooks';
import { useTheme } from '../../theme/ThemeProvider';
import { BrandHeader, ScreenIntro } from '../../shared/components/ExpeditionUI';
import { getLayout } from '../../theme/tokens';
import { fetchCurrencyRates } from '../../services/currencyRates';
import {
  deleteExpense,
  getExchangeRateSnapshot,
  listExpenses,
  listTrips,
  saveExchangeRateSnapshot,
  saveExpense,
  updateExpense,
  type Expense,
  type ExchangeRateSnapshot,
  type Trip,
} from '../../services/travelStorage';

const categories: Expense['category'][] = ['food', 'accommodation', 'transport', 'shopping', 'entertainment', 'other'];
const commonCurrencies = [
  'AED', 'AUD', 'BDT', 'BRL', 'CAD', 'CHF', 'CNY', 'CZK', 'DKK', 'EGP', 'EUR', 'GBP',
  'HKD', 'HUF', 'IDR', 'ILS', 'INR', 'ISK', 'JPY', 'KRW', 'LKR', 'MAD', 'MXN', 'MYR',
  'NOK', 'NZD', 'PHP', 'PLN', 'SEK', 'SGD', 'THB', 'TRY', 'TWD', 'USD', 'VND', 'ZAR',
];
type CurrencyTarget = 'expense' | 'from' | 'to';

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
  const [selectedTripId, setSelectedTripId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [editingExpenseId, setEditingExpenseId] = useState<string | null>(null);
  const [conversionAmount, setConversionAmount] = useState('1');
  const [conversionFrom, setConversionFrom] = useState('USD');
  const [conversionTo, setConversionTo] = useState('EUR');
  const [customCurrencyTarget, setCustomCurrencyTarget] = useState<CurrencyTarget | null>(null);
  const [customCurrencyCode, setCustomCurrencyCode] = useState('');
  const [currencySelectionError, setCurrencySelectionError] = useState<string | null>(null);
  const [conversionResult, setConversionResult] = useState<{ amount: number; snapshot: ExchangeRateSnapshot; cached: boolean } | null>(null);
  const [conversionError, setConversionError] = useState<string | null>(null);
  const conversionTouched = useRef(false);

  useEffect(() => {
    void Promise.all([listExpenses(ownerId), listTrips(ownerId)])
      .then(([savedExpenses, savedTrips]) => {
        setExpenses(savedExpenses);
        setTrips(savedTrips);
        if (!conversionTouched.current) {
          const codes = Array.from(new Set([
            ...savedTrips.map(trip => trip.currency),
            ...savedExpenses.map(expense => expense.currency),
          ])).sort();
          setConversionFrom(current => codes.includes(current) ? current : codes[0] ?? current);
          setConversionTo(current => (
            codes.includes(current) || current === 'USD' || current === 'EUR'
              ? current
              : codes.find(code => code !== codes[0]) ?? current
          ));
        }
      })
      .catch(cause => setError(cause instanceof Error
        ? `Saved wallet data could not be loaded: ${cause.message}`
        : 'Saved wallet data could not be loaded.'));
  }, [ownerId]);

  const currencyCodes = useMemo(
    () => Array.from(new Set([...trips.map(trip => trip.currency), ...expenses.map(expense => expense.currency)])).sort(),
    [trips, expenses],
  );
  const currencyOptions = useMemo(
    () => Array.from(new Set([...commonCurrencies, ...currencyCodes, currency, conversionFrom, conversionTo])).sort(),
    [currency, currencyCodes, conversionFrom, conversionTo],
  );

  function applyCustomCurrency(target: CurrencyTarget) {
    const code = customCurrencyCode.trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(code)) {
      setCurrencySelectionError('Enter a three-letter currency code.');
      return;
    }
    if (target === 'expense') setCurrency(code);
    if (target === 'from') {
      setConversionFrom(code);
      conversionTouched.current = true;
    }
    if (target === 'to') {
      setConversionTo(code);
      conversionTouched.current = true;
    }
    setCurrencySelectionError(null);
    setCustomCurrencyTarget(null);
    setCustomCurrencyCode('');
  }

  function renderCustomCurrencyEntry(target: CurrencyTarget) {
    if (customCurrencyTarget !== target) return null;
    return (
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <TextInput value={customCurrencyCode} onChangeText={value => setCustomCurrencyCode(value.replace(/[^a-zA-Z]/g, '').slice(0, 3).toUpperCase())} placeholder="Other 3-letter code" placeholderTextColor={colors.secondary} accessibilityLabel="Custom currency code" autoCapitalize="characters" maxLength={3} style={{ flex: 1, height: 44, borderRadius: radii[12], borderWidth: 1, borderColor: colors.border, color: colors.text, paddingHorizontal: 12 }} />
        <Pressable accessibilityRole="button" onPress={() => applyCustomCurrency(target)} style={{ minHeight: 44, paddingHorizontal: 14, borderRadius: radii[12], backgroundColor: colors.accent, justifyContent: 'center' }}>
          <Text style={{ color: colors.onAccent, fontWeight: '700' }}>Use</Text>
        </Pressable>
      </View>
    );
  }
  const budgetByCurrency = useMemo(() => Object.fromEntries(currencyCodes.map(code => [
    code,
    trips.filter(trip => trip.currency === code).reduce((sum, trip) => sum + trip.budget, 0),
  ])) as Record<string, number>, [currencyCodes, trips]);
  const spentByCurrency = useMemo(() => Object.fromEntries(currencyCodes.map(code => [
    code,
    expenses.filter(expense => expense.currency === code).reduce((sum, expense) => sum + expense.amount, 0),
  ])) as Record<string, number>, [currencyCodes, expenses]);

  async function convertCurrency() {
    const numericAmount = Number(conversionAmount);
    const from = conversionFrom.trim().toUpperCase();
    const to = conversionTo.trim().toUpperCase();
    if (!Number.isFinite(numericAmount) || numericAmount <= 0 || !/^[A-Z]{3}$/.test(from) || !/^[A-Z]{3}$/.test(to)) {
      setConversionError('Enter an amount greater than zero and valid three-letter currency codes.');
      return;
    }
    setConversionError(null);
    try {
      const snapshot = await fetchCurrencyRates(from, [to]);
      await saveExchangeRateSnapshot(ownerId, snapshot);
      setConversionResult({ amount: numericAmount * (from === to ? 1 : snapshot.rates[to] ?? 0), snapshot, cached: false });
    } catch (cause) {
      let cached: ExchangeRateSnapshot | null;
      try {
        cached = await getExchangeRateSnapshot(ownerId, from);
      } catch (cacheCause) {
        setConversionResult(null);
        setConversionError(cacheCause instanceof Error
          ? `Live rates failed and saved rates could not be read: ${cacheCause.message}`
          : 'Live rates failed and saved rates could not be read.');
        return;
      }
      const rate = from === to ? 1 : cached?.rates[to];
      if (cached && typeof rate === 'number' && rate > 0) {
        setConversionResult({ amount: numericAmount * rate, snapshot: cached, cached: true });
        setConversionError('Live rates are unavailable; showing the last saved reference rate.');
      } else {
        setConversionError(cause instanceof Error
          ? `${cause.message} No cached rate is available for ${from} to ${to}.`
          : `No live or cached rate is available for ${from} to ${to}.`);
        setConversionResult(null);
      }
    }
  }

  async function createExpense() {
    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0 || !description.trim()) {
      setError('Enter an amount greater than zero and a description.');
      return;
    }
    if (!/^[A-Z]{3}$/.test(currency)) {
      setError('Use a three-letter currency code.');
      return;
    }
    const existing = expenses.find(expense => expense.id === editingExpenseId);
    try {
      const updated = existing
        ? await updateExpense(ownerId, {
          ...existing,
          category,
          amount: numericAmount,
          currency,
          description: description.trim(),
          tripId: selectedTripId || null,
          spentAt: existing.spentAt,
        })
        : await saveExpense(ownerId, {
          category,
          amount: numericAmount,
          currency,
          description: description.trim(),
          ...(selectedTripId ? { tripId: selectedTripId } : {}),
          spentAt: new Date().toISOString(),
        });
      setExpenses(updated);
      setAmount('');
      setDescription('');
      setSelectedTripId('');
      setError(null);
      setEditingExpenseId(null);
    } catch (cause) {
      setError(cause instanceof Error ? `Expense could not be saved: ${cause.message}` : 'Expense could not be saved.');
    }
  }

  function startEditing(expense: Expense) {
    setEditingExpenseId(expense.id);
    setAmount(String(expense.amount));
    setCurrency(expense.currency);
    setCategory(expense.category);
    setDescription(expense.description);
    setSelectedTripId(expense.tripId ?? '');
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

  async function removeExpense(id: string) {
    try {
      setExpenses(await deleteExpense(ownerId, id));
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? `Expense could not be deleted: ${cause.message}` : 'Expense could not be deleted.');
    }
  }

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.background }} contentContainerStyle={{ width: '100%', maxWidth: layout.contentMaxWidth, alignSelf: 'center', padding: layout.gutter, gap: spacing[16], paddingBottom: 128 }}>
      <BrandHeader compact showBack />
      <ScreenIntro eyebrow="Smart travel wallet" title="Trip spending" description="Record expenses offline. Totals remain grouped by currency; rate conversions use a dated reference source." />
      <View style={{ borderRadius: radii[20], backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, padding: spacing[16], gap: spacing[12] }}>
        <Text style={{ color: colors.text, fontFamily: typography.heading, fontSize: 18 }}>Currency reference</Text>
        <Text style={{ color: colors.secondary, fontSize: 12 }}>Frankfurter provides reference rates from central-bank sources; this is not a real-time trading quote. The latest successful rate is saved for offline use.</Text>
        <Text style={{ color: colors.secondary, fontSize: 11 }}>From {conversionFrom}</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {currencyOptions.map(code => (
            <Pressable key={`from-${code}`} accessibilityRole="button" accessibilityState={{ selected: conversionFrom === code }} onPress={() => {
              conversionTouched.current = true;
              setConversionFrom(code);
              setCustomCurrencyTarget(null);
              setCurrencySelectionError(null);
            }} style={{ minHeight: 40, borderRadius: radii.pill, borderWidth: 1, borderColor: conversionFrom === code ? colors.accent : colors.border, backgroundColor: conversionFrom === code ? colors.accent : colors.surface, paddingHorizontal: 12, justifyContent: 'center' }}>
              <Text style={{ color: conversionFrom === code ? colors.onAccent : colors.text, fontSize: 12, fontWeight: '700' }}>{code}</Text>
            </Pressable>
          ))}
          <Pressable accessibilityRole="button" onPress={() => {
            setCustomCurrencyTarget('from');
            setCurrencySelectionError(null);
          }} style={{ minHeight: 40, borderRadius: radii.pill, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 12, justifyContent: 'center' }}>
            <Text style={{ color: colors.text, fontSize: 12 }}>Other…</Text>
          </Pressable>
        </ScrollView>
        {renderCustomCurrencyEntry('from')}
        {currencySelectionError && customCurrencyTarget === 'from' ? <Text accessibilityRole="alert" style={{ color: colors.error }}>{currencySelectionError}</Text> : null}
        <Text style={{ color: colors.secondary, fontSize: 11 }}>To {conversionTo}</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {currencyOptions.map(code => (
            <Pressable key={`to-${code}`} accessibilityRole="button" accessibilityState={{ selected: conversionTo === code }} onPress={() => {
              conversionTouched.current = true;
              setConversionTo(code);
              setCustomCurrencyTarget(null);
              setCurrencySelectionError(null);
            }} style={{ minHeight: 40, borderRadius: radii.pill, borderWidth: 1, borderColor: conversionTo === code ? colors.accent : colors.border, backgroundColor: conversionTo === code ? colors.accent : colors.surface, paddingHorizontal: 12, justifyContent: 'center' }}>
              <Text style={{ color: conversionTo === code ? colors.onAccent : colors.text, fontSize: 12, fontWeight: '700' }}>{code}</Text>
            </Pressable>
          ))}
          <Pressable accessibilityRole="button" onPress={() => {
            setCustomCurrencyTarget('to');
            setCurrencySelectionError(null);
          }} style={{ minHeight: 40, borderRadius: radii.pill, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 12, justifyContent: 'center' }}>
            <Text style={{ color: colors.text, fontSize: 12 }}>Other…</Text>
          </Pressable>
        </ScrollView>
        {renderCustomCurrencyEntry('to')}
        {currencySelectionError && customCurrencyTarget === 'to' ? <Text accessibilityRole="alert" style={{ color: colors.error }}>{currencySelectionError}</Text> : null}
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <TextInput value={conversionAmount} onChangeText={setConversionAmount} keyboardType="decimal-pad" accessibilityLabel="Amount to convert" style={{ flex: 1, height: 48, borderRadius: radii[12], borderWidth: 1, borderColor: colors.border, color: colors.text, paddingHorizontal: 12 }} />
        </View>
        {conversionError ? <Text accessibilityRole="alert" style={{ color: colors.error }}>{conversionError}</Text> : null}
        {conversionResult ? (
          <Text style={{ color: colors.text }}>
            {conversionResult.amount.toFixed(2)} {conversionTo} · {conversionFrom === conversionTo
              ? 'same currency; no rate lookup needed'
              : `reference date ${conversionResult.snapshot.date} · ${conversionResult.cached ? 'cached offline' : 'updated online'}`}
          </Text>
        ) : null}
        <Pressable accessibilityRole="button" onPress={() => void convertCurrency()} style={{ minHeight: 44, borderRadius: radii[12], borderWidth: 1, borderColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: colors.accent, fontWeight: '700' }}>Get reference rate</Text>
        </Pressable>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        {currencyCodes.map(code => (
          <View key={code} style={{ flexBasis: layout.isDesktop ? '31%' : '47%', flexGrow: 1, minHeight: 110, borderRadius: radii[16], backgroundColor: colors.elevated, borderWidth: 1, borderColor: colors.border, padding: spacing[16], justifyContent: 'center', gap: 4 }}>
            <Text style={{ color: colors.secondary, fontFamily: typography.mono, fontSize: 10 }}>{code} · SPENT</Text>
            <Text style={{ color: colors.text, fontFamily: typography.heading, fontSize: 24, fontWeight: '800' }}>{spentByCurrency[code]?.toFixed(2) ?? '0.00'}</Text>
            <Text style={{ color: colors.secondary, fontSize: 12 }}>
              Budget {budgetByCurrency[code]?.toFixed(2) ?? '0.00'} · Remaining {((budgetByCurrency[code] ?? 0) - (spentByCurrency[code] ?? 0)).toFixed(2)}
            </Text>
            {(budgetByCurrency[code] ?? 0) > 0 && (spentByCurrency[code] ?? 0) > (budgetByCurrency[code] ?? 0)
              ? <Text style={{ color: colors.error, fontSize: 12, fontWeight: '700' }}>Budget exceeded</Text>
              : null}
          </View>
        ))}
        {currencyCodes.length === 0 ? <Text style={{ color: colors.secondary }}>Create a trip or expense to see wallet totals.</Text> : null}
      </View>
      <View style={{ borderRadius: radii[20], backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, padding: spacing[16], gap: spacing[12] }}>
        <Text style={{ color: colors.text, fontFamily: typography.heading, fontSize: 18 }}>{editingExpenseId ? 'Edit expense' : 'Add expense'}</Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <TextInput value={amount} onChangeText={setAmount} placeholder="Amount" placeholderTextColor={colors.secondary} keyboardType="decimal-pad" style={{ flex: 1, height: 48, borderRadius: radii[12], borderWidth: 1, borderColor: colors.border, color: colors.text, paddingHorizontal: 14 }} />
        </View>
        <Text style={{ color: colors.secondary, fontSize: 11 }}>Expense currency</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {currencyOptions.map(code => (
            <Pressable key={`expense-${code}`} accessibilityRole="button" accessibilityState={{ selected: currency === code }} onPress={() => {
              setCurrency(code);
              setCustomCurrencyTarget(null);
              setCurrencySelectionError(null);
            }} style={{ minHeight: 40, borderRadius: radii.pill, borderWidth: 1, borderColor: currency === code ? colors.accent : colors.border, backgroundColor: currency === code ? colors.accent : colors.surface, paddingHorizontal: 12, justifyContent: 'center' }}>
              <Text style={{ color: currency === code ? colors.onAccent : colors.text, fontSize: 12, fontWeight: '700' }}>{code}</Text>
            </Pressable>
          ))}
          <Pressable accessibilityRole="button" onPress={() => {
            setCustomCurrencyTarget('expense');
            setCurrencySelectionError(null);
          }} style={{ minHeight: 40, borderRadius: radii.pill, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 12, justifyContent: 'center' }}>
            <Text style={{ color: colors.text, fontSize: 12 }}>Other…</Text>
          </Pressable>
        </ScrollView>
        {renderCustomCurrencyEntry('expense')}
        {currencySelectionError && customCurrencyTarget === 'expense' ? <Text accessibilityRole="alert" style={{ color: colors.error }}>{currencySelectionError}</Text> : null}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {categories.map(item => (
            <Pressable key={item} accessibilityRole="button" accessibilityState={{ selected: category === item }} onPress={() => setCategory(item)} style={{ minHeight: 40, borderRadius: radii.pill, borderWidth: 1, borderColor: category === item ? colors.accent : colors.border, backgroundColor: category === item ? colors.accent : colors.surface, paddingHorizontal: 12, justifyContent: 'center' }}>
              <Text style={{ color: category === item ? colors.onAccent : colors.text, textTransform: 'capitalize', fontSize: 12 }}>{item}</Text>
            </Pressable>
          ))}
        </ScrollView>
        <TextInput value={description} onChangeText={setDescription} placeholder="Description" placeholderTextColor={colors.secondary} style={{ height: 48, borderRadius: radii[12], borderWidth: 1, borderColor: colors.border, color: colors.text, paddingHorizontal: 14 }} />
        {trips.length > 0 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            <Pressable accessibilityRole="button" accessibilityState={{ selected: !selectedTripId }} onPress={() => setSelectedTripId('')} style={{ minHeight: 40, borderRadius: radii.pill, borderWidth: 1, borderColor: !selectedTripId ? colors.accent : colors.border, paddingHorizontal: 12, justifyContent: 'center' }}>
              <Text style={{ color: !selectedTripId ? colors.accent : colors.text, fontSize: 12 }}>Unassigned</Text>
            </Pressable>
            {trips.map(trip => (
              <Pressable key={trip.id} accessibilityRole="button" accessibilityState={{ selected: selectedTripId === trip.id }} onPress={() => setSelectedTripId(trip.id)} style={{ minHeight: 40, borderRadius: radii.pill, borderWidth: 1, borderColor: selectedTripId === trip.id ? colors.accent : colors.border, paddingHorizontal: 12, justifyContent: 'center' }}>
                <Text style={{ color: selectedTripId === trip.id ? colors.accent : colors.text, fontSize: 12 }}>{trip.name}</Text>
              </Pressable>
            ))}
          </ScrollView>
        ) : null}
        {error ? <Text accessibilityRole="alert" style={{ color: colors.error }}>{error}</Text> : null}
        <Pressable accessibilityRole="button" onPress={() => void createExpense()} style={{ minHeight: 48, borderRadius: radii[14], backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: colors.onAccent, fontWeight: '800' }}>{editingExpenseId ? 'Save changes' : 'Save expense'}</Text>
        </Pressable>
      </View>
      <View style={{ borderRadius: radii[16], backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, padding: spacing[16], gap: 8 }}>
        <Text style={{ color: colors.text, fontWeight: '700' }}>Category spending by currency</Text>
        {currencyCodes.map(code => {
          const currencyTotal = spentByCurrency[code] ?? 0;
          return (
            <View key={code} style={{ gap: 6, paddingTop: spacing[8] }}>
              <Text style={{ color: colors.accent, fontWeight: '800' }}>{code}</Text>
              {categories.map(item => {
                const amountForCategory = expenses
                  .filter(expense => expense.currency === code && expense.category === item)
                  .reduce((sum, expense) => sum + expense.amount, 0);
                return (
                  <View key={item} style={{ gap: 4 }}>
                    <Text style={{ color: colors.secondary, textTransform: 'capitalize', fontSize: 12 }}>{item} · {amountForCategory.toFixed(2)}</Text>
                    <View style={{ height: 8, borderRadius: 4, backgroundColor: colors.elevated, overflow: 'hidden' }}>
                      <View style={{ height: 8, width: `${currencyTotal ? Math.min(100, (amountForCategory / currencyTotal) * 100) : 0}%`, backgroundColor: colors.accent }} />
                    </View>
                  </View>
                );
              })}
            </View>
          );
        })}
        {currencyCodes.length === 0 ? (
          <Text style={{ color: colors.secondary }}>No spending to chart yet.</Text>
        ) : null}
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
              <Pressable accessibilityRole="button" onPress={() => void removeExpense(expense.id)}>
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
