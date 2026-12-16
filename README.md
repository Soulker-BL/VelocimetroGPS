# Velocímetro

App móvil en Expo para ver velocidad y distancia recorrida con GPS. Permite usar la pantalla vertical u horizontal, adapta el tema claro u oscuro a la apariencia del teléfono y calcula una estimación de gasolina. La medición usa ubicación en primer plano y puede funcionar sin internet; la disponibilidad y precisión dependen de la señal GPS del teléfono.

## Abrir en VS Code y Expo Go

1. Abre esta carpeta en VS Code.
2. En la terminal, ejecuta `npm start`.
3. Instala Expo Go en el teléfono y escanea el QR que muestra Expo. El teléfono y la computadora deben estar en la misma red local; si la red no permite la conexión, inicia con `npm start -- --tunnel`.
4. Acepta el permiso de ubicación al tocar **Iniciar recorrido**.
5. En ajustes, configura el rendimiento en km/galón, la capacidad total del tanque, los galones actuales y el intervalo de cambio de aceite. El nivel y la autonomía de gasolina son aproximados; el intervalo de aceite se configura según el manual de la moto.

La pantalla debe permanecer abierta durante la medición. La gasolina restante se estima con la distancia GPS y queda guardada en el teléfono. Actualiza el nivel en ajustes al cargar combustible. La temperatura aparece como no disponible en Expo Go; para leer grados de batería se necesita código nativo Android y una compilación propia. Esta primera versión no mide en segundo plano ni guarda recorridos cerrados.

