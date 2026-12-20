// SPDX-License-Identifier: MIT
library openfalcon_flutter;

import 'dart:async';
import 'dart:io';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

class OpenFalconDirs {
  final String app;
  final String data;
  final String tmp;
  final String shared;

  const OpenFalconDirs({
    required this.app,
    required this.data,
    required this.tmp,
    required this.shared,
  });

  factory OpenFalconDirs.fromJson(Map<String, dynamic> json) {
    return OpenFalconDirs(
      app: (json['app'] ?? '').toString(),
      data: (json['data'] ?? '').toString(),
      tmp: (json['tmp'] ?? '').toString(),
      shared: (json['shared'] ?? '').toString(),
    );
  }
}

class OpenFalconDeviceInfo {
  final String boardId;
  final String platformId;
  final String deviceModel;
  final String shortModel;
  final String osName;
  final int screenWidth;
  final int screenHeight;
  final int designHeight;
  final String gripHand;
  final bool supportsLeftHandMode;
  final int screenRotation;
  final int batteryPercent;
  final bool charging;
  final int brightness;
  final int backlightMax;
  final int memAvailableKB;
  final OpenFalconDirs dirs;

  const OpenFalconDeviceInfo({
    required this.boardId,
    required this.platformId,
    required this.deviceModel,
    required this.shortModel,
    required this.osName,
    required this.screenWidth,
    required this.screenHeight,
    required this.designHeight,
    required this.gripHand,
    required this.supportsLeftHandMode,
    required this.screenRotation,
    required this.batteryPercent,
    required this.charging,
    required this.brightness,
    required this.backlightMax,
    required this.memAvailableKB,
    required this.dirs,
  });

  factory OpenFalconDeviceInfo.fromJson(Map<String, dynamic> json) {
    final dirsRaw = json['dirs'];
    final dirsMap = dirsRaw is Map
        ? dirsRaw.map((k, v) => MapEntry(k.toString(), v))
        : <String, dynamic>{};
    return OpenFalconDeviceInfo(
      boardId: (json['boardId'] ?? '').toString(),
      platformId: (json['platformId'] ?? '').toString(),
      deviceModel: (json['deviceModel'] ?? '').toString(),
      shortModel: (json['shortModel'] ?? '').toString(),
      osName: (json['osName'] ?? '').toString(),
      screenWidth: (json['screenWidth'] as num?)?.toInt() ?? 0,
      screenHeight: (json['screenHeight'] as num?)?.toInt() ?? 0,
      designHeight: (json['designHeight'] as num?)?.toInt() ?? 240,
      gripHand: (json['gripHand'] ?? 'right').toString(),
      supportsLeftHandMode: json['supportsLeftHandMode'] == true,
      screenRotation: (json['screenRotation'] as num?)?.toInt() ?? 0,
      batteryPercent: (json['batteryPercent'] as num?)?.toInt() ?? 100,
      charging: json['charging'] == true,
      brightness: (json['brightness'] as num?)?.toInt() ?? 80,
      backlightMax: (json['backlightMax'] as num?)?.toInt() ?? 255,
      memAvailableKB: (json['memAvailableKB'] as num?)?.toInt() ?? -1,
      dirs: OpenFalconDirs.fromJson(dirsMap),
    );
  }
}

class OpenFalconAidEvent {
  final String type;
  final Map<String, dynamic> data;

  const OpenFalconAidEvent(this.type, this.data);
}

class OpenFalconAudioRoute {
  final String kind;
  final String deviceName;
  final String btMac;
  final bool btConnected;
  final bool manualSpeakerOverride;

  const OpenFalconAudioRoute({
    required this.kind,
    required this.deviceName,
    this.btMac = '',
    this.btConnected = false,
    this.manualSpeakerOverride = false,
  });

  factory OpenFalconAudioRoute.fromJson(Map<String, dynamic> json) {
    return OpenFalconAudioRoute(
      kind: (json['kind'] ?? 'speaker').toString(),
      deviceName: (json['deviceName'] ?? '扬声器').toString(),
      btMac: (json['btMac'] ?? '').toString(),
      btConnected: json['btConnected'] == true,
      manualSpeakerOverride: json['manualSpeakerOverride'] == true,
    );
  }
}

class OpenFalconMediaActionEvent {
  final String action;
  final int seekMs;

  const OpenFalconMediaActionEvent(this.action, this.seekMs);
}

