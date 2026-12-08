import React, { useLayoutEffect, useRef, useState } from 'react';
import { PanResponder, StyleSheet, View } from 'react-native';
import type { VideoCrop } from '@/lib/media/video-editing';

const HANDLES = ['nw', 'n', 'ne', 'w', 'e', 'sw', 's', 'se'] as const;
export function CropFrame({
  crop,
  width,
  height,
  aspect,
  disabled,
  onChange,
  active = false,
}: {
  crop: VideoCrop;
  width: number;
  height: number;
  aspect?: number | null;
  disabled?: boolean;
  onChange: (crop: VideoCrop) => void;
  /** The parent is moving or pinching the frame: show the thirds grid. */
  active?: boolean;
}) {
  // Instagram-style: the grid only appears while the frame is being adjusted.
  const [resizing, setResizing] = useState(false);
  const current = useRef({ crop, width, height, aspect, disabled, onChange });
  useLayoutEffect(() => {
    current.current = { crop, width, height, aspect, disabled, onChange };
  }, [crop, width, height, aspect, disabled, onChange]);
  const origin = useRef(crop);
  // PanResponder registers callbacks; these refs are read only when gestures arrive.
  // eslint-disable-next-line react-hooks/refs
  const [responders] = useState(() =>
    HANDLES.map((handle) =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => !current.current.disabled,
        onMoveShouldSetPanResponder: () => !current.current.disabled,
        // Keep an active resize when the editor's ScrollView starts negotiating.
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => {
          origin.current = current.current.crop;
          setResizing(true);
        },
        onPanResponderRelease: () => setResizing(false),
        onPanResponderTerminate: () => setResizing(false),
        onPanResponderMove: (_event, gesture) => {
          const p = current.current,
            initial = origin.current;
          if (p.disabled || p.width <= 0 || p.height <= 0) return;
          let left = initial.x,
            top = initial.y,
            right = left + initial.width,
            bottom = top + initial.height;
          if (handle.includes('w'))
            left = Math.max(0, Math.min(right - 0.05, left + gesture.dx / p.width));
          if (handle.includes('e'))
            right = Math.min(1, Math.max(left + 0.05, right + gesture.dx / p.width));
          if (handle.includes('n'))
            top = Math.max(0, Math.min(bottom - 0.05, top + gesture.dy / p.height));
          if (handle.includes('s'))
            bottom = Math.min(1, Math.max(top + 0.05, bottom + gesture.dy / p.height));
          if (p.aspect) {
            const normalizedRatio = p.aspect / (p.width / p.height);
            if (handle === 'n' || handle === 's') right = left + (bottom - top) * normalizedRatio;
            else bottom = top + (right - left) / normalizedRatio;
            if (right > 1 || bottom > 1) return;
          }
          p.onChange({ x: left, y: top, width: right - left, height: bottom - top });
        },
      })
    )
  );
  const x = crop.x * width,
    y = crop.y * height,
    w = crop.width * width,
    h = crop.height * height;
  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      {/* Dim everything outside the crop. */}
      <View pointerEvents="none" style={[s.dim, { left: 0, top: 0, width, height: y }]} />
      <View pointerEvents="none" style={[s.dim, { left: 0, top: y + h, width, height: Math.max(0, height - y - h) }]} />
      <View pointerEvents="none" style={[s.dim, { left: 0, top: y, width: x, height: h }]} />
      <View pointerEvents="none" style={[s.dim, { left: x + w, top: y, width: Math.max(0, width - x - w), height: h }]} />
      <View pointerEvents="none" style={[s.frame, { left: x, top: y, width: w, height: h }]}>
        {(active || resizing) && [1, 2].map((index) => (
          <React.Fragment key={index}>
            <View
              style={[s.grid, { left: `${(index * 100) / 3}%`, top: 0, bottom: 0, width: 1 }]}
            />
            <View
              style={[s.grid, { top: `${(index * 100) / 3}%`, left: 0, right: 0, height: 1 }]}
            />
          </React.Fragment>
        ))}
      </View>
      {HANDLES.map((handle, index) => {
        const centerX = x + (handle.includes('w') ? 0 : handle.includes('e') ? w : w / 2);
        const centerY = y + (handle.includes('n') ? 0 : handle.includes('s') ? h : h / 2);
        // Native hit testing stops at the preview bounds even when overflow is visible.
        const touchWidth = Math.min(44, width),
          touchHeight = Math.min(44, height);
        const left = Math.max(0, Math.min(width - touchWidth, centerX - touchWidth / 2));
        const top = Math.max(0, Math.min(height - touchHeight, centerY - touchHeight / 2));
        return (
          <View
            key={handle}
            {...responders[index].panHandlers}
            accessible
            accessibilityRole="adjustable"
            accessibilityLabel={`Crop ${handle} boundary`}
            accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
            onAccessibilityAction={(event) => {
              if (disabled) return;
              const step = event.nativeEvent.actionName === 'increment' ? 0.01 : -0.01;
              if (aspect) {
                const scale = Math.max(
                  0.05 / Math.min(crop.width, crop.height),
                  Math.min(1 / Math.max(crop.width, crop.height), 1 + step)
                );
                const w = crop.width * scale,
                  h = crop.height * scale;
                onChange({
                  ...crop,
                  width: w,
                  height: h,
                  x: Math.min(1 - w, crop.x),
                  y: Math.min(1 - h, crop.y),
                });
              } else
                onChange({
                  ...crop,
                  width: Math.max(0.05, Math.min(1 - crop.x, crop.width + step)),
                  height: Math.max(0.05, Math.min(1 - crop.y, crop.height + step)),
                });
            }}
            style={[
              s.touch,
              {
                left,
                top,
                width: touchWidth,
                height: touchHeight,
              },
            ]}
          >
            {handle.length === 2 ? (
              // L-shaped bracket whose corner sits on the frame's corner.
              <View
                pointerEvents="none"
                style={[
                  s.corner,
                  {
                    left: handle.includes('w') ? centerX - left - 1.5 : centerX - left - 20 + 1.5,
                    top: handle.includes('n') ? centerY - top - 1.5 : centerY - top - 20 + 1.5,
                    borderTopWidth: handle.includes('n') ? 3 : 0,
                    borderBottomWidth: handle.includes('s') ? 3 : 0,
                    borderLeftWidth: handle.includes('w') ? 3 : 0,
                    borderRightWidth: handle.includes('e') ? 3 : 0,
                  },
                ]}
              />
            ) : (
              <View
                pointerEvents="none"
                style={[
                  s.edge,
                  handle === 'n' || handle === 's'
                    ? { width: 18, height: 3, left: centerX - left - 9, top: centerY - top - 1.5 }
                    : { width: 3, height: 18, left: centerX - left - 1.5, top: centerY - top - 9 },
                ]}
              />
            )}
          </View>
        );
      })}
    </View>
  );
}
const s = StyleSheet.create({
  dim: { position: 'absolute', backgroundColor: 'rgba(0,0,0,0.6)' },
  frame: { position: 'absolute', borderColor: 'rgba(255,255,255,0.9)', borderWidth: 1 },
  grid: { position: 'absolute', backgroundColor: 'rgba(255,255,255,0.5)' },
  corner: { position: 'absolute', width: 20, height: 20, borderColor: '#FFFFFF' },
  edge: { position: 'absolute', borderRadius: 2, backgroundColor: '#FFFFFF' },
  touch: {
    position: 'absolute',
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
