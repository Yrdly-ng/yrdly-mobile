import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  PanResponder,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import * as FileSystem from 'expo-file-system/legacy';
import * as Crypto from 'expo-crypto';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { captureAppError } from '@/lib/telemetry';
import type { MobileFile } from '@/lib/media/storage-service';
import { centeredVideoCrop, moveVideoCrop, type VideoCrop } from '@/lib/media/video-editing';
import { CropFrame } from './CropFrame';

const presets = [
  ['Free', null],
  ['Original', 0],
  ['1:1', 1],
  ['4:5', 4 / 5],
  ['16:9', 16 / 9],
  ['9:16', 9 / 16],
] as const;
const FULL: VideoCrop = { x: 0, y: 0, width: 1, height: 1 };
const LIME = '#82DB7E';

/** A small outline in the choice's shape, like the aspect icons in Instagram and X. */
function AspectGlyph({ ratio, color }: { ratio: number | null; color: string }) {
  if (ratio === null) return <Feather name="crop" size={20} color={color} />;
  if (ratio === 0) return <Feather name="image" size={20} color={color} />;
  const w = ratio >= 1 ? 20 : 20 * ratio;
  const h = ratio >= 1 ? 20 / ratio : 20;
  return (
    <View style={{ width: 20, height: 20, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ width: w, height: h, borderWidth: 1.75, borderColor: color, borderRadius: 3 }} />
    </View>
  );
}

