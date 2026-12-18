"""The text of every error code, as (English, Spanish). `{name}` marks are filled with the params of the error."""

MESSAGES: dict[str, tuple[str, str]] = {
    # Accounts and access
    "sign_in_required": ("Sign in to continue", "Inicia sesión para continuar"),
    "admin_only": ("Only administrators can do this", "Solo los administradores pueden hacer esto"),
    "other_account": ("This is another account", "Esta es otra cuenta"),
    "accounts_exist": ("The accounts already exist", "Las cuentas ya existen"),
    "name_empty": ("The name is empty", "El nombre está vacío"),
    "admin_first": ("Create the administrator account first", "Crea primero la cuenta de administrador"),
    "not_found": ("Not Found", "No encontrado"),
    "forbidden": ("You cannot do this", "No puedes hacer esto"),
    # Requests the framework refuses by itself
    "bad_request": ("The request is not valid", "La petición no es válida"),
    "method_not_allowed": (
        "This address does not take that method",
        "Esta dirección no admite ese método",
    ),
    "request_too_large": ("The request is too large", "La petición es demasiado grande"),
    "too_many_requests": ("Too many requests: wait a moment", "Demasiadas peticiones: espera un momento"),
    "http_error": ("The request failed (HTTP {status})", "La petición falló (HTTP {status})"),
    "invalid_request": ("The request is not valid", "La petición no es válida"),
    "invalid_fields": ("These values are not valid: {fields}", "Estos valores no son válidos: {fields}"),
    "wrong_provision_key": ("Wrong provisioning key", "Clave de aprovisionamiento incorrecta"),
    "last_admin": (
        "At least one administrator account is needed",
        "Hace falta al menos una cuenta de administrador",
    ),
    "cannot_change_own_role": ("You cannot change your own role", "No puedes cambiar tu propio rol"),
    "account_name_taken": ("An account named '{name}' already exists", "Ya existe una cuenta llamada '{name}'"),
    "no_password_yet": ("This account has no password yet", "Esta cuenta aún no tiene contraseña"),
    "wrong_password": ("Wrong password", "Contraseña incorrecta"),
    "too_many_attempts": (
        "Too many failed attempts. Try again in {minutes} min",
        "Demasiados intentos fallidos. Prueba de nuevo en {minutes} min",
    ),
    "has_password": ("This account already has a password", "Esta cuenta ya tiene contraseña"),
    "name_role_null": ("The name and the role cannot be null", "El nombre y el rol no pueden estar vacíos"),
    "password_null": ("The password cannot be null", "La contraseña no puede estar vacía"),
    "confirmation_mismatch": ("Confirmation does not match", "La confirmación no coincide"),
    # Not found
    "user_not_found": ("User not found", "Usuario no encontrado"),
    "file_not_found": ("File not found", "Archivo no encontrado"),
    "video_not_found": ("Video not found", "Video no encontrado"),
    "video_not_downloaded": ("Video is not downloaded", "El video no está descargado"),
    "watched_video_not_found": ("Watched video not found", "Video visto no encontrado"),
    "user_or_video_not_found": ("User or video not found", "Usuario o video no encontrado"),
    "no_thumbnail": ("No thumbnail", "Sin miniatura"),
    "no_image": ("No image", "Sin imagen"),
    "no_audio_track": ("No such audio track", "No existe esa pista de audio"),
    "no_subtitles": ("No such subtitles", "No existen esos subtítulos"),
    # Videos, downloads and folders
    "series_not_found": ("Series not found", "Serie no encontrada"),
    "subtitles_unreadable": ("The subtitles could not be read", "No se pudieron leer los subtítulos"),
    "audio_copy_failed": ("The audio track could not be copied", "No se pudo copiar la pista de audio"),
    # Settings
    "threads_range": (
        "The number of segments at once must be between {lowest} and {highest}",
        "La cantidad de segmentos a la vez debe estar entre {lowest} y {highest}",
    ),
    "speed_limit_range": (
        "The speed limit must be between 0 (no limit) and {highest} KB/s",
        "El límite de velocidad debe estar entre 0 (sin límite) y {highest} KB/s",
    ),
    "picture_too_large": ("The picture is larger than 5 MB", "La imagen pesa más de 5 MB"),
    "picture_download_failed": ("The picture could not be downloaded", "No se pudo descargar la imagen"),
    "picture_file_not_picture": ("The file is not a picture", "El archivo no es una imagen"),
    # Subtitles (OpenSubtitles)
    "opensubtitles_limit": (
        "The OpenSubtitles download limit is reached",
        "Se alcanzó el límite de descargas de OpenSubtitles",
    ),
    "subtitle_exists": ("{name} already exists", "{name} ya existe"),
    "subtitle_save_failed": ("The subtitle could not be saved: {error}", "No se pudo guardar el subtítulo: {error}"),
    "os_no_link": ("OpenSubtitles gave no download link", "OpenSubtitles no dio un enlace de descarga"),
    "os_file_http": (
        "The subtitle file could not be read (HTTP {status})",
        "No se pudo leer el archivo de subtítulos (HTTP {status})",
    ),
    "os_file_too_large": ("The subtitle file is too large", "El archivo de subtítulos es demasiado grande"),
    "os_file_failed": (
        "The subtitle file could not be read: {error}",
        "No se pudo leer el archivo de subtítulos: {error}",
    ),
    "os_account_missing": (
        "The OpenSubtitles account is not configured",
        "La cuenta de OpenSubtitles no está configurada",
    ),
    "os_no_token": ("OpenSubtitles did not give a token", "OpenSubtitles no dio un token"),
    "os_key_missing": (
        "The OpenSubtitles API key is not configured",
        "La clave de la API de OpenSubtitles no está configurada",
    ),
    "os_unreachable": ("OpenSubtitles did not answer: {error}", "OpenSubtitles no respondió: {error}"),
    "os_refused": ("OpenSubtitles answered {status}{reason}", "OpenSubtitles respondió {status}{reason}"),
    # Anime
    "anime_python_missing": (
        "The configured ANIME_PYTHON does not exist: {python}",
        "El ANIME_PYTHON configurado no existe: {python}",
    ),
    "reanimdl_missing": (
        "reanimdl is not installed: run `pip install reanimdl==0.1.1`",
        "reanimdl no está instalado: ejecuta `pip install reanimdl==0.1.1`",
    ),
    "anime_failed": ("{message}", "{message}"),
    "anime_unreachable": (
        "reanime did not answer: check the connection and try again",
        "reanime no respondió: revisa la conexión e inténtalo de nuevo",
    ),
    "anime_name_empty": ("Write a name to search", "Escribe un nombre para buscar"),
    "anime_not_found": ("reanime does not have this anime", "reanime no tiene este anime"),
    "anime_period_invalid": (
        "The period of the top must be today, week or month",
        "El periodo del top debe ser today, week o month",
    ),
    "anime_week_invalid": (
        "The week must be between {lowest} and {highest}",
        "La semana debe estar entre {lowest} y {highest}",
    ),
    "anime_timezone_invalid": ("Unknown time zone: {timezone}", "Zona horaria desconocida: {timezone}"),
    "anime_limit_invalid": (
        "The list gives between {lowest} and {highest} anime at a time",
        "La lista da entre {lowest} y {highest} animes a la vez",
    ),
    "anime_cursor_invalid": ("The position in the list is not valid", "La posición en la lista no es válida"),
    "anime_id_invalid": ("The anime ID is not valid", "El ID del anime no es válido"),
    "anime_folder_not_created": ("The folder cannot be created: {error}", "No se puede crear la carpeta: {error}"),
    "anime_process_gone": (
        "The download process is no longer running",
        "El proceso de descarga ya no está en marcha",
    ),
    "anime_choose_episode": ("Choose at least one episode", "Elige al menos un episodio"),
    "anime_episodes_invalid": ("The episodes of the title are not valid", "Los episodios del título no son válidos"),
    "anime_audio_invalid": ("The audio is not valid", "El audio no es válido"),
    "anime_quality_invalid": ("The quality is not valid", "La calidad no es válida"),
    "anime_already_queued": ("These episodes are already in the queue", "Estos episodios ya están en la cola"),
    "anime_not_in_queue": ("The episode is not in the queue any more", "El episodio ya no está en la cola"),
    "anime_pause_state": (
        "Only a queued or running episode can be paused",
        "Solo se puede pausar un episodio en cola o en curso",
    ),
    "anime_resume_state": (
        "Only a paused episode can be resumed",
        "Solo se puede reanudar un episodio en pausa",
    ),
    "anime_ended": ("The episode has already ended", "El episodio ya terminó"),
    "anime_retry_state": (
        "Only a failed episode can be retried",
        "Solo se puede reintentar un episodio fallido",
    ),
    "anime_stopping": (
        "The episode is still stopping: try again in a moment",
        "El episodio aún se está deteniendo: inténtalo de nuevo en un momento",
    ),
    "anime_episode_queued": ("This episode is already in the queue", "Este episodio ya está en la cola"),
    # Any other error: its own text
    "error": ("{message}", "{message}"),
}
