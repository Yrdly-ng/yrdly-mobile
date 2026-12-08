import React, { useSyncExternalStore } from 'react';
import { ActivityIndicator, TextInput, TouchableOpacity, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useUnistyles } from 'react-native-unistyles';

/**
 * The text being typed in a chat. It lives outside React state so a keystroke re-renders
 * only the text field (and the send button when it turns on or off), not the whole chat
 * screen and its message list.
 */
export type ChatDraft = {
  get: () => string;
  set: (text: string) => void;
  subscribe: (listener: () => void) => () => void;
};

export function createChatDraft(): ChatDraft {
  let text = '';
  const listeners = new Set<() => void>();
  return {
    get: () => text,
    set: (next) => {
      if (next === text) return;
      text = next;
      listeners.forEach((listener) => listener());
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

function useDraftText(draft: ChatDraft) {
  return useSyncExternalStore(draft.subscribe, draft.get, draft.get);
}

function useHasDraft(draft: ChatDraft) {
  const hasText = () => draft.get().trim().length > 0;
  return useSyncExternalStore(draft.subscribe, hasText, hasText);
}

export function ChatDraftField({ draft, onSubmit }: { draft: ChatDraft; onSubmit: () => void }) {
  const { theme } = useUnistyles();
  const text = useDraftText(draft);
  return (
    <View
      style={{
        backgroundColor: theme.colors.SURFACE_ALT,
        borderWidth: 1,
        borderColor: text.trim() ? 'rgba(130,219,126,0.22)' : theme.colors.GLASS_BORDER,
        borderRadius: 22,
        paddingHorizontal: 16,
        paddingVertical: 10,
      }}
    >
      <TextInput
        style={{
          color: theme.colors.TEXT_PRIMARY,
          fontFamily: 'Inter-Regular',
          fontSize: 15,
          maxHeight: 96,
          padding: 0,
        }}
        placeholder="Message…"
        placeholderTextColor={theme.colors.LABEL}
        value={text}
        onChangeText={draft.set}
        multiline
        onSubmitEditing={onSubmit}
      />
    </View>
  );
}

export function ChatSendButton({
  draft,
  sending,
  onPress,
}: {
  draft: ChatDraft;
  sending: boolean;
  onPress: () => void;
}) {
  const { theme } = useUnistyles();
  const ready = useHasDraft(draft);
  const iconColor = ready ? '#000' : theme.colors.MUTED;
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel="Send message"
      style={[
        {
          width: 40,
          height: 40,
          borderRadius: 20,
          borderWidth: 1,
          justifyContent: 'center',
          alignItems: 'center',
        },
        ready
          ? { backgroundColor: theme.colors.G, borderColor: theme.colors.G }
          : { backgroundColor: theme.colors.SURFACE_ALT, borderColor: theme.colors.GLASS_BORDER },
      ]}
      onPress={onPress}
      disabled={!ready || sending}
    >
      {sending ? (
        <ActivityIndicator size="small" color={iconColor} />
      ) : (
        <Feather name="send" size={16} color={iconColor} style={{ marginLeft: -2, marginTop: 2 }} />
      )}
    </TouchableOpacity>
  );
}
