import 'package:shared_preferences/shared_preferences.dart';

/// What the download sheet starts with, chosen in Ajustes and kept on the phone: the audio and the
/// quality of a new download. The sheet can still change them for each anime.
class DownloadDefaults {
  const DownloadDefaults({required this.audio, required this.quality});

  static const audios = ['jpn', 'eng', 'dual'];
  static const qualities = ['best', '1080', '720', '480', '360'];

  static const _audioKey = 'download.audio';
  static const _qualityKey = 'download.quality';

  final String audio;
  final String quality;

  static Future<DownloadDefaults> load() async {
    final prefs = await SharedPreferences.getInstance();
    final audio = prefs.getString(_audioKey);
    final quality = prefs.getString(_qualityKey);
    return DownloadDefaults(
      audio: audios.contains(audio) ? audio! : 'jpn',
      quality: qualities.contains(quality) ? quality! : '480',
    );
  }

  static Future<void> saveAudio(String value) async => (await SharedPreferences.getInstance()).setString(_audioKey, value);

  static Future<void> saveQuality(String value) async => (await SharedPreferences.getInstance()).setString(_qualityKey, value);
}

String audioLabel(String value) => switch (value) { 'eng' => 'Inglés', 'dual' => 'Ambos', _ => 'Japonés' };

String qualityLabel(String value) => value == 'best' ? 'La mejor' : '${value}p';
