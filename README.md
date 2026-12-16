# Velocímetro

Prototipo móvil en Expo para ver velocidad y distancia recorrida con GPS. La medición usa ubicación en primer plano y puede funcionar sin internet; la disponibilidad y precisión dependen de la señal GPS del teléfono.

## Abrir en VS Code y Expo Go

1. Abre esta carpeta en VS Code.
2. En la terminal, ejecuta `npm start`.
3. Instala Expo Go en el teléfono y escanea el QR que muestra Expo. El teléfono y la computadora deben estar en la misma red local; si la red no permite la conexión, inicia con `npm start -- --tunnel`.
4. Acepta el permiso de ubicación al tocar **Iniciar recorrido**.

La pantalla debe permanecer abierta durante la medición. Esta primera versión no mide en segundo plano ni guarda recorridos cerrados.