class OpenFalconWifiStatus {
  final bool enabled;
  final bool connected;
  final String ssid;
  final String ip;

  const OpenFalconWifiStatus({
    required this.enabled,
    required this.connected,
    required this.ssid,
    this.ip = '',
  });

  factory OpenFalconWifiStatus.fromJson(Map<String, dynamic> json) {
    return OpenFalconWifiStatus(
      enabled: json['enabled'] != false,
      connected: json['connected'] == true,
      ssid: (json['ssid'] ?? '').toString(),
      ip: (json['ip'] ?? '').toString(),
    );
  }
}

class OpenFalconBluetoothStatus {
  final bool supported;
  final bool enabled;
  final bool connected;
  final String deviceName;
  final String deviceMac;

  const OpenFalconBluetoothStatus({
    required this.supported,
    required this.enabled,
    required this.connected,
    required this.deviceName,
    this.deviceMac = '',
  });

  factory OpenFalconBluetoothStatus.fromJson(Map<String, dynamic> json) {
    return OpenFalconBluetoothStatus(
      supported: json['supported'] == true,
      enabled: json['enabled'] == true,
      connected: json['connected'] == true,
      deviceName: (json['deviceName'] ?? '').toString(),
      deviceMac: (json['deviceMac'] ?? '').toString(),
    );
  }
}

class OpenFalconMediaSession {
  final bool active;
  final bool playing;
  final bool paused;
  final String appId;
  final String appName;
  final String title;
  final String artist;
  final String coverUri;
  final int positionMs;
  final int durationMs;
  final double rate;

  const OpenFalconMediaSession({
    required this.active,
    required this.playing,
    required this.paused,
    this.appId = '',
    this.appName = '',
    this.title = '',
    this.artist = '',
    this.coverUri = '',
    this.positionMs = 0,
    this.durationMs = 0,
    this.rate = 1.0,
  });

  factory OpenFalconMediaSession.fromJson(Map<String, dynamic> json) {
    return OpenFalconMediaSession(
      active: json['active'] == true,
      playing: json['playing'] == true,
      paused: json['paused'] == true,
      appId: (json['appId'] ?? '').toString(),
      appName: (json['appName'] ?? '').toString(),
      title: (json['title'] ?? '').toString(),
      artist: (json['artist'] ?? '').toString(),
      coverUri: (json['coverUri'] ?? '').toString(),
      positionMs: (json['positionMs'] as num?)?.toInt() ?? 0,
      durationMs: (json['durationMs'] as num?)?.toInt() ?? 0,
      rate: (json['rate'] as num?)?.toDouble() ?? 1.0,
    );
  }
}

class OpenFalconSystemSnapshot {
  final String timeStr;
  final String dateStr;
  final int batteryLevel;
  final bool batteryCharging;
  final OpenFalconWifiStatus wifi;
  final OpenFalconBluetoothStatus bluetooth;
  final OpenFalconAudioRoute audioRoute;
  final int volume;
  final int brightness;
  final String gripHand;
  final bool supportsLeftHandMode;
  final int screenRotation;
  final String homeAppId;
  final String topPanelAppId;
  final String selectedHomeAppId;
  final String selectedHomeAppName;
  final String selectedSysUiAppId;
  final String selectedSysUiAppName;
  final String stockHomeAppId;
  final String shellMode;
  final bool stockShellAvailable;
  final int unreadNotifications;
  final OpenFalconMediaSession mediaSession;

  const OpenFalconSystemSnapshot({
    required this.timeStr,
    required this.dateStr,
    required this.batteryLevel,
    required this.batteryCharging,
    required this.wifi,
    required this.bluetooth,
    required this.audioRoute,
    required this.volume,
    required this.brightness,
    required this.gripHand,
    required this.supportsLeftHandMode,
    required this.screenRotation,
    required this.homeAppId,
    required this.topPanelAppId,
    required this.selectedHomeAppId,
    required this.selectedHomeAppName,
    required this.selectedSysUiAppId,
    required this.selectedSysUiAppName,
    required this.stockHomeAppId,
    required this.shellMode,
    required this.stockShellAvailable,
    required this.unreadNotifications,
    required this.mediaSession,
  });