export function ImageEditModal({
  file,
  onFinish,
}: {
  file: MobileFile;
  onFinish: (file: MobileFile | null) => void;
}) {
  const screen = useWindowDimensions();
  // The photo being edited: the original, or a rotated copy of it.
  const [source, setSource] = useState<{ uri: string; rotated: boolean }>({ uri: file.uri, rotated: false });
  const [dimensions, setDimensions] = useState<{ width: number; height: number } | null>(null);
  const [crop, setCrop] = useState<VideoCrop>(FULL);
  const [aspect, setAspect] = useState<number | null>(null);
  const [label, setLabel] = useState('Free');
  const [busy, setBusy] = useState(false);
  const [moving, setMoving] = useState(false);
  const [error, setError] = useState('');
  const [stage, setStage] = useState({ width: screen.width, height: screen.height - 260 });
  const mounted = useRef(true),
    exporting = useRef(false),
    temporary = useRef<string[]>([]),
    originalSize = useRef<{ width: number; height: number } | null>(null);
  const cleanup = (keep?: string) => {
    for (const uri of temporary.current.splice(0))
      if (uri !== keep) void FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {});
  };
  const finish = (result: MobileFile | null) => {
    cleanup(result?.uri);
    onFinish(result);
  };
  const cancel = () => {
    mounted.current = false;
    finish(null);
  };
  const fit = dimensions
    ? Math.min((stage.width - 24) / dimensions.width, (stage.height - 24) / dimensions.height)
    : 0;
  const width = dimensions ? dimensions.width * fit : stage.width - 24;
  const height = dimensions ? dimensions.height * fit : 260;
  const changed =
    source.rotated || crop.x !== 0 || crop.y !== 0 || crop.width !== 1 || crop.height !== 1;
  const current = useRef({ crop, width, height, busy });
  const origin = useRef({ crop, distance: 0 });
  useLayoutEffect(() => {
    current.current = { crop, width, height, busy };
  }, [crop, width, height, busy]);
  // PanResponder registers callbacks; these refs are read only when gestures arrive.
  // eslint-disable-next-line react-hooks/refs
  const [pan] = useState(() =>
    PanResponder.create({
      onStartShouldSetPanResponder: () => !current.current.busy,
      onMoveShouldSetPanResponder: () => !current.current.busy,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (event) => {
        const touches = event.nativeEvent.touches;
        setMoving(true);
        origin.current = {
          crop: current.current.crop,
          distance:
            touches.length > 1
              ? Math.hypot(touches[0].pageX - touches[1].pageX, touches[0].pageY - touches[1].pageY)
              : 0,
        };
      },
      onPanResponderRelease: () => setMoving(false),
      onPanResponderTerminate: () => setMoving(false),
      onPanResponderMove: (event, gesture) => {
        const p = current.current,
          initial = origin.current.crop,
          touches = event.nativeEvent.touches;
        if (p.busy) return;
        if (touches.length > 1 && origin.current.distance === 0) {
          origin.current = {
            crop: p.crop,
            distance: Math.hypot(
              touches[0].pageX - touches[1].pageX,
              touches[0].pageY - touches[1].pageY
            ),
          };
          return;
        }
        if (touches.length > 1 && origin.current.distance > 0) {
          const distance = Math.hypot(
            touches[0].pageX - touches[1].pageX,
            touches[0].pageY - touches[1].pageY
          );
          const factor = Math.max(
            0.05 / Math.min(initial.width, initial.height),
            Math.min(
              1 / Math.max(initial.width, initial.height),
              origin.current.distance / Math.max(1, distance)
            )
          );
          const w = initial.width * factor,
            h = initial.height * factor;
          setCrop(
            moveVideoCrop(
              { x: initial.x, y: initial.y, width: w, height: h },
              initial.x + (initial.width - w) / 2,
              initial.y + (initial.height - h) / 2
            )
          );
        } else
          setCrop(
            moveVideoCrop(
              initial,
              initial.x + gesture.dx / p.width,
              initial.y + gesture.dy / p.height
            )
          );
      },
    })
  );
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, [file.uri]);

  function choose(name: string, ratio: number | null) {
    const selected = ratio === 0 && dimensions ? dimensions.width / dimensions.height : ratio;
    setAspect(selected);
    setLabel(name);
    if (dimensions) setCrop(centeredVideoCrop(dimensions.width, dimensions.height, selected));
  }

  function reset() {
    setSource({ uri: file.uri, rotated: false });
    if (originalSize.current) setDimensions(originalSize.current);
    setCrop(FULL);
    setAspect(null);
    setLabel('Free');
  }

  async function rotate() {
    if (!dimensions || exporting.current) return;
    exporting.current = true;
    setBusy(true);
    try {
      const png = file.type === 'image/png';
      const turned = await manipulateAsync(source.uri, [{ rotate: -90 }], {
        compress: 1,
        format: png ? SaveFormat.PNG : SaveFormat.JPEG,
      });
      if (!mounted.current) return;
      temporary.current.push(turned.uri);
      setSource({ uri: turned.uri, rotated: true });
      setDimensions({ width: turned.width, height: turned.height });
      setCrop(FULL);
      setAspect(null);
      setLabel('Free');
    } catch (cause) {
      captureAppError(cause, 'media.photo.rotate');
      if (mounted.current) setError('Could not rotate this photo.');
    } finally {
      exporting.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  async function confirm() {
    if (!dimensions || exporting.current) return;
    if (!changed) {
      finish(file);
      return;
    }
    exporting.current = true;
    setBusy(true);
    setError('');
    let tempUri: string | undefined;
    let outputUri: string | undefined;
    let accepted = false;
    try {
      if (!FileSystem.cacheDirectory) throw new Error('Photo storage unavailable');
      const directory = FileSystem.cacheDirectory + 'yrdly-image-edits/';
      await FileSystem.makeDirectoryAsync(directory, { intermediates: true });
      const originX = Math.min(dimensions.width - 1, Math.max(0, Math.round(crop.x * dimensions.width)));
      const originY = Math.min(dimensions.height - 1, Math.max(0, Math.round(crop.y * dimensions.height)));
      const width = Math.max(1, Math.min(dimensions.width - originX, Math.round(crop.width * dimensions.width)));
      const height = Math.max(1, Math.min(dimensions.height - originY, Math.round(crop.height * dimensions.height)));
      const png = file.type === 'image/png';
      const output = await manipulateAsync(
        source.uri,
        [
          { crop: { originX, originY, width, height } },
          ...(Math.max(width, height) > 2048
            ? [{ resize: width >= height ? { width: 2048 } : { height: 2048 } }]
            : []),
        ],
        { compress: 0.88, format: png ? SaveFormat.PNG : SaveFormat.JPEG }
      );
      tempUri = output.uri;
      if (!mounted.current) return;
      outputUri = directory + Crypto.randomUUID() + (png ? '.png' : '.jpg');
      await FileSystem.moveAsync({ from: output.uri, to: outputUri });
      if (!mounted.current) return;
      const info = await FileSystem.getInfoAsync(outputUri);
      if (!info.exists || info.isDirectory || !info.size) throw new Error('Photo export failed');
      accepted = true;
      finish({
        uri: outputUri,
        name: (file.name.replace(/\.[^.]+$/, '') || 'photo') + (png ? '-cropped.png' : '-cropped.jpg'),
        type: png ? 'image/png' : 'image/jpeg',
        size: info.size,
        width: output.width,
        height: output.height,
      });
    } catch (cause) {
      captureAppError(cause, 'media.photo.export');
      if (mounted.current) setError('Could not save the crop. Your original photo is safe.');
    } finally {
      if (tempUri && tempUri !== file.uri)
        void FileSystem.deleteAsync(tempUri, { idempotent: true }).catch(() => {});
      if (!accepted && outputUri && outputUri !== file.uri)
        void FileSystem.deleteAsync(outputUri, { idempotent: true }).catch(() => {});
      exporting.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  return (
    <Modal visible presentationStyle="fullScreen" animationType="slide" onRequestClose={cancel}>
      <SafeAreaView style={{ flex: 1, backgroundColor: '#000000' }}>
        {/* Top bar: Cancel · Crop · Done */}
        <View style={st.topBar}>
          <TouchableOpacity style={st.barButton} onPress={cancel} hitSlop={8}>
            <Text style={st.barText}>Cancel</Text>
          </TouchableOpacity>
          <Text accessibilityRole="header" style={st.title}>
            Crop
          </Text>
          <TouchableOpacity
            style={[st.barButton, { alignItems: 'flex-end' }]}
            disabled={busy || !dimensions}
            onPress={() => void confirm()}
            accessibilityLabel="Done"
            hitSlop={8}
          >
            {busy ? (
              <ActivityIndicator color={LIME} />
            ) : (
              <Text style={[st.barText, st.done, !dimensions && { opacity: 0.4 }]}>Done</Text>
            )}
          </TouchableOpacity>
        </View>

        {/* The photo, as large as the screen allows */}
        <View
          style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}
          onLayout={(event) => {
            const { width: w, height: h } = event.nativeEvent.layout;
            if (w > 0 && h > 0) setStage({ width: w, height: h });
          }}
        >
          <View {...pan.panHandlers} style={{ width, height }}>
            <Image
              source={{ uri: source.uri }}
              style={{ width, height }}
              contentFit="contain"
              onLoad={({ source: loaded }) => {
                if (loaded.width > 0 && loaded.height > 0 && mounted.current) {
                  if (!source.rotated) originalSize.current = { width: loaded.width, height: loaded.height };
                  setDimensions({ width: loaded.width, height: loaded.height });
                  setError('');
                }
              }}
              onError={() => {
                if (!mounted.current) return;
                captureAppError(new Error('Photo decode failed'), 'media.photo.decode');
                setError('Could not open this photo. Tap Cancel to keep it as it is.');
              }}
            />
            {dimensions && (
              <CropFrame
                crop={crop}
                width={width}
                height={height}
                aspect={aspect}
                disabled={busy}
                active={moving}
                onChange={setCrop}
              />
            )}
          </View>
        </View>

        {!!error && (
          <Text accessibilityRole="alert" style={st.error}>
            {error}
          </Text>
        )}

        {/* Aspect choices */}
        <View style={st.aspects}>
          {presets.map(([name, ratio]) => {
            const selected = label === name;
            const color = selected ? '#FFFFFF' : 'rgba(255,255,255,0.45)';
            return (
              <TouchableOpacity
                key={name}
                disabled={busy || !dimensions}
                onPress={() => choose(name, ratio)}
                accessibilityState={{ selected }}
                style={st.aspect}
              >
                <AspectGlyph ratio={ratio} color={color} />
                <Text style={[st.aspectText, { color }, selected && { fontWeight: '700' }]}>{name}</Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Rotate · Reset */}
        <View style={st.tools}>
          <TouchableOpacity
            style={st.round}
            disabled={busy || !dimensions}
            onPress={() => void rotate()}
            accessibilityLabel="Rotate left"
          >
            <Feather name="rotate-ccw" size={20} color="#FFFFFF" />
          </TouchableOpacity>
          {changed ? (
            <TouchableOpacity disabled={busy} onPress={reset} hitSlop={8}>
              <Text style={st.reset}>Reset</Text>
            </TouchableOpacity>
          ) : (
            <Text style={st.hint}>Drag corners to crop</Text>
          )}
          <View style={{ width: 40 }} />
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const st = {
  topBar: {
    height: 52,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    paddingHorizontal: 16,
  },
  barButton: { minWidth: 64, minHeight: 44, justifyContent: 'center' as const },
  barText: { color: '#FFFFFF', fontSize: 16 },
  done: { color: LIME, fontWeight: '700' as const },
  title: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' as const },
  error: { color: '#FF9898', textAlign: 'center' as const, paddingHorizontal: 20, paddingTop: 8 },
  aspects: {
    flexDirection: 'row' as const,
    justifyContent: 'space-around' as const,
    paddingHorizontal: 8,
    paddingTop: 14,
  },
  aspect: { alignItems: 'center' as const, gap: 6, minWidth: 48, minHeight: 48, paddingVertical: 4 },
  aspectText: { fontSize: 11 },
  tools: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 12,
  },
  round: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  reset: { color: '#FFFFFF', fontSize: 14, fontWeight: '600' as const },
  hint: { color: 'rgba(255,255,255,0.4)', fontSize: 12 },
};
