// SPDX-License-Identifier: MIT
import 'dart:async';
import 'dart:ffi' as ffi;
import 'dart:io';
import 'dart:isolate';
import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:flutter/foundation.dart';
import 'package:flutter/widgets.dart';

typedef _BridgeInitDartNative = ffi.Void Function(ffi.Pointer<ffi.Void>);
typedef _BridgeInitDart = void Function(ffi.Pointer<ffi.Void>);

typedef _SwCreateNative = ffi.Pointer<ffi.Void> Function(
  ffi.Pointer<ffi.Void> mpvCtx,
  ffi.Int64 sendPort,
);
typedef _SwCreateDart = ffi.Pointer<ffi.Void> Function(
  ffi.Pointer<ffi.Void> mpvCtx,
  int sendPort,
);

typedef _SwRenderBgraNative = ffi.Int32 Function(
  ffi.Pointer<ffi.Void> bridgeCtx,
  ffi.Int32 width,
  ffi.Int32 height,
  ffi.Pointer<ffi.Uint8> outBgra,
);
typedef _SwRenderBgraDart = int Function(
  ffi.Pointer<ffi.Void> bridgeCtx,
  int width,
  int height,
  ffi.Pointer<ffi.Uint8> outBgra,
);

typedef _SwDestroyNative = ffi.Void Function(ffi.Pointer<ffi.Void> bridgeCtx);
typedef _SwDestroyDart = void Function(ffi.Pointer<ffi.Void> bridgeCtx);

typedef _AllocNative = ffi.Pointer<ffi.Void> Function(ffi.IntPtr size);
typedef _AllocDart = ffi.Pointer<ffi.Void> Function(int size);
typedef _FreeNative = ffi.Void Function(ffi.Pointer<ffi.Void> ptr);
typedef _FreeDart = void Function(ffi.Pointer<ffi.Void> ptr);

class _OpenFalconMpvBridgeLib {
  _OpenFalconMpvBridgeLib._() {
    final lib = ffi.DynamicLibrary.open('libopenfalcon_mpv_bridge.so');
    final proc = ffi.DynamicLibrary.process();
    _malloc = proc.lookupFunction<_AllocNative, _AllocDart>('malloc');
    _free = proc.lookupFunction<_FreeNative, _FreeDart>('free');
    initDart = lib.lookupFunction<_BridgeInitDartNative, _BridgeInitDart>(
      'of_mpv_bridge_init_dart',
    );
    swCreate = lib.lookupFunction<_SwCreateNative, _SwCreateDart>(
      'of_mpv_sw_create',
    );
    swRenderBgra = lib.lookupFunction<_SwRenderBgraNative, _SwRenderBgraDart>(
      'of_mpv_sw_render_bgra',
    );
    swDestroy = lib.lookupFunction<_SwDestroyNative, _SwDestroyDart>(
      'of_mpv_sw_destroy',
    );
    initDart(ffi.NativeApi.postCObject.cast());
  }

  static final _OpenFalconMpvBridgeLib instance = _OpenFalconMpvBridgeLib._();

  late final _AllocDart _malloc;
  late final _FreeDart _free;
  late final _BridgeInitDart initDart;
  late final _SwCreateDart swCreate;
  late final _SwRenderBgraDart swRenderBgra;
  late final _SwDestroyDart swDestroy;

  ffi.Pointer<ffi.Uint8> allocBytes(int size) => _malloc(size).cast<ffi.Uint8>();
  void freePtr(ffi.Pointer<ffi.Uint8> ptr) => _free(ptr.cast<ffi.Void>());
}

/// Bridges an `mpv_handle*` (`player.handle`) to Flutter's `kSoftware` embedder
/// via `libopenfalcon_mpv_bridge.so` (`MPV_RENDER_API_TYPE_SW` BGRA -> `ui.Image`).
class OpenFalconMpvSurfaceController {
  OpenFalconMpvSurfaceController({
    required this.mpvHandleAddress,
    this.textureId = 0,
    this.maxWidth = 480,
    this.maxHeight = 266,
    this.minFrameIntervalMs = 33,
    this.onFirstOrResizedFrame,
  }) {
    if (mpvHandleAddress != 0) byMpvHandle[mpvHandleAddress] = this;
    if (textureId > 0) byTextureId[textureId] = this;
    _attach();
  }