  factory OpenFalconSystemSnapshot.fromJson(Map<String, dynamic> json) {
    Map<String, dynamic> mapOf(dynamic raw) {
      if (raw is Map) {
        return raw.map((k, v) => MapEntry(k.toString(), v));
      }
      return <String, dynamic>{};
    }

    final bat = mapOf(json['battery']);
    return OpenFalconSystemSnapshot(
      timeStr: (json['timeStr'] ?? '--:--').toString(),
      dateStr: (json['dateStr'] ?? '').toString(),
      batteryLevel: (bat['level'] as num?)?.toInt() ?? 100,
      batteryCharging: bat['charging'] == true,
      wifi: OpenFalconWifiStatus.fromJson(mapOf(json['wifi'])),
      bluetooth: OpenFalconBluetoothStatus.fromJson(mapOf(json['bluetooth'])),
      audioRoute: OpenFalconAudioRoute.fromJson(mapOf(json['audioRoute'])),
      volume: (json['volume'] as num?)?.toInt() ?? 60,
      brightness: (json['brightness'] as num?)?.toInt() ?? 80,
      gripHand: (json['gripHand'] ?? 'right').toString(),
      supportsLeftHandMode: json['supportsLeftHandMode'] == true,
      screenRotation: (json['screenRotation'] as num?)?.toInt() ?? 0,
      homeAppId: (json['homeAppId'] ?? 'openpen-home').toString(),
      topPanelAppId: (json['topPanelAppId'] ?? 'openfalcon-sysui').toString(),
      selectedHomeAppId: (json['selectedHomeAppId'] ?? 'openpen-home').toString(),
      selectedHomeAppName: (json['selectedHomeAppName'] ?? 'OpenFalcon 桌面').toString(),
      selectedSysUiAppId: (json['selectedSysUiAppId'] ?? 'openfalcon-sysui').toString(),
      selectedSysUiAppName: (json['selectedSysUiAppName'] ?? '控制与通知中心').toString(),
      stockHomeAppId: (json['stockHomeAppId'] ?? '').toString(),
      shellMode: (json['shellMode'] ?? 'openfalcon').toString(),
      stockShellAvailable: json['stockShellAvailable'] == true,
      unreadNotifications: (json['unreadNotifications'] as num?)?.toInt() ?? 0,
      mediaSession: OpenFalconMediaSession.fromJson(mapOf(json['mediaSession'])),
    );
  }
}

class OpenFalconShellProvider {
  final String appid;
  final String appName;
  final String version;
  final String icon;
  final String role;
  final String runtime;
  final bool isBuiltin;
  final String shadePage;
  final String tasksPage;
  final String settingsPage;

  const OpenFalconShellProvider({
    required this.appid,
    required this.appName,
    required this.version,
    this.icon = '',
    required this.role,
    this.runtime = '',
    required this.isBuiltin,
    this.shadePage = '',
    this.tasksPage = '',
    this.settingsPage = '',
  });

  factory OpenFalconShellProvider.fromJson(Map<String, dynamic> json) {
    final sysui = json['sysui'] is Map
        ? (json['sysui'] as Map).map((k, v) => MapEntry(k.toString(), v))
        : <String, dynamic>{};
    return OpenFalconShellProvider(
      appid: (json['appid'] ?? '').toString(),
      appName: (json['appName'] ?? json['appid'] ?? '').toString(),
      version: (json['version'] ?? '1.0.0').toString(),
      icon: (json['icon'] ?? '').toString(),
      role: (json['role'] ?? 'launcher').toString(),
      runtime: (json['runtime'] ?? '').toString(),
      isBuiltin: json['isBuiltin'] == true,
      shadePage: (sysui['shade'] ?? '').toString(),
      tasksPage: (sysui['tasks'] ?? '').toString(),
      settingsPage: (sysui['settings'] ?? '').toString(),
    );
  }
}

class OpenFalconShellConfig {
  final String shellMode;
  final bool stockShellAvailable;
  final String activeHomeAppId;
  final String selectedHomeAppId;
  final String selectedHomeAppName;
  final String activeSysUiAppId;
  final String selectedSysUiAppId;
  final String selectedSysUiAppName;
  final String stockHomeAppId;
  final List<OpenFalconShellProvider> launchers;
  final List<OpenFalconShellProvider> sysuis;

  const OpenFalconShellConfig({
    required this.shellMode,
    required this.stockShellAvailable,
    required this.activeHomeAppId,
    required this.selectedHomeAppId,
    required this.selectedHomeAppName,
    required this.activeSysUiAppId,
    required this.selectedSysUiAppId,
    required this.selectedSysUiAppName,
    required this.stockHomeAppId,
    required this.launchers,
    required this.sysuis,
  });

