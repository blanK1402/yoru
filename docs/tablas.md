# Tablas de la base de datos

- **`users`**: las cuentas de la app, con su rol (`admin` o `user`), contraseña y bloqueo temporal.
- **`local_watched_videos`**: el progreso de cada usuario en un video de la biblioteca local.
- **`local_folders`**: las carpetas del disco, cada una es una serie de la biblioteca de anime.
- **`local_videos`**: los archivos de video dentro de cada carpeta local, con su número de episodio.
- **`anime_series`**: los datos de reanime de una carpeta (títulos, portada, sinopsis, estado de emisión).
- **`anime_episodes`**: la lista de episodios de un anime según reanime.
- **`anime_items`**: la cola de descargas de anime, un episodio por fila.
- **`app_settings`**: los ajustes de la app guardados como pares clave y valor.
