// SPDX-License-Identifier: MIT
library openfalcon_flutter_compat;

import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:flutter/services.dart';
import 'package:flutter/widgets.dart';
import 'package:openfalcon_flutter/openfalcon_flutter.dart';

import 'mpv_software_surface.dart';
export 'mpv_software_surface.dart';

/// Registers OpenFalcon Sidecar compatibility handlers for common Flutter
/// community plugin channels and `com.alexmercerind/media_kit_video`.
class OpenFalconCompat {
  OpenFalconCompat._();

  static bool _installed = false;
  static int _nextTextureId = 100;

  static void _sendVideoOutputResize(
    BinaryMessenger messenger,
    int handle,
    int texId,
    int w,
    int h,
  ) {
    const codec = StandardMethodCodec();
    final ByteData data = codec.encodeMethodCall(
      MethodCall('VideoOutput.Resize', <String, dynamic>{
        'handle': handle,
        'id': texId,
        'rect': <String, dynamic>{
          'left': 0.0,
          'top': 0.0,
          'width': w.toDouble(),
          'height': h.toDouble(),
        },
      }),
    );
    ServicesBinding.instance.channelBuffers.push(
      'com.alexmercerind/media_kit_video',
      data,
      (_) {},
    );
  }

  static void install() {
    if (_installed) return;
    _installed = true;
    WidgetsFlutterBinding.ensureInitialized();
    final messenger = ServicesBinding.instance.defaultBinaryMessenger;

    const stdCodec = StandardMethodCodec();

    void handleStandard(
      String channelName,
      Future<dynamic> Function(MethodCall call) handler,
    ) {
      final ch = MethodChannel('of_loopback/$channelName', stdCodec, messenger);
      ch.setMethodCallHandler(handler);
    }

    // media_kit_video software surface bridge for kSoftware embedder
    handleStandard('com.alexmercerind/media_kit_video', (call) async {
      final args = call.arguments is Map ? call.arguments as Map : const {};
      switch (call.method) {
        case 'VideoOutputManager.Create':
          final int handle =
              int.tryParse((args['handle'] ?? '').toString()) ?? 0;
          final existing = OpenFalconMpvSurfaceController.byMpvHandle[handle];
          if (existing != null) {
            _sendVideoOutputResize(
              messenger,
              handle,
              existing.textureId,
              480,
              266,
            );
            return null;
          }
          final int texId = ++_nextTextureId;
          final cfg = args['configuration'] is Map
              ? args['configuration'] as Map
              : const {};
          final int reqW =
              int.tryParse((cfg['width'] ?? '').toString()) ?? 0;
          final int reqH =
              int.tryParse((cfg['height'] ?? '').toString()) ?? 0;
          final ctrl = OpenFalconMpvSurfaceController(
            mpvHandleAddress: handle,
            textureId: texId,
            onFirstOrResizedFrame: (w, h) {
              _sendVideoOutputResize(messenger, handle, texId, w, h);
            },
          );
          if (reqW > 0 && reqH > 0) {
            ctrl.setVideoDimensions(reqW, reqH);
          }
          _sendVideoOutputResize(
            messenger,
            handle,
            texId,
            reqW > 0 ? reqW : 480,
            reqH > 0 ? reqH : 266,
          );
          return null;
        case 'VideoOutputManager.SetSize':
          final int handle =
              int.tryParse((args['handle'] ?? '').toString()) ?? 0;
          final int w = int.tryParse((args['width'] ?? '').toString()) ?? 0;
          final int h = int.tryParse((args['height'] ?? '').toString()) ?? 0;
          if (w > 0 && h > 0) {
            OpenFalconMpvSurfaceController.byMpvHandle[handle]
                ?.setVideoDimensions(w, h);
          }
          return null;
        case 'VideoOutputManager.Dispose':
          final int handle =
              int.tryParse((args['handle'] ?? '').toString()) ?? 0;
          final ctrl = OpenFalconMpvSurfaceController.byMpvHandle[handle];
          if (ctrl != null) {
            await ctrl.dispose();
          }
          return null;
        case 'Utils.EnterNativeFullscreen':
        case 'Utils.ExitNativeFullscreen':
          return null;
        default:
          return null;
      }
    });

    // connectivity_plus
    handleStandard('dev.fluttercommunity.plus/connectivity', (call) async {
      if (call.method == 'check') return <String>['wifi'];
      return null;
    });
    handleStandard('dev.fluttercommunity.plus/connectivity_status', (call) async {
      return null;
    });

    // battery_plus
    handleStandard('dev.fluttercommunity.plus/battery', (call) async {
      final info = await OpenFalcon.getDeviceInfo();
      if (call.method == 'getBatteryLevel') return info.batteryPercent;
      if (call.method == 'getBatteryState') {
        return info.charging ? 'charging' : 'discharging';
      }
      if (call.method == 'isInBatterySaveMode') return false;
      return null;
    });

    // screen_brightness
    double cachedBrightness = 0.6;
    handleStandard('github.com/aaassseee/screen_brightness', (call) async {
      if (call.method == 'getApplicationScreenBrightness' ||
          call.method == 'getSystemScreenBrightness') {
        try {
          final info = await OpenFalcon.getDeviceInfo();
          if (info.backlightMax > 0) {
            cachedBrightness =
                (info.brightness / info.backlightMax).clamp(0.0, 1.0);
          }
        } catch (_) {}
        return cachedBrightness;
      }
      if (call.method == 'setApplicationScreenBrightness' ||
          call.method == 'setSystemScreenBrightness') {
        final args = call.arguments;
        final double val = (args is Map && args['brightness'] is num)
            ? (args['brightness'] as num).toDouble().clamp(0.0, 1.0)
            : cachedBrightness;
        cachedBrightness = val;
        try {
          final info = await OpenFalcon.getDeviceInfo();
          final int maxBl = info.backlightMax > 0 ? info.backlightMax : 255;
          await OpenFalcon.setBrightness((val * maxBl).round().clamp(1, maxBl));
        } catch (_) {}
        return null;
      }
      if (call.method == 'resetApplicationScreenBrightness' ||
          call.method == 'setAutoReset' ||
          call.method == 'isAutoReset') {
        return call.method == 'isAutoReset' ? false : null;
      }
      return null;
    });

    // wakelock_plus (legacy MethodChannel + Pigeon v28 channels)
    handleStandard('wakelock_plus', (call) async => true);
    const stdMsgCodec = StandardMessageCodec();
    messenger.setMessageHandler(
      'of_loopback/dev.flutter.pigeon.wakelock_plus_platform_interface.WakelockPlusApi.toggle',
      (_) async => stdMsgCodec.encodeMessage(<Object?>[null]),
    );
    messenger.setMessageHandler(
      'of_loopback/dev.flutter.pigeon.wakelock_plus_platform_interface.WakelockPlusApi.isEnabled',
      (_) async {
        final bytes = Uint8List.fromList(<int>[12, 1, 130, 12, 1, 2]);
        return ByteData.sublistView(bytes);
      },
    );

    // url_launcher
    for (final chName in const [
      'plugins.flutter.io/url_launcher',
      'plugins.flutter.io/url_launcher_linux',
    ]) {
      handleStandard(chName, (call) async {
        if (call.method == 'canLaunch') return false;
        if (call.method == 'launch' || call.method == 'launchUrl') {
          await OpenFalcon.showToast('当前精简系统暂不支持外跳浏览器');
          return false;
        }
        return null;
      });
    }

    // window_manager / tray_manager / dynamic_color / audio_session / app_links
    for (final chName in const [
      'window_manager',
      'tray_manager',
      'io.material.plugins/dynamic_color',
      'com.ryanheise.audio_session',
      'com.llfbandit.app_links/messages',
      'com.llfbandit.app_links/events',
    ]) {
      handleStandard(chName, (call) async => null);
    }

    // device_info_plus Linux fallback
    handleStandard('dev.fluttercommunity.plus/device_info', (call) async {
      final info = await OpenFalcon.getDeviceInfo();
      return <String, dynamic>{
        'name': info.deviceModel,
        'id': info.boardId,
        'prettyName': '${info.deviceModel} (OpenFalcon)',
        'machineId': info.boardId,
      };
    });

    // Sandbox paths for plugins running without desktop DartPluginRegistrant
    final String dataDir =
        Platform.environment['OPENFALCON_DIR_DATA'] ??
        Platform.environment['OF_SUBENGINE_DATA_DIR'] ??
        '/tmp/of-flutter-data';
    final String tmpDir =
        Platform.environment['OPENFALCON_DIR_TMP'] ?? '/tmp/of-flutter-cache';
    final String sharedDir =
        Platform.environment['OPENFALCON_DIR_SHARED'] ?? '$dataDir/shared';

    String ensureDir(String p) {
      try {
        Directory(p).createSync(recursive: true);
      } catch (_) {}
      return p;
    }

    // path_provider
    for (final chName in const [
      'plugins.flutter.io/path_provider',
      'plugins.flutter.io/path_provider_linux',
      'plugins.flutter.io/path_provider_macos',
    ]) {
      handleStandard(chName, (call) async {
        switch (call.method) {
          case 'getTemporaryDirectory':
          case 'getApplicationCacheDirectory':
            return ensureDir(tmpDir);
          case 'getApplicationSupportDirectory':
            return ensureDir('$dataDir/support');
          case 'getApplicationDocumentsDirectory':
            return ensureDir('$dataDir/documents');
          case 'getLibraryDirectory':
            return ensureDir('$dataDir/library');
          case 'getDownloadsDirectory':
            return ensureDir('$sharedDir/downloads');
          case 'getExternalStorageDirectory':
            return ensureDir(sharedDir);
          case 'getExternalCacheDirectories':
            return <String>[ensureDir(tmpDir)];
          case 'getExternalStorageDirectories':
            return <String>[ensureDir(sharedDir)];
          default:
            return ensureDir('$dataDir/support');
        }
      });
    }

    // package_info_plus (reads manifest.json from OPENFALCON_DIR_APP when available)
    handleStandard('dev.fluttercommunity.plus/package_info', (call) async {
      String appName = 'OpenFalconApp';
      String appId = 'org.openpen.app';
      String version = '1.0.0';
      try {
        final appDir = Platform.environment['OPENFALCON_DIR_APP'];
        if (appDir != null && appDir.isNotEmpty) {
          final mf = File('$appDir/manifest.json');
          if (mf.existsSync()) {
            final parsed = jsonDecode(mf.readAsStringSync());
            if (parsed is Map) {
              appName = (parsed['appName'] ?? appName).toString();
              appId = (parsed['appid'] ?? appId).toString();
              version = (parsed['version'] ?? version).toString();
            }
          }
        }
      } catch (_) {}
      return <String, dynamic>{
        'appName': appName,
        'packageName': appId,
        'version': version,
        'buildNumber': '1',
        'buildSignature': '',
      };
    });

    // shared_preferences
    final File prefsFile = File('${ensureDir('$dataDir/support')}/shared_preferences.json');
    Map<String, dynamic> prefsCache = <String, dynamic>{};
    if (prefsFile.existsSync()) {
      try {
        final decoded = jsonDecode(prefsFile.readAsStringSync());
        if (decoded is Map<String, dynamic>) prefsCache = decoded;
      } catch (_) {}
    }
    void flushPrefs() {
      try {
        prefsFile.writeAsStringSync(jsonEncode(prefsCache));
      } catch (_) {}
    }
    handleStandard('plugins.flutter.io/shared_preferences', (call) async {
      final args = call.arguments is Map ? call.arguments as Map : const {};
      final String key = (args['key'] ?? '').toString();
      switch (call.method) {
        case 'getAll':
          return Map<String, dynamic>.from(prefsCache);
        case 'setBool':
        case 'setInt':
        case 'setDouble':
        case 'setString':
        case 'setStringList':
          if (key.isNotEmpty) {
            prefsCache[key] = args['value'];
            flushPrefs();
          }
          return true;
        case 'remove':
          prefsCache.remove(key);
          flushPrefs();
          return true;
        case 'clear':
          prefsCache.clear();
          flushPrefs();
          return true;
        default:
          return null;
      }
    });

    // share_plus
    handleStandard('dev.fluttercommunity.plus/share', (call) async {
      await OpenFalcon.showToast('当前设备暂不支持系统分享');
      return 'dev.fluttercommunity.plus/share/unavailable';
    });

    // flutter_volume_controller
    handleStandard('com.yosemiteyss.flutter_volume_controller/method', (call) async {
      switch (call.method) {
        case 'getVolume':
          return await OpenFalcon.getVolume();
        case 'setVolume':
          final args = call.arguments is Map ? call.arguments as Map : const {};
          final v = args['volume'];
          if (v is num) {
            await OpenFalcon.setVolume(v.toDouble());
          }
          return null;
        default:
          return null;
      }
    });

    // screen_retriever
    handleStandard('screen_retriever', (call) async {
      final primary = <String, dynamic>{
        'id': 0,
        'name': 'OpenFalcon Strip',
        'size': <String, dynamic>{'width': 960.0, 'height': 266.0},
        'visiblePosition': <String, dynamic>{'x': 0.0, 'y': 0.0},
        'visibleSize': <String, dynamic>{'width': 960.0, 'height': 266.0},
        'scaleFactor': 1.0,
      };
      switch (call.method) {
        case 'getPrimaryDisplay':
          return primary;
        case 'getAllDisplays':
          return <dynamic>[primary];
        case 'getCursorScreenPoint':
          return <String, dynamic>{'x': 0.0, 'y': 0.0};
        default:
          return null;
      }
    });
  }
}
