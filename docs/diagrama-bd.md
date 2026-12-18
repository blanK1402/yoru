# Diagrama de la base de datos

Generado a partir de `app/models/`. PostgreSQL. Se ve en VS Code (vista previa de Markdown con soporte Mermaid), GitHub o <https://mermaid.live>.

```mermaid
erDiagram
    users {
        int id PK
        string name
        string avatar_url
        string role "admin | user"
        string password_hash
    }

    local_folders {
        int id PK
        string name
        text path UK
        datetime added_at
    }
    local_videos {
        int id PK
        int folder_id FK
        text relative_path
        string title
        int duration
        string status
        text location
        int episode_number
        datetime added_at
    }
    local_watched_videos {
        int id PK
        int user_id FK
        int video_id FK
        int watched_seconds
        int last_position
        datetime last_reported_at
    }
    anime_series {
        int id PK
        int folder_id FK, UK
        string anime_id "id en reanime"
        string title
        string native_title
        text cover_url
        text description
        text_array genres
        int year
        string format
        string status "Releasing, ..."
        datetime checked_at
        datetime added_at
    }
    anime_episodes {
        string anime_id PK
        int number PK
        text title
        string aired
        bool filler
        bool subbed
        bool dubbed
    }
    anime_items {
        string id PK
        string anime_id "sin FK"
        string title
        int number
        string audio "jpn | eng | dual"
        string quality
        string folder
        string output
        text cover_url
        string status "queued, running, paused, done, failed"
        text message
        text note
        datetime created_at
        int pid
    }
    app_settings {
        string key PK
        text value
        datetime updated_at
    }

    local_folders ||--o{ local_videos : "contiene"
    local_folders ||--o| anime_series : "es una serie"
    users ||--o{ local_watched_videos : "ve"
    local_videos ||--o{ local_watched_videos : "visto por"
    anime_series ||..o{ anime_episodes : "anime_id (lógica)"
    anime_series ||..o{ anime_items : "anime_id (lógica)"
```

## Lectura rápida

| Bloque | Tablas | Qué guarda |
|---|---|---|
| Cuentas | `users` | Administradores y usuarios, con contraseña y bloqueo |
| Biblioteca | `local_folders`, `local_videos`, `anime_series`, `anime_episodes` | Carpetas (una por serie), sus archivos, metadatos de reanime y lista de episodios |
| Descargas | `anime_items` | La cola de descargas de anime |
| Actividad | `local_watched_videos` | Progreso de reproducción por usuario |
| Configuración | `app_settings` | Pares clave/valor (carpetas, trabajadores, clave de firma de tokens) |

Notas:
- Las líneas punteadas (`anime_episodes`, `anime_items` → `anime_series`) son relaciones lógicas por `anime_id` (texto de reanime); no hay clave foránea en la base.
- Todas las claves foráneas a `users`, `local_videos` y `local_folders` usan `ON DELETE CASCADE`.
- `local_watched_videos` tiene restricción única `(user_id, video_id)`; `local_videos` es única por `(folder_id, relative_path)`.

## Explicación de las tablas

### Cuentas
- **`users`**: personas que usan la app. El `role` es `admin` (ve y gestiona todo) o `user` (ve la biblioteca y sus episodios). Guarda el hash de la contraseña.

### Biblioteca y anime
- **`local_folders`**: carpetas del disco. Cada una es una serie de la biblioteca.
- **`local_videos`**: archivos de video dentro de una carpeta (`relative_path`), con duración y `episode_number` sacado del nombre del archivo.
- **`anime_series`**: datos de reanime de una carpeta (títulos, portada, sinopsis, géneros, año, formato y estado de emisión). Es una por carpeta. El estado `Releasing` activa la insignia de episodios nuevos.
- **`anime_episodes`**: lista de episodios de una serie según reanime (número, título, fecha de emisión, si es relleno, si tiene subtítulos o doblaje). Sirve para mostrar los episodios que faltan.
- **`anime_items`**: la cola de descargas. Cada fila es un episodio con su audio, calidad y estado (`queued`, `running`, `paused`, `done`, `failed`), más el `pid` del proceso que lo descarga.

### Actividad
- **`local_watched_videos`**: progreso de reproducción de un usuario en un episodio: segundos vistos y última posición, para retomar donde se quedó.

### Configuración
- **`app_settings`**: tabla de clave y valor con los ajustes: carpetas, descargas simultáneas, límites de velocidad y la clave con la que se firman los tokens de sesión.
