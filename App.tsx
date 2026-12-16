import AsyncStorage from '@react-native-async-storage/async-storage';
import { StatusBar } from 'expo-status-bar';
import * as Location from 'expo-location';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useColorScheme,
  useWindowDimensions,
} from 'react-native';

type Point = { latitude: number; longitude: number };

const STORAGE_KEYS = {
  fuel: '@velocimetro/fuel-gallons',
  fuelGaugeMax: '@velocimetro/fuel-gauge-max',
  kmPerGallon: '@velocimetro/km-per-gallon',
  fuelConfigured: '@velocimetro/fuel-configured',
};

const DEFAULT_KM_PER_GALLON = 130;

function distanceBetween(a: Point, b: Point) {
  const radians = (value: number) => (value * Math.PI) / 180;
  const dLat = radians(b.latitude - a.latitude);
  const dLon = radians(b.longitude - a.longitude);
  const lat1 = radians(a.latitude);
  const lat2 = radians(b.latitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 6_371_000 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function numberFromInput(value: string) {
  return Number(value.trim().replace(',', '.'));
}

export default function App() {
  const { width, height } = useWindowDimensions();
  const darkMode = useColorScheme() === 'dark';
  const landscape = width > height;
  const compact = width < 380;
  const palette = useMemo(
    () =>
      darkMode
        ? {
            background: '#101211',
            text: '#F2F4F0',
            muted: '#929891',
            card: '#F2F3EF',
            cardText: '#171A18',
            cardMuted: '#666C66',
            cardInset: '#E1E4DF',
            meterOff: '#C7CCC6',
            meterOn: '#171A18',
            surface: '#1B1E1B',
            surfaceMuted: '#9BA19A',
            input: '#282C28',
            border: '#3A3F3A',
            action: '#F2F3EF',
            actionText: '#171A18',
          }
        : {
            background: '#F2F3F0',
            text: '#171A18',
            muted: '#838982',
            card: '#151816',
            cardText: '#F2F4EF',
            cardMuted: '#969C95',
            cardInset: '#252925',
            meterOff: '#454A45',
            meterOn: '#F2F3EF',
            surface: '#FFFFFF',
            surfaceMuted: '#858B84',
            input: '#F0F1EE',
            border: '#E5E7E3',
            action: '#171A18',
            actionText: '#F5F6F2',
          },
    [darkMode],
  );

  const [tracking, setTracking] = useState(false);
  const [speed, setSpeed] = useState(0);
  const [distance, setDistance] = useState(0);
  const [gpsReady, setGpsReady] = useState(false);
  const [clock, setClock] = useState(() => new Date());
  const [unit, setUnit] = useState<'km/h' | 'mph'>('km/h');
  const [fuelGallons, setFuelGallons] = useState(0);
  const [fuelGaugeMax, setFuelGaugeMax] = useState(0);
  const [kmPerGallon, setKmPerGallon] = useState(DEFAULT_KM_PER_GALLON);
  const [fuelConfigured, setFuelConfigured] = useState(false);
  const [storageReady, setStorageReady] = useState(false);
  const [settingsVisible, setSettingsVisible] = useState(false);
  const [fuelDraft, setFuelDraft] = useState('0');
  const [efficiencyDraft, setEfficiencyDraft] = useState(String(DEFAULT_KM_PER_GALLON));

  const subscription = useRef<Location.LocationSubscription | null>(null);
  const lastPoint = useRef<Point | null>(null);
  const distanceRef = useRef(0);
  const fuelRef = useRef(0);
  const kmPerGallonRef = useRef(DEFAULT_KM_PER_GALLON);
  const fuelConfiguredRef = useRef(false);

  useEffect(() => {
    let mounted = true;
    async function loadSettings() {
      try {
        const values = await AsyncStorage.multiGet(Object.values(STORAGE_KEYS));
        const saved = Object.fromEntries(values);
        const fuel = Math.max(0, Number(saved[STORAGE_KEYS.fuel] ?? 0) || 0);
        const efficiency = Math.max(
          1,
          Number(saved[STORAGE_KEYS.kmPerGallon] ?? DEFAULT_KM_PER_GALLON) ||
            DEFAULT_KM_PER_GALLON,
        );
        const gaugeMax = Math.max(
          fuel,
          Number(saved[STORAGE_KEYS.fuelGaugeMax] ?? fuel) || fuel,
        );
        const configured = saved[STORAGE_KEYS.fuelConfigured] === 'true';
        if (!mounted) return;
        fuelRef.current = fuel;
        kmPerGallonRef.current = efficiency;
        fuelConfiguredRef.current = configured;
        setFuelGallons(fuel);
        setFuelGaugeMax(gaugeMax);
        setKmPerGallon(efficiency);
        setFuelConfigured(configured);
        setFuelDraft(fuel.toFixed(2));
        setEfficiencyDraft(String(efficiency));
      } catch {
        // Keep usable defaults if device storage is temporarily unavailable.
      } finally {
        if (mounted) setStorageReady(true);
      }
    }
    void loadSettings();
    return () => {
      mounted = false;
      subscription.current?.remove();
    };
  }, []);

  useEffect(() => {
    if (!storageReady) return;
    void AsyncStorage.multiSet([
      [STORAGE_KEYS.fuel, String(fuelGallons)],
      [STORAGE_KEYS.fuelGaugeMax, String(fuelGaugeMax)],
      [STORAGE_KEYS.kmPerGallon, String(kmPerGallon)],
      [STORAGE_KEYS.fuelConfigured, String(fuelConfigured)],
    ]).catch(() => undefined);
  }, [fuelGallons, fuelGaugeMax, kmPerGallon, fuelConfigured, storageReady]);

  useEffect(() => {
    const timer = setInterval(() => setClock(new Date()), 30_000);
    return () => clearInterval(timer);
  }, []);

  const shownSpeed = unit === 'km/h' ? speed : speed / 1.60934;
  const shownDistance = unit === 'km/h' ? distance / 1000 : distance / 1609.34;
  const shownRange =
    unit === 'km/h'
      ? fuelGallons * kmPerGallon
      : (fuelGallons * kmPerGallon) / 1.60934;
  const distanceUnit = unit === 'km/h' ? 'km' : 'mi';
  const fuelBars =
    fuelConfigured && fuelGaugeMax > 0
      ? Math.max(0, Math.min(6, Math.ceil((fuelGallons / fuelGaugeMax) * 6)))
      : 0;

  async function startTrip() {
    const permission = await Location.requestForegroundPermissionsAsync();
    if (!permission.granted) {
      Alert.alert(
        'Ubicación necesaria',
        'Permite el acceso a la ubicación mientras usas la app para medir velocidad y distancia.',
      );
      return;
    }

    const enabled = await Location.hasServicesEnabledAsync();
    if (!enabled) {
      Alert.alert('Activa la ubicación', 'Enciende el GPS del teléfono e inténtalo otra vez.');
      return;
    }

    setTracking(true);
    setGpsReady(false);
    try {
      subscription.current = await Location.watchPositionAsync(
        {
          accuracy: Location.Accuracy.High,
          timeInterval: 1000,
          distanceInterval: 1,
        },
        (position) => {
          const point = {
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
          };
          setGpsReady(true);
          const metersPerSecond = position.coords.speed;
          if (metersPerSecond != null && metersPerSecond >= 0) {
            setSpeed(metersPerSecond * 3.6);
          }
          if (lastPoint.current) {
            const step = distanceBetween(lastPoint.current, point);
            if (step < 80) {
              distanceRef.current += step;
              setDistance(distanceRef.current);
              if (fuelConfiguredRef.current && fuelRef.current > 0) {
                const used = step / 1000 / kmPerGallonRef.current;
                const remaining = Math.max(0, fuelRef.current - used);
                fuelRef.current = remaining;
                setFuelGallons(remaining);
              }
            }
          }
          lastPoint.current = point;
        },
      );
    } catch {
      setTracking(false);
      Alert.alert(
        'No se pudo iniciar el GPS',
        'Revisa la ubicación del teléfono e inténtalo de nuevo.',
      );
    }
  }

  function stopTrip() {
    subscription.current?.remove();
    subscription.current = null;
    lastPoint.current = null;
    setTracking(false);
    setGpsReady(false);
    setSpeed(0);
  }

  function resetTrip() {
    if (tracking) stopTrip();
    distanceRef.current = 0;
    setDistance(0);
    setSpeed(0);
  }

  function openSettings() {
    setFuelDraft(fuelConfigured ? fuelGallons.toFixed(2) : '0');
    setEfficiencyDraft(String(kmPerGallon));
    setSettingsVisible(true);
  }

  function saveSettings() {
    const nextFuel = numberFromInput(fuelDraft);
    const nextEfficiency = numberFromInput(efficiencyDraft);
    if (!Number.isFinite(nextFuel) || nextFuel < 0) {
      Alert.alert('Revisa la gasolina', 'Escribe una cantidad válida de galones, desde 0.');
      return;
    }
    if (!Number.isFinite(nextEfficiency) || nextEfficiency <= 0) {
      Alert.alert('Revisa el rendimiento', 'Escribe un valor válido de kilómetros por galón.');
      return;
    }
    fuelRef.current = nextFuel;
    kmPerGallonRef.current = nextEfficiency;
    fuelConfiguredRef.current = true;
    setFuelGallons(nextFuel);
    setFuelGaugeMax(nextFuel);
    setKmPerGallon(nextEfficiency);
    setFuelConfigured(true);
    setSettingsVisible(false);
  }

  const dialSize = landscape
    ? Math.min(height * 0.67, width * 0.42)
    : Math.min(width - 42, 350);
  const centerX = dialSize / 2;
  const centerY = dialSize * 0.48;
  const radius = dialSize * 0.43;
  const tickCount = 31;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: palette.background }]}>
      <StatusBar style={darkMode ? 'light' : 'dark'} />
      <ScrollView
        contentContainerStyle={[
          styles.content,
          landscape && styles.contentLandscape,
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.header, landscape && styles.headerLandscape]}>
          <View>
            <Text style={[styles.eyebrow, { color: palette.muted }]}>EN RUTA</Text>
            <Text style={[styles.title, { color: palette.text }]}>Velocímetro</Text>
          </View>
          <View style={styles.headerActions}>
            <Text style={[styles.clock, { color: palette.text }]}>
              {clock.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Cambiar unidad. Actual: ${unit}`}
              onPress={() => setUnit(unit === 'km/h' ? 'mph' : 'km/h')}
              style={[styles.unitToggle, { backgroundColor: darkMode ? '#242724' : '#E6E8E4' }]}
            >
              <Text style={[styles.unitText, { color: palette.text }]}>{unit}</Text>
              <Text style={[styles.chevron, { color: palette.muted }]}>⌄</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Abrir ajustes de gasolina"
              onPress={openSettings}
              style={[styles.settingsButton, { backgroundColor: darkMode ? '#242724' : '#E6E8E4' }]}
            >
              <Text style={[styles.settingsIcon, { color: palette.text }]}>⚙</Text>
            </Pressable>
          </View>
        </View>

        <View style={[styles.mainLayout, landscape && styles.mainLayoutLandscape]}>
          <View
            style={[
              styles.speedCard,
              landscape && styles.speedCardLandscape,
              { backgroundColor: palette.card },
            ]}
          >
            <View style={styles.cardTopRow}>
              <View style={styles.gpsLabel}>
                <View
                  style={[
                    styles.gpsDot,
                    { backgroundColor: gpsReady ? (darkMode ? '#171A18' : '#F2F3EF') : palette.cardMuted },
                  ]}
                />
                <Text style={[styles.gpsText, { color: palette.cardMuted }]}>
                  {gpsReady ? 'GPS ACTIVO' : tracking ? 'BUSCANDO GPS' : 'GPS LISTO'}
                </Text>
              </View>
              <Text style={[styles.cardCaption, { color: palette.cardMuted }]}>VELOCIDAD ACTUAL</Text>
            </View>

            <View style={[styles.dial, { width: dialSize, height: dialSize * 0.86 }]}>
              {Array.from({ length: tickCount }, (_, index) => {
                const angle = (135 + (270 * index) / (tickCount - 1)) * (Math.PI / 180);
                const major = index % 5 === 0;
                const x = centerX + Math.cos(angle) * radius;
                const y = centerY + Math.sin(angle) * radius;
                const active = index <= Math.round((shownSpeed / 180) * (tickCount - 1));
                return (
                  <View
                    key={index}
                    style={[
                      styles.tick,
                      {
                        left: x - (major ? 1.5 : 1),
                        top: y - (major ? 8 : 5),
                        height: major ? 16 : 10,
                        backgroundColor: active ? palette.meterOn : palette.meterOff,
                      },
                    ]}
                  />
                );
              })}
              <View style={[styles.speedReadout, { top: dialSize * 0.24 }]}>
                <Text
                  adjustsFontSizeToFit
                  numberOfLines={1}
                  style={[styles.speedNumber, { color: palette.cardText, fontSize: landscape ? 76 : compact ? 78 : 92 }]}
                >
                  {Math.round(shownSpeed)}
                </Text>
                <Text style={[styles.speedUnit, { color: palette.cardMuted }]}>{unit}</Text>
              </View>
              <View style={[styles.dialFootnote, { top: dialSize * 0.60 }]}>
                <Text style={[styles.dialHint, { color: palette.cardMuted }]}>
                  {tracking && !gpsReady ? 'ESPERANDO SEÑAL' : 'MÁX. 180'}
                </Text>
              </View>
            </View>
          </View>

          <View style={[styles.infoColumn, landscape && styles.infoColumnLandscape]}>
            <View style={[styles.infoCard, { backgroundColor: palette.surface }]}>
              <View style={styles.infoCopy}>
                <Text style={[styles.infoLabel, { color: palette.surfaceMuted }]}>DISTANCIA RECORRIDA</Text>
                <View style={styles.valueRow}>
                  <Text style={[styles.distanceValue, { color: palette.text }]}>{shownDistance.toFixed(2)}</Text>
                  <Text style={[styles.valueUnit, { color: palette.muted }]}>{distanceUnit}</Text>
                </View>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Reiniciar distancia del recorrido"
                onPress={resetTrip}
                style={[styles.resetButton, { backgroundColor: palette.background }]}
              >
                <Text style={[styles.resetIcon, { color: palette.text }]}>↺</Text>
              </Pressable>
            </View>

            <View style={[styles.fuelCard, { backgroundColor: palette.surface }]}>
              <View style={styles.fuelTopRow}>
                <View>
                  <Text style={[styles.infoLabel, { color: palette.surfaceMuted }]}>GASOLINA ESTIMADA</Text>
                  <View style={styles.valueRow}>
                    <Text style={[styles.fuelValue, { color: palette.text }]}>
                      {fuelConfigured ? fuelGallons.toFixed(2) : '—'}
                    </Text>
                    <Text style={[styles.valueUnit, { color: palette.muted }]}>gal</Text>
                  </View>
                </View>
                <View style={styles.rangeCopy}>
                  <Text style={[styles.rangeValue, { color: palette.text }]}>
                    {fuelConfigured ? Math.floor(shownRange) : '—'}
                  </Text>
                  <Text style={[styles.infoLabel, { color: palette.surfaceMuted }]}>
                    {fuelConfigured ? `${distanceUnit} aprox.` : 'AJUSTA EN ⚙'}
                  </Text>
                </View>
              </View>
              <View style={styles.fuelBars} accessibilityLabel="Nivel estimado de gasolina">
                {Array.from({ length: 6 }, (_, index) => (
                  <View
                    key={index}
                    style={[
                      styles.fuelBar,
                      { backgroundColor: index < fuelBars ? palette.text : palette.border },
                    ]}
                  />
                ))}
              </View>
              <Text style={[styles.fuelNote, { color: palette.surfaceMuted }]}>
                Estimación según {kmPerGallon} km por galón
              </Text>
            </View>

            <View style={[styles.temperatureCard, { backgroundColor: palette.surface }]}>
              <View>
                <Text style={[styles.infoLabel, { color: palette.surfaceMuted }]}>TEMPERATURA DEL CELULAR</Text>
                <View style={styles.valueRow}>
                  <Text style={[styles.temperatureValue, { color: palette.text }]}>—</Text>
                  <Text style={[styles.valueUnit, { color: palette.muted }]}>°C</Text>
                </View>
              </View>
              <Text style={[styles.temperatureNote, { color: palette.surfaceMuted }]}>No disponible en Expo Go</Text>
            </View>

            <Pressable
              accessibilityRole="button"
              onPress={tracking ? stopTrip : startTrip}
              style={({ pressed }) => [
                styles.actionButton,
                { backgroundColor: palette.action },
                pressed && styles.actionPressed,
              ]}
            >
              <View style={[styles.actionDot, { backgroundColor: tracking ? '#E57870' : (darkMode ? '#171A18' : '#F2F3EF') }]} />
              <Text style={[styles.actionText, { color: palette.actionText }]}>
                {tracking ? 'Terminar recorrido' : 'Iniciar recorrido'}
              </Text>
              <Text style={[styles.actionArrow, { color: palette.actionText }]}>{tracking ? '■' : '→'}</Text>
            </Pressable>
          </View>
        </View>

        <Text style={[styles.footerNote, { color: palette.muted }]}>
          GPS sin internet · La gasolina es aproximada
        </Text>
      </ScrollView>

      <Modal
        animationType="fade"
        transparent
        visible={settingsVisible}
        onRequestClose={() => setSettingsVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <SafeAreaView style={[styles.modalSafe, { backgroundColor: palette.background }]}>
            <ScrollView contentContainerStyle={styles.modalContent} keyboardShouldPersistTaps="handled">
              <View style={styles.modalHeader}>
                <View>
                  <Text style={[styles.eyebrow, { color: palette.muted }]}>PERSONALIZA TU MEDICIÓN</Text>
                  <Text style={[styles.modalTitle, { color: palette.text }]}>Ajustes</Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Cerrar ajustes"
                  onPress={() => setSettingsVisible(false)}
                  style={[styles.closeButton, { backgroundColor: darkMode ? '#242724' : '#E6E8E4' }]}
                >
                  <Text style={[styles.closeText, { color: palette.text }]}>×</Text>
                </Pressable>
              </View>

              <View style={[styles.settingCard, { backgroundColor: palette.surface }]}>
                <Text style={[styles.settingLabel, { color: palette.text }]}>Rendimiento de tu moto</Text>
                <Text style={[styles.settingHint, { color: palette.surfaceMuted }]}>Kilómetros recorridos por galón</Text>
                <View style={styles.inputRow}>
                  <TextInput
                    accessibilityLabel="Rendimiento en kilómetros por galón"
                    keyboardType="decimal-pad"
                    onChangeText={setEfficiencyDraft}
                    value={efficiencyDraft}
                    style={[styles.settingInput, { backgroundColor: palette.input, color: palette.text }]}
                  />
                  <Text style={[styles.inputUnit, { color: palette.muted }]}>km/gal</Text>
                </View>
              </View>

              <View style={[styles.settingCard, { backgroundColor: palette.surface }]}>
                <Text style={[styles.settingLabel, { color: palette.text }]}>Gasolina actual</Text>
                <Text style={[styles.settingHint, { color: palette.surfaceMuted }]}>Actualízala al cargar combustible</Text>
                <View style={styles.inputRow}>
                  <TextInput
                    accessibilityLabel="Galones de gasolina actuales"
                    keyboardType="decimal-pad"
                    onChangeText={setFuelDraft}
                    value={fuelDraft}
                    style={[styles.settingInput, { backgroundColor: palette.input, color: palette.text }]}
                  />
                  <Text style={[styles.inputUnit, { color: palette.muted }]}>galones</Text>
                </View>
              </View>

              <Text style={[styles.settingsDisclaimer, { color: palette.muted }]}>
                El consumo se descuenta según la distancia medida por GPS. Es una referencia, no una lectura del tanque.
              </Text>

              <Pressable
                accessibilityRole="button"
                onPress={saveSettings}
                style={[styles.saveButton, { backgroundColor: palette.action }]}
              >
                <Text style={[styles.saveText, { color: palette.actionText }]}>Guardar ajustes</Text>
              </Pressable>
            </ScrollView>
          </SafeAreaView>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: { flexGrow: 1, paddingHorizontal: 21, paddingTop: 12, paddingBottom: 20 },
  contentLandscape: { paddingHorizontal: 16, paddingTop: 5, paddingBottom: 8 },
  header: { minHeight: 66, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 },
  headerLandscape: { minHeight: 47, marginBottom: 7 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  clock: { minWidth: 48, textAlign: 'center', fontSize: 16, fontWeight: '500', fontVariant: ['tabular-nums'] },
  eyebrow: { fontSize: 9, letterSpacing: 1.8, fontWeight: '700', marginBottom: 3 },
  title: { fontSize: 23, fontWeight: '700', letterSpacing: -0.6 },
  unitToggle: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 13, paddingVertical: 9, borderRadius: 20 },
  unitText: { fontSize: 12, fontWeight: '700' },
  chevron: { fontSize: 14, marginTop: -4 },
  settingsButton: { width: 39, height: 39, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  settingsIcon: { fontSize: 18 },
  mainLayout: { gap: 14 },
  mainLayoutLandscape: { flex: 1, minHeight: 0, flexDirection: 'row', alignItems: 'stretch', gap: 12 },
  speedCard: { borderRadius: 26, paddingTop: 18, paddingBottom: 10, overflow: 'hidden' },
  speedCardLandscape: { flex: 1.08, paddingTop: 11, paddingBottom: 0, justifyContent: 'center' },
  cardTopRow: { paddingHorizontal: 19, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  gpsLabel: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  gpsDot: { width: 7, height: 7, borderRadius: 5 },
  gpsText: { fontSize: 9, letterSpacing: 1.1, fontWeight: '700' },
  cardCaption: { fontSize: 8, letterSpacing: 1.2, fontWeight: '700' },
  dial: { alignSelf: 'center', position: 'relative', marginTop: 2 },
  tick: { width: 2, position: 'absolute', borderRadius: 2 },
  speedReadout: { position: 'absolute', left: 14, right: 14, alignItems: 'center' },
  speedNumber: { fontWeight: '300', letterSpacing: -5, lineHeight: 96 },
  speedUnit: { marginTop: -3, fontSize: 12, fontWeight: '600', letterSpacing: 1 },
  dialFootnote: { position: 'absolute', width: '100%', alignItems: 'center' },
  dialHint: { fontSize: 8, letterSpacing: 1.2, fontWeight: '700' },
  infoColumn: { gap: 10 },
  infoColumnLandscape: { flex: 0.92, justifyContent: 'center', gap: 8 },
  infoCard: { minHeight: 80, borderRadius: 18, paddingVertical: 12, paddingHorizontal: 15, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  infoCopy: { gap: 2 },
  infoLabel: { fontSize: 8, letterSpacing: 1.05, fontWeight: '700' },
  valueRow: { flexDirection: 'row', alignItems: 'baseline', gap: 5 },
  distanceValue: { fontSize: 27, fontWeight: '600', letterSpacing: -0.8 },
  valueUnit: { fontSize: 11, fontWeight: '600' },
  resetButton: { width: 37, height: 37, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  resetIcon: { fontSize: 22, lineHeight: 26 },
  fuelCard: { borderRadius: 18, paddingVertical: 12, paddingHorizontal: 15 },
  fuelTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  fuelValue: { fontSize: 24, fontWeight: '600', letterSpacing: -0.7 },
  rangeCopy: { alignItems: 'flex-end', gap: 2 },
  rangeValue: { fontSize: 19, fontWeight: '600', letterSpacing: -0.4 },
  fuelBars: { flexDirection: 'row', gap: 5, marginTop: 10 },
  fuelBar: { flex: 1, height: 6, borderRadius: 4 },
  fuelNote: { fontSize: 9, marginTop: 7 },
  temperatureCard: { minHeight: 66, borderRadius: 18, paddingVertical: 10, paddingHorizontal: 15, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  temperatureValue: { fontSize: 22, fontWeight: '600', letterSpacing: -0.5 },
  temperatureNote: { maxWidth: 102, fontSize: 9, lineHeight: 13, textAlign: 'right' },
  actionButton: { height: 54, borderRadius: 17, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  actionPressed: { opacity: 0.82, transform: [{ scale: 0.99 }] },
  actionDot: { width: 8, height: 8, borderRadius: 5 },
  actionText: { fontSize: 14, fontWeight: '600' },
  actionArrow: { fontSize: 16, marginLeft: 2 },
  footerNote: { fontSize: 9, textAlign: 'center', marginTop: 10 },
  modalBackdrop: { flex: 1 },
  modalSafe: { flex: 1 },
  modalContent: { flexGrow: 1, paddingHorizontal: 22, paddingTop: 20, paddingBottom: 24, gap: 12 },
  modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 3 },
  modalTitle: { fontSize: 26, fontWeight: '700', letterSpacing: -0.7 },
  closeButton: { width: 40, height: 40, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  closeText: { fontSize: 27, lineHeight: 30, fontWeight: '300' },
  settingCard: { borderRadius: 18, padding: 16 },
  settingLabel: { fontSize: 15, fontWeight: '700' },
  settingHint: { fontSize: 11, marginTop: 3 },
  inputRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 12 },
  settingInput: { height: 48, flex: 1, borderRadius: 13, paddingHorizontal: 14, fontSize: 17, fontWeight: '600' },
  inputUnit: { width: 58, fontSize: 12, fontWeight: '600' },
  settingsDisclaimer: { fontSize: 11, lineHeight: 17, marginHorizontal: 2 },
  saveButton: { height: 54, borderRadius: 17, alignItems: 'center', justifyContent: 'center', marginTop: 2 },
  saveText: { fontSize: 14, fontWeight: '700' },
});
