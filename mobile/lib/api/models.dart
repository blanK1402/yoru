// What the API sends, as the app reads it. Only the fields the app uses.

int? _int(dynamic value) => value is num ? value.toInt() : null;
double? _double(dynamic value) => value is num ? value.toDouble() : null;
List<String> _strings(dynamic value) => value is List ? value.whereType<String>().toList() : const [];

/// `admin` may do everything; `user` only watches.
enum Role {
  admin('Administrador'),
  user('Usuario');

  const Role(this.label);
  final String label;

  static Role parse(String? value) => Role.values.firstWhere((role) => role.name == value, orElse: () => Role.user);
}

class User {
  User({required this.id, required this.name, required this.role, this.avatar});

  factory User.fromJson(Map<String, dynamic> json) => User(
        id: json['id'] as int,
        name: json['name'] as String,
        role: Role.parse(json['role'] as String?),
        avatar: json['avatar'] as String?,
      );

  final int id;
  final String name;
  final Role role;
  final String? avatar;

  /// May do everything: the downloads, and keeping videos on the phone.
  bool get isAdmin => role == Role.admin;

  Map<String, dynamic> toJson() => {'id': id, 'name': name, 'role': role.name, 'avatar': avatar};
}

/// An account as the sign-in screen lists it.
class Account {
  Account({required this.id, required this.name, required this.hasPassword, this.avatar});

  factory Account.fromJson(Map<String, dynamic> json) => Account(
        id: json['id'] as int,
        name: json['name'] as String,
        hasPassword: json['has_password'] as bool? ?? true,
        avatar: json['avatar'] as String?,
      );

  final int id;
  final String name;
  final bool hasPassword;
  final String? avatar;
}

/// The anime downloads: segments at once and the speed (KB/s, 0 no limit).
class AnimeSettings {
  AnimeSettings({required this.threads, required this.speedLimit});

  factory AnimeSettings.fromJson(Map<String, dynamic> json) =>
      AnimeSettings(threads: _int(json['threads']) ?? 8, speedLimit: _int(json['speed_limit']) ?? 0);

  final int threads;
  final int speedLimit;
}

/// One episode in the anime download queue.
class AnimeItem {
  AnimeItem({
    required this.id,
    required this.animeId,
    required this.title,
    required this.number,
    required this.status,
    required this.audio,
    required this.quality,
    this.stage,
    this.percent = 0,
    this.segmentsDone = 0,
    this.segmentsTotal = 0,
    this.bytesDone = 0,
    this.bytesTotal,
    this.speed,
    this.eta,
    this.message,
    this.note,
    this.cover,
  });

  factory AnimeItem.fromJson(Map<String, dynamic> json) => AnimeItem(
        id: json['id'].toString(),
        animeId: json['anime_id'] as String? ?? '',
        title: json['title'] as String? ?? '',
        number: _int(json['number']) ?? 0,
        status: json['status'] as String? ?? 'queued',
        audio: json['audio'] as String? ?? 'jpn',
        quality: json['quality'] as String? ?? 'best',
        stage: json['stage'] as String?,
        percent: _double(json['percent']) ?? 0,
        segmentsDone: _int(json['segments_done']) ?? 0,
        segmentsTotal: _int(json['segments_total']) ?? 0,
        bytesDone: _int(json['bytes_done']) ?? 0,
        bytesTotal: _int(json['bytes_total']),
        speed: _double(json['speed']),
        eta: _int(json['eta']),
        message: json['message'] as String?,
        note: json['note'] as String?,
        cover: json['cover'] as String?,
      );

  final String id;
  final String animeId;
  final String title;
  final int number;
  final String status;
  final String audio;
  final String quality;
  final String? stage;
  final double percent;
  final int segmentsDone;
  final int segmentsTotal;
  final int bytesDone;
  final int? bytesTotal;
  final double? speed;
  final int? eta;
  final String? message;
  final String? note;
  final String? cover;

  bool get active => status == 'queued' || status == 'running' || status == 'paused';
}

/// A title the anime search found.
class AnimeHit {
  AnimeHit({
    required this.animeId,
    required this.title,
    this.nativeTitle,
    this.year,
    this.format,
    this.status,
    this.episodes,
    this.subbed,
    this.dubbed,
    this.cover,
    this.genres = const [],
    this.description,
  });

  factory AnimeHit.fromJson(Map<String, dynamic> json) => AnimeHit(
        animeId: json['anime_id'] as String,
        title: json['title'] as String? ?? '',
        nativeTitle: json['native_title'] as String?,
        year: _int(json['year']),
        format: json['format'] as String?,
        status: json['status'] as String?,
        episodes: _int(json['episodes']),
        subbed: _int(json['subbed']),
        dubbed: _int(json['dubbed']),
        cover: json['cover'] as String?,
        genres: _strings(json['genres']),
        description: json['description'] as String?,
      );

