import AsyncStorage from '@react-native-async-storage/async-storage';
import * as NavigationBar from 'expo-navigation-bar';
import { StatusBar } from 'expo-status-bar';
import * as Location from 'expo-location';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Modal,
  Platform,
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
  tankCapacity: '@velocimetro/tank-capacity-gallons',
  kmPerGallon: '@velocimetro/km-per-gallon',
  fuelConfigured: '@velocimetro/fuel-configured',
  oilIntervalDays: '@velocimetro/oil-interval-days',
  oilLastChangeAt: '@velocimetro/oil-last-change-at',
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
  const palette = useMemo(
    () =>
      darkMode
        ? {
            background: '#101211',
            text: '#F2F4F0',
            muted: '#929891',
            card: '#F2F3EF',
            cardText: '#F7F8F5',
            cardMuted: '#C7CCC8',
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
            cardText: '#171A18',
            cardMuted: '#555B56',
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
  const unit = 'km/h' as const;
  const [fuelGallons, setFuelGallons] = useState(0);
  const [fuelGaugeMax, setFuelGaugeMax] = useState(0);
  const [kmPerGallon, setKmPerGallon] = useState(DEFAULT_KM_PER_GALLON);
  const [fuelConfigured, setFuelConfigured] = useState(false);
  const [oilIntervalDays, setOilIntervalDays] = useState(0);
  const [oilLastChangeAt, setOilLastChangeAt] = useState(0);
  const [storageReady, setStorageReady] = useState(false);
  const [settingsVisible, setSettingsVisible] = useState(false);
  const [fuelDraft, setFuelDraft] = useState('0');
  const [tankCapacityDraft, setTankCapacityDraft] = useState('');
  const [efficiencyDraft, setEfficiencyDraft] = useState(String(DEFAULT_KM_PER_GALLON));
  const [oilIntervalDraft, setOilIntervalDraft] = useState('');
  const [oilDaysSinceDraft, setOilDaysSinceDraft] = useState('');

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
        const savedCapacity = Number(saved[STORAGE_KEYS.tankCapacity] ?? saved[STORAGE_KEYS.fuelGaugeMax] ?? fuel) || fuel;
        const gaugeMax = Math.max(fuel, savedCapacity);
        const configured = saved[STORAGE_KEYS.fuelConfigured] === 'true';
        const savedOilInterval = Math.max(0, Number(saved[STORAGE_KEYS.oilIntervalDays] ?? 0) || 0);
        const savedOilDate = Math.max(0, Number(saved[STORAGE_KEYS.oilLastChangeAt] ?? 0) || 0);
        if (!mounted) return;
        fuelRef.current = fuel;
        kmPerGallonRef.current = efficiency;
        fuelConfiguredRef.current = configured;
        setFuelGallons(fuel);
        setFuelGaugeMax(gaugeMax);
        setKmPerGallon(efficiency);
        setFuelConfigured(configured);
        setOilIntervalDays(savedOilInterval);
        setOilLastChangeAt(savedOilDate);
        setFuelDraft(fuel.toFixed(2));
        setTankCapacityDraft(gaugeMax ? String(gaugeMax) : '');
        setEfficiencyDraft(String(efficiency));
        setOilIntervalDraft(savedOilInterval ? String(savedOilInterval) : '');
        setOilDaysSinceDraft(savedOilDate ? String(Math.floor((Date.now() - savedOilDate) / 86_400_000)) : '');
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
      [STORAGE_KEYS.tankCapacity, String(fuelGaugeMax)],
      [STORAGE_KEYS.kmPerGallon, String(kmPerGallon)],
      [STORAGE_KEYS.fuelConfigured, String(fuelConfigured)],
      [STORAGE_KEYS.oilIntervalDays, String(oilIntervalDays)],
      [STORAGE_KEYS.oilLastChangeAt, String(oilLastChangeAt)],
    ]).catch(() => undefined);
  }, [fuelGallons, fuelGaugeMax, kmPerGallon, fuelConfigured, oilIntervalDays, oilLastChangeAt, storageReady]);

  useEffect(() => {
    const timer = setInterval(() => setClock(new Date()), 30_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (Platform.OS === 'android') {
      void NavigationBar.setVisibilityAsync('hidden').catch(() => undefined);
    }
  }, []);

  const shownSpeed = speed;
  const shownDistance = distance / 1000;
  const distanceUnit = 'km';
  const estimatedRangeKm = Math.floor(fuelGallons * kmPerGallon);
  const fuelLevel = fuelConfigured && fuelGaugeMax > 0
    ? Math.max(0, Math.min(1, fuelGallons / fuelGaugeMax))
    : 0;
  const fuelBarsLit = Math.round(fuelLevel * 5);
  const warningLights = [50, 56, 62, 68, 74].filter((threshold) => shownSpeed >= threshold).length;
  const alertSpeed = shownSpeed >= 80;
  const arrowColor = alertSpeed ? '#E53935' : shownSpeed < 1 ? '#49AE31' : (darkMode ? '#AEB4B9' : '#5C6267');
  const trackColor = darkMode ? '#41464D' : '#C5C8CB';
  const activeBarColor = alertSpeed ? '#E53935' : darkMode ? '#FAFAF8' : '#171A18';
  const fuelBarColor = darkMode ? '#FAFAF8' : '#171A18';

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
    distanceRef.current = 0;
    setDistance(0);
    setSpeed(0);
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

  function openSettings() {
    setFuelDraft(fuelConfigured ? fuelGallons.toFixed(2) : '0');
    setTankCapacityDraft(fuelGaugeMax ? String(fuelGaugeMax) : '');
    setEfficiencyDraft(String(kmPerGallon));
    setOilIntervalDraft(oilIntervalDays ? String(oilIntervalDays) : '');
    setOilDaysSinceDraft(oilLastChangeAt ? String(Math.floor((Date.now() - oilLastChangeAt) / 86_400_000)) : '');
    setSettingsVisible(true);
  }

  function saveSettings() {
    const nextFuel = numberFromInput(fuelDraft);
    const nextCapacity = tankCapacityDraft.trim() ? numberFromInput(tankCapacityDraft) : 0;
    const nextEfficiency = numberFromInput(efficiencyDraft);
    const nextOilInterval = oilIntervalDraft.trim() ? numberFromInput(oilIntervalDraft) : 0;
    const nextOilDaysSince = oilDaysSinceDraft.trim() ? numberFromInput(oilDaysSinceDraft) : 0;
    if (!Number.isFinite(nextFuel) || nextFuel < 0) {
      Alert.alert('Revisa la gasolina', 'Escribe una cantidad válida de galones, desde 0.');
      return;
    }
    if (!Number.isFinite(nextCapacity) || nextCapacity <= 0) {
      Alert.alert('Revisa el tanque', 'Indica cuántos galones caben cuando llenas el tanque.');
      return;
    }
    if (nextFuel > nextCapacity) {
      Alert.alert('Revisa los galones', 'Los galones actuales no pueden superar la capacidad total del tanque.');
      return;
    }
    if (!Number.isFinite(nextEfficiency) || nextEfficiency <= 0) {
      Alert.alert('Revisa el rendimiento', 'Escribe un valor válido de kilómetros por galón.');
      return;
    }
    if (!Number.isFinite(nextOilInterval) || nextOilInterval < 0 || (nextOilInterval > 0 && !Number.isInteger(nextOilInterval))) {
      Alert.alert('Revisa el intervalo', 'Escribe un intervalo de aceite en días enteros, o déjalo vacío.');
      return;
    }
    if (!Number.isFinite(nextOilDaysSince) || nextOilDaysSince < 0 || !Number.isInteger(nextOilDaysSince)) {
      Alert.alert('Revisa los días', 'Escribe cuántos días han pasado desde el último cambio, usando un número entero.');
      return;
    }
    fuelRef.current = nextFuel;
    kmPerGallonRef.current = nextEfficiency;
    fuelConfiguredRef.current = true;
    setFuelGallons(nextFuel);
    setFuelGaugeMax(nextCapacity);
    setKmPerGallon(nextEfficiency);
    setFuelConfigured(true);
    setOilIntervalDays(nextOilInterval);
    setOilLastChangeAt(oilDaysSinceDraft.trim() ? Date.now() - nextOilDaysSince * 86_400_000 : oilLastChangeAt);
    setSettingsVisible(false);
  }

  function registerOilChangeToday() {
    setOilLastChangeAt(Date.now());
    setOilDaysSinceDraft('0');
  }

  const speedBands = [10, 20, 30, 50, 70, 150];
  const oilDaysRemaining = oilIntervalDays > 0 && oilLastChangeAt > 0
    ? Math.max(0, oilIntervalDays - Math.floor((clock.getTime() - oilLastChangeAt) / 86_400_000))
    : null;
  const [blinkOn, setBlinkOn] = useState(true);

  useEffect(() => {
    const timer = setInterval(() => setBlinkOn((visible) => !visible), 500);
    return () => clearInterval(timer);
  }, []);

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: palette.background }]}>
      <StatusBar hidden />
      <ScrollView contentContainerStyle={[styles.content, landscape && styles.contentLandscape]} showsVerticalScrollIndicator={false}>
        <View style={[styles.dashboard, { backgroundColor: darkMode ? '#050505' : '#F5F5F3' }]}>
          <View style={styles.instrumentTop}>
            <View style={styles.arrowSlot} accessibilityLabel="Indicador de velocidad">
              <Text style={[styles.turnIndicator, { color: arrowColor, opacity: shownSpeed < 1 && !blinkOn ? 0.25 : 1 }]}>◀</Text>
              <View style={styles.indicatorLights}>
                {Array.from({ length: 5 }, (_, index) => <View key={index} style={[styles.indicatorLight, { backgroundColor: index < warningLights ? (alertSpeed ? '#E53935' : '#F0B323') : darkMode ? '#25292C' : '#D5D7D8' }]} />)}
              </View>
            </View>
            <View style={styles.distanceReadout}>
              <Text style={[styles.distanceLabel, { color: palette.cardText }]}>DISTANCIA</Text>
              <Text style={[styles.distanceValue, { color: palette.cardText }]}>{shownDistance.toFixed(2)} {distanceUnit.toUpperCase()}</Text>
              {oilIntervalDays > 0 && <Text style={[styles.oilDashboardNote, { color: palette.cardMuted }]}>
                {oilDaysRemaining === null ? 'REGISTRA EL ÚLTIMO CAMBIO' : oilDaysRemaining === 0 ? 'ACEITE · REVISAR' : `ACEITE · ${oilDaysRemaining} DÍAS`}
              </Text>}
            </View>
            <View style={[styles.arrowSlot, styles.arrowSlotRight]} accessibilityLabel="Indicador de velocidad">
              <Text style={[styles.turnIndicator, { color: arrowColor, opacity: shownSpeed < 1 && !blinkOn ? 0.25 : 1 }]}>▶</Text>
              <View style={styles.indicatorLights}>
                {Array.from({ length: 5 }, (_, index) => <View key={index} style={[styles.indicatorLight, { backgroundColor: index < warningLights ? (alertSpeed ? '#E53935' : '#F0B323') : darkMode ? '#25292C' : '#D5D7D8' }]} />)}
              </View>
            </View>
          </View>

          <View style={styles.speedScaleRow}>
            {speedBands.map((mark) => <Text key={mark} style={[styles.speedMark, { color: palette.cardText }]}>{mark}</Text>)}
          </View>
          <View style={styles.speedTrackArea} accessibilityLabel={`Velocidad ${Math.round(shownSpeed)} ${unit}`}>
            <View style={[styles.speedTail, { backgroundColor: trackColor }]}>
              <View style={[styles.speedTailFill, { height: `${Math.max(0, Math.min(1, shownSpeed / speedBands[0])) * 100}%`, backgroundColor: activeBarColor }]} />
            </View>
            <View style={styles.speedSegments}>
              {speedBands.map((mark, index) => {
                const lower = index === 0 ? 0 : speedBands[index - 1];
                const fill = Math.max(0, Math.min(1, (shownSpeed - lower) / (mark - lower)));
                return <View key={mark} style={[styles.segment, { backgroundColor: trackColor }]}>
                  <View style={[styles.segmentFill, { width: `${fill * 100}%`, backgroundColor: activeBarColor }]} />
                </View>;
              })}
            </View>
          </View>

          <View style={styles.readoutsRow}>
            <View style={styles.speedReadout}>
              <Text adjustsFontSizeToFit numberOfLines={1} style={[styles.speedNumber, { color: palette.cardText, fontSize: landscape ? 76 : 64 }]}>{Math.round(shownSpeed)} <Text style={styles.speedUnit}>KM/H</Text></Text>
              <Text style={[styles.gpsText, { color: palette.cardMuted }]}>{gpsReady ? 'GPS ACTIVO' : tracking ? 'BUSCANDO GPS' : 'GPS LISTO'}</Text>
            </View>
            <View style={styles.fuelMini} accessibilityLabel={fuelConfigured ? `Gasolina estimada: ${fuelGallons.toFixed(1)} galones, autonomía aproximada ${estimatedRangeKm} kilómetros` : 'Configura la gasolina en ajustes'}>
              <Text style={[styles.fuelMiniLabel, { color: palette.cardText }]}>GASOLINA</Text>
              <View style={styles.fuelMiniBars}>
                {Array.from({ length: 5 }, (_, index) => <View key={index} style={[styles.fuelMiniBar, { backgroundColor: index < fuelBarsLit ? fuelBarColor : trackColor }]} />)}
              </View>
              <Text style={[styles.fuelMiniValue, { color: palette.cardMuted }]}>{fuelConfigured ? `${estimatedRangeKm} KM · ${fuelGallons.toFixed(1)} GAL` : 'AJUSTA EN ⚙'}</Text>
            </View>
          </View>

          <View style={styles.controlsRow}>
            <View style={styles.leftControls}>
              <Pressable accessibilityRole="button" accessibilityLabel="Abrir configuraciones de gasolina" onPress={openSettings} style={styles.settingsButton}>
                <Text style={[styles.settingsIcon, { color: palette.cardText }]}>⚙︎</Text>
              </Pressable>
              <Pressable accessibilityRole="button" onPress={tracking ? stopTrip : startTrip} style={styles.tripButton}>
                <Text style={[styles.tripButtonText, { color: palette.cardText }]}>{tracking ? 'DETENER' : 'INICIAR'}</Text>
              </Pressable>
            </View>
            <Text style={[styles.clock, { color: palette.cardText }]}>{clock.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</Text>
          </View>
        </View>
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
                <Text style={[styles.settingLabel, { color: palette.text }]}>Capacidad total del tanque</Text>
                <Text style={[styles.settingHint, { color: palette.surfaceMuted }]}>Galones que entran cuando lo llenas</Text>
                <View style={styles.inputRow}>
                  <TextInput
                    accessibilityLabel="Capacidad total del tanque en galones"
                    keyboardType="decimal-pad"
                    onChangeText={setTankCapacityDraft}
                    placeholder="Ej. 3.5"
                    placeholderTextColor={palette.muted}
                    value={tankCapacityDraft}
                    style={[styles.settingInput, { backgroundColor: palette.input, color: palette.text }]}
                  />
                  <Text style={[styles.inputUnit, { color: palette.muted }]}>galones</Text>
                </View>
              </View>

              <View style={[styles.settingCard, { backgroundColor: palette.surface }]}>
                <Text style={[styles.settingLabel, { color: palette.text }]}>Gasolina actual</Text>
                <Text style={[styles.settingHint, { color: palette.surfaceMuted }]}>Galones que calculas que quedan</Text>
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

              <View style={[styles.settingCard, { backgroundColor: palette.surface }]}>
                <Text style={[styles.settingLabel, { color: palette.text }]}>Mantenimiento de aceite</Text>
                <Text style={[styles.settingHint, { color: palette.surfaceMuted }]}>Configúralo según el manual de tu moto</Text>
                <View style={styles.inputRow}>
                  <TextInput
                    accessibilityLabel="Intervalo de cambio de aceite en días"
                    keyboardType="number-pad"
                    onChangeText={setOilIntervalDraft}
                    placeholder="Ej. 90"
                    placeholderTextColor={palette.muted}
                    value={oilIntervalDraft}
                    style={[styles.settingInput, { backgroundColor: palette.input, color: palette.text }]}
                  />
                  <Text style={[styles.inputUnit, { color: palette.muted }]}>días</Text>
                </View>
                <Text style={[styles.settingHint, { color: palette.surfaceMuted, marginTop: 13 }]}>Días desde el último cambio</Text>
                <View style={styles.inputRow}>
                  <TextInput
                    accessibilityLabel="Días desde el último cambio de aceite"
                    keyboardType="number-pad"
                    onChangeText={setOilDaysSinceDraft}
                    placeholder="Ej. 25"
                    placeholderTextColor={palette.muted}
                    value={oilDaysSinceDraft}
                    style={[styles.settingInput, { backgroundColor: palette.input, color: palette.text }]}
                  />
                  <Text style={[styles.inputUnit, { color: palette.muted }]}>días</Text>
                </View>
                <Pressable accessibilityRole="button" onPress={registerOilChangeToday} style={styles.oilRegisterButton}>
                  <Text style={[styles.oilRegisterText, { color: palette.text }]}>Registrar cambio hoy</Text>
                </Pressable>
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
  content: { flexGrow: 1, padding: 8 },
  contentLandscape: { paddingTop: 4, paddingBottom: 4, paddingLeft: 4, paddingRight: 28 },
  dashboard: { flex: 1, minHeight: 320, paddingHorizontal: 22, paddingTop: 18, paddingBottom: 14, justifyContent: 'space-between' },
  instrumentTop: { minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  arrowSlot: { width: 74, minHeight: 58, alignItems: 'flex-start', justifyContent: 'center', position: 'relative' },
  arrowSlotRight: { alignItems: 'flex-end' },
  distanceReadout: { alignItems: 'center', justifyContent: 'center', flex: 1 },
  distanceLabel: { fontSize: 13, letterSpacing: 1.8, fontWeight: '700' },
  distanceValue: { fontSize: 22, fontWeight: '700', letterSpacing: 0.4, fontVariant: ['tabular-nums'] },
  oilDashboardNote: { marginTop: 3, fontSize: 9, letterSpacing: 1, fontWeight: '700' },
  turnIndicator: { fontSize: 42, lineHeight: 46, fontWeight: '800' },
  indicatorLights: { position: 'absolute', left: 4, bottom: 1, flexDirection: 'row', alignItems: 'center', gap: 3 },
  indicatorLight: { width: 6, height: 6, borderRadius: 3 },
  speedScaleRow: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 5, marginBottom: 3, paddingLeft: 2 },
  speedMark: { flex: 1, textAlign: 'right', paddingRight: 3, fontSize: 15, lineHeight: 19, fontWeight: '700', fontFamily: 'monospace', fontVariant: ['tabular-nums'] },
  speedTrackArea: { width: '100%', height: 54, position: 'relative' },
  speedSegments: { flexDirection: 'row', gap: 4, height: 54, width: '100%', paddingLeft: 4 },
  segment: { flex: 1, overflow: 'hidden', justifyContent: 'flex-start', zIndex: 1, transform: [{ skewX: '-7deg' }] },
  segmentFill: { height: '100%' },
  speedTail: { position: 'absolute', width: 16, height: 78, left: -10, top: 0, transform: [{ skewX: '-20deg' }], overflow: 'hidden', zIndex: 0 },
  speedTailFill: { position: 'absolute', width: '100%', bottom: 0 },
  readoutsRow: { minHeight: 115, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 8 },
  speedReadout: { alignItems: 'flex-start', flexShrink: 1 },
  speedNumber: { fontWeight: '800', fontStyle: 'italic', letterSpacing: -1.8, fontVariant: ['tabular-nums'] },
  speedUnit: { fontSize: 21, fontWeight: '800', letterSpacing: 0 },
  fuelMini: { width: 130, alignItems: 'flex-end', gap: 7 },
  fuelMiniLabel: { fontSize: 11, letterSpacing: 1.4, fontWeight: '800' },
  fuelMiniBars: { width: '100%', flexDirection: 'row', gap: 3, height: 8 },
  fuelMiniBar: { flex: 1 },
  fuelMiniValue: { fontSize: 9, letterSpacing: 0.8, fontWeight: '700', fontVariant: ['tabular-nums'] },
  clock: { fontSize: 46, lineHeight: 58, fontWeight: '700', fontStyle: 'italic', fontVariant: ['tabular-nums'] },
  gpsText: { fontSize: 10, letterSpacing: 1.4, fontWeight: '700' },
  controlsRow: { minHeight: 54, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 16 },
  leftControls: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  settingsButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  settingsIcon: { fontSize: 31 },
  tripButton: { minWidth: 100, minHeight: 48, alignItems: 'flex-start', justifyContent: 'center', paddingHorizontal: 4 },
  tripButtonText: { fontSize: 23, fontWeight: '800', fontStyle: 'italic', letterSpacing: 0.3 },
  eyebrow: { fontSize: 9, letterSpacing: 1.8, fontWeight: '700', marginBottom: 3 },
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
  oilRegisterButton: { alignSelf: 'flex-start', paddingVertical: 12, paddingHorizontal: 1, marginTop: 3 },
  oilRegisterText: { fontSize: 13, fontWeight: '700' },
  inputRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 12 },
  settingInput: { height: 48, flex: 1, borderRadius: 13, paddingHorizontal: 14, fontSize: 17, fontWeight: '600' },
  inputUnit: { width: 58, fontSize: 12, fontWeight: '600' },
  settingsDisclaimer: { fontSize: 11, lineHeight: 17, marginHorizontal: 2 },
  saveButton: { height: 54, borderRadius: 17, alignItems: 'center', justifyContent: 'center', marginTop: 2 },
  saveText: { fontSize: 14, fontWeight: '700' },
});

