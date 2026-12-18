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

// Alertas de velocidad (km/h)
const ALERT_SPEED = 80; // el último punto de cada lado se pone rojo y parpadea
const DANGER_SPEED = 90; // el parpadeo se acelera
// Velocidad a la que se enciende cada punto blanco (el último es el más externo)
const DOT_SPEEDS = [30, 40, 50, 60, 70];
// Debajo de esto se considera detenido: se muestra la N
const NEUTRAL_SPEED = 1;
// Barra: 6 tramos (alineados con los números de arriba), cada uno con 6 marcas
const BAR_BANDS = [10, 20, 30, 50, 70, 150];
const TICKS_PER_BAND = 6;
const TOTAL_TICKS = BAR_BANDS.length * TICKS_PER_BAND;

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
  const alertSpeed = shownSpeed >= ALERT_SPEED;
  const dangerSpeed = shownSpeed >= DANGER_SPEED;
  const isNeutral = shownSpeed < NEUTRAL_SPEED;
  const arrowColor = alertSpeed ? '#E53935' : isNeutral ? '#49AE31' : (darkMode ? '#AEB4B9' : '#5C6267');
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
          timeInterval: 500,
          distanceInterval: 0,
        },
        (position) => {
          const point = {
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
          };
          setGpsReady(true);
          const metersPerSecond = position.coords.speed;
          if (metersPerSecond != null && metersPerSecond >= 0) {
            const kmh = metersPerSecond * 3.6;
            // El GPS parado "tiembla" un poco: lo tratamos como 0 para que salga la N
            setSpeed((prev) => {
  if (kmh < 1.5) return 0;
  return prev === 0 ? kmh : prev * 0.4 + kmh * 0.6;
});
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

  const oilDaysRemaining = oilIntervalDays > 0 && oilLastChangeAt > 0
    ? Math.max(0, oilIntervalDays - Math.floor((clock.getTime() - oilLastChangeAt) / 86_400_000))
    : null;
  const [blinkTick, setBlinkTick] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => setBlinkTick((tick) => tick + 1), 250);
    return () => clearInterval(timer);
  }, []);
  const blinkOn = Math.floor(blinkTick / 2) % 2 === 0; // 500 ms
  const fastBlinkOn = blinkTick % 2 === 0; // 250 ms

  // Puntos laterales: blancos según la velocidad; el último se pone rojo y parpadea
  const dotOnColor = darkMode ? '#FFFFFF' : '#171A18';
  const dotOffColor = darkMode ? '#25292C' : '#D5D7D8';
  const dotSize = landscape ? 10 : 7;
  const dotStates = DOT_SPEEDS.map((threshold, index) => {
    const isLast = index === DOT_SPEEDS.length - 1;
    if (isLast && alertSpeed) {
      const visible = dangerSpeed ? fastBlinkOn : blinkOn;
      return visible ? '#E53935' : dotOffColor;
    }
    return shownSpeed >= threshold ? dotOnColor : dotOffColor;
  });
  // index 0 = el más cercano a la flecha; el último queda en el extremo de la pantalla
  const renderDots = (reverse: boolean) => (
    <View style={{ flexDirection: reverse ? 'row-reverse' : 'row', alignItems: 'center', gap: landscape ? 6 : 4 }}>
      {dotStates.map((color, index) => (
        <View key={index} style={{ width: dotSize, height: dotSize, borderRadius: dotSize / 2, backgroundColor: color }} />
      ))}
    </View>
  );

  // Barra con cola: marcas inclinadas que crecen de chica (izquierda) a alta (derecha)
  const barMinHeight = landscape ? 14 : 10;
  const barMaxHeight = landscape ? 62 : 54;
  let barPosition = 0;
  BAR_BANDS.forEach((upper, band) => {
    const lower = band === 0 ? 0 : BAR_BANDS[band - 1];
    barPosition += Math.max(0, Math.min(1, (shownSpeed - lower) / (upper - lower))) * TICKS_PER_BAND;
  });
  const barTicks = Array.from({ length: TOTAL_TICKS }, (_, index) => ({
    index,
    lit: barPosition > index,
    height: barMinHeight + (barMaxHeight - barMinHeight) * (index / (TOTAL_TICKS - 1)),
  }));
  const arrowSize = landscape ? 42 : 34;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: palette.background }]}>
      <StatusBar hidden />
      <ScrollView contentContainerStyle={[styles.content, landscape && styles.contentLandscape]} showsVerticalScrollIndicator={false}>
        <View style={[styles.dashboard, { backgroundColor: darkMode ? '#050505' : '#F5F5F3' }]}>
          <View style={styles.instrumentTop}>
            <View style={styles.turnGroup} accessibilityLabel="Indicador izquierdo">
              {renderDots(true)}
              <Text style={[styles.turnIndicator, { fontSize: arrowSize, lineHeight: arrowSize + 4, color: arrowColor, opacity: isNeutral && !blinkOn ? 0.25 : 1 }]}>◀</Text>
            </View>
            <View style={styles.distanceReadout}>
              <Text style={[styles.distanceLabel, { color: palette.cardText }]}>DISTANCIA</Text>
              <Text adjustsFontSizeToFit numberOfLines={1} style={[styles.distanceValue, { color: palette.cardText }]}>{shownDistance.toFixed(2)} {distanceUnit.toUpperCase()}</Text>
              {oilIntervalDays > 0 && <Text style={[styles.oilDashboardNote, { color: palette.cardMuted }]}>
                {oilDaysRemaining === null ? 'REGISTRA EL ÚLTIMO CAMBIO' : oilDaysRemaining === 0 ? 'ACEITE · REVISAR' : `ACEITE · ${oilDaysRemaining} DÍAS`}
              </Text>}
            </View>
            <View style={styles.turnGroup} accessibilityLabel="Indicador derecho">
              <Text style={[styles.turnIndicator, { fontSize: arrowSize, lineHeight: arrowSize + 4, color: arrowColor, opacity: isNeutral && !blinkOn ? 0.25 : 1 }]}>▶</Text>
              {renderDots(false)}
            </View>
          </View>

          <View style={styles.speedScaleRow}>
            {BAR_BANDS.map((mark) => <Text key={mark} style={[styles.speedMark, { color: palette.cardText }]}>{mark}</Text>)}
          </View>
          <View style={[styles.speedTrackArea, { height: barMaxHeight }]} accessibilityLabel={`Velocidad ${Math.round(shownSpeed)} ${unit}`}>
            {barTicks.map((tick) => (
              <View key={tick.index} style={[styles.barTick, { height: tick.height, backgroundColor: tick.lit ? activeBarColor : trackColor }]} />
            ))}
          </View>

          <View style={styles.readoutsRow}>
            <View style={styles.speedReadout}>
              <Text adjustsFontSizeToFit numberOfLines={1} style={[styles.speedNumber, { color: palette.cardText, fontSize: landscape ? 76 : 64 }]}>{Math.round(shownSpeed)} <Text style={styles.speedUnit}>KM/H</Text></Text>
              <Text style={[styles.gpsText, { color: palette.cardMuted }]}>{gpsReady ? 'GPS ACTIVO' : tracking ? 'BUSCANDO GPS' : 'GPS LISTO'}</Text>
            </View>
            <View
              accessibilityLabel={isNeutral ? 'Neutro' : undefined}
              style={[styles.gearBox, { width: landscape ? 54 : 40, height: landscape ? 62 : 46, opacity: isNeutral ? 1 : 0 }]}
            >
              <Text style={[styles.gearText, { fontSize: landscape ? 38 : 28 }]}>N</Text>
            </View>
            <View style={[styles.fuelMini, { width: landscape ? 130 : 104 }]} accessibilityLabel={fuelConfigured ? `Gasolina estimada: ${fuelGallons.toFixed(1)} galones, autonomía aproximada ${estimatedRangeKm} kilómetros` : 'Configura la gasolina en ajustes'}>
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
  turnGroup: { minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: 8 },
  distanceReadout: { alignItems: 'center', justifyContent: 'center', flex: 1, paddingHorizontal: 6 },
  distanceLabel: { fontSize: 13, letterSpacing: 1.8, fontWeight: '700' },
  distanceValue: { fontSize: 22, fontWeight: '700', letterSpacing: 0.4, fontVariant: ['tabular-nums'] },
  oilDashboardNote: { marginTop: 3, fontSize: 9, letterSpacing: 1, fontWeight: '700' },
  turnIndicator: { fontSize: 42, lineHeight: 46, fontWeight: '800' },
  speedScaleRow: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 5, marginBottom: 3, paddingLeft: 2 },
  speedMark: { flex: 1, textAlign: 'right', paddingRight: 3, fontSize: 15, lineHeight: 19, fontWeight: '700', fontFamily: 'monospace', fontVariant: ['tabular-nums'] },
  speedTrackArea: { width: '100%', flexDirection: 'row', alignItems: 'flex-end', gap: 2, paddingLeft: 4 },
  barTick: { flex: 1, borderRadius: 1.5, transform: [{ skewX: '-18deg' }] },
  gearBox: { alignItems: 'center', justifyContent: 'center', borderWidth: 2.5, borderColor: '#49AE31', borderRadius: 6, marginHorizontal: 6 },
  gearText: { color: '#49AE31', fontWeight: '800', fontStyle: 'italic' },
  readoutsRow: { minHeight: 115, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 8 },
  speedReadout: { alignItems: 'flex-start', flexShrink: 1 },
  speedNumber: { fontWeight: '800', fontStyle: 'italic', letterSpacing: -1.8, fontVariant: ['tabular-nums'] },
  speedUnit: { fontSize: 21, fontWeight: '800', letterSpacing: 0 },
  fuelMini: { alignItems: 'flex-end', gap: 7 },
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