  static final Map<int, OpenFalconMpvSurfaceController> byMpvHandle = {};
  static final Map<int, OpenFalconMpvSurfaceController> byTextureId = {};

  final int mpvHandleAddress;
  final int textureId;
  final int maxWidth;
  final int maxHeight;
  final int minFrameIntervalMs;
  final void Function(int width, int height)? onFirstOrResizedFrame;

  final ValueNotifier<ui.Image?> currentFrame = ValueNotifier<ui.Image?>(null);
  final ValueNotifier<Size> videoSize = ValueNotifier<Size>(Size.zero);

  int _sourceWidth = 0;
  int _sourceHeight = 0;
  int _renderWidth = 0;
  int _renderHeight = 0;
  bool _reportedFirstFrame = false;

  ReceivePort? _port;
  StreamSubscription<dynamic>? _portSub;
  ffi.Pointer<ffi.Void> _bridgeCtx = ffi.nullptr;
  ffi.Pointer<ffi.Uint8> _pixelPtr = ffi.nullptr;
  int _pixelCapacity = 0;

  bool _disposed = false;
  bool _decoding = false;
  bool _dirty = false;
  int _lastRenderMs = 0;
  Timer? _throttleTimer;
  Completer<void>? _firstFrameCompleter;

  Future<void> get waitUntilFirstFrameRendered {
    if (currentFrame.value != null) return Future<void>.value();
    _firstFrameCompleter ??= Completer<void>();
    return _firstFrameCompleter!.future;
  }

  void _attach() {
    if (mpvHandleAddress == 0 || !Platform.isLinux) return;
    final lib = _OpenFalconMpvBridgeLib.instance;
    _port = ReceivePort();
    _bridgeCtx = lib.swCreate(
      ffi.Pointer<ffi.Void>.fromAddress(mpvHandleAddress),
      _port!.sendPort.nativePort,
    );
    _portSub = _port!.listen((_) {
      if (_disposed) return;
      _dirty = true;
      _scheduleRender();
    });
  }

  /// Updates reported source video dimensions (`w x h`) to compute a compact
  /// downscaled software render target fitting within [maxWidth] x [maxHeight].
  void setVideoDimensions(int w, int h) {
    if (w <= 0 || h <= 0) return;
    if (_sourceWidth == w && _sourceHeight == h) return;
    _sourceWidth = w;
    _sourceHeight = h;

    double scale = 1.0;
    if (w > maxWidth) scale = maxWidth / w;
    if (h * scale > maxHeight) scale = maxHeight / h;
    int rw = ((w * scale).round()).clamp(2, maxWidth);
    if ((rw & 1) != 0 && rw > 2) rw -= 1;
    final int rh = ((h * scale).round()).clamp(2, maxHeight);

    _renderWidth = rw;
    _renderHeight = rh;
    videoSize.value = Size(w.toDouble(), h.toDouble());
    onFirstOrResizedFrame?.call(rw, rh);
    _dirty = true;
    _scheduleRender();
  }

  void _ensureBuffer(int byteSize) {
    if (_pixelCapacity >= byteSize && _pixelPtr != ffi.nullptr) return;
    final lib = _OpenFalconMpvBridgeLib.instance;
    if (_pixelPtr != ffi.nullptr) {
      lib.freePtr(_pixelPtr);
      _pixelPtr = ffi.nullptr;
      _pixelCapacity = 0;
    }
    _pixelPtr = lib.allocBytes(byteSize);
    _pixelCapacity = byteSize;
  }

  void _scheduleRender() {
    if (_disposed || _bridgeCtx == ffi.nullptr || _decoding || !_dirty) return;
    final int now = DateTime.now().millisecondsSinceEpoch;
    final int elapsed = now - _lastRenderMs;
    if (elapsed < minFrameIntervalMs) {
      _throttleTimer ??= Timer(
        Duration(milliseconds: minFrameIntervalMs - elapsed),
        () {
          _throttleTimer = null;
          _scheduleRender();
        },
      );
      return;
    }
    _renderNextFrame();
  }