  factory OpenFalconShellConfig.fromJson(Map<String, dynamic> json) {
    List<OpenFalconShellProvider> parseList(dynamic raw) {
      if (raw is! List) return const [];
      return raw
          .whereType<Map>()
          .map((e) => OpenFalconShellProvider.fromJson(
                e.map((k, v) => MapEntry(k.toString(), v)),
              ))
          .toList();
    }

    return OpenFalconShellConfig(
      shellMode: (json['shellMode'] ?? 'openfalcon').toString(),
      stockShellAvailable: json['stockShellAvailable'] == true,
      activeHomeAppId: (json['activeHomeAppId'] ?? 'openpen-home').toString(),
      selectedHomeAppId: (json['selectedHomeAppId'] ?? 'openpen-home').toString(),
      selectedHomeAppName: (json['selectedHomeAppName'] ?? 'OpenFalcon 桌面').toString(),
      activeSysUiAppId: (json['activeSysUiAppId'] ?? 'openfalcon-sysui').toString(),
      selectedSysUiAppId: (json['selectedSysUiAppId'] ?? 'openfalcon-sysui').toString(),
      selectedSysUiAppName: (json['selectedSysUiAppName'] ?? '控制与通知中心').toString(),
      stockHomeAppId: (json['stockHomeAppId'] ?? '').toString(),
      launchers: parseList(json['launchers']),
      sysuis: parseList(json['sysuis']),
    );
  }
}

class OpenFalconLauncherApp {
  final String appid;
  final String appName;
  final String version;
  final String icon;
  final String runtime;
  final bool isOpenFalconExclusive;
  final bool isSystemPreset;
  final bool showOnOpenFalcon;
  final bool showOnStock;

  const OpenFalconLauncherApp({
    required this.appid,
    required this.appName,
    required this.version,
    this.icon = '',
    this.runtime = '',
    this.isOpenFalconExclusive = false,
    this.isSystemPreset = false,
    this.showOnOpenFalcon = true,
    this.showOnStock = true,
  });

  factory OpenFalconLauncherApp.fromJson(Map<String, dynamic> json) {
    return OpenFalconLauncherApp(
      appid: (json['appid'] ?? '').toString(),
      appName: (json['appName'] ?? json['appid'] ?? '').toString(),
      version: (json['version'] ?? '1.0.0').toString(),
      icon: (json['icon'] ?? '').toString(),
      runtime: (json['runtime'] ?? '').toString(),
      isOpenFalconExclusive: json['isOpenFalconExclusive'] == true,
      isSystemPreset: json['isSystemPreset'] == true,
      showOnOpenFalcon: json['showOnOpenFalcon'] != false,
      showOnStock: json['showOnStock'] != false,
    );
  }
}

class OpenFalconRunningApp {
  final String appid;
  final bool foreground;
  final bool playingAudio;

  const OpenFalconRunningApp({
    required this.appid,
    required this.foreground,
    required this.playingAudio,
  });

  factory OpenFalconRunningApp.fromJson(Map<String, dynamic> json) {
    return OpenFalconRunningApp(
      appid: (json['appid'] ?? '').toString(),
      foreground: json['foreground'] == true,
      playingAudio: json['playingAudio'] == true,
    );
  }
}

class OpenFalconNotificationItem {
  final int id;
  final String appId;
  final String appName;
  final String tag;
  final String title;
  final String body;
  final String actionUrl;
  final int priority;
  final bool ongoing;
  final bool read;
  final int timestampMs;

  const OpenFalconNotificationItem({
    required this.id,
    required this.appId,
    required this.appName,
    required this.tag,
    required this.title,
    required this.body,
    required this.actionUrl,
    required this.priority,
    required this.ongoing,
    required this.read,
    required this.timestampMs,
  });

  factory OpenFalconNotificationItem.fromJson(Map<String, dynamic> json) {
    return OpenFalconNotificationItem(
      id: (json['id'] as num?)?.toInt() ?? 0,
      appId: (json['appId'] ?? '').toString(),
      appName: (json['appName'] ?? '').toString(),
      tag: (json['tag'] ?? '').toString(),
      title: (json['title'] ?? '').toString(),
      body: (json['body'] ?? '').toString(),
      actionUrl: (json['actionUrl'] ?? '').toString(),
      priority: (json['priority'] as num?)?.toInt() ?? 1,
      ongoing: json['ongoing'] == true,
      read: json['read'] == true,
      timestampMs: (json['timestampMs'] as num?)?.toInt() ?? 0,
    );
  }
}