  final String animeId;
  final String title;
  final String? nativeTitle;
  final int? year;
  final String? format;
  final String? status;
  final int? episodes;
  final int? subbed;
  final int? dubbed;
  final String? cover;
  final List<String> genres;
  final String? description;
}

/// An episode reanime lists for a title.
class AnimeEpisode {
  AnimeEpisode({required this.number, required this.title, this.subbed = true, this.dubbed = false, this.filler = false});

  factory AnimeEpisode.fromJson(Map<String, dynamic> json) => AnimeEpisode(
        number: _int(json['number']) ?? 0,
        title: json['title'] as String? ?? '',
        subbed: json['subbed'] as bool? ?? true,
        dubbed: json['dubbed'] as bool? ?? false,
        filler: json['filler'] as bool? ?? false,
      );

  final int number;
  final String title;
  final bool subbed;
  final bool dubbed;
  final bool filler;
}

/// A series of the anime library.
class AnimeSeriesCard {
  AnimeSeriesCard({
    required this.id,
    required this.title,
    required this.episodeCount,
    required this.watchedCount,
    required this.newCount,
    required this.hasPoster,
    this.animeId,
    this.nativeTitle,
    this.year,
    this.format,
    this.status,
    this.totalEpisodes,
    this.genres = const [],
    this.resumeVideoId,
    this.resumeNumber,
  });

  factory AnimeSeriesCard.fromJson(Map<String, dynamic> json) {
    final resume = json['resume'];
    return AnimeSeriesCard(
      id: json['id'] as int,
      title: json['title'] as String? ?? '',
      animeId: json['anime_id'] as String?,
      nativeTitle: json['native_title'] as String?,
      year: _int(json['year']),
      format: json['format'] as String?,
      status: json['status'] as String?,
      episodeCount: _int(json['episode_count']) ?? 0,
      watchedCount: _int(json['watched_count']) ?? 0,
      newCount: _int(json['new_count']) ?? 0,
      totalEpisodes: _int(json['total_episodes']),
      hasPoster: json['has_poster'] as bool? ?? false,
      genres: _strings(json['genres']),
      resumeVideoId: resume is Map ? _int(resume['video_id']) : null,
      resumeNumber: resume is Map ? _int(resume['number']) : null,
    );
  }

  final int id;
  final String title;
  final String? animeId;
  final String? nativeTitle;
  final int? year;
  final String? format;
  final String? status;
  final int episodeCount;
  final int watchedCount;
  final int newCount;
  final int? totalEpisodes;
  final bool hasPoster;
  final List<String> genres;
  final int? resumeVideoId;
  final int? resumeNumber;
}

/// An episode of a series in the library. `missing`: listed by reanime but not on the server.
class LibraryEpisode {
  LibraryEpisode({
    required this.title,
    required this.status,
    required this.directory,
    this.id,
    this.number,
    this.duration = 0,
    this.position = 0,
    this.watched = false,
    this.isNew = false,
  });

  factory LibraryEpisode.fromJson(Map<String, dynamic> json) => LibraryEpisode(
        id: _int(json['id']),
        number: _int(json['number']),
        title: json['title'] as String? ?? '',
        status: json['status'] as String? ?? 'ready',
        directory: json['directory'] as String? ?? '',
        duration: _int(json['duration']) ?? 0,
        position: _int(json['position']) ?? 0,
        watched: json['watched'] as bool? ?? false,
        isNew: json['is_new'] as bool? ?? false,
      );

  final int? id;
  final int? number;
  final String title;
  final String status;
  final String directory;
  final int duration;
  final int position;
  final bool watched;
  final bool isNew;

  bool get playable => id != null && status == 'ready';

  String get code => number == null ? '—' : number!.toString().padLeft(2, '0');
}

class AnimeSeries {
  AnimeSeries({required this.card, required this.episodes, required this.seasons, this.description, this.coverUrl});

  factory AnimeSeries.fromJson(Map<String, dynamic> json) => AnimeSeries(
        card: AnimeSeriesCard.fromJson(json),
        description: json['description'] as String?,
        coverUrl: json['cover_url'] as String?,
        seasons: _strings(json['seasons']),
        episodes: (json['episodes'] as List? ?? const [])
            .map((item) => LibraryEpisode.fromJson(item as Map<String, dynamic>))
            .toList(),
      );

  final AnimeSeriesCard card;
  final String? description;
  final String? coverUrl;
  final List<String> seasons;
  final List<LibraryEpisode> episodes;
}

/// A subtitle file beside a video on the server (the subtitles inside an MKV play by themselves).
class ServerSubtitle {
  ServerSubtitle({required this.id, required this.language, required this.source, this.title});

  factory ServerSubtitle.fromJson(Map<String, dynamic> json) => ServerSubtitle(
        id: json['id'].toString(),
        language: json['language'] as String? ?? '',
        source: json['source'] as String? ?? 'file',
        title: json['title'] as String?,
      );

  final String id;
  final String language;
  final String source;
  final String? title;
}