  void _renderNextFrame() {
    if (_disposed || _bridgeCtx == ffi.nullptr || _decoding) return;
    if (_renderWidth <= 0 || _renderHeight <= 0) {
      _renderWidth = maxWidth;
      _renderHeight = maxHeight;
    }
    final int w = _renderWidth;
    final int h = _renderHeight;
    final int byteCount = w * h * 4;
    _ensureBuffer(byteCount);
    if (_pixelPtr == ffi.nullptr) return;

    _dirty = false;
    _decoding = true;
    _lastRenderMs = DateTime.now().millisecondsSinceEpoch;

    final int rc = _OpenFalconMpvBridgeLib.instance.swRenderBgra(
      _bridgeCtx,
      w,
      h,
      _pixelPtr,
    );
    if (rc != 0) {
      _decoding = false;
      return;
    }

    final Uint8List copy = Uint8List.fromList(_pixelPtr.asTypedList(byteCount));
    ui.decodeImageFromPixels(
      copy,
      w,
      h,
      ui.PixelFormat.bgra8888,
      (ui.Image img) {
        if (_disposed) {
          img.dispose();
          return;
        }
        final ui.Image? prev = currentFrame.value;
        currentFrame.value = img;
        prev?.dispose();
        if (!_reportedFirstFrame) {
          _reportedFirstFrame = true;
          onFirstOrResizedFrame?.call(img.width, img.height);
        }
        if (_firstFrameCompleter != null && !_firstFrameCompleter!.isCompleted) {
          _firstFrameCompleter!.complete();
        }
        _decoding = false;
        if (_dirty) {
          _scheduleRender();
        }
      },
      rowBytes: w * 4,
    );
  }

  Future<void> dispose() async {
    if (_disposed) return;
    _disposed = true;
    if (byMpvHandle[mpvHandleAddress] == this) {
      byMpvHandle.remove(mpvHandleAddress);
    }
    if (textureId > 0 && byTextureId[textureId] == this) {
      byTextureId.remove(textureId);
    }
    _throttleTimer?.cancel();
    _throttleTimer = null;
    await _portSub?.cancel();
    _port?.close();
    if (_bridgeCtx != ffi.nullptr) {
      _OpenFalconMpvBridgeLib.instance.swDestroy(_bridgeCtx);
      _bridgeCtx = ffi.nullptr;
    }
    if (_pixelPtr != ffi.nullptr) {
      _OpenFalconMpvBridgeLib.instance.freePtr(_pixelPtr);
      _pixelPtr = ffi.nullptr;
      _pixelCapacity = 0;
    }
    final ui.Image? prev = currentFrame.value;
    currentFrame.value = null;
    prev?.dispose();
    currentFrame.dispose();
    videoSize.dispose();
  }
}

class OpenFalconMpvSoftwareVideo extends StatelessWidget {
  const OpenFalconMpvSoftwareVideo({
    super.key,
    required OpenFalconMpvSurfaceController this.controller,
    this.fit = BoxFit.contain,
    this.fill = const Color(0xFF000000),
    this.aspectRatio,
    this.width,
    this.height,
  }) : textureIdListenable = null;

  const OpenFalconMpvSoftwareVideo.fromTextureId({
    super.key,
    required ValueListenable<int?> this.textureIdListenable,
    this.fill = const Color(0xFF000000),
    this.aspectRatio,
    this.fit = BoxFit.contain,
    this.width,
    this.height,
  }) : controller = null;

  final OpenFalconMpvSurfaceController? controller;
  final ValueListenable<int?>? textureIdListenable;
  final BoxFit fit;
  final Color fill;
  final double? aspectRatio;
  final double? width;
  final double? height;

  Widget _buildForController(OpenFalconMpvSurfaceController? ctrl) {
    if (ctrl == null) {
      return ColoredBox(
        color: fill,
        child: SizedBox(width: width ?? 480, height: height ?? 266),
      );
    }
    return ValueListenableBuilder<ui.Image?>(
      valueListenable: ctrl.currentFrame,
      builder: (context, img, _) {
        if (img == null) {
          return ColoredBox(
            color: fill,
            child: SizedBox(width: width ?? 480, height: height ?? 266),
          );
        }
        return ColoredBox(
          color: fill,
          child: RawImage(
            image: img,
            width: width ?? img.width.toDouble(),
            height: height ?? img.height.toDouble(),
            fit: fit,
            filterQuality: FilterQuality.low,
          ),
        );
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    final listenable = textureIdListenable;
    if (listenable != null) {
      return ValueListenableBuilder<int?>(
        valueListenable: listenable,
        builder: (context, texId, _) {
          final ctrl = texId != null
              ? OpenFalconMpvSurfaceController.byTextureId[texId]
              : null;
          return _buildForController(ctrl);
        },
      );
    }
    return _buildForController(controller);
  }
}