class OpenFalcon {
  OpenFalcon._();

  static const MethodChannel _channel =
      MethodChannel('openfalcon/bridge', JSONMethodCodec());

  static final StreamController<OpenFalconAidEvent> _aidCtrl =
      StreamController<OpenFalconAidEvent>.broadcast();
  static bool _handlerInstalled = false;

  static void _ensureHandler() {
    if (_handlerInstalled) return;
    _handlerInstalled = true;
    _channel.setMethodCallHandler((call) async {
      if (call.method == 'onAidEvent' && call.arguments is Map) {
        final args = call.arguments as Map;
        final evType = (args['type'] ?? '').toString();
        final rawData = args['data'];
        final dataMap = rawData is Map
            ? rawData.map((k, v) => MapEntry(k.toString(), v))
            : <String, dynamic>{};
        _aidCtrl.add(OpenFalconAidEvent(evType, dataMap));
      }
      return null;
    });
  }

  static Stream<OpenFalconAidEvent> get onAidEvent {
    _ensureHandler();
    return _aidCtrl.stream;
  }

  static Stream<OpenFalconMediaActionEvent> get onMediaAction {
    _ensureHandler();
    return _aidCtrl.stream
        .where((e) => e.type == 'media_action')
        .map((e) => OpenFalconMediaActionEvent(
              (e.data['action'] ?? 'toggle').toString(),
              (e.data['seekMs'] as num?)?.toInt() ?? 0,
            ));
  }

  static Future<OpenFalconDeviceInfo> getDeviceInfo() async {
    _ensureHandler();
    final res = await _channel.invokeMethod<dynamic>('device.getInfo');
    if (res is Map) {
      return OpenFalconDeviceInfo.fromJson(
        res.map((k, v) => MapEntry(k.toString(), v)),
      );
    }
    throw StateError('Invalid response from device.getInfo: $res');
  }

  static Future<void> showToast(String text, {int durationMs = 2200}) async {
    _ensureHandler();
    await _channel.invokeMethod<dynamic>('device.showToast', <String, dynamic>{
      'text': text,
      'durationMs': durationMs,
    });
  }

  static Future<void> setBrightness(int value) async {
    _ensureHandler();
    await _channel.invokeMethod<dynamic>(
      'device.setBrightness',
      <String, dynamic>{'value': value},
    );
  }

  static Future<String> setGripHand(String hand) async {
    _ensureHandler();
    final res = await _channel.invokeMethod<dynamic>(
      'device.setGripHand',
      <String, dynamic>{'hand': hand},
    );
    if (res is Map && res['gripHand'] != null) {
      return res['gripHand'].toString();
    }
    return hand;
  }

  static Future<void> finish() async {
    _ensureHandler();
    await _channel.invokeMethod<dynamic>('app.finish');
  }

  static Future<void> launchApp(String appId, {String page = 'index'}) async {
    _ensureHandler();
    await _channel.invokeMethod<dynamic>('app.launch', <String, dynamic>{
      'appId': appId,
      'page': page,
    });
  }

  static Future<double> getVolume() async {
    _ensureHandler();
    final res = await _channel.invokeMethod<dynamic>('audio.getVolume');
    if (res is Map) {
      final level = res['level'];
      if (level is num && level.isFinite) {
        return level.toDouble().clamp(0.0, 1.0);
      }
      final pct = res['percent'];
      if (pct is num && pct.isFinite) {
        return (pct.toDouble() / 100.0).clamp(0.0, 1.0);
      }
    }
    return 0.6;
  }

  static Future<double> setVolume(double level) async {
    _ensureHandler();
    final clamped = level.isFinite ? level.clamp(0.0, 1.0) : 0.6;
    final res = await _channel.invokeMethod<dynamic>(
      'audio.setVolume',
      <String, dynamic>{
        'percent': (clamped * 100.0).round(),
        'level': clamped,
      },
    );
    if (res is Map && res['level'] is num) {
      return (res['level'] as num).toDouble().clamp(0.0, 1.0);
    }
    return clamped;
  }

  static Future<OpenFalconAudioRoute> getAudioRoute() async {
    _ensureHandler();
    final res = await _channel.invokeMethod<dynamic>('audio.getRoute');
    if (res is Map) {
      return OpenFalconAudioRoute.fromJson(
        res.map((k, v) => MapEntry(k.toString(), v)),
      );
    }
    return const OpenFalconAudioRoute(kind: 'speaker', deviceName: '扬声器');
  }

