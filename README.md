# KORA

Dos desconocidos eligen una carta en secreto. Si los símbolos coinciden, vencen al guardián.

- [Tablero con QR](https://kora-builder-cdmx.vercel.app/?host&room=cdmx)
- [Jugar](https://kora-builder-cdmx.vercel.app/?play&room=cdmx)

El tablero muestra la partida con actividad más reciente en la sala. Para una demo aislada, abre el tablero con un valor nuevo en `room` (letras minúsculas, números y guiones). El QR incorpora esa sala. Para jugar usa dos dispositivos o perfiles independientes. La identidad aleatoria se conserva en el navegador. Si una pareja ya formada abandona, cambia de sala para reiniciar.

## Desarrollo

1. En un proyecto Supabase vacío aplica el SQL de `supabase/migrations` una sola vez. Solo se publica la tabla de espectadores.
2. Define `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY` en `.env.local` y en Vercel. Usa únicamente la clave publicable.
3. Con Node 24 ejecuta `npm ci`, `npm run dev` o `npm run build` y `npm run preview`.

La RPC serializa la sala con un bloqueo transaccional. La primera elección válida por jugador se conserva. Solo se resuelve al recibir ambas. El navegador vuelve a consultar al reconectar y cada 10 segundos en vivo o 2 segundos sin Realtime. El token privado permite recuperar la mano. El enlace identifica el evento, sin verificar asistencia ni limitar la creación de identidades.

## Pruebas

Instala `python -m pip install playwright requests` y `python -m playwright install chromium`. Exporta las dos variables de Supabase para ejecutar `python test/race.py`. Para probar tres vistas usa `BASE=https://kora-builder-cdmx.vercel.app CHECK_WS=1 python test/match.py`. Las pruebas generan salas independientes y resultados persistentes.

El jefe procede del kit Jefe de Sala KORA v2. La interfaz y la lógica se crearon para esta versión.
