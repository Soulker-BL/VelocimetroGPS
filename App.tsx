import { StatusBar } from 'expo-status-bar';
import * as Location from 'expo-location';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';

const COLORS = [
  { name: 'Menta', value: '#72E0B0' },
  { name: 'Azul', value: '#72B7F2' },
  { name: 'Naranja', value: '#FFAD68' },
  { name: 'Violeta', value: '#B79AFF' },
  { name: 'Rojo', value: '#FF7D7D' },
  { name: 'Blanco', value: '#F7F7F2' },
];

type Point = { latitude: number; longitude: number };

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

export default function App() {
  const { width } = useWindowDimensions();
  const compact = width < 380;
  const [accent, setAccent] = useState(COLORS[0].value);
  const [tracking, setTracking] = useState(false);
  const [speed, setSpeed] = useState(0);
  const [distance, setDistance] = useState(0);
  const [gpsReady, setGpsReady] = useState(false);
  const [unit, setUnit] = useState<'km/h' | 'mph'>('km/h');
  const subscription = useRef<Location.LocationSubscription | null>(null);
  const lastPoint = useRef<Point | null>(null);
  const distanceRef = useRef(0);

  useEffect(() => () => subscription.current?.remove(), []);

  const shownSpeed = unit === 'km/h' ? speed : speed / 1.60934;
  const formattedDistance = useMemo(() => {
    const value = unit === 'km/h' ? distance / 1000 : distance / 1609.34;
    return value.toFixed(2);
  }, [distance, unit]);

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
            // Discard obvious GPS jumps while stationary or in a poor signal area.
            if (step < 80) {
              distanceRef.current += step;
              setDistance(distanceRef.current);
            }
          }
          lastPoint.current = point;
        },
      );
    } catch {
      setTracking(false);
      Alert.alert('No se pudo iniciar el GPS', 'Revisa la ubicación del teléfono e inténtalo de nuevo.');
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

  const dialSize = compact ? width - 42 : 350;
  const centerX = dialSize / 2;
  const centerY = dialSize * 0.64;
  const radius = dialSize * 0.43;
  const tickCount = 31;

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar style="dark" />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <View>
            <Text style={styles.eyebrow}>EN RUTA</Text>
            <Text style={styles.title}>Velocímetro</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Cambiar unidad. Actual: ${unit}`}
            onPress={() => setUnit(unit === 'km/h' ? 'mph' : 'km/h')}
            style={styles.unitToggle}
          >
            <Text style={styles.unitText}>{unit}</Text>
            <Text style={styles.chevron}>⌄</Text>
          </Pressable>
        </View>

        <View style={styles.speedCard}>
          <View style={styles.cardTopRow}>
            <View style={styles.gpsLabel}>
              <View style={[styles.gpsDot, { backgroundColor: gpsReady ? accent : '#828681' }]} />
              <Text style={styles.gpsText}>{gpsReady ? 'GPS ACTIVO' : tracking ? 'BUSCANDO GPS' : 'GPS LISTO'}</Text>
            </View>
            <Text style={styles.cardCaption}>VELOCIDAD ACTUAL</Text>
          </View>

          <View style={[styles.dial, { width: dialSize, height: dialSize * 0.76 }]}>
            {Array.from({ length: tickCount }, (_, index) => {
              const angle = (135 + (270 * index) / (tickCount - 1)) * (Math.PI / 180);
              const major = index % 5 === 0;
              const x = centerX + Math.cos(angle) * radius;
              const y = centerY + Math.sin(angle) * radius;
              return (
                <View
                  key={index}
                  style={[
                    styles.tick,
                    {
                      left: x - (major ? 1.5 : 1),
                      top: y - (major ? 8 : 5),
                      height: major ? 16 : 10,
                      backgroundColor: index <= Math.round((shownSpeed / 180) * (tickCount - 1))
                        ? accent
                        : '#444844',
                    },
                  ]}
                />
              );
            })}
            <View style={[styles.speedReadout, { top: dialSize * 0.27 }]}>
              <Text adjustsFontSizeToFit numberOfLines={1} style={[styles.speedNumber, { fontSize: compact ? 78 : 92 }]}>
                {Math.round(shownSpeed)}
              </Text>
              <Text style={styles.speedUnit}>{unit}</Text>
            </View>
            <View style={[styles.dialFootnote, { top: dialSize * 0.60 }]}>
              <Text style={styles.dialHint}>{tracking && !gpsReady ? 'ESPERANDO SEÑAL' : 'MÁX. 180'}</Text>
            </View>
          </View>

          <View style={styles.distancePanel}>
            <View>
              <Text style={styles.distanceLabel}>DISTANCIA RECORRIDA</Text>
              <View style={styles.distanceValueRow}>
                <Text style={styles.distanceValue}>{formattedDistance}</Text>
                <Text style={styles.distanceUnit}>{unit === 'km/h' ? 'km' : 'mi'}</Text>
              </View>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Reiniciar distancia"
              onPress={resetTrip}
              style={styles.resetButton}
            >
              <Text style={styles.resetIcon}>↺</Text>
            </Pressable>
          </View>
        </View>

        <View style={styles.colorSection}>
          <View style={styles.colorHeading}>
            <Text style={styles.sectionTitle}>Tu color</Text>
            <Text style={styles.sectionHint}>ELIGE UN ACENTO</Text>
          </View>
          <View style={styles.swatches}>
            {COLORS.map((color) => (
              <Pressable
                key={color.value}
                accessibilityRole="button"
                accessibilityLabel={`Color ${color.name}`}
                accessibilityState={{ selected: accent === color.value }}
                onPress={() => setAccent(color.value)}
                style={[styles.swatchOuter, accent === color.value && { borderColor: color.value }]}
              >
                <View style={[styles.swatch, { backgroundColor: color.value }]} />
              </Pressable>
            ))}
          </View>
        </View>

        <Pressable
          accessibilityRole="button"
          onPress={tracking ? stopTrip : startTrip}
          style={({ pressed }) => [styles.actionButton, pressed && styles.actionPressed]}
        >
          <View style={[styles.actionDot, { backgroundColor: tracking ? '#FF8B83' : accent }]} />
          <Text style={styles.actionText}>{tracking ? 'Terminar recorrido' : 'Iniciar recorrido'}</Text>
          <Text style={styles.actionArrow}>{tracking ? '■' : '→'}</Text>
        </Pressable>
        <Text style={styles.footerNote}>El GPS funciona sin internet · Mantén la app abierta</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F2F3F0' },
  content: { flexGrow: 1, paddingHorizontal: 21, paddingTop: 12, paddingBottom: 24 },
  header: { minHeight: 66, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 },
  eyebrow: { color: '#838782', fontSize: 10, letterSpacing: 2, fontWeight: '700', marginBottom: 3 },
  title: { color: '#171A18', fontSize: 24, fontWeight: '700', letterSpacing: -0.7 },
  unitToggle: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 20, backgroundColor: '#E6E8E4' },
  unitText: { color: '#292C29', fontSize: 12, fontWeight: '700' },
  chevron: { color: '#656A65', fontSize: 14, marginTop: -4 },
  speedCard: { overflow: 'hidden', borderRadius: 27, backgroundColor: '#151816', paddingTop: 20, paddingBottom: 15 },
  cardTopRow: { paddingHorizontal: 19, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  gpsLabel: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  gpsDot: { width: 7, height: 7, borderRadius: 5 },
  gpsText: { color: '#C5CAC5', fontSize: 9, letterSpacing: 1.1, fontWeight: '700' },
  cardCaption: { color: '#747A74', fontSize: 8, letterSpacing: 1.2, fontWeight: '700' },
  dial: { alignSelf: 'center', position: 'relative', marginTop: 2 },
  tick: { width: 2, position: 'absolute', borderRadius: 2 },
  speedReadout: { position: 'absolute', left: 14, right: 14, alignItems: 'center' },
  speedNumber: { color: '#F5F6F2', fontWeight: '300', letterSpacing: -5, lineHeight: 100 },
  speedUnit: { marginTop: -2, color: '#A7ACA6', fontSize: 13, fontWeight: '500', letterSpacing: 1 },
  dialFootnote: { position: 'absolute', width: '100%', alignItems: 'center' },
  dialHint: { color: '#6E746E', fontSize: 9, letterSpacing: 1.2, fontWeight: '700' },
  distancePanel: { marginHorizontal: 14, marginTop: -2, borderRadius: 19, backgroundColor: '#202421', paddingVertical: 13, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  distanceLabel: { color: '#929891', fontSize: 9, letterSpacing: 1.1, fontWeight: '700', marginBottom: 4 },
  distanceValueRow: { flexDirection: 'row', alignItems: 'baseline', gap: 5 },
  distanceValue: { color: '#F2F4EF', fontSize: 28, fontWeight: '600', letterSpacing: -0.8 },
  distanceUnit: { color: '#9DA39C', fontSize: 12, fontWeight: '600' },
  resetButton: { width: 39, height: 39, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: '#303530' },
  resetIcon: { color: '#D7DBD5', fontSize: 23, lineHeight: 27 },
  colorSection: { marginTop: 21, marginBottom: 18 },
  colorHeading: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 11 },
  sectionTitle: { color: '#202420', fontSize: 15, fontWeight: '700' },
  sectionHint: { color: '#858B84', fontSize: 9, letterSpacing: 1, fontWeight: '700' },
  swatches: { flexDirection: 'row', gap: 12 },
  swatchOuter: { width: 38, height: 38, borderRadius: 20, borderWidth: 2, borderColor: 'transparent', alignItems: 'center', justifyContent: 'center' },
  swatch: { width: 24, height: 24, borderRadius: 12 },
  actionButton: { height: 58, borderRadius: 19, backgroundColor: '#171A18', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 11 },
  actionPressed: { opacity: 0.82, transform: [{ scale: 0.99 }] },
  actionDot: { width: 8, height: 8, borderRadius: 5 },
  actionText: { color: '#F5F6F2', fontSize: 15, fontWeight: '600' },
  actionArrow: { color: '#D5DAD4', fontSize: 17, marginLeft: 3 },
  footerNote: { color: '#868B85', fontSize: 10, textAlign: 'center', marginTop: 12 },
});