  static Future<bool> setManualSpeakerOverride(bool forceSpeaker) async {
    _ensureHandler();
    final res = await _channel.invokeMethod<dynamic>(
      'audio.setManualSpeaker',
      <String, dynamic>{'force': forceSpeaker},
    );
    return res is Map && res['ok'] == true;
  }

  static Future<void> updateMediaSession({
    String? title,
    String? artist,
    String? coverUri,
    int? durationMs,
    int? positionMs,
    double? rate,
    bool? playing,
    bool? paused,
    int? capabilitiesMask,
  }) async {
    _ensureHandler();
    final args = <String, dynamic>{};
    if (title != null) args['title'] = title;
    if (artist != null) args['artist'] = artist;
    if (coverUri != null) args['coverUri'] = coverUri;
    if (durationMs != null) args['durationMs'] = durationMs;
    if (positionMs != null) args['positionMs'] = positionMs;
    if (rate != null) args['rate'] = rate;
    if (playing != null) args['playing'] = playing;
    if (paused != null) args['paused'] = paused;
    if (capabilitiesMask != null) args['capabilitiesMask'] = capabilitiesMask;
    await _channel.invokeMethod<dynamic>('media.updateSession', args);
  }

  static Future<void> clearMediaSession() async {
    _ensureHandler();
    await _channel.invokeMethod<dynamic>('media.clearSession');
  }

  static Future<int> postNotification({
    required String title,
    String body = '',
    String tag = '',
    String appName = '',
    String actionUrl = '',
    int priority = 1,
    bool ongoing = false,
    bool headsUp = true,
  }) async {
    _ensureHandler();
    final res = await _channel.invokeMethod<dynamic>(
      'notification.post',
      <String, dynamic>{
        'title': title,
        'body': body,
        'tag': tag,
        'appName': appName,
        'actionUrl': actionUrl,
        'priority': priority,
        'ongoing': ongoing,
        'headsUp': headsUp,
      },
    );
    if (res is Map && res['id'] is num) {
      return (res['id'] as num).toInt();
    }
    return 0;
  }

  static Future<bool> dismissNotification(int id) async {
    _ensureHandler();
    final res = await _channel.invokeMethod<dynamic>(
      'notification.dismiss',
      <String, dynamic>{'id': id},
    );
    return res is Map && res['ok'] == true;
  }

  static Stream<void> get onPackagesChanged {
    _ensureHandler();
    return _aidCtrl.stream.where((e) => e.type == 'package_changed').map((_) {});
  }

  static Future<OpenFalconSystemSnapshot> getSystemSnapshot() async {
    _ensureHandler();
    final res = await _channel.invokeMethod<dynamic>('system.getSnapshot');
    if (res is Map) {
      return OpenFalconSystemSnapshot.fromJson(
        res.map((k, v) => MapEntry(k.toString(), v)),
      );
    }
    throw StateError('Invalid response from system.getSnapshot: $res');
  }

  static Future<OpenFalconShellConfig> getShellConfig() async {
    _ensureHandler();
    final res = await _channel.invokeMethod<dynamic>('shell.getConfig');
    if (res is Map) {
      return OpenFalconShellConfig.fromJson(
        res.map((k, v) => MapEntry(k.toString(), v)),
      );
    }
    throw StateError('Invalid response from shell.getConfig: $res');
  }

  static Future<bool> switchDesktop({String mode = 'toggle'}) async {
    _ensureHandler();
    final res = await _channel.invokeMethod<dynamic>(
      'shell.switchDesktop',
      <String, dynamic>{'mode': mode},
    );
    return res is Map && res['ok'] == true;
  }

  static Future<bool> selectDesktopApp(
    String appId, {
    bool activateNow = true,
  }) async {
    _ensureHandler();
    final res = await _channel.invokeMethod<dynamic>(
      'shell.selectHome',
      <String, dynamic>{'appId': appId, 'activateNow': activateNow},
    );
    return res is Map && res['ok'] == true;
  }

  static Future<bool> selectSysUiApp(String appId) async {
    _ensureHandler();
    final res = await _channel.invokeMethod<dynamic>(
      'shell.selectSysUi',
      <String, dynamic>{'appId': appId},
    );
    return res is Map && res['ok'] == true;
  }

  static Future<bool> goHome() async {
    _ensureHandler();
    final res = await _channel.invokeMethod<dynamic>('shell.goHome');
    return res is Map && res['ok'] == true;
  }

