import { StyleSheet, useUnistyles } from 'react-native-unistyles';
import React, { useState, forwardRef, useImperativeHandle, useRef, useMemo, useEffect } from 'react';
import { View, Text, TouchableOpacity, TextInput, Platform, Keyboard, Animated } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';

export const QUICK_REACTIONS = ['❤️', '🙌', '🔥', '👏', '😢', '😍', '😮', '😂'];

export interface CommentInputProps {
  userAvatarSource: string;
  userInitial: string;
  replyingTo: { id: string; name: string } | null;
  onClearReply: () => void;
  /** Editing an existing comment: the composer is prefilled and saves instead of posting. */
  editing?: { id: string; text: string } | null;
  onClearEdit?: () => void;
  onSubmit: (text: string, parentId?: string) => Promise<void> | void;
  InputComponent?: any; // To allow passing BottomSheetTextInput
}

export interface CommentInputRef {
  focus: () => void;
}

export const CommentInput = forwardRef<CommentInputRef, CommentInputProps>(
  (
    {
      userAvatarSource,
      userInitial,
      replyingTo,
      onClearReply,
      editing,
      onClearEdit,
      onSubmit,
      InputComponent = TextInput,
    },
    ref
  ) => {
    const { theme } = useUnistyles();
    const stylesheet = _stylesheet;

    const insets = useSafeAreaInsets();
    const [inputText, setInputText] = useState('');
    const inputRef = useRef<any>(null);
    // A ref closes the tiny gap before React re-renders after a tap, so a double tap posts once.
    const submitInFlight = useRef(false);
    const [sendScale] = useState(() => new Animated.Value(0));
    const hasText = inputText.trim().length > 0;

    const [keyboardVisible, setKeyboardVisible] = useState(false);
    useEffect(() => {
      const showSub = Keyboard.addListener(
        Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow',
        () => setKeyboardVisible(true)
      );
      const hideSub = Keyboard.addListener(
        Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide',
        () => setKeyboardVisible(false)
      );
      return () => {
        showSub.remove();
        hideSub.remove();
      };
    }, []);

    // The send arrow grows in as soon as there is something to send.
    useEffect(() => {
      Animated.spring(sendScale, {
        toValue: hasText ? 1 : 0,
        friction: 6,
        tension: 140,
        useNativeDriver: true,
      }).start();
    }, [hasText, sendScale]);

    useEffect(() => {
      if (editing) {
        setInputText(editing.text);
        setTimeout(() => inputRef.current?.focus(), 80);
      }
      // Only when a different comment is opened for editing, not on every keystroke.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [editing?.id]);

    useImperativeHandle(ref, () => ({
      focus: () => inputRef.current?.focus(),
    }));

    const avatarSource = useMemo(() => ({ uri: userAvatarSource }), [userAvatarSource]);

    const addReaction = (emoji: string) => {
      void Haptics.selectionAsync().catch(() => {});
      setInputText((current) => current + emoji);
      inputRef.current?.focus();
    };

    const handleSend = async () => {
      const body = inputText.trim();
      if (!body || submitInFlight.current) return;

      submitInFlight.current = true;
      // Clear at once: the comment shows in the list immediately, like Instagram.
      setInputText('');
      try {
        await onSubmit(body, replyingTo?.id);
        if (editing) onClearEdit?.();
        else onClearReply();
      } catch (e) {
        console.error(e);
        // Keep the draft so a failed save never loses what was typed.
        setInputText((current) => current || body);
      } finally {
        submitInFlight.current = false;
      }
    };

    const banner = editing
      ? { label: 'Editing your comment', clear: () => { setInputText(''); onClearEdit?.(); } }
      : replyingTo
        ? { label: `Replying to ${replyingTo.name}`, clear: onClearReply }
        : null;

    return (
      <View
        style={[
          stylesheet.container,
          {
            borderTopColor: theme.colors.GLASS_BORDER,
            backgroundColor: theme.colors.DARK,
            paddingBottom: keyboardVisible
              ? 10
              : Math.max(insets.bottom, Platform.OS === 'android' ? 20 : 10),
          },
        ]}
      >
        {banner ? (
          <View style={[stylesheet.banner, { backgroundColor: theme.colors.SURFACE }]}>
            <Text style={[stylesheet.bannerText, { color: theme.colors.MUTED }]} numberOfLines={1}>
              {banner.label}
            </Text>
            <TouchableOpacity onPress={banner.clear} hitSlop={10} accessibilityLabel="Cancel">
              <Ionicons name="close" size={16} color={theme.colors.MUTED} />
            </TouchableOpacity>
          </View>
        ) : (
          <View style={stylesheet.reactions}>
            {QUICK_REACTIONS.map((emoji) => (
              <TouchableOpacity
                key={emoji}
                onPress={() => addReaction(emoji)}
                hitSlop={6}
                accessibilityLabel={`Add ${emoji}`}
              >
                <Text style={stylesheet.reaction}>{emoji}</Text>
              </TouchableOpacity>
            ))}
          </View>
        )}

        <View style={stylesheet.inputRow}>
          {userAvatarSource ? (
            <Image source={avatarSource} style={stylesheet.avatarImg} contentFit="cover" />
          ) : (
            <View style={[stylesheet.avatarImg, stylesheet.avatarFallback, { backgroundColor: theme.colors.G }]}>
              <Text style={stylesheet.avatarFallbackText}>{userInitial}</Text>
            </View>
          )}
          <View
            style={[
              stylesheet.inputWrapper,
              { borderColor: theme.colors.GLASS_BORDER, backgroundColor: theme.colors.SURFACE },
            ]}
          >
            <InputComponent
              ref={inputRef}
              style={[stylesheet.input, { color: theme.colors.TEXT_PRIMARY }]}
              placeholder={
                editing
                  ? 'Edit your comment…'
                  : replyingTo
                    ? `Reply to ${replyingTo.name}…`
                    : 'Join the conversation…'
              }
              placeholderTextColor={theme.colors.LABEL}
              value={inputText}
              onChangeText={setInputText}
              multiline
              maxLength={500}
            />
            <Animated.View style={{ transform: [{ scale: sendScale }], opacity: sendScale }}>
              <TouchableOpacity
                style={[stylesheet.sendBtn, { backgroundColor: theme.colors.ACTION_FILL }]}
                onPress={handleSend}
                disabled={!hasText}
                accessibilityRole="button"
                accessibilityLabel={editing ? 'Save comment' : 'Post comment'}
              >
                <Ionicons name={editing ? 'checkmark' : 'arrow-up'} size={18} color="#FFFFFF" />
              </TouchableOpacity>
            </Animated.View>
          </View>
        </View>
      </View>
    );
  }
);
CommentInput.displayName = 'CommentInput';

const _stylesheet = StyleSheet.create((theme) => ({
  container: {
    borderTopWidth: 1,
    paddingTop: 8,
  },
  reactions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 10,
  },
  reaction: {
    fontSize: 24,
  },
  banner: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginHorizontal: 16,
    marginBottom: 8,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
  },
  bannerText: {
    fontFamily: 'Inter-Regular',
    fontSize: 12,
    flex: 1,
    marginRight: 8,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    gap: 10,
  },
  avatarImg: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: theme.colors.SURFACE,
  },
  avatarFallback: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarFallbackText: {
    color: '#FFFFFF',
    fontWeight: 'bold',
    fontSize: 14,
  },
  inputWrapper: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 22,
    borderWidth: 1,
    paddingLeft: 16,
    paddingRight: 5,
    paddingVertical: 5,
    minHeight: 44,
  },
  input: {
    flex: 1,
    fontFamily: 'Inter-Regular',
    fontSize: 15,
    maxHeight: 110,
    marginRight: 6,
    paddingTop: Platform.OS === 'ios' ? 6 : 2,
    paddingBottom: Platform.OS === 'ios' ? 6 : 2,
  },
  sendBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    justifyContent: 'center',
    alignItems: 'center',
  },
}));
