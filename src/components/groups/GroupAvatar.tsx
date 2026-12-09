import React from 'react';
import { View, Text } from 'react-native';
import { Image } from 'expo-image';
import { useUnistyles } from 'react-native-unistyles';
import { StorageService } from '@/lib/media/storage-service';

/** A group's photo, or its first letter on a soft green tile. */
export function GroupAvatar({
  name,
  url,
  size = 48,
}: {
  name: string;
  url?: string | null;
  size?: number;
}) {
  const { theme } = useUnistyles();
  const radius = Math.round(size * 0.28);
  const uri = url ? StorageService.getOptimizedImageUrl(url, size * 2) || url : null;
  if (uri) {
    return (
      <Image
        source={{ uri }}
        style={{ width: size, height: size, borderRadius: radius, backgroundColor: theme.colors.SURFACE }}
        contentFit="cover"
        transition={150}
        accessibilityIgnoresInvertColors
      />
    );
  }
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: radius,
        backgroundColor: theme.colors.LIME_TINT,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text style={{ color: theme.colors.ACTION, fontFamily: 'Outfit-Bold', fontSize: size * 0.42 }}>
        {(name.trim().charAt(0) || 'G').toUpperCase()}
      </Text>
    </View>
  );
}