  static Future<bool> openControlShade() async {
    _ensureHandler();
    final res = await _channel.invokeMethod<dynamic>('shell.openControlShade');
    return res is Map && res['ok'] == true;
  }

  static Future<bool> closeControlShade() async {
    _ensureHandler();
    final res = await _channel.invokeMethod<dynamic>('shell.closeControlShade');
    return res is Map && res['ok'] == true;
  }

  static Future<bool> openMultitasking() async {
    _ensureHandler();
    final res = await _channel.invokeMethod<dynamic>('shell.openMultitasking');
    return res is Map && res['ok'] == true;
  }

  static Future<bool> openSystemSettings({
    String tab = '',
    bool forceBuiltin = false,
  }) async {
    _ensureHandler();
    final res = await _channel.invokeMethod<dynamic>(
      'shell.openSystemSettings',
      <String, dynamic>{'tab': tab, 'forceBuiltin': forceBuiltin},
    );
    return res is Map && res['ok'] == true;
  }

  static Future<bool> openStockSettings({String page = 'index'}) async {
    _ensureHandler();
    final res = await _channel.invokeMethod<dynamic>(
      'shell.openStockSettings',
      <String, dynamic>{'page': page},
    );
    return res is Map && res['ok'] == true;
  }

  static Future<bool> switchToStockRuntime() async {
    _ensureHandler();
    final res = await _channel.invokeMethod<dynamic>('shell.switchToStockRuntime');
    return res is Map && res['ok'] == true;
  }

  static Future<List<OpenFalconLauncherApp>> listLauncherApps({
    bool includeHidden = false,
  }) async {
    _ensureHandler();
    final res = await _channel.invokeMethod<dynamic>('pm.listAppsWithVisibility');
    if (res is! List) return const [];
    final apps = res
        .whereType<Map>()
        .map((e) => OpenFalconLauncherApp.fromJson(
              e.map((k, v) => MapEntry(k.toString(), v)),
            ))
        .where((a) => includeHidden || a.showOnOpenFalcon)
        .toList();
    return apps;
  }

  static Future<bool> setAppVisibility(
    String appId, {
    bool? showOnOpenFalcon,
    bool? showOnStock,
  }) async {
    _ensureHandler();
    final args = <String, dynamic>{'appId': appId};
    if (showOnOpenFalcon != null) args['showOnOpenFalcon'] = showOnOpenFalcon;
    if (showOnStock != null) args['showOnStock'] = showOnStock;
    final res = await _channel.invokeMethod<dynamic>('pm.setAppVisibility', args);
    return res is Map && res['ok'] == true;
  }

  static Future<bool> hideOpenFalconOnlyOnStock() async {
    _ensureHandler();
    final res = await _channel.invokeMethod<dynamic>('pm.hideOpenFalconOnlyOnStock');
    return res is Map && res['ok'] == true;
  }

  static Future<List<OpenFalconRunningApp>> getRunningApps() async {
    _ensureHandler();
    final res = await _channel.invokeMethod<dynamic>('pm.getRunningApps');
    if (res is! List) return const [];
    return res
        .whereType<Map>()
        .map((e) => OpenFalconRunningApp.fromJson(
              e.map((k, v) => MapEntry(k.toString(), v)),
            ))
        .toList();
  }

  static Future<bool> stopApp(String appId) async {
    _ensureHandler();
    final res = await _channel.invokeMethod<dynamic>(
      'pm.stopApp',
      <String, dynamic>{'appId': appId},
    );
    return res is Map && res['ok'] == true;
  }

  static Future<bool> uninstallApp(String appId) async {
    _ensureHandler();
    final res = await _channel.invokeMethod<dynamic>(
      'pm.uninstallApp',
      <String, dynamic>{'appId': appId},
    );
    return res is Map && res['ok'] == true;
  }

  static Future<int> setBrightnessPercent(int percent) async {
    _ensureHandler();
    final res = await _channel.invokeMethod<dynamic>(
      'device.setBrightnessPercent',
      <String, dynamic>{'percent': percent.clamp(1, 100)},
    );
    if (res is Map && res['brightness'] is num) {
      return (res['brightness'] as num).toInt();
    }
    return percent.clamp(1, 100);
  }

  static Future<bool> setWifiEnabled(bool enabled) async {
    _ensureHandler();
    final res = await _channel.invokeMethod<dynamic>(
      'device.setWifiEnabled',
      <String, dynamic>{'enabled': enabled},
    );
    return res is Map && res['ok'] == true;
  }

  static Future<bool> setBluetoothEnabled(bool enabled) async {
    _ensureHandler();
    final res = await _channel.invokeMethod<dynamic>(
      'device.setBluetoothEnabled',
      <String, dynamic>{'enabled': enabled},
    );
    return res is Map && res['ok'] == true;
  }

  static Future<List<OpenFalconNotificationItem>> listNotifications() async {
    _ensureHandler();
    final res = await _channel.invokeMethod<dynamic>('notification.list');
    if (res is! List) return const [];
    return res
        .whereType<Map>()
        .map((e) => OpenFalconNotificationItem.fromJson(
              e.map((k, v) => MapEntry(k.toString(), v)),
            ))
        .toList();
  }

  static Future<void> clearNotifications({bool includeOngoing = false}) async {
    _ensureHandler();
    await _channel.invokeMethod<dynamic>(
      'notification.clear',
      <String, dynamic>{'includeOngoing': includeOngoing},
    );
  }

  static Future<void> markNotificationsRead() async {
    _ensureHandler();
    await _channel.invokeMethod<dynamic>('notification.markRead');
  }

  static Future<OpenFalconMediaSession> getMediaSession() async {
    _ensureHandler();
    final res = await _channel.invokeMethod<dynamic>('media.getSession');
    if (res is Map) {
      return OpenFalconMediaSession.fromJson(
        res.map((k, v) => MapEntry(k.toString(), v)),
      );
    }
    return const OpenFalconMediaSession(active: false, playing: false, paused: false);
  }

  static Future<bool> dispatchMediaControl(
    String action, {
    int seekMs = 0,
  }) async {
    _ensureHandler();
    final res = await _channel.invokeMethod<dynamic>(
      'media.dispatchControl',
      <String, dynamic>{'action': action, 'seekMs': seekMs},
    );
    return res is Map && res['ok'] == true;
  }

  /// Resolve virtual URIs (`app://`, `data://`, `tmp://`, `shared://`) to host filesystem paths.
  static String resolveUri(String uri, {OpenFalconDirs? dirs}) {
    String baseApp = dirs?.app ?? Platform.environment['OPENFALCON_DIR_APP'] ?? '';
    String baseData = dirs?.data ?? Platform.environment['OPENFALCON_DIR_DATA'] ?? '';
    String baseTmp = dirs?.tmp ?? Platform.environment['OPENFALCON_DIR_TMP'] ?? '/tmp';
    String baseShared = dirs?.shared ?? Platform.environment['OPENFALCON_DIR_SHARED'] ?? '';

    String cleanRel(String rel) {
      while (rel.startsWith('/')) {
        rel = rel.substring(1);
      }
      return rel.replaceAll('..', '');
    }

    if (uri.startsWith('app://')) {
      final rel = cleanRel(uri.substring(6));
      return rel.isEmpty ? baseApp : '$baseApp/$rel';
    }
    if (uri.startsWith('data://')) {
      final rel = cleanRel(uri.substring(7));
      return rel.isEmpty ? baseData : '$baseData/$rel';
    }
    if (uri.startsWith('tmp://')) {
      final rel = cleanRel(uri.substring(6));
      return rel.isEmpty ? baseTmp : '$baseTmp/$rel';
    }
    if (uri.startsWith('shared://')) {
      final rel = cleanRel(uri.substring(9));
      return rel.isEmpty ? baseShared : '$baseShared/$rel';
    }
    return uri;
  }

  /// Pure-black (#000000) Material 3 theme tuned for 240spx dictionary pen strip displays.
  static ThemeData buildStripTheme({Color seedColor = const Color(0xFF64B5F6)}) {
    final scheme = ColorScheme.fromSeed(
      seedColor: seedColor,
      brightness: Brightness.dark,
    ).copyWith(
      surface: Colors.black,
      surfaceContainerLowest: Colors.black,
      surfaceContainerLow: const Color(0xFF101318),
      surfaceContainer: const Color(0xFF171C24),
      surfaceContainerHigh: const Color(0xFF1E2530),
    );
    return ThemeData(
      useMaterial3: true,
      brightness: Brightness.dark,
      colorScheme: scheme,
      scaffoldBackgroundColor: Colors.black,
      fontFamily: 'HarmonyOS Sans SC',
      visualDensity: VisualDensity.compact,
    );
  }
}